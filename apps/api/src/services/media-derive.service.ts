import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMedia } from "@/models";
import { processMediaObject } from "@/services/media-processing.service";
import { publishMediaProcessed } from "@/services/realtime.service";
import { boss } from "@/queue/boss";
import {
  MEDIA_PROCESS_MAX_ATTEMPTS,
  MEDIA_PROCESS_QUEUE_NAME,
  MEDIA_PROCESS_STALE_MS,
} from "@/types";
import { logger } from "@/utils/logger";

/**
 * Enqueue is deliberately best-effort and deduplicated. The row is already
 * marked "pending" by the caller's own UPDATE, so if this send fails — or the
 * process dies between the two — the sweeper below picks the row up later.
 * singletonKey collapses a double-complete into one job.
 */
export async function enqueueMediaProcessing(mediaId: string): Promise<void> {
  try {
    await boss.send(MEDIA_PROCESS_QUEUE_NAME, { mediaId }, { singletonKey: mediaId });
  } catch (error) {
    logger.warn("Could not enqueue media processing; sweeper will retry", {
      mediaId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * A missing object is terminal, not transient: the original was deleted, or
 * the row was written without an upload ever landing. Retrying burns R2 calls
 * and a worker slot to reach the same answer three times.
 */
function isMissingObject(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === "NoSuchKey" ||
    err.name === "NotFound" ||
    err.Code === "NoSuchKey" ||
    err.$metadata?.httpStatusCode === 404
  );
}

export async function processMediaDerivatives(mediaId: string): Promise<void> {
  // Atomic claim, same shape as processExportJob: only a row that is uploaded
  // and not already being worked on can be taken, and only one caller's UPDATE
  // wins the WHERE clause. This is what stops the worker and the sweeper from
  // both processing — and both uploading — the same media.
  const [claimed] = await db
    .update(tripMedia)
    .set({
      processingStatus: "processing",
      processingAttempts: sql`${tripMedia.processingAttempts} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(tripMedia.id, mediaId),
        eq(tripMedia.status, "uploaded"),
        inArray(tripMedia.processingStatus, ["pending", "failed"]),
        lt(tripMedia.processingAttempts, MEDIA_PROCESS_MAX_ATTEMPTS),
      ),
    )
    .returning();

  if (!claimed) return;

  const startedAt = Date.now();

  try {
    const { metadata, thumbnailKey, previewKey } = await processMediaObject({
      tripId: claimed.tripId,
      mediaId: claimed.id,
      objectKey: claimed.objectKey,
      mimeType: claimed.mimeType,
    });

    await db
      .update(tripMedia)
      .set({
        width: metadata.width,
        height: metadata.height,
        durationMs: metadata.durationMs,
        rotation: metadata.rotation,
        thumbnailKey,
        previewKey,
        processingStatus: "ready",
        processedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(tripMedia.id, mediaId));

    publishMediaProcessed(claimed.uploaderUserId, { tripId: claimed.tripId, mediaId });

    logger.info("Media processed", {
      mediaId,
      filename: claimed.originalFilename,
      dimensions: metadata.width ? metadata.width + "x" + metadata.height : null,
      durationMs: metadata.durationMs,
      rotation: metadata.rotation,
      preview: previewKey !== null,
      tookMs: Date.now() - startedAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    // Nothing to process and nothing to wait for — park it and never look
    // again, rather than failing the same way twice more.
    if (isMissingObject(error)) {
      logger.warn("Media original missing in storage; skipping", { mediaId });
      await db
        .update(tripMedia)
        .set({ processingStatus: "skipped", processedAt: new Date(), updatedAt: new Date() })
        .where(eq(tripMedia.id, mediaId));
      return;
    }

    const exhausted = claimed.processingAttempts >= MEDIA_PROCESS_MAX_ATTEMPTS;

    logger.error("Media processing failed", {
      mediaId,
      attempt: claimed.processingAttempts,
      exhausted,
      error: message,
    });

    // "failed" is retryable until attempts run out — the claim's own
    // attempts < MAX guard is what finally stops it.
    await db
      .update(tripMedia)
      .set({ processingStatus: "failed", updatedAt: new Date() })
      .where(eq(tripMedia.id, mediaId));

    if (!exhausted) await enqueueMediaProcessing(mediaId);
  }
}

/**
 * Catches everything the happy path can miss: a lost enqueue, a worker killed
 * mid-job, and the existing rows that predate this pipeline. Running it is
 * also the backfill — no separate script.
 */
export async function sweepUnprocessedMedia(): Promise<number> {
  const staleBefore = new Date(Date.now() - MEDIA_PROCESS_STALE_MS);

  const rows = await db
    .select({ id: tripMedia.id })
    .from(tripMedia)
    .where(
      and(
        eq(tripMedia.status, "uploaded"),
        lt(tripMedia.processingAttempts, MEDIA_PROCESS_MAX_ATTEMPTS),
        or(
          eq(tripMedia.processingStatus, "pending"),
          // A row stuck in "processing" means the worker died holding it.
          and(
            eq(tripMedia.processingStatus, "processing"),
            lt(tripMedia.updatedAt, staleBefore),
          ),
        ),
      ),
    )
    .limit(200);

  for (const row of rows) {
    // Stale "processing" rows must go back to pending or the claim's
    // inArray(['pending','failed']) guard will never pick them up again.
    await db
      .update(tripMedia)
      .set({ processingStatus: "pending", updatedAt: new Date() })
      .where(and(eq(tripMedia.id, row.id), eq(tripMedia.processingStatus, "processing")));
    await enqueueMediaProcessing(row.id);
  }

  return rows.length;
}
