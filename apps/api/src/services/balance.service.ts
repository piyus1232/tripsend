import { and, eq, inArray, isNull, sum } from "drizzle-orm";
import { db, type DbExecutor } from "@/db/client";
import { expenseSettlements, expenseSplits, expenses, users } from "@/models";
import { assertCanAccessGroup } from "@/services/expense-group.service";
import { listCurrentGroupMemberIds } from "@/services/expense-group.service";
import { calculateSuggestedTransfers, type SuggestedTransfer } from "@/services/debt-simplification.service";
import { logger } from "@/utils/logger";

export interface MemberBalance {
  userId: string;
  name: string | null;
  email: string;
  totalPaid: number;
  totalShare: number;
  // Settlement-adjusted — this is the number that actually matters to a
  // user (what they currently owe/are owed, after recorded repayments), and
  // it's what suggestedTransfers is derived from.
  netBalance: number;
  // false for someone who paid/owed money while a member but has since left
  // the trip — their historical numbers still count toward the group's
  // balances (the money was really spent), per Module 5's spec section 4.
  isCurrentMember: boolean;
}

export interface CurrencyBalances {
  currency: string;
  members: MemberBalance[];
  suggestedTransfers: SuggestedTransfer[];
}

function ascendingUserId(a: { userId: string }, b: { userId: string }): number {
  return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
}

export async function getMainGroupBalances(
  groupId: string,
  requesterId: string,
  // Defaults to the pool, but recordSettlement passes its transaction here so
  // the balance read and the settlement insert see a single consistent
  // snapshot under SERIALIZABLE isolation — see settlement.service.ts.
  executor: DbExecutor = db,
): Promise<CurrencyBalances[]> {
  await assertCanAccessGroup(groupId, requesterId, executor);

  const activeScope = and(eq(expenses.expenseGroupId, groupId), isNull(expenses.deletedAt));

  // Two bounded aggregate queries, independent of how many expenses or
  // participants exist — not one query per member.
  const paidRows = await executor
    .select({ userId: expenses.paidByUserId, currency: expenses.currency, total: sum(expenses.amount) })
    .from(expenses)
    .where(activeScope)
    .groupBy(expenses.paidByUserId, expenses.currency);

  const shareRows = await executor
    .select({ userId: expenseSplits.userId, currency: expenses.currency, total: sum(expenseSplits.shareAmount) })
    .from(expenseSplits)
    .innerJoin(expenses, eq(expenses.id, expenseSplits.expenseId))
    .where(activeScope)
    .groupBy(expenseSplits.userId, expenses.currency);

  if (paidRows.length === 0 && shareRows.length === 0) {
    return [];
  }

  // Settlements only ever exist for a currency that already has expense
  // activity (recordSettlement validates against live expense-derived
  // balances), so these never introduce a currency the two queries above
  // didn't already surface — just two more bounded aggregates.
  const settlementsSentRows = await executor
    .select({ userId: expenseSettlements.fromUserId, currency: expenseSettlements.currency, total: sum(expenseSettlements.amount) })
    .from(expenseSettlements)
    .where(eq(expenseSettlements.expenseGroupId, groupId))
    .groupBy(expenseSettlements.fromUserId, expenseSettlements.currency);

  const settlementsReceivedRows = await executor
    .select({ userId: expenseSettlements.toUserId, currency: expenseSettlements.currency, total: sum(expenseSettlements.amount) })
    .from(expenseSettlements)
    .where(eq(expenseSettlements.expenseGroupId, groupId))
    .groupBy(expenseSettlements.toUserId, expenseSettlements.currency);

  const currentMemberIds = new Set(await listCurrentGroupMemberIds(executor, groupId));

  const byCurrency = new Map<
    string,
    Map<string, { totalPaid: number; totalShare: number; settlementsSent: number; settlementsReceived: number }>
  >();
  function entryFor(currency: string, userId: string) {
    const currencyMap = byCurrency.get(currency) ?? new Map();
    byCurrency.set(currency, currencyMap);
    const existing =
      currencyMap.get(userId) ?? { totalPaid: 0, totalShare: 0, settlementsSent: 0, settlementsReceived: 0 };
    currencyMap.set(userId, existing);
    return existing;
  }
  for (const row of paidRows) {
    entryFor(row.currency, row.userId).totalPaid += Number(row.total ?? 0);
  }
  for (const row of shareRows) {
    entryFor(row.currency, row.userId).totalShare += Number(row.total ?? 0);
  }
  for (const row of settlementsSentRows) {
    entryFor(row.currency, row.userId).settlementsSent += Number(row.total ?? 0);
  }
  for (const row of settlementsReceivedRows) {
    entryFor(row.currency, row.userId).settlementsReceived += Number(row.total ?? 0);
  }

  const allUserIds = new Set<string>();
  for (const currencyMap of byCurrency.values()) {
    for (const userId of currencyMap.keys()) allUserIds.add(userId);
  }
  const userRows = await executor
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(inArray(users.id, [...allUserIds]));
  const userById = new Map(userRows.map((row) => [row.id, row]));

  const result: CurrencyBalances[] = [];
  for (const [currency, currencyMap] of byCurrency) {
    const members: MemberBalance[] = [];
    let sumCheck = 0;
    for (const [userId, totals] of currencyMap) {
      const netBalance =
        totals.totalPaid - totals.totalShare + totals.settlementsSent - totals.settlementsReceived;
      sumCheck += netBalance;
      const user = userById.get(userId);
      members.push({
        userId,
        name: user?.name ?? null,
        email: user?.email ?? "",
        totalPaid: totals.totalPaid,
        totalShare: totals.totalShare,
        netBalance,
        isCurrentMember: currentMemberIds.has(userId),
      });
    }

    // Guaranteed to hold by construction: every expense's shares sum exactly
    // to its amount (Module 4), and every settlement's amount appears once
    // as someone's settlementsSent and once as someone's settlementsReceived
    // (equal and opposite) — so this still sums to zero after the settlement
    // adjustment above. Detect and surface rather than return silently-wrong
    // numbers if it's ever violated by a data problem.
    if (sumCheck !== 0) {
      logger.error("Expense balances do not sum to zero for a currency", { groupId, currency, sumCheck });
      throw new Error("Balance calculation produced an inconsistent result");
    }

    members.sort(ascendingUserId);
    const suggestedTransfers = calculateSuggestedTransfers(
      members.map((member) => ({ userId: member.userId, netBalance: member.netBalance })),
    );
    result.push({ currency, members, suggestedTransfers });
  }

  result.sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0));
  return result;
}
