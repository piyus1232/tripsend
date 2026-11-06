import { PassThrough } from "node:stream";
import {
  AbortMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListMultipartUploadsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Upload } from "@aws-sdk/lib-storage";
import archiver from "archiver";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db, isSerializationFailure } from "@/db/client";
import { mediaExportJobItems, mediaExportJobs, tripMedia, tripMembers, trips } from "@/models";
import { boss } from "@/queue/boss";
import { R2_BUCKET, r2 } from "@/storage/client";
import { SUPPORTED_VIDEO_MIME_TYPES } from "@/types";
import {
  EXPORT_DOWNLOAD_URL_EXPIRY_SECONDS,₹ 
  EXPORT_MAX_ATTEMPTS,
  EXPORT_MAX_FILES,
  EXPORT_MAX_TOTAL_BYTES,
  EXPORT_QUEUE_NAME,
  EXPORT_RETENTION_MS,
  type ExportJobSummary,
  type MediaExportJobRow,
  type TripMemberRow,
  type TripRow,
} from "@/types";
import {
  ExportLimitError,
  ExportNotReadyError,
  ForbiddenError,
  InvalidMediaError,
  NotFoundError,
} from "@/utils/errors";
import { logger } from "@/utils/logger";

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

function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .replace(/[\\/]/g, "_")
    .replace(/\.\./g, "_")
    // eslint-disable-next-line no-control-regex -- stripping control characters from untrusted filenames is the point
    .replace(/[\x00-\x1f]/g, "")
    .trim()
    .replace(/^\.+/, "");
  return cleaned.length > 0 ? cleaned : "file";
}

interface ArchiveItem {
  sourceObjectKey: string;
  archiveFilename: string;
  mimeType: string;
  sizeBytes: number;
}

function buildArchiveItems(
  media: Array<{ objectKey: string; originalFilename: string; mimeType: string; sizeBytes: number }>,
): ArchiveItem[] {
  const usedNames = new Set<string>();
  const items: ArchiveItem[] = [];

  for (const row of media) {
    const folder = (SUPPORTED_VIDEO_MIME_TYPES as readonly string[]).includes(row.mimeType)
      ? "videos"
      : "photos";
    const safeName = sanitizeFilename(row.originalFilename);
    const dotIndex = safeName.lastIndexOf(".");
    const base = dotIndex > 0 ? safeName.slice(0, dotIndex) : safeName;
    const ext = dotIndex > 0 ? safeName.slice(dotIndex) : "";

    let candidate = `${folder}/${safeName}`;
    let suffix = 1;
    while (usedNames.has(candidate)) {
      suffix += 1;
      candidate = `${folder}/${base} (${suffix})${ext}`;
    }
    usedNames.add(candidate);

    items.push({
      sourceObjectKey: row.objectKey,
      archiveFilename: candidate,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
    });
  }

  return items;
}

export async function enqueueExportJob(exportJobId: string): Promise<void> {
  await boss.send(EXPORT_QUEUE_NAME, { exportJobId });
}

export async function createExportJob(
  tripId: string,
  requesterId: string,
): Promise<MediaExportJobRow> {
  await requireMembership(tripId, requesterId);

  const eligibleMedia = await db
    .select()
    .from(tripMedia)
    .where(and(eq(tripMedia.tripId, tripId), eq(tripMedia.status, "uploaded")));

  if (eligibleMedia.length === 0) {
    throw new InvalidMediaError("This trip has no media to export");
  }
  if (eligibleMedia.length > EXPORT_MAX_FILES) {
    throw new ExportLimitError(`A trip export can include at most ${EXPORT_MAX_FILES} files`);
  }

  const totalBytes = eligibleMedia.reduce((sum, row) => sum + row.sizeBytes, 0);
  if (totalBytes > EXPORT_MAX_TOTAL_BYTES) {
    throw new ExportLimitError(
      `A trip export can total at most ${Math.floor(EXPORT_MAX_TOTAL_BYTES / (1024 * 1024 * 1024))}GB`,
    );
  }

  const archiveObjectKey = `exports/${tripId}/${crypto.randomUUID()}.zip`;
  const items = buildArchiveItems(eligibleMedia);

  // The "one active export per user per trip" check and the job insert must
  // see one consistent snapshot — otherwise two concurrent requests can both
  // read "no active export", both pass, and both insert, bypassing the
  // limit entirely. SERIALIZABLE isolation makes Postgres abort the loser
  // instead; we retry it, since a conflict just means "the other request
  // already claimed the slot, re-check against current reality."
  const MAX_ATTEMPTS = 3;
  let job: MediaExportJobRow | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      job = await attemptCreateExportJob(tripId, requesterId, archiveObjectKey, items);
      break;
    } catch (err) {
      if (isSerializationFailure(err) && attempt < MAX_ATTEMPTS) continue;
      if (isSerializationFailure(err)) {
        throw new ExportLimitError("This conflicts with another export request — please try again.");
      }
      throw err;
    }
  }
  if (!job) {
    throw new Error("unreachable");
  }

  await enqueueExportJob(job.id);

  return job;
}

async function attemptCreateExportJob(
  tripId: string,
  requesterId: string,
  archiveObjectKey: string,
  items: ArchiveItem[],
): Promise<MediaExportJobRow> {
  return db.transaction(
    async (tx) => {
      const [existingActive] = await tx
        .select({ id: mediaExportJobs.id })
        .from(mediaExportJobs)
        .where(
          and(
            eq(mediaExportJobs.tripId, tripId),
            eq(mediaExportJobs.requestedByUserId, requesterId),
            inArray(mediaExportJobs.status, ["queued", "processing"]),
          ),
        )
        .limit(1);
      if (existingActive) {
        throw new ExportLimitError("You already have an export in progress for this trip");
      }

      const [insertedJob] = await tx
        .insert(mediaExportJobs)
        .values({
          tripId,
          requestedByUserId: requesterId,
          status: "queued",
          totalFiles: items.length,
          archiveObjectKey,
        })
        .returning();
      if (!insertedJob) {
        throw new Error("Failed to create export job");
      }

      await tx.insert(mediaExportJobItems).values(
        items.map((item) => ({
          exportJobId: insertedJob.id,
          sourceObjectKey: item.sourceObjectKey,
          archiveFilename: item.archiveFilename,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
        })),
      );

      return insertedJob;
    },
    { isolationLevel: "serializable" },
  );
}

export function toExportJobSummary(job: MediaExportJobRow): ExportJobSummary {
  return {
    id: job.id,
    tripId: job.tripId,
    status: job.status,
    totalFiles: job.totalFiles,
    processedFiles: job.processedFiles,
    missingFiles: job.missingFiles,
    archiveSizeBytes: job.archiveSizeBytes,
    errorCode: job.errorCode,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    expiresAt: job.expiresAt,
    completedAt: job.completedAt,
  };
}

export async function getExportJob(jobId: string, requesterId: string): Promise<MediaExportJobRow> {
  const [job] = await db.select().from(mediaExportJobs).where(eq(mediaExportJobs.id, jobId)).limit(1);
  if (!job || job.requestedByUserId !== requesterId) {
    throw new NotFoundError("Export job not found");
  }
  return job;
}

export async function getExportDownloadUrl(
  jobId: string,
  requesterId: string,
): Promise<{ url: string; expiresAt: string }> {
  const job = await getExportJob(jobId, requesterId);

  // Re-check current trip access even though the job row is owned by this requester —
  // a removed member (or a trip that no longer exists) must not get a fresh URL.
  await requireMembership(job.tripId, requesterId);

  if (job.status !== "ready" || !job.archiveObjectKey) {
    throw new ExportNotReadyError();
  }

  const url = await getSignedUrl(
    r2,
    new GetObjectCommand({ Bucket: R2_BUCKET, Key: job.archiveObjectKey }),
    { expiresIn: EXPORT_DOWNLOAD_URL_EXPIRY_SECONDS },
  );

  return {
    url,
    expiresAt: new Date(Date.now() + EXPORT_DOWNLOAD_URL_EXPIRY_SECONDS * 1000).toISOString(),
  };
}

async function runExportArchive(job: MediaExportJobRow): Promise<void> {
  const items = await db
    .select()
    .from(mediaExportJobItems)
    .where(eq(mediaExportJobItems.exportJobId, job.id));

  const archiveObjectKey = job.archiveObjectKey ?? `exports/${job.tripId}/${job.id}.zip`;

  const archive = archiver("zip", {});
  const passthrough = new PassThrough();
  archive.pipe(passthrough);

  let archiveError: unknown = null;
  archive.on("error", (err) => {
    archiveError = err;
    passthrough.destroy(err instanceof Error ? err : new Error(String(err)));
  });

  const upload = new Upload({
    client: r2,
    params: {
      Bucket: R2_BUCKET,
      Key: archiveObjectKey,
      Body: passthrough,
      ContentType: "application/zip",
    },
    queueSize: 4,
    partSize: 8 * 1024 * 1024,
  });

  const missingItemIds: string[] = [];
  let includedCount = 0;

  for (const item of items) {
    try {
      const object = await r2.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: item.sourceObjectKey }));
      if (!object.Body) {
        throw new Error("empty body");
      }
      archive.append(object.Body as never, { name: item.archiveFilename });
      includedCount += 1;
    } catch {
      missingItemIds.push(item.id);
    }
  }

  const finalizePromise = archive.finalize();

  try {
    await upload.done();
  } catch (err) {
    try {
      await upload.abort();
    } catch {
      // best-effort — the multipart upload may not have started
    }
    throw err;
  }
  await finalizePromise;

  if (archiveError) {
    throw archiveError instanceof Error ? archiveError : new Error(String(archiveError));
  }

  const head = await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: archiveObjectKey }));

  await db.transaction(async (tx) => {
    if (missingItemIds.length > 0) {
      await tx
        .update(mediaExportJobItems)
        .set({ status: "missing" })
        .where(inArray(mediaExportJobItems.id, missingItemIds));
    }

    const includedIds = items.filter((item) => !missingItemIds.includes(item.id)).map((item) => item.id);
    if (includedIds.length > 0) {
      await tx
        .update(mediaExportJobItems)
        .set({ status: "included" })
        .where(inArray(mediaExportJobItems.id, includedIds));
    }

    await tx
      .update(mediaExportJobs)
      .set({
        status: "ready",
        processedFiles: includedCount,
        missingFiles: missingItemIds.length,
        archiveObjectKey,
        archiveSizeBytes: head.ContentLength ?? null,
        completedAt: new Date(),
        expiresAt: new Date(Date.now() + EXPORT_RETENTION_MS),
        updatedAt: new Date(),
      })
      .where(eq(mediaExportJobs.id, job.id));
  });
}

export async function processExportJob(exportJobId: string): Promise<void> {
  // Atomic claim: only a row currently "queued" can be picked up, and only one caller's
  // UPDATE wins that WHERE clause. This is what keeps a concurrently-running worker and a
  // direct call (e.g. from a test) from both processing — and re-uploading — the same job.
  const [claimed] = await db
    .update(mediaExportJobs)
    .set({ status: "processing", attempts: sql`${mediaExportJobs.attempts} + 1`, updatedAt: new Date() })
    .where(and(eq(mediaExportJobs.id, exportJobId), eq(mediaExportJobs.status, "queued")))
    .returning();

  if (!claimed) return;

  const attempts = claimed.attempts;

  try {
    await runExportArchive(claimed);
  } catch (err) {
    logger.error("Export job attempt failed", {
      exportJobId,
      attempts,
      error: err instanceof Error ? err.message : String(err),
    });

    if (attempts >= EXPORT_MAX_ATTEMPTS) {
      await db
        .update(mediaExportJobs)
        .set({ status: "failed", errorCode: "EXPORT_PROCESSING_FAILED", updatedAt: new Date() })
        .where(eq(mediaExportJobs.id, exportJobId));
      return;
    }

    await db
      .update(mediaExportJobs)
      .set({ status: "queued", updatedAt: new Date() })
      .where(eq(mediaExportJobs.id, exportJobId));
    await enqueueExportJob(exportJobId);
  }
}

const ORPHANED_UPLOAD_MIN_AGE_MS = 60 * 60 * 1000; // 1h

export async function cleanupExpiredExports(): Promise<void> {
  const expired = await db
    .select()
    .from(mediaExportJobs)
    .where(and(eq(mediaExportJobs.status, "ready"), lt(mediaExportJobs.expiresAt, new Date())));

  for (const job of expired) {
    if (job.archiveObjectKey) {
      try {
        await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: job.archiveObjectKey }));
      } catch {
        // best-effort — still mark expired so we don't retry this forever
      }
    }
    await db
      .update(mediaExportJobs)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(mediaExportJobs.id, job.id));
  }
}

export async function cleanupOrphanedMultipartUploads(): Promise<void> {
  const cutoff = new Date(Date.now() - ORPHANED_UPLOAD_MIN_AGE_MS);
  const list = await r2.send(new ListMultipartUploadsCommand({ Bucket: R2_BUCKET, Prefix: "exports/" }));

  for (const upload of list.Uploads ?? []) {
    if (!upload.Key || !upload.UploadId) continue;
    if (upload.Initiated && upload.Initiated > cutoff) continue;

    try {
      await r2.send(
        new AbortMultipartUploadCommand({ Bucket: R2_BUCKET, Key: upload.Key, UploadId: upload.UploadId }),
      );
    } catch {
      // best-effort
    }
  }
}
