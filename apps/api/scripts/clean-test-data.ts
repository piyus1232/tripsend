import { inArray, like, or } from "drizzle-orm";
import { db } from "@/db/client";
import { expenses, users } from "@/models";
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

  const testUserIds = testUsers.map((u) => u.id);

  // expenses.paidByUserId/createdByUserId are ON DELETE RESTRICT, deliberately —
  // a user's expense history must not be silently erased by a cascade. Test
  // cleanup has to explicitly remove expense rows tied to test users first,
  // scoped to exactly those user IDs — never an unscoped delete.
  await db
    .delete(expenses)
    .where(or(inArray(expenses.paidByUserId, testUserIds), inArray(expenses.createdByUserId, testUserIds)));

  await db.delete(users).where(like(users.email, TEST_EMAIL_PATTERN));

  logger.info("Test data cleaned (expenses removed explicitly; trips/memberships/invites cascade-deleted with their owning user)");
}

cleanTestData()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error("Cleanup failed", { message: error instanceof Error ? error.message : String(error) });
    process.exit(1);
  });
