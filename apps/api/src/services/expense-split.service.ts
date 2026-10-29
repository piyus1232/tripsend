import { alias } from "drizzle-orm/pg-core";
import { and, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "@/db/client";
import { expenseSplits, users } from "@/models";
import { InvalidExpenseError } from "@/utils/errors";
import type { ExpenseSplitShare } from "@/types";

const splitUser = alias(users, "split_user");

/**
 * Divides `amount` (integer minor units) equally among `participantUserIds`.
 * Remainder minor units go to the participants first in ascending userId
 * order — deterministic regardless of input-array order, independent of who
 * paid. Every share is a non-negative integer; shares always sum to `amount`.
 */
export function calculateEqualSplits(
  amount: number,
  participantUserIds: string[],
): Map<string, number> {
  if (participantUserIds.length === 0) {
    throw new InvalidExpenseError("Cannot split an expense with no participants");
  }

  const n = participantUserIds.length;
  const base = Math.floor(amount / n);
  const remainder = amount - base * n;
  const sorted = [...participantUserIds].sort();

  const shares = new Map<string, number>();
  sorted.forEach((userId, index) => {
    shares.set(userId, base + (index < remainder ? 1 : 0));
  });
  return shares;
}

export async function createSplitsForExpense(
  executor: DbExecutor,
  expenseId: string,
  amount: number,
  participantUserIds: string[],
): Promise<void> {
  const shares = calculateEqualSplits(amount, participantUserIds);

  await executor.insert(expenseSplits).values(
    participantUserIds.map((userId) => ({
      expenseId,
      userId,
      shareAmount: shares.get(userId) as number,
    })),
  );
}

/**
 * Recalculates shares for the expense's EXISTING participant snapshot — never
 * re-derives participants from current group membership. Used when an
 * expense's amount is edited; participants/membership changes never trigger
 * this on their own.
 */
export async function recalculateSplitsForExpense(
  executor: DbExecutor,
  expenseId: string,
  newAmount: number,
): Promise<void> {
  const existing = await executor
    .select({ userId: expenseSplits.userId })
    .from(expenseSplits)
    .where(eq(expenseSplits.expenseId, expenseId));

  if (existing.length === 0) {
    // Legacy expense with no split snapshot (predates this module) — nothing
    // to recalculate; do not fabricate a participant list for it now.
    return;
  }

  const participantUserIds = existing.map((row) => row.userId);
  const shares = calculateEqualSplits(newAmount, participantUserIds);

  // Every participant's share is one of exactly two values (base, or base+1
  // for the remainder recipients) — two bulk updates instead of one per
  // participant, bounded regardless of how many people are splitting.
  const byShareValue = new Map<number, string[]>();
  for (const userId of participantUserIds) {
    const share = shares.get(userId) as number;
    const bucket = byShareValue.get(share) ?? [];
    bucket.push(userId);
    byShareValue.set(share, bucket);
  }

  for (const [shareAmount, userIds] of byShareValue) {
    await executor
      .update(expenseSplits)
      .set({ shareAmount, updatedAt: new Date() })
      .where(and(eq(expenseSplits.expenseId, expenseId), inArray(expenseSplits.userId, userIds)));
  }
}

function withShareAmount(row: { userId: string; name: string | null; email: string; shareAmount: number }): ExpenseSplitShare {
  return row;
}

export async function getSplitsForExpense(
  executor: DbExecutor,
  expenseId: string,
): Promise<ExpenseSplitShare[]> {
  const map = await getSplitsForExpenseIds(executor, [expenseId]);
  return map.get(expenseId) ?? [];
}

/**
 * Batched fetch for a page of expenses — one query regardless of how many
 * expenses or participants, avoiding N+1 on listExpenses.
 */
export async function getSplitsForExpenseIds(
  executor: DbExecutor,
  expenseIds: string[],
): Promise<Map<string, ExpenseSplitShare[]>> {
  const result = new Map<string, ExpenseSplitShare[]>();
  if (expenseIds.length === 0) return result;

  const rows = await executor
    .select({
      expenseId: expenseSplits.expenseId,
      userId: splitUser.id,
      name: splitUser.name,
      email: splitUser.email,
      shareAmount: expenseSplits.shareAmount,
    })
    .from(expenseSplits)
    .innerJoin(splitUser, eq(splitUser.id, expenseSplits.userId))
    .where(inArray(expenseSplits.expenseId, expenseIds));

  for (const row of rows) {
    const list = result.get(row.expenseId) ?? [];
    list.push(withShareAmount(row));
    result.set(row.expenseId, list);
  }
  return result;
}
