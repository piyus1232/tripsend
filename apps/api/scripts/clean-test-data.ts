import { inArray, like, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseSettlements, expenses, users } from "@/models";
import { MEDIA_PROCESS_QUEUE_NAME } from "@/types";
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

  // expense_settlements.fromUserId/toUserId/recordedByUserId are also ON
  // DELETE RESTRICT, same reasoning — and this table isn't reachable via
  // expenses' own cascade (it's scoped by expenseGroupId, not expenseId), so
  // it needs its own explicit, scoped delete too.
  await db
    .delete(expenseSettlements)
    .where(
      or(
        inArray(expenseSettlements.fromUserId, testUserIds),
        inArray(expenseSettlements.toUserId, testUserIds),
        inArray(expenseSettlements.recordedByUserId, testUserIds),
      ),
    );

  await db.delete(users).where(like(users.email, TEST_EMAIL_PATTERN));

  // Deleting the rows leaves their queued media-processing jobs behind.
  // Left alone these accumulate in pgboss.job and, because the worker runs
  // at concurrency 1, a real upload ends up queued behind hundreds of dead
  // jobs that each cost an R2 round-trip to discover the object is gone.
  // Scoped to jobs with no live pending/failed media row — never a blanket
  // queue purge, which would drop genuine work.
  const purged = await db.execute(sql`
    delete from pgboss.job j
    where j.name = ${MEDIA_PROCESS_QUEUE_NAME}
      and not exists (
        select 1 from trip_media m
        where m.id = (j.data->>'mediaId')::uuid
          and m.processing_status in ('pending', 'failed')
      )
  `);

  logger.info("Test data cleaned (expenses/settlements removed explicitly; trips/memberships/invites cascade-deleted with their owning user)", {
    orphanedMediaJobsPurged: purged.count ?? 0,
  });
}

cleanTestData()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error("Cleanup failed", { message: error instanceof Error ? error.message : String(error) });
    process.exit(1);
  });
