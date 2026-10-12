import { db } from "@/db/client";
import { users } from "@/models";
import { logger } from "@/utils/logger";

async function seed() {
  const [seedUser] = await db
    .insert(users)
    .values({
      id: "00000000-0000-0000-0000-000000000001",
      email: "dev@tripsend.local",
      name: "Dev User",
      avatarUrl: null,
      googleId: "seed-dev-google-id",
    })
    .onConflictDoNothing()
    .returning();

  logger.info("Seed complete", { seedUser });
}

seed()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error("Seed failed", { message: error instanceof Error ? error.message : String(error) });
    process.exit(1);
  });
