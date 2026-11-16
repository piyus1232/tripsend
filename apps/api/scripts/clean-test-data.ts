import { inArray, isNull, like, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseSettlements, expenses, reelJobs, users } from "@/models";
import { MEDIA_PROCESS_QUEUE_NAME, REEL_QUEUE_NAME } from "@/types";
import { logger } from "@/utils/logger";

const TEST_EMAIL_PATTERN = "%@example.com";

/**
 * Removes rows a deleted test user leaves behind, plus the queue entries that
 * point at them.
 *
 * Runs even when there are no test users left: orphans outlive the users that
 * created them, so "nothing to clean" is exactly when the sweep is needed.
 */
async function cleanOrphans() {
  // Deleting media rows leaves their queued processing jobs behind. Left alone
  // these accumulate in pgboss.job and, because the worker runs at concurrency
  // 1, a real upload ends up queued behind hundreds of dead jobs that each cost
  // an R2 round-trip to discover the object is gone. Scoped to jobs with no
  // live pending/failed media row — never a blanket queue purge.
  const purgedMediaJobs = await db.execute(sql`
    delete from pgboss.job j
    where j.name = ${MEDIA_PROCESS_QUEUE_NAME}
      and not exists (
        select 1 from trip_media m
        where m.id = (j.data->>'mediaId')::uuid
          and m.processing_status in ('pending', 'failed')
      )
  `);

  // reel_jobs.requestedByUserId is ON DELETE SET NULL, so deleting a test user
  // orphans its reel jobs rather than removing them. A reel job with no
  // requester can never be fetched or downloaded by anyone — getReelJob
  // compares requestedByUserId to the caller — so it is dead weight, and at
  // concurrency 1 a real reel queues behind each dead render's Chrome launch.
  const orphanedReels = await db
    .delete(reelJobs)
    .where(isNull(reelJobs.requestedByUserId))
    .returning({ id: reelJobs.id });

  const purgedReelJobs = await db.execute(sql`
    delete from pgboss.job j
    where j.name = ${REEL_QUEUE_NAME}
      and not exists (
        select 1 from reel_jobs r
        where r.id = (j.data->>'reelJobId')::uuid
          and r.status in ('queued', 'processing')
      )
  `);

  return {
    orphanedMediaJobsPurged: purgedMediaJobs.count ?? 0,
    orphanedReelsDeleted: orphanedReels.length,
    orphanedReelJobsPurged: purgedReelJobs.count ?? 0,
  };
}

async function cleanTestData() {
  const testUsers = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(like(users.email, TEST_EMAIL_PATTERN));

  if (testUsers.length > 0) {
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
      .where(
        or(
          inArray(expenses.paidByUserId, testUserIds),
          inArray(expenses.createdByUserId, testUserIds),
        ),
      );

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
  }

  const orphans = await cleanOrphans();

  logger.info(
    "Test data cleaned (expenses/settlements removed explicitly; trips/memberships/invites cascade-deleted with their owning user)",
    { testUsersDeleted: testUsers.length, ...orphans },
  );
}

cleanTestData()
  .then(() => process.exit(0))
  .catch((error) => {
    logger.error("Cleanup failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  });
