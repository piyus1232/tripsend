import { like } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/models";
import { logger } from "@/utils/logger";

const TEST_EMAIL_PATTERN = "%@example.com";

async function cleanTestData() {
  const testUsers = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(like(users.email, TEST_EMAIL_PATTERN));

  if (testUsers.length === 0) {
    logger.info("No test users found, nothing to clean");
    return;
  }

  logger.info(`Deleting ${testUsers.length} test user(s)`, {
    emails: testUsers.map((u) => u.email),
  });

  await db.delete(users).where(like(users.email, TEST_EMAIL_PATTERN));

  logger.info("Test data cleaned (trips/memberships/invites cascade-deleted with their owning user)");
}

cleanTestData()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error("Cleanup failed", { message: error instanceof Error ? error.message : String(error) });
    process.exit(1);
  });
