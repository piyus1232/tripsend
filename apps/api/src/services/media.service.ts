import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMedia, tripMediaFavorites, tripMembers, trips, users } from "@/models";
import { createNotifications, notificationRecipients } from "@/services/notification.service";
import { publishNotification } from "@/services/realtime.service";
import { enqueueMediaProcessing } from "@/services/media-derive.service";
import { R2_BUCKET, r2 } from "@/storage/client";
import {
  MAX_BATCH_SIZE,
  MAX_IMAGE_SIZE_BYTES,
  MAX_VIDEO_SIZE_BYTES,
  PRESIGNED_URL_EXPIRY_SECONDS,
  PRESIGNED_VIEW_URL_EXPIRY_SECONDS,
  SUPPORTED_IMAGE_MIME_TYPES,
  SUPPORTED_MIME_TYPES,
  SUPPORTED_VIDEO_MIME_TYPES,
  type PresignedUpload,
  type RequestedUploadFile,
  type SupportedMimeType,
  type TripMediaRow,
  type TripMediaWithUrl,
  type TripMemberRow,
  type TripRow,
} from "@/types";
import {
  ForbiddenError,
  InvalidMediaError,
  NotFoundError,
  UploadVerificationError,
} from "@/utils/errors";

const EXTENSION_BY_MIME_TYPE: Record<SupportedMimeType, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
};

function isSupportedMimeType(mimeType: string): mimeType is SupportedMimeType {
  return (SUPPORTED_MIME_TYPES as readonly string[]).includes(mimeType);
}

function maxSizeFor(mimeType: string): number {
  return (SUPPORTED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)
    ? MAX_IMAGE_SIZE_BYTES
    : MAX_VIDEO_SIZE_BYTES;
}

function validateFiles(files: RequestedUploadFile[]): void {
  if (files.length === 0) {
    throw new InvalidMediaError("At least one file is required");
  }

  if (files.length > MAX_BATCH_SIZE) {
    throw new InvalidMediaError(`A batch can contain at most ${MAX_BATCH_SIZE} files`);
  }

  const seenClientFileIds = new Set<string>();

  for (const file of files) {
    if (!file.clientFileId || seenClientFileIds.has(file.clientFileId)) {
      throw new InvalidMediaError("Each file must have a unique clientFileId");
    }
    seenClientFileIds.add(file.clientFileId);

    if (!file.filename.trim()) {
      throw new InvalidMediaError(`Missing filename for ${file.clientFileId}`);
    }

    if (!isSupportedMimeType(file.mimeType)) {
      throw new InvalidMediaError(`Unsupported file type: ${file.mimeType}`);
    }

    if (file.size <= 0) {
      throw new InvalidMediaError(`Invalid file size for ${file.filename}`);
    }

    const maxSize = maxSizeFor(file.mimeType);
    if (file.size > maxSize) {
      throw new InvalidMediaError(
        `${file.filename} exceeds the maximum allowed size of ${Math.floor(maxSize / (1024 * 1024))}MB`,
      );
    }
  }
}

function buildObjectKey(tripId: string, mimeType: SupportedMimeType): string {
  const extension = EXTENSION_BY_MIME_TYPE[mimeType];
  return `trips/${tripId}/${crypto.randomUUID()}${extension}`;
}

async function requireMembership(
  tripId: string,
  requesterId: string,
): Promise<{ trip: TripRow; membership: TripMemberRow }> {
  const [[trip], [membership]] = await Promise.all([
    db.select().from(trips).where(eq(trips.id, tripId)).limit(1),
    db
      .select()
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, requesterId)))
      .limit(1),
  ]);

  if (!trip) {
    throw new NotFoundError("Trip not found");
  }
  if (!membership) {
    throw new ForbiddenError("You are not a member of this trip");
  }

  return { trip, membership };
}

async function assertTripMembership(tripId: string, requesterId: string): Promise<void> {
  await requireMembership(tripId, requesterId);
}

export async function createPresignedUploads(
  tripId: string,
  requesterId: string,
  files: RequestedUploadFile[],
): Promise<PresignedUpload[]> {
  await assertTripMembership(tripId, requesterId);
  validateFiles(files);

  const mimeTypes = files.map((file) => file.mimeType as SupportedMimeType);
  const objectKeys = mimeTypes.map((mimeType) => buildObjectKey(tripId, mimeType));

  const createdRows = await db
    .insert(tripMedia)
    .values(
      files.map((file, index) => ({
        tripId,
        uploaderUserId: requesterId,
        objectKey: objectKeys[index]!,
        originalFilename: file.filename,
        mimeType: file.mimeType,
        sizeBytes: file.size,
        status: "pending" as const,
      })),
    )
    .returning();

  const expiresAt = new Date(Date.now() + PRESIGNED_URL_EXPIRY_SECONDS * 1000).toISOString();

  return Promise.all(
    createdRows.map(async (row, index) => {
      const file = files[index]!;
      const presignedUrl = await getSignedUrl(
        r2,
        new PutObjectCommand({
          Bucket: R2_BUCKET,
          Key: row.objectKey,
          ContentType: file.mimeType,
        }),
        { expiresIn: PRESIGNED_URL_EXPIRY_SECONDS },
      );

      return {
        uploadId: row.id,
        clientFileId: file.clientFileId,
        objectKey: row.objectKey,
        presignedUrl,
        expiresAt,
      };
    }),
  );
}

export async function completeMediaUpload(
  tripId: string,
  uploadId: string,
  requesterId: string,
): Promise<TripMediaRow> {
  const [media] = await db.select().from(tripMedia).where(eq(tripMedia.id, uploadId)).limit(1);

  if (!media || media.tripId !== tripId) {
    throw new NotFoundError("Upload not found");
  }

  if (media.uploaderUserId !== requesterId) {
    throw new ForbiddenError("You cannot complete this upload");
  }

  if (media.status === "uploaded") {
    return media;
  }

  let head;
  try {
    head = await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: media.objectKey }));
  } catch {
    throw new UploadVerificationError("Uploaded object was not found in storage");
  }

  const actualSize = head.ContentLength ?? 0;
  const maxSize = maxSizeFor(media.mimeType);

  if (actualSize <= 0 || actualSize > maxSize || head.ContentType !== media.mimeType) {
    await r2.send(
      new DeleteObjectsCommand({
        Bucket: R2_BUCKET,
        Delete: { Objects: objectKeysFor(media).map((Key) => ({ Key })) },
      }),
    );
    await db
      .update(tripMedia)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(tripMedia.id, uploadId));
    throw new UploadVerificationError("Uploaded file failed verification and was rejected");
  }

  const [updated] = await db
    .update(tripMedia)
    .set({
      status: "uploaded",
      sizeBytes: actualSize,
      // Marked pending in the same UPDATE that marks the upload complete, so
      // the two can never disagree. The enqueue below is then just a fast
      // path — if it fails, the sweeper still finds this row.
      processingStatus: "pending",
      updatedAt: new Date(),
    })
    .where(eq(tripMedia.id, uploadId))
    .returning();

  if (!updated) {
    throw new Error("Failed to update media record");
  }

  await enqueueMediaProcessing(updated.id);

  return updated;
}

export async function getMediaDownloadUrl(
  tripId: string,
  mediaId: string,
  requesterId: string,
): Promise<{ url: string; expiresAt: string; filename: string }> {
  await requireMembership(tripId, requesterId);

  const [media] = await db.select().from(tripMedia).where(eq(tripMedia.id, mediaId)).limit(1);
  if (!media || media.tripId !== tripId || media.status !== "uploaded") {
    throw new NotFoundError("Media not found");
  }

  const safeFilename = media.originalFilename.replace(/["\r\n]/g, "_");
  const url = await getSignedUrl(
    r2,
    new GetObjectCommand({
      Bucket: R2_BUCKET,
      Key: media.objectKey,
      ResponseContentDisposition: `attachment; filename="${safeFilename}"`,
    }),
    { expiresIn: PRESIGNED_VIEW_URL_EXPIRY_SECONDS },
  );

  return {
    url,
    expiresAt: new Date(Date.now() + PRESIGNED_VIEW_URL_EXPIRY_SECONDS * 1000).toISOString(),
    filename: media.originalFilename,
  };
}

export async function listTripMedia(
  tripId: string,
  requesterId: string,
): Promise<TripMediaWithUrl[]> {
  await requireMembership(tripId, requesterId);

  const rows = await db
    .select()
    .from(tripMedia)
    .where(and(eq(tripMedia.tripId, tripId), eq(tripMedia.status, "uploaded")))
    .orderBy(desc(tripMedia.createdAt));

  if (rows.length === 0) {
    return [];
  }

  const favoriteRows = await db
    .select({ mediaId: tripMediaFavorites.mediaId })
    .from(tripMediaFavorites)
    .where(
      and(
        eq(tripMediaFavorites.userId, requesterId),
        inArray(
          tripMediaFavorites.mediaId,
          rows.map((row) => row.id),
        ),
      ),
    );
  const favoritedIds = new Set(favoriteRows.map((row) => row.mediaId));

  const sign = (key: string) =>
    getSignedUrl(r2, new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }), {
      expiresIn: PRESIGNED_VIEW_URL_EXPIRY_SECONDS,
    });

  return Promise.all(
    rows.map(async (row) => {
      // Both always resolve: the derived asset when it exists, the original
      // otherwise. processingStatus is returned alongside so the UI can show a
      // subtle "still optimising" hint without ever blanking the tile.
      const [thumbnailUrl, fullUrl] = await Promise.all([
        sign(row.thumbnailKey ?? row.objectKey),
        sign(row.previewKey ?? row.objectKey),
      ]);

      return {
        id: row.id,
        tripId: row.tripId,
        uploaderUserId: row.uploaderUserId,
        originalFilename: row.originalFilename,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        createdAt: row.createdAt,
        thumbnailUrl,
        fullUrl,
        processingStatus: row.processingStatus,
        width: row.width,
        height: row.height,
        durationMs: row.durationMs,
        isFavorited: favoritedIds.has(row.id),
      };
    }),
  );
}

async function assertMediaInTrip(tripId: string, mediaId: string): Promise<void> {
  const [media] = await db.select().from(tripMedia).where(eq(tripMedia.id, mediaId)).limit(1);
  if (!media || media.tripId !== tripId) {
    throw new NotFoundError("Media not found");
  }
}

export async function favoriteMedia(
  tripId: string,
  mediaId: string,
  requesterId: string,
): Promise<void> {
  await requireMembership(tripId, requesterId);
  await assertMediaInTrip(tripId, mediaId);

  await db
    .insert(tripMediaFavorites)
    .values({ mediaId, userId: requesterId })
    .onConflictDoNothing();
}

export async function unfavoriteMedia(
  tripId: string,
  mediaId: string,
  requesterId: string,
): Promise<void> {
  await requireMembership(tripId, requesterId);
  await assertMediaInTrip(tripId, mediaId);

  await db
    .delete(tripMediaFavorites)
    .where(
      and(eq(tripMediaFavorites.mediaId, mediaId), eq(tripMediaFavorites.userId, requesterId)),
    );
}

/**
 * Every R2 object a media row owns: the original plus whatever derived
 * assets the worker produced. Deleting only objectKey leaves thumbnails and
 * previews orphaned in the bucket, still being billed for.
 */
async function deleteObjectsChunked(keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += S3_DELETE_OBJECTS_LIMIT) {
    const chunk = keys.slice(i, i + S3_DELETE_OBJECTS_LIMIT);
    try {
      await r2.send(
        new DeleteObjectsCommand({
          Bucket: R2_BUCKET,
          Delete: { Objects: chunk.map((Key) => ({ Key })) },
        }),
      );
    } catch {
      // Best-effort: objects may already be gone. DB cleanup still proceeds.
    }
  }
}

function objectKeysFor(row: {
  objectKey: string;
  thumbnailKey?: string | null;
  previewKey?: string | null;
}): string[] {
  return [row.objectKey, row.thumbnailKey, row.previewKey].filter(
    (key): key is string => Boolean(key),
  );
}

export async function deleteTripMedia(
  tripId: string,
  mediaId: string,
  requesterId: string,
): Promise<void> {
  const { membership } = await requireMembership(tripId, requesterId);

  const [media] = await db.select().from(tripMedia).where(eq(tripMedia.id, mediaId)).limit(1);
  if (!media || media.tripId !== tripId) {
    throw new NotFoundError("Media not found");
  }

  const canDelete = media.uploaderUserId === requesterId || membership.permissions === "owner";
  if (!canDelete) {
    throw new ForbiddenError("You cannot delete this media");
  }

  try {
    await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: media.objectKey }));
  } catch {
    // Object already gone from storage — still proceed to remove the DB record.
  }

  await db.delete(tripMedia).where(eq(tripMedia.id, mediaId));
}

export async function deleteTripMediaBulk(
  tripId: string,
  mediaIds: string[],
  requesterId: string,
): Promise<{ deletedIds: string[] }> {
  if (mediaIds.length === 0) {
    throw new InvalidMediaError("At least one mediaId is required");
  }
  if (mediaIds.length > MAX_BATCH_SIZE) {
    throw new InvalidMediaError(`A batch can contain at most ${MAX_BATCH_SIZE} files`);
  }

  const { membership } = await requireMembership(tripId, requesterId);

  const rows = await db
    .select()
    .from(tripMedia)
    .where(and(eq(tripMedia.tripId, tripId), inArray(tripMedia.id, mediaIds)));

  const deletable = rows.filter(
    (row) => row.uploaderUserId === requesterId || membership.permissions === "owner",
  );

  if (deletable.length === 0) {
    return { deletedIds: [] };
  }

  await deleteObjectsChunked(deletable.flatMap(objectKeysFor));

  const deletedIds = deletable.map((row) => row.id);
  await db.delete(tripMedia).where(inArray(tripMedia.id, deletedIds));

  return { deletedIds };
}

export async function notifyMediaUploaded(
  tripId: string,
  requesterId: string,
  mediaIds: string[],
): Promise<void> {
  if (mediaIds.length === 0) return;

  const { trip } = await requireMembership(tripId, requesterId);

  const rows = await db
    .select()
    .from(tripMedia)
    .where(
      and(
        eq(tripMedia.tripId, tripId),
        eq(tripMedia.uploaderUserId, requesterId),
        eq(tripMedia.status, "uploaded"),
        inArray(tripMedia.id, mediaIds),
      ),
    );

  if (rows.length === 0) return;

  const [[actor], members] = await Promise.all([
    db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, requesterId)).limit(1),
    db.select({ userId: tripMembers.userId }).from(tripMembers).where(eq(tripMembers.tripId, tripId)),
  ]);
  const recipients = notificationRecipients(
    members.map((member) => member.userId),
    requesterId,
  );

  const hasImage = rows.some((row) =>
    (SUPPORTED_IMAGE_MIME_TYPES as readonly string[]).includes(row.mimeType),
  );
  const hasVideo = rows.some((row) =>
    (SUPPORTED_VIDEO_MIME_TYPES as readonly string[]).includes(row.mimeType),
  );
  const mediaKind: "photo" | "video" | "mixed" =
    hasImage && hasVideo ? "mixed" : hasVideo ? "video" : "photo";

  const created = await createNotifications(db, {
    recipientUserIds: recipients,
    type: "trip_media_uploaded",
    actorUserId: requesterId,
    tripId,
    payload: {
      tripName: trip.name,
      actorDisplayName: actor?.name ?? actor?.email ?? "Someone",
      mediaCount: rows.length,
      mediaKind,
    },
  });

  for (const notification of created) {
    publishNotification(notification.recipientUserId, notification);
  }
}

const S3_DELETE_OBJECTS_LIMIT = 1000;

export async function deleteAllMediaObjectsForTrip(tripId: string): Promise<void> {
  const rows = await db
    .select({
      objectKey: tripMedia.objectKey,
      thumbnailKey: tripMedia.thumbnailKey,
      previewKey: tripMedia.previewKey,
    })
    .from(tripMedia)
    .where(eq(tripMedia.tripId, tripId));

  if (rows.length === 0) return;

  await deleteObjectsChunked(rows.flatMap(objectKeysFor));
}
