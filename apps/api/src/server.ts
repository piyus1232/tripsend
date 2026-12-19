import { app } from "@/app";
import { env } from "@/config/env";
import { boss } from "@/queue/boss";
import { logger } from "@/utils/logger";
import { startExportWorker } from "@/workers/export.worker";
// import { ensureReelQueue } from "@/services/reel.service";
import { startMediaWorker } from "@/workers/media.worker";
import { db } from "./db/client";
import { users } from "./models";

function describe(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", { error: describe(reason) });
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", { error: describe(error) });
  process.exit(1);
});

async function main() {
  // Verify the database before accepting traffic. A throw here is fatal:
  // a container that can't reach Postgres should crash-loop visibly rather
  // than serve 500s.
  await db.select().from(users).limit(1);
  logger.info("Database connected");

  // Fatal on purpose. This used to be logged and swallowed, which meant a
  // pg-boss schema/permission failure left the API looking perfectly healthy
  // with no export worker at all — exports would queue forever in silence.
  await startExportWorker();
  logger.info("Export worker started");

  await startMediaWorker();
  logger.info("Media worker started");

  // The reel worker runs as a separate process (headless Chrome needs ~1.4GB
  // and must not be able to OOM the API), but the API is what enqueues, so
  // this process has to guarantee the queue exists.
  // Remotion reels are paused while the image-collage feature is developed.
  // await ensureReelQueue();
  // logger.info("Reel queue ready");

  app.listen(env.PORT, () => {
    logger.info(`API listening on port ${env.PORT}`, { env: env.NODE_ENV });
  });
}

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal}, shutting down`);

  // Stop accepting requests first, then let pg-boss release its in-flight
  // jobs. Without this an export killed mid-run leaves its row stuck in
  // "processing", and createExportJob then refuses that user any new export
  // for the trip — permanently.
  try {
    await app.stop();
  } catch (error) {
    logger.error("Error stopping server", { error: describe(error) });
  }

  try {
    await boss.stop({ graceful: true, close: true });
  } catch (error) {
    logger.error("Error stopping job queue", { error: describe(error) });
  }

  logger.info("Shutdown complete");
  process.exit(0);
}

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    void shutdown(signal);
  });
}

main().catch((error) => {
  logger.error("Fatal error during startup", { error: describe(error) });
  process.exit(1);
});
