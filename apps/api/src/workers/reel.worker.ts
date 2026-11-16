import { boss, startBoss } from "@/queue/boss";
import { renderReel } from "@/services/reel-render.service";
import {
  claimReelJob,
  cleanupExpiredReels,
  ensureReelQueue,
  failOrRequeueReelJob,
  getReelJobItems,
  markReelReady,
  recoverStalledReelJobs,
  updateReelProgress,
} from "@/services/reel.service";
import { REEL_MAX_CONCURRENT, REEL_QUEUE_NAME } from "@/types";
import { logger } from "@/utils/logger";

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1h

const RECOVERY_INTERVAL_MS = 5 * 60 * 1000; // 5m

/**
 * How long a job may sit in "queued" or "processing" without its row being
 * touched before it is assumed abandoned.
 *
 * Comfortably above the render timeout: progress writes bump updatedAt at most
 * once a second while a render is alive, so a live job never looks stalled.
 */
const REEL_STALL_TIMEOUT_MS = 10 * 60 * 1000; // 10m

/**
 * Progress is written at most this often. A 15s reel is ~450 frames and
 * onProgress fires per frame; without throttling that is 450 UPDATEs for a
 * bar the user reads once a second.
 */
const PROGRESS_WRITE_INTERVAL_MS = 1_000;

async function processReelJob(reelJobId: string): Promise<void> {
  const job = await claimReelJob(reelJobId);
  if (!job) return;

  try {
    const items = await getReelJobItems(job.id);
    if (items.length === 0) {
      throw new Error("Reel job has no items");
    }

    let lastWriteAt = 0;
    let inFlight: Promise<void> = Promise.resolve();

    const result = await renderReel({
      job,
      items,
      onProgress: (renderedFrames) => {
        const now = Date.now();
        if (now - lastWriteAt < PROGRESS_WRITE_INTERVAL_MS) return;
        lastWriteAt = now;
        // Chained rather than awaited: renderMedia's callback is synchronous
        // and must not be blocked on a database round trip. Errors here are
        // swallowed deliberately — losing a progress tick must never fail an
        // otherwise-good render.
        inFlight = inFlight
          .then(() => updateReelProgress(job.id, renderedFrames))
          .catch(() => undefined);
      },
    });

    await inFlight;
    await markReelReady(job.id, result);
  } catch (error) {
    await failOrRequeueReelJob(job, error);
  }
}

/**
 * Runs as its own pm2 process, NOT from server.ts.
 *
 * A render peaks around 1.4GB resident because of headless Chrome. Sharing a
 * process with the API would mean one reel can OOM the API, taking every SSE
 * connection down with it.
 *
 * The consequence: this process cannot reach the in-memory SSE registry in
 * realtime.service, so reel progress is polled by the client rather than
 * pushed.
 *
 * Operational note: the Remotion bundle is built once per process and cached
 * for its lifetime, so this worker keeps rendering the templates it booted
 * with. A change to @tripsend/reel-templates has no effect until the worker
 * is restarted, and the failure is silent — jobs still succeed, just with the
 * old composition. Any deploy touching that package must restart this app.
 */
export async function startReelWorker(): Promise<void> {
  await startBoss();
  // retryLimit 0: attempts are counted on the reel_jobs row, so a pg-boss
  // redelivery cannot bypass REEL_MAX_ATTEMPTS.
  await ensureReelQueue();

  await boss.work<{ reelJobId: string }>(
    REEL_QUEUE_NAME,
    { localConcurrency: REEL_MAX_CONCURRENT },
    async (jobs) => {
      for (const job of jobs) {
        await processReelJob(job.data.reelJobId);
      }
    },
  );

  const cleanup = () => {
    cleanupExpiredReels()
      .then((count) => {
        if (count > 0) logger.info("Expired reels cleaned up", { count });
      })
      .catch((error) => {
        logger.error("Reel cleanup failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
  };
  setInterval(cleanup, CLEANUP_INTERVAL_MS);

  const recover = () => {
    recoverStalledReelJobs(REEL_STALL_TIMEOUT_MS).catch((error) => {
      logger.error("Reel recovery failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    });
  };
  // Run once at boot as well as on the timer. The case this exists for is a
  // worker that died mid-render, and the row it abandoned blocks that user
  // until something requeues it — waiting a full interval after the restart
  // means the first thing a recovered worker does is nothing.
  recover();
  setInterval(recover, RECOVERY_INTERVAL_MS);

  logger.info("Reel worker started", {
    queue: REEL_QUEUE_NAME,
    localConcurrency: REEL_MAX_CONCURRENT,
  });
}

export { processReelJob };
