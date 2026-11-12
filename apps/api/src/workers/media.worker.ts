import { env } from "@/config/env";
import { boss, startBoss } from "@/queue/boss";
import { processMediaDerivatives, sweepUnprocessedMedia } from "@/services/media-derive.service";
import { MEDIA_PROCESS_QUEUE_NAME } from "@/types";
import { logger } from "@/utils/logger";

const SWEEP_INTERVAL_MS = 15 * 60 * 1000;

export async function startMediaWorker(): Promise<void> {
  await startBoss();
  // retryLimit 0: retries are tracked on the trip_media row itself via
  // processingAttempts, the same way the export job does it — so a redelivery
  // can never bypass the bounded-attempt guard.
  await boss.createQueue(MEDIA_PROCESS_QUEUE_NAME, { retryLimit: 0 });

  await boss.work<{ mediaId: string }>(
    MEDIA_PROCESS_QUEUE_NAME,
    { localConcurrency: env.MEDIA_WORKER_CONCURRENCY },
    async (jobs) => {
      for (const job of jobs) {
        await processMediaDerivatives(job.data.mediaId);
      }
    },
  );

  const sweep = () => {
    sweepUnprocessedMedia()
      .then((count) => {
        if (count > 0) logger.info("Re-queued unprocessed media", { count });
      })
      .catch((error) => {
        logger.error("Media sweep failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
  };

  // On boot in production only: it recovers a backlog left by a crash or a
  // deploy without waiting a full interval. In development `bun --watch`
  // restarts on every file save, which would re-queue a batch each time.
  if (env.NODE_ENV === "production") sweep();
  setInterval(sweep, SWEEP_INTERVAL_MS);
}
