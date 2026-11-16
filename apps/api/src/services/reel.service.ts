import { DeleteObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import {
  REEL_TEMPLATES,
  REEL_TRACKS,
  computeReelTiming,
  getReelTemplate,
  isReelTemplateId,
  isReelTrackId,
  type ReelTemplateId,
  type ReelTemplateMeta,
} from "@tripsend/reel-templates";
import { db, isSerializationFailure } from "@/db/client";
import { reelJobItems, reelJobs, tripMedia, tripMembers, trips } from "@/models";
import { boss } from "@/queue/boss";
import { R2_BUCKET, r2 } from "@/storage/client";
import {
  REEL_DOWNLOAD_URL_EXPIRY_SECONDS,
  REEL_MAX_ATTEMPTS,
  REEL_QUEUE_NAME,
  REEL_RETENTION_MS,
  type ReelJobItemRow,
  type ReelJobRow,
  type ReelJobSummary,
  type TripMemberRow,
  type TripRow,
} from "@/types";
import { ForbiddenError, NotFoundError, ReelLimitError, ReelNotReadyError } from "@/utils/errors";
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

  if (!trip) throw new NotFoundError("Trip not found");
  if (!membership) throw new ForbiddenError("You are not a member of this trip");

  return { trip, membership };
}

/**
 * Creating the queue is idempotent and must happen in the API process too,
 * not just the worker: the API is what enqueues, and the render worker runs
 * as a separate process that may never have started on this database.
 */
export async function ensureReelQueue(): Promise<void> {
  await boss.createQueue(REEL_QUEUE_NAME, { retryLimit: 0 });
}

export async function enqueueReelJob(reelJobId: string): Promise<void> {
  await boss.send(REEL_QUEUE_NAME, { reelJobId });
}

interface ReelSourceItem {
  position: number;
  sourceObjectKey: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  rotation: number;
  durationMs: number | null;
}

/**
 * Resolves the requested media ids into ordered render inputs.
 *
 * Ordering follows the caller's mediaIds array, not the database's row order —
 * the user picked a sequence in the UI and that is the reel's sequence. A
 * single query plus a Map keeps it to one round trip regardless of clip count.
 */
async function buildSourceItems(
  tripId: string,
  mediaIds: string[],
  template: ReelTemplateMeta,
): Promise<ReelSourceItem[]> {
  if (mediaIds.length < template.minClips) {
    throw new ReelLimitError(`${template.name} needs at least ${template.minClips} items`);
  }
  if (mediaIds.length > template.maxClips) {
    throw new ReelLimitError(`${template.name} allows at most ${template.maxClips} items`);
  }
  if (new Set(mediaIds).size !== mediaIds.length) {
    throw new ReelLimitError("The same item cannot appear twice in a reel");
  }

  const rows = await db
    .select()
    .from(tripMedia)
    .where(
      and(
        eq(tripMedia.tripId, tripId),
        eq(tripMedia.status, "uploaded"),
        inArray(tripMedia.id, mediaIds),
      ),
    );

  const byId = new Map(rows.map((row) => [row.id, row]));
  const missing = mediaIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    // Scoped to this trip above, so an id belonging to another trip reads as
    // missing rather than leaking that it exists.
    throw new NotFoundError("Some selected media could not be found in this trip");
  }

  return mediaIds.map((id, position) => {
    const row = byId.get(id)!;
    return {
      position,
      sourceObjectKey: row.objectKey,
      mimeType: row.mimeType,
      width: row.width,
      height: row.height,
      rotation: row.rotation,
      durationMs: row.durationMs,
    };
  });
}

async function attemptCreateReelJob(
  tripId: string,
  requesterId: string,
  templateId: ReelTemplateId,
  trackId: string | null,
  title: string,
  totalFrames: number,
  items: ReelSourceItem[],
): Promise<ReelJobRow> {
  return db.transaction(
    async (tx) => {
      // Same reasoning as createExportJob: the "one active job" read and the
      // insert must see one snapshot, or two concurrent requests both read
      // "none active" and both insert. SERIALIZABLE makes Postgres abort the
      // loser, which the caller retries.
      const [existingActive] = await tx
        .select({ id: reelJobs.id })
        .from(reelJobs)
        .where(
          and(
            eq(reelJobs.tripId, tripId),
            eq(reelJobs.requestedByUserId, requesterId),
            inArray(reelJobs.status, ["queued", "processing"]),
          ),
        )
        .limit(1);
      if (existingActive) {
        throw new ReelLimitError("You already have a reel rendering for this trip");
      }

      const [insertedJob] = await tx
        .insert(reelJobs)
        .values({ tripId, requestedByUserId: requesterId, templateId, trackId, title, totalFrames })
        .returning();
      if (!insertedJob) throw new Error("Failed to create reel job");

      await tx
        .insert(reelJobItems)
        .values(items.map((item) => ({ ...item, reelJobId: insertedJob.id })));

      return insertedJob;
    },
    { isolationLevel: "serializable" },
  );
}

export async function createReelJob(params: {
  tripId: string;
  requesterId: string;
  templateId: string;
  mediaIds: string[];
  trackId?: string | null;
  title?: string;
}): Promise<ReelJobRow> {
  const { trip } = await requireMembership(params.tripId, params.requesterId);

  if (!isReelTemplateId(params.templateId)) {
    throw new ReelLimitError("Unknown reel template");
  }
  const template = getReelTemplate(params.templateId);

  // Null means a silent reel; an unknown id is a client bug, not a silent
  // downgrade — the user asked for music and would get none without warning.
  const trackId = params.trackId ?? null;
  if (trackId !== null && !isReelTrackId(trackId)) {
    throw new ReelLimitError("Unknown reel track");
  }

  const items = await buildSourceItems(params.tripId, params.mediaIds, template);
  // Same call the composition makes, so stored progress matches the render.
  const { totalFrames } = computeReelTiming(template, items.length, trackId);
  const title = (params.title ?? trip.name).slice(0, 80);

  const MAX_ATTEMPTS = 3;
  let job: ReelJobRow | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      job = await attemptCreateReelJob(
        params.tripId,
        params.requesterId,
        params.templateId,
        trackId,
        title,
        totalFrames,
        items,
      );
      break;
    } catch (err) {
      if (isSerializationFailure(err) && attempt < MAX_ATTEMPTS) continue;
      if (isSerializationFailure(err)) {
        throw new ReelLimitError("This conflicts with another reel request — please try again.");
      }
      throw err;
    }
  }
  if (!job) throw new Error("unreachable");

  await enqueueReelJob(job.id);
  return job;
}

export function toReelJobSummary(job: ReelJobRow): ReelJobSummary {
  // Derived here rather than in each client so the web, and anything later,
  // agree on what "60%" means.
  const progressPercent =
    job.status === "ready"
      ? 100
      : job.totalFrames > 0
        ? Math.min(99, Math.floor((job.renderedFrames / job.totalFrames) * 100))
        : 0;

  return {
    id: job.id,
    tripId: job.tripId,
    templateId: job.templateId,
    trackId: job.trackId,
    title: job.title,
    status: job.status,
    totalFrames: job.totalFrames,
    renderedFrames: job.renderedFrames,
    progressPercent,
    durationMs: job.durationMs,
    outputSizeBytes: job.outputSizeBytes,
    errorCode: job.errorCode,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    expiresAt: job.expiresAt,
    completedAt: job.completedAt,
  };
}

export async function getReelJob(jobId: string, requesterId: string): Promise<ReelJobRow> {
  const [job] = await db.select().from(reelJobs).where(eq(reelJobs.id, jobId)).limit(1);
  if (!job || job.requestedByUserId !== requesterId) {
    throw new NotFoundError("Reel not found");
  }
  return job;
}

export async function listTripReelJobs(
  tripId: string,
  requesterId: string,
): Promise<ReelJobRow[]> {
  await requireMembership(tripId, requesterId);
  return db
    .select()
    .from(reelJobs)
    .where(and(eq(reelJobs.tripId, tripId), eq(reelJobs.requestedByUserId, requesterId)))
    .orderBy(sql`${reelJobs.createdAt} desc`)
    .limit(20);
}

export async function getReelDownloadUrl(
  jobId: string,
  requesterId: string,
): Promise<{ url: string; expiresAt: string }> {
  const job = await getReelJob(jobId, requesterId);

  // Re-check trip access: owning the job row is not enough if the requester
  // has since been removed from the trip.
  await requireMembership(job.tripId, requesterId);

  if (job.status !== "ready" || !job.outputObjectKey) {
    throw new ReelNotReadyError();
  }

  const url = await getSignedUrl(
    r2,
    new GetObjectCommand({
      Bucket: R2_BUCKET,
      Key: job.outputObjectKey,
      // Without this the MP4 opens in the tab and navigates the user off the
      // trip, because the download helper just clicks a link. Matches what
      // getMediaDownloadUrl already does.
      ResponseContentDisposition: `attachment; filename="reel-${job.templateId}.mp4"`,
    }),
    { expiresIn: REEL_DOWNLOAD_URL_EXPIRY_SECONDS },
  );

  return {
    url,
    expiresAt: new Date(Date.now() + REEL_DOWNLOAD_URL_EXPIRY_SECONDS * 1000).toISOString(),
  };
}

export async function getReelJobItems(reelJobId: string): Promise<ReelJobItemRow[]> {
  return db
    .select()
    .from(reelJobItems)
    .where(eq(reelJobItems.reelJobId, reelJobId))
    .orderBy(asc(reelJobItems.position));
}

/** Called by the worker as frames land, so the UI's progress bar means something. */
export async function updateReelProgress(
  reelJobId: string,
  renderedFrames: number,
): Promise<void> {
  await db
    .update(reelJobs)
    .set({ renderedFrames, updatedAt: new Date() })
    .where(eq(reelJobs.id, reelJobId));
}

/**
 * Atomic claim, identical in shape to processExportJob: only a "queued" row
 * can be taken and only one caller's UPDATE wins, so a worker and a direct
 * call cannot both render — and both upload — the same job.
 */
export async function claimReelJob(reelJobId: string): Promise<ReelJobRow | null> {
  const [claimed] = await db
    .update(reelJobs)
    .set({
      status: "processing",
      attempts: sql`${reelJobs.attempts} + 1`,
      renderedFrames: 0,
      updatedAt: new Date(),
    })
    .where(and(eq(reelJobs.id, reelJobId), eq(reelJobs.status, "queued")))
    .returning();

  return claimed ?? null;
}

export async function markReelReady(
  reelJobId: string,
  result: { outputObjectKey: string; outputSizeBytes: number; durationMs: number },
): Promise<void> {
  const completedAt = new Date();
  await db
    .update(reelJobs)
    .set({
      status: "ready",
      outputObjectKey: result.outputObjectKey,
      outputSizeBytes: result.outputSizeBytes,
      durationMs: result.durationMs,
      renderedFrames: sql`${reelJobs.totalFrames}`,
      completedAt,
      expiresAt: new Date(completedAt.getTime() + REEL_RETENTION_MS),
      updatedAt: completedAt,
    })
    .where(eq(reelJobs.id, reelJobId));
}

/**
 * Bounded retry on the row, mirroring the export worker: pg-boss runs with
 * retryLimit 0 so a redelivery can never bypass REEL_MAX_ATTEMPTS.
 */
export async function failOrRequeueReelJob(job: ReelJobRow, error: unknown): Promise<void> {
  logger.error("Reel render attempt failed", {
    reelJobId: job.id,
    attempts: job.attempts,
    error: error instanceof Error ? error.message : String(error),
  });

  if (job.attempts >= REEL_MAX_ATTEMPTS) {
    await db
      .update(reelJobs)
      .set({ status: "failed", errorCode: "REEL_RENDER_FAILED", updatedAt: new Date() })
      .where(eq(reelJobs.id, job.id));
    return;
  }

  await db
    .update(reelJobs)
    .set({ status: "queued", updatedAt: new Date() })
    .where(eq(reelJobs.id, job.id));
  await enqueueReelJob(job.id);
}

/**
 * Deletes the MP4 for reels past their retention window.
 *
 * A row is only marked expired once its object is actually gone. Marking it
 * expired regardless would drop it out of this query — the sweep only selects
 * "ready" — so a brief R2 outage would leave the file stored and billed with
 * nothing left to retry it. A missing object is not an error: NoSuchKey means
 * the delete already succeeded, which is the case this has to tolerate to
 * avoid retrying forever.
 */
export async function cleanupExpiredReels(): Promise<number> {
  const expired = await db
    .select()
    .from(reelJobs)
    .where(and(eq(reelJobs.status, "ready"), lt(reelJobs.expiresAt, new Date())));

  let deleted = 0;
  for (const job of expired) {
    if (job.outputObjectKey) {
      try {
        await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: job.outputObjectKey }));
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        if (name !== "NoSuchKey" && name !== "NotFound") {
          logger.error("Reel object delete failed; leaving row ready to retry", {
            reelJobId: job.id,
            objectKey: job.outputObjectKey,
            error: error instanceof Error ? error.message : String(error),
          });
          continue;
        }
      }
    }
    await db
      .update(reelJobs)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(reelJobs.id, job.id));
    deleted++;
  }

  return deleted;
}

/**
 * Returns jobs stuck mid-flight to the queue so a later reel is not blocked.
 *
 * createReelJob refuses a new job while one is "queued" or "processing", and
 * claimReelJob only claims "queued" — so a worker killed mid-render leaves a
 * "processing" row that nothing will ever pick up and no sweep touches, and
 * that user can never make another reel for that trip. A send that fails after
 * the row commits leaves the mirror image: "queued" with no message behind it.
 *
 * Re-enqueueing a stale "queued" job is safe even when a message does still
 * exist: the claim is a conditional UPDATE, so the second delivery finds no
 * queued row and no-ops rather than rendering twice.
 */
export async function recoverStalledReelJobs(stallAfterMs: number): Promise<{
  requeued: number;
  failed: number;
}> {
  const cutoff = new Date(Date.now() - stallAfterMs);
  // Matches a row that has sat in a mid-flight state without its updatedAt
  // being touched. Progress writes bump updatedAt about once a second, so a
  // render that is actually alive never matches.
  const isStalled = and(
    inArray(reelJobs.status, ["queued", "processing"]),
    lt(reelJobs.updatedAt, cutoff),
  );

  // Two statements rather than select-then-update-per-row. The condition and
  // the write have to be one atomic operation: with a separate read, a worker
  // can claim, finish or fail a job in the gap, and a write keyed on id would
  // drag a ready reel back to queued and render it twice. Postgres re-checks
  // the WHERE against the updated row, so concurrent sweeps cannot both win.
  const abandoned = await db
    .update(reelJobs)
    .set({ status: "failed", errorCode: "REEL_RENDER_ABANDONED", updatedAt: new Date() })
    // attempts is incremented by the claim, so a row that has burned its
    // budget is dead rather than worth another pass.
    .where(and(isStalled, gte(reelJobs.attempts, REEL_MAX_ATTEMPTS)))
    .returning({ id: reelJobs.id });

  const reset = await db
    .update(reelJobs)
    .set({ status: "queued", updatedAt: new Date() })
    .where(and(isStalled, lt(reelJobs.attempts, REEL_MAX_ATTEMPTS)))
    .returning({ id: reelJobs.id });

  // Enqueued after the commit, so a crash here leaves a queued row with no
  // message behind it — which is one of the two states this sweep exists to
  // repair, so the next pass picks it up.
  for (const job of reset) {
    await enqueueReelJob(job.id);
  }

  const result = { requeued: reset.length, failed: abandoned.length };
  if (result.requeued > 0 || result.failed > 0) {
    logger.warn("Recovered stalled reel jobs", result);
  }
  return result;
}

export function listReelTemplates() {
  return Object.values(REEL_TEMPLATES).map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
    minClips: template.minClips,
    maxClips: template.maxClips,
    width: template.width,
    height: template.height,
    fps: template.fps,
  }));
}

export function listReelTracks() {
  return Object.values(REEL_TRACKS).map((track) => ({
    id: track.id,
    name: track.name,
    bpm: track.bpm,
    durationSec: track.durationSec,
  }));
}
