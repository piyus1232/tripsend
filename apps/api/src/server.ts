import { app } from "@/app";
import { env } from "@/config/env";
import { logger } from "@/utils/logger";
import { startExportWorker } from "@/workers/export.worker";
import { db } from "./db/client";
import { users } from "./models";

app.listen(env.PORT, () => {
  logger.info(`API listening on port ${env.PORT}`, { env: env.NODE_ENV });
});

startExportWorker().catch((error) => {
  logger.error("Failed to start export worker", {
    error: error instanceof Error ? error.message : String(error),
  });
});

async function connectToDatabase() {
  const status= await db.select().from(users).limit(1);
  if(status) {
    logger.info("Database connected");
  } else {
    logger.error("Failed to connect to the database.");
  }



}
connectToDatabase().catch((error) => {
  logger.error("Error connecting to the database:", error);
  process.exit(1);
});