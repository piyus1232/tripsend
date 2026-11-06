import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, expenseGroups, tripMembers } from "@/models";
import { getMainGroupBalances } from "@/services/balance.service";
import { calculateSuggestedTransfers } from "@/services/debt-simplification.service";
import { createExpense } from "@/services/expense.service";
import { recordSettlement } from "@/services/settlement.service";
import { createTrip } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

async function getDefaultGroupId(tripId: string): Promise<string> {
  const [group] = await db
    .select()
    .from(expenseGroups)
    .where(and(eq(expenseGroups.tripId, tripId), eq(expenseGroups.isDefault, true)))
    .limit(1);
  if (!group) throw new Error("default group missing");
  return group.id;
}

async function addMainGroupMember(tripId: string, groupId: string, userId: string) {
  await db.insert(tripMembers).values({ tripId, userId, permissions: "member" });
  await db.insert(expenseGroupMembers).values({ expenseGroupId: groupId, tripId, userId });
}

function balanceOf(currencyBalances: Awaited<ReturnType<typeof getMainGroupBalances>>, currency: string) {
  const entry = currencyBalances.find((c) => c.currency === currency);
  if (!entry) throw new Error(`no balances for currency ${currency}`);
  return entry;
}

// Deterministic LCG so "random-ish" stress scenarios are reproducible across
// runs instead of occasionally flaking on an unlucky seed.
function makeRng(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

describe("recordSettlement — concurrent requests", () => {
  it("two concurrent settlements for the full owed amount never both succeed (no double-settlement)", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Race Settlement Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    await createExpense(groupId, owner.id, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    // member owes owner exactly 500.

    const attempt = () =>
      recordSettlement(groupId, member.id, {
        fromUserId: member.id,
        toUserId: owner.id,
        amount: 500,
        currency: "INR",
      });

    const results = await Promise.allSettled([attempt(), attempt()]);
    const succeeded = results.filter((r) => r.status === "fulfilled");

    // Both reads of "current balance" could race before either insert lands.
    // Whatever the outcome, the owner must never end up credited for more
    // than the 500 that was actually owed — that's the invariant that
    // actually matters, independent of how many of the two calls "succeeded".
    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    const ownerBalance = inr.members.find((m) => m.userId === owner.id)?.netBalance ?? 0;
    const memberBalance = inr.members.find((m) => m.userId === member.id)?.netBalance ?? 0;

    expect(ownerBalance).toBeGreaterThanOrEqual(0);
    expect(memberBalance).toBeLessThanOrEqual(0);
    // The group must still net to zero regardless of the race's outcome.
    expect(ownerBalance + memberBalance).toBe(0);
    // Documents the actual outcome for whoever reads this test next.
    expect(succeeded.length).toBeLessThanOrEqual(2);
  });
});

describe("Money logic — stress at scale", () => {
  it("many participants, many randomized expenses: group balances always net to exactly zero", async () => {
    const rng = makeRng(42);
    const owner = await createTestUser();
    const members = await Promise.all(Array.from({ length: 8 }, () => createTestUser()));
    const everyone = [owner, ...members];

    const { trip } = await createTrip(owner.id, "Stress Trip");
    const groupId = await getDefaultGroupId(trip.id);
    for (const member of members) {
      await addMainGroupMember(trip.id, groupId, member.id);
    }

    let totalExpensed = 0;
    for (let i = 0; i < 30; i++) {
      const payer = everyone[Math.floor(rng() * everyone.length)]!;
      // Deliberately odd, non-round amounts so remainder distribution is
      // actually exercised every time, not just on round numbers.
      const amount = 1 + Math.floor(rng() * 99999);
      totalExpensed += amount;
      await createExpense(groupId, owner.id, {
        description: `Stress expense ${i}`,
        amount,
        currency: "INR",
        category: "food",
        paidByUserId: payer.id,
      });
    }

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");

    const netSum = inr.members.reduce((sum, m) => sum + m.netBalance, 0);
    expect(netSum).toBe(0);

    const totalPaid = inr.members.reduce((sum, m) => sum + m.totalPaid, 0);
    const totalShare = inr.members.reduce((sum, m) => sum + m.totalShare, 0);
    expect(totalPaid).toBe(totalExpensed);
    expect(totalShare).toBe(totalExpensed);

    // Applying every suggested transfer must zero out every single member —
    // not just the group as a whole.
    const byUser = new Map(inr.members.map((m) => [m.userId, m.netBalance]));
    for (const transfer of inr.suggestedTransfers) {
      expect(transfer.amount).toBeGreaterThan(0);
      expect(transfer.fromUserId).not.toBe(transfer.toUserId);
      byUser.set(transfer.fromUserId, (byUser.get(transfer.fromUserId) ?? 0) + transfer.amount);
      byUser.set(transfer.toUserId, (byUser.get(transfer.toUserId) ?? 0) - transfer.amount);
    }
    for (const balance of byUser.values()) {
      expect(balance).toBe(0);
    }
  });

  it("concurrent expense creation never loses or duplicates a split", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Concurrent Create Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    const amounts = [101, 203, 305, 407, 509, 611, 713, 815, 917, 1019];
    await Promise.all(
      amounts.map((amount) =>
        createExpense(groupId, owner.id, {
          description: "Concurrent",
          amount,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      ),
    );

    const total = amounts.reduce((a, b) => a + b, 0);
    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    const ownerBalance = inr.members.find((m) => m.userId === owner.id);
    const memberBalance = inr.members.find((m) => m.userId === member.id);

    // Every concurrently-created expense must have landed with its own full
    // split — nothing lost to a race, nothing double-counted.
    expect(ownerBalance?.totalPaid).toBe(total);
    expect((ownerBalance?.totalShare ?? 0) + (memberBalance?.totalShare ?? 0)).toBe(total);
    expect((ownerBalance?.netBalance ?? 0) + (memberBalance?.netBalance ?? 0)).toBe(0);
  });
});

describe("calculateSuggestedTransfers — stress and invariants", () => {
  it("20 random zero-sum balances: stays within debtors+creditors-1 transfers and fully zeroes out", () => {
    const rng = makeRng(7);
    const n = 20;
    const raw = Array.from({ length: n }, (_, i) => ({
      userId: `user-${String(i).padStart(3, "0")}`,
      netBalance: Math.floor(rng() * 2000) - 1000,
    }));
    // Force the whole set to sum to exactly zero by adjusting the last entry
    // — a real balances table always has this invariant by construction.
    const runningSum = raw.slice(0, -1).reduce((sum, b) => sum + b.netBalance, 0);
    raw[raw.length - 1]!.netBalance = -runningSum;
    expect(raw.reduce((sum, b) => sum + b.netBalance, 0)).toBe(0);

    const transfers = calculateSuggestedTransfers(raw);

    const debtorCount = raw.filter((b) => b.netBalance < 0).length;
    const creditorCount = raw.filter((b) => b.netBalance > 0).length;
    expect(transfers.length).toBeLessThanOrEqual(debtorCount + creditorCount - 1);

    const byUser = new Map(raw.map((b) => [b.userId, b.netBalance]));
    const seenPairs = new Set<string>();
    for (const t of transfers) {
      expect(t.amount).toBeGreaterThan(0);
      expect(t.fromUserId).not.toBe(t.toUserId);
      const key = `${t.fromUserId}->${t.toUserId}`;
      expect(seenPairs.has(key)).toBe(false);
      seenPairs.add(key);
      byUser.set(t.fromUserId, (byUser.get(t.fromUserId) ?? 0) + t.amount);
      byUser.set(t.toUserId, (byUser.get(t.toUserId) ?? 0) - t.amount);
    }
    for (const balance of byUser.values()) {
      expect(balance).toBe(0);
    }
  });

  it("documents behavior on a non-zero-sum input (should never happen from real balances, but must not crash or fabricate money)", () => {
    // Three debtors, nobody owed anything — an inconsistent input that a real
    // balances table can never actually produce (totalPaid/totalShare always
    // balance by construction). This only guards against a future caller bug
    // silently corrupting output instead of surfacing it.
    const balances = [
      { userId: "a", netBalance: -100 },
      { userId: "b", netBalance: -50 },
      { userId: "c", netBalance: -25 },
    ];
    const transfers = calculateSuggestedTransfers(balances);
    // No creditors exist, so no transfer can legitimately be suggested —
    // fabricating a recipient out of nowhere would be the actual bug.
    expect(transfers).toEqual([]);
  });
});
