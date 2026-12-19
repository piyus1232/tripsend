import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { collageProjects, tripMedia, tripMembers, trips } from "@/models";
import type { CollageDocument, CollageProjectRow, CollageSlot } from "@/models";
import { AppError, ForbiddenError, NotFoundError } from "@/utils/errors";
import { SignJWT, jwtVerify } from "jose";
import { env } from "@/config/env";
import { editorialTemplates, scrapbookVariations, storyTemplates } from "@tripsend/collage-templates";

const scrapbookTemplateIds = new Set(["scrapbook-journey-v1", ...scrapbookVariations.map((template) => template.id),
  ...storyTemplates.filter((template) => ["garden", "coast"].includes(template.story?.family ?? "")).map((template) => template.id)]);

export const COLLAGE_TEMPLATE_SLOTS: Record<string, readonly string[]> = {
  "postcard-grid-v1": ["hero", "detail-a", "detail-b", "detail-c"],
  "memory-board-v1": ["top-left", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-right", "popup"],
  "polaroid-pair-v1": ["back", "front"],
  "film-roll-v1": ["scene-1", "scene-2", "scene-3"],
  "contact-sheet-v1": ["frame-1", "frame-2", "frame-3", "frame-4", "frame-5", "frame-6", "frame-7", "frame-8", "frame-9"],
  ...Object.fromEntries(editorialTemplates.filter((template) => !template.slides).map((template) => [template.id, template.frames.map((frame) => frame.id)])),
};

export const COLLAGE_CAROUSEL_SLIDES: Record<string, { slides: readonly { slideId: string; slots: readonly string[] }[]; sharedSlots: readonly string[] }> = {
  "scrapbook-journey-v1": { slides: Array.from({ length: 10 }, (_, index) => ({ slideId: `scrapbook-page-${index + 1}`, slots: [`page-photo-${index + 1}`, ...([2, 10].includes(index + 1) ? [`detail-photo-${index + 1}`] : [])] })), sharedSlots: Array.from({ length: 9 }, (_, index) => `seam-${index + 1}`) },
  "travel-story-v1": { slides: [
    { slideId: "travel-cover", slots: ["cover-photo"] },
    { slideId: "travel-moments", slots: ["moment-1", "moment-2", "moment-3"] },
    { slideId: "travel-detail", slots: ["detail-photo", "detail-inset"] },
    { slideId: "travel-closing", slots: ["closing-photo"] },
  ], sharedSlots: ["seam-photo-1", "seam-photo-2", "seam-photo-3"] },
  "weekend-frames-v1": { slides: [
    { slideId: "weekend-opening", slots: ["opening-left", "opening-right"] },
    { slideId: "weekend-middle", slots: ["middle-top", "middle-bottom"] },
    { slideId: "weekend-ending", slots: ["ending-left", "ending-right"] },
  ], sharedSlots: ["seam-photo-1", "seam-photo-2"] },
  ...Object.fromEntries(editorialTemplates.filter((template) => template.slides).map((template) => [template.id, {
    slides: template.slides!.map((slide) => ({ slideId: slide.id, slots: slide.frames.map((frame) => frame.id) })),
    sharedSlots: template.sharedFrames!.map((frame) => frame.id),
  }])),
  ...Object.fromEntries(storyTemplates.map((template) => [template.id, {
    slides: template.slides!.map((slide) => ({ slideId: slide.id, slots: slide.frames.map((frame) => frame.id) })),
    sharedSlots: template.sharedFrames!.map((frame) => frame.id),
  }])),
  ...Object.fromEntries(scrapbookVariations.map((template) => [template.id, {
    slides: template.slides!.map((slide) => ({ slideId: slide.id, slots: slide.frames.map((frame) => frame.id) })),
    sharedSlots: template.sharedFrames!.map((frame) => frame.id),
  }])),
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
  if (!input.title.trim() || input.title.length > 100) {
    throw new AppError("Title must be 1–100 characters", 400, "COLLAGE_INVALID");
  }
  const doc = input.document;
  const mediaIds = new Set<string>();
  function validateSlots(slots: CollageSlot[], expected: readonly string[]) {
    if (slots.length !== expected.length) throw new AppError("Invalid collage document", 400, "COLLAGE_INVALID");
    const seen = new Set<string>();
    const expectedSet = new Set(expected);
    for (const slot of slots) {
      if (!expectedSet.has(slot.slotId) || seen.has(slot.slotId) ||
        !Number.isFinite(slot.zoom) || slot.zoom < 1 || slot.zoom > 3 ||
        !Number.isFinite(slot.offsetX) || Math.abs(slot.offsetX) > 1 ||
        !Number.isFinite(slot.offsetY) || Math.abs(slot.offsetY) > 1) {
        throw new AppError("Invalid photo slot", 400, "COLLAGE_INVALID");
      }
      seen.add(slot.slotId);
      if (slot.mediaId) mediaIds.add(slot.mediaId);
    }
  }
  if (doc.version === 1) {
    const expected = COLLAGE_TEMPLATE_SLOTS[input.templateId];
    if (!expected || doc.caption.length > 40) throw new AppError("Invalid single-image template", 400, "COLLAGE_INVALID");
    validateSlots(doc.slots, expected);
  } else {
    const expected = COLLAGE_CAROUSEL_SLIDES[input.templateId];
    if (!expected || doc.slides.length !== expected.slides.length) throw new AppError("Invalid carousel template", 400, "COLLAGE_INVALID");
    if (doc.sharedSlots !== undefined) validateSlots(doc.sharedSlots, expected.sharedSlots);
    for (let index = 0; index < expected.slides.length; index++) {
      const slide = doc.slides[index]!;
      const definition = expected.slides[index]!;
      const hasCutoutOptions = slide.cutout !== undefined || slide.cutoutX !== undefined || slide.cutoutY !== undefined || slide.cutoutScale !== undefined;
      if (slide.slideId !== definition.slideId || slide.caption.length > 40 ||
        (hasCutoutOptions && !scrapbookTemplateIds.has(input.templateId)) ||
        (slide.cutout !== undefined && typeof slide.cutout !== "boolean") ||
        (slide.cutoutX !== undefined && (!Number.isFinite(slide.cutoutX) || slide.cutoutX < 0 || slide.cutoutX > 1)) ||
        (slide.cutoutY !== undefined && (!Number.isFinite(slide.cutoutY) || slide.cutoutY < -0.5 || slide.cutoutY > 1)) ||
        (slide.cutoutScale !== undefined && (!Number.isFinite(slide.cutoutScale) || slide.cutoutScale < 0.2 || slide.cutoutScale > 1.5))) {
        throw new AppError("Invalid carousel slide", 400, "COLLAGE_INVALID");
      }
      validateSlots(slide.slots, definition.slots);
    }
  }
  if (mediaIds.size > 20) throw new AppError("Choose at most 20 photos", 400, "COLLAGE_INVALID");
  return [...mediaIds];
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
  const existing = await getCollageProject(tripId, projectId, userId);
  if (existing.templateId !== input.templateId || existing.document.version !== input.document.version) {
    throw new AppError("A draft's template cannot be changed", 400, "COLLAGE_INVALID");
  }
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
  if (uniqueIds.length === 0 || uniqueIds.length > 20) {
    throw new AppError("Choose 1–20 photos", 400, "COLLAGE_INVALID");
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
