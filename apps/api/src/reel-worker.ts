/**
 * Standalone entrypoint for the reel render worker.
 *
 * Deliberately separate from server.ts: a render peaks around 1.4GB resident
 * because of headless Chrome, and must not be able to OOM the API process.
 * Run it as its own pm2 app, ideally on its own instance.
 *
 *   bun src/reel-worker.ts
 */
import { stopBoss } from "@/queue/boss";
// import { startReelWorker } from "@/workers/reel.worker";
import { logger } from "@/utils/logger";

async function main(): Promise<void> {
  // Remotion reels are paused while the image-collage feature is developed.
  // await startReelWorker();
  logger.info("Reel worker disabled: Remotion reels are paused");
}

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("Reel worker shutting down", { signal });
  try {
    // Lets an in-flight render finish its current job rather than leaving the
    // row stuck in "processing" until the stale sweep notices.
    await stopBoss();
  } catch (error) {
    logger.error("Error stopping pg-boss", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled rejection in reel worker", {
    reason: reason instanceof Error ? reason.message : String(reason),
  });
});

main().catch((error) => {
  logger.error("Reel worker failed to start", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
