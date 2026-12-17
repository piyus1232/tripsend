import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { collageProjects, tripMedia, tripMembers, trips } from "@/models";
import type { CollageDocument, CollageProjectRow } from "@/models";
import { AppError, ForbiddenError, NotFoundError } from "@/utils/errors";
import { SignJWT, jwtVerify } from "jose";
import { env } from "@/config/env";

export const COLLAGE_TEMPLATE_SLOTS: Record<string, readonly string[]> = {
  "postcard-grid-v1": ["hero", "detail-a", "detail-b", "detail-c"],
  "memory-board-v1": ["top-left", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-right", "popup"],
  "polaroid-pair-v1": ["back", "front"],
  "film-roll-v1": ["scene-1", "scene-2", "scene-3"],
  "contact-sheet-v1": ["frame-1", "frame-2", "frame-3", "frame-4", "frame-5", "frame-6", "frame-7", "frame-8", "frame-9"],
};

export interface CollageInput {
  templateId: string;
  title: string;
  document: CollageDocument;
}

async function requireTripMember(tripId: string, userId: string): Promise<void> {
  const [[trip], [member]] = await Promise.all([
    db.select({ id: trips.id }).from(trips).where(eq(trips.id, tripId)).limit(1),
    db.select({ userId: tripMembers.userId }).from(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, userId))).limit(1),
  ]);
  if (!trip) throw new NotFoundError("Trip not found");
  if (!member) throw new ForbiddenError("You are not a member of this trip");
}

function validateInput(input: CollageInput): string[] {
  const expected = COLLAGE_TEMPLATE_SLOTS[input.templateId];
  if (!expected) throw new AppError("Unknown collage template", 400, "COLLAGE_INVALID");
  if (!input.title.trim() || input.title.length > 100) {
    throw new AppError("Title must be 1–100 characters", 400, "COLLAGE_INVALID");
  }
  const doc = input.document;
  if (doc.version !== 1 || doc.caption.length > 40 || doc.slots.length !== expected.length) {
    throw new AppError("Invalid collage document", 400, "COLLAGE_INVALID");
  }
  const seen = new Set<string>();
  const expectedSet = new Set(expected);
  for (const slot of doc.slots) {
    if (!expectedSet.has(slot.slotId) || seen.has(slot.slotId) ||
      !Number.isFinite(slot.zoom) || slot.zoom < 1 || slot.zoom > 3 ||
      !Number.isFinite(slot.offsetX) || Math.abs(slot.offsetX) > 1 ||
      !Number.isFinite(slot.offsetY) || Math.abs(slot.offsetY) > 1) {
      throw new AppError("Invalid photo slot", 400, "COLLAGE_INVALID");
    }
    seen.add(slot.slotId);
  }
  return [...new Set(doc.slots.map((slot) => slot.mediaId).filter((id): id is string => id !== null))];
}

async function validatePhotos(tripId: string, mediaIds: string[]): Promise<void> {
  if (mediaIds.length === 0) return;
  const found = await db.select({ id: tripMedia.id }).from(tripMedia).where(and(
    eq(tripMedia.tripId, tripId),
    eq(tripMedia.status, "uploaded"),
    inArray(tripMedia.id, mediaIds),
    inArray(tripMedia.mimeType, ["image/jpeg", "image/png", "image/webp"]),
  ));
  if (found.length !== mediaIds.length) {
    throw new AppError("A selected photo is unavailable", 400, "COLLAGE_MEDIA_UNAVAILABLE");
  }
}

export async function listCollageProjects(tripId: string, userId: string): Promise<CollageProjectRow[]> {
  await requireTripMember(tripId, userId);
  return db.select().from(collageProjects).where(and(
    eq(collageProjects.tripId, tripId), eq(collageProjects.creatorUserId, userId),
  )).orderBy(desc(collageProjects.updatedAt));
}

export async function getCollageProject(tripId: string, projectId: string, userId: string): Promise<CollageProjectRow> {
  await requireTripMember(tripId, userId);
  const [project] = await db.select().from(collageProjects).where(and(
    eq(collageProjects.id, projectId), eq(collageProjects.tripId, tripId),
    eq(collageProjects.creatorUserId, userId),
  )).limit(1);
  if (!project) throw new NotFoundError("Collage project not found");
  return project;
}

export async function createCollageProject(tripId: string, userId: string, input: CollageInput): Promise<CollageProjectRow> {
  await requireTripMember(tripId, userId);
  const mediaIds = validateInput(input);
  await validatePhotos(tripId, mediaIds);
  const [project] = await db.insert(collageProjects).values({
    tripId, creatorUserId: userId, templateId: input.templateId,
    title: input.title.trim(), document: input.document,
  }).returning();
  if (!project) throw new Error("Failed to create collage project");
  return project;
}

export async function updateCollageProject(tripId: string, projectId: string, userId: string, input: CollageInput): Promise<CollageProjectRow> {
  await getCollageProject(tripId, projectId, userId);
  const mediaIds = validateInput(input);
  await validatePhotos(tripId, mediaIds);
  const [project] = await db.update(collageProjects).set({
    templateId: input.templateId, title: input.title.trim(), document: input.document, updatedAt: new Date(),
  }).where(and(eq(collageProjects.id, projectId), eq(collageProjects.tripId, tripId),
    eq(collageProjects.creatorUserId, userId))).returning();
  if (!project) throw new NotFoundError("Collage project not found");
  return project;
}

export async function deleteCollageProject(tripId: string, projectId: string, userId: string): Promise<void> {
  await requireTripMember(tripId, userId);
  const [deleted] = await db.delete(collageProjects).where(and(
    eq(collageProjects.id, projectId), eq(collageProjects.tripId, tripId),
    eq(collageProjects.creatorUserId, userId),
  )).returning({ id: collageProjects.id });
  if (!deleted) throw new NotFoundError("Collage project not found");
}

const photoSecret = new TextEncoder().encode("collage-photo:" + env.JWT_SECRET);

export async function authorizeCollagePhotos(
  tripId: string, userId: string, mediaIds: string[], original: boolean,
): Promise<Array<{ mediaId: string; token: string }>> {
  await requireTripMember(tripId, userId);
  const uniqueIds = [...new Set(mediaIds)];
  if (uniqueIds.length === 0 || uniqueIds.length > 12) {
    throw new AppError("Choose 1–12 photos", 400, "COLLAGE_INVALID");
  }
  const rows = await db.select({
    id: tripMedia.id, objectKey: tripMedia.objectKey, previewKey: tripMedia.previewKey,
    mimeType: tripMedia.mimeType,
  }).from(tripMedia).where(and(
    eq(tripMedia.tripId, tripId), eq(tripMedia.status, "uploaded"),
    inArray(tripMedia.id, uniqueIds),
    inArray(tripMedia.mimeType, ["image/jpeg", "image/png", "image/webp"]),
  ));
  if (rows.length !== uniqueIds.length) {
    throw new AppError("A selected photo is unavailable", 400, "COLLAGE_MEDIA_UNAVAILABLE");
  }
  const byId = new Map(rows.map((row) => [row.id, row]));
  return Promise.all(uniqueIds.map(async (mediaId) => {
    const row = byId.get(mediaId)!;
    const key = original ? row.objectKey : (row.previewKey ?? row.objectKey);
    const mimeType = original ? row.mimeType : (row.previewKey ? "image/webp" : row.mimeType);
    const token = await new SignJWT({ tripId, mediaId, key, mimeType })
      .setProtectedHeader({ alg: "HS256" }).setAudience("collage-photo")
      .setSubject(userId).setIssuedAt().setExpirationTime("5m").sign(photoSecret);
    return { mediaId, token };
  }));
}

export async function getCollagePhotoWithToken(
  tripId: string, userId: string, token: string,
): Promise<Response> {
  let payload;
  try {
    ({ payload } = await jwtVerify(token, photoSecret, { audience: "collage-photo" }));
  } catch {
    throw new ForbiddenError("Photo access expired");
  }
  if (payload.sub !== userId || payload.tripId !== tripId ||
    typeof payload.key !== "string" || typeof payload.mimeType !== "string") {
    throw new ForbiddenError("Photo access denied");
  }
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  const { R2_BUCKET, r2 } = await import("@/storage/client");
  const object = await r2.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: payload.key }));
  if (!object.Body) throw new NotFoundError("Photo not found in storage");
  return new Response(object.Body.transformToWebStream(), {
    headers: { "Content-Type": payload.mimeType, "Cache-Control": "private, no-store" },
  });
}
