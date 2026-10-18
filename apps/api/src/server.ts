import { app } from "@/app";
import { env } from "@/config/env";
import { logger } from "@/utils/logger";
import { db } from "./db/client";
import { users } from "./models";

app.listen(env.PORT, () => {
  logger.info(`API listening on port ${env.PORT}`, { env: env.NODE_ENV });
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