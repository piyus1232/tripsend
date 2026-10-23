import { boss, startBoss } from "@/queue/boss";
import { cleanupExpiredExports, cleanupOrphanedMultipartUploads, processExportJob } from "@/services/export.service";
import { EXPORT_MAX_CONCURRENT, EXPORT_QUEUE_NAME } from "@/types";
import { logger } from "@/utils/logger";

const CLEANUP_INTERVAL_MS = 15 * 60 * 1000; // 15m

export async function startExportWorker(): Promise<void> {
  await startBoss();
  await boss.createQueue(EXPORT_QUEUE_NAME, { retryLimit: 0 });

  await boss.work<{ exportJobId: string }>(
    EXPORT_QUEUE_NAME,
    { localConcurrency: EXPORT_MAX_CONCURRENT },
    async (jobs) => {
      for (const job of jobs) {
        await processExportJob(job.data.exportJobId);
      }
    },
  );

  setInterval(() => {
    cleanupExpiredExports().catch((err) => {
      logger.error("cleanupExpiredExports failed", { error: err instanceof Error ? err.message : String(err) });
    });
    cleanupOrphanedMultipartUploads().catch((err) => {
      logger.error("cleanupOrphanedMultipartUploads failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, CLEANUP_INTERVAL_MS);

  logger.info("Export worker started", { queue: EXPORT_QUEUE_NAME, localConcurrency: EXPORT_MAX_CONCURRENT });
}
