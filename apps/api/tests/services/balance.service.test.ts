import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, expenseGroups, tripMembers } from "@/models";
import { getMainGroupBalances } from "@/services/balance.service";
import { createExpense, deleteExpense, updateExpense } from "@/services/expense.service";
import { removeMember } from "@/services/trip.service";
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

describe("getMainGroupBalances", () => {
  it("returns no currency groups for a Main group with no expenses", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Empty Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const balances = await getMainGroupBalances(groupId, owner.id);
    expect(balances).toEqual([]);
  });

  it("one expense paid by one member, shared equally — everyone sums to zero", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Simple Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    await createExpense(groupId, owner.id, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    expect(inr.members).toHaveLength(2);

    const ownerBalance = inr.members.find((m) => m.userId === owner.id);
    const memberBalance = inr.members.find((m) => m.userId === member.id);
    expect(ownerBalance?.totalPaid).toBe(1000);
    expect(ownerBalance?.totalShare).toBe(500);
    expect(ownerBalance?.netBalance).toBe(500);
    expect(memberBalance?.totalPaid).toBe(0);
    expect(memberBalance?.totalShare).toBe(500);
    expect(memberBalance?.netBalance).toBe(-500);

    expect(inr.suggestedTransfers).toEqual([{ fromUserId: member.id, toUserId: owner.id, amount: 500 }]);
  });

  it("multiple expenses with different payers — netBalance = totalPaid - totalShare for each member", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Multi Expense Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    await createExpense(groupId, owner.id, {
      description: "Lunch",
      amount: 600,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    await createExpense(groupId, owner.id, {
      description: "Cab",
      amount: 400,
      currency: "INR",
      category: "transport",
      paidByUserId: member.id,
    });

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    const ownerBalance = inr.members.find((m) => m.userId === owner.id);
    const memberBalance = inr.members.find((m) => m.userId === member.id);

    // owner paid 600, owes half of 1000 = 500 -> net +100
    expect(ownerBalance?.totalPaid).toBe(600);
    expect(ownerBalance?.totalShare).toBe(500);
    expect(ownerBalance?.netBalance).toBe(100);
    // member paid 400, owes 500 -> net -100
    expect(memberBalance?.totalPaid).toBe(400);
    expect(memberBalance?.totalShare).toBe(500);
    expect(memberBalance?.netBalance).toBe(-100);

    expect(inr.suggestedTransfers).toEqual([{ fromUserId: member.id, toUserId: owner.id, amount: 100 }]);
  });

  it("a member who paid exactly their share has a zero net balance", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Exact Share Trip");
    const groupId = await getDefaultGroupId(trip.id);

    await createExpense(groupId, owner.id, {
      description: "Solo snack",
      amount: 300,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    expect(inr.members).toHaveLength(1);
    expect(inr.members[0]?.netBalance).toBe(0);
    expect(inr.suggestedTransfers).toEqual([]);
  });

  it("excludes soft-deleted expenses from balances", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Soft Delete Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    const keep = await createExpense(groupId, owner.id, {
      description: "Keep",
      amount: 200,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    const remove = await createExpense(groupId, owner.id, {
      description: "Remove",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    await deleteExpense(remove.id, owner.id);

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    const ownerBalance = inr.members.find((m) => m.userId === owner.id);
    // Only the 200 expense should count — deleted 1000 expense excluded entirely.
    expect(ownerBalance?.totalPaid).toBe(200);
    expect(ownerBalance?.totalShare).toBe(100);
    void keep;
  });

  it("reflects a recalculated amount after an edit", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Edit Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    await updateExpense(expense.id, owner.id, {
      description: "Dinner",
      amount: 2000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    const ownerBalance = inr.members.find((m) => m.userId === owner.id);
    expect(ownerBalance?.totalPaid).toBe(2000);
    expect(ownerBalance?.totalShare).toBe(1000);
    expect(ownerBalance?.netBalance).toBe(1000);
  });

  it("keeps multiple currencies separate — never netted together", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Multi Currency Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    await createExpense(groupId, owner.id, {
      description: "Hotel",
      amount: 10000,
      currency: "INR",
      category: "accommodation",
      paidByUserId: owner.id,
    });
    await createExpense(groupId, owner.id, {
      description: "Flight",
      amount: 500,
      currency: "USD",
      category: "transport",
      paidByUserId: member.id,
    });

    const balances = await getMainGroupBalances(groupId, owner.id);
    expect(balances.map((b) => b.currency).sort()).toEqual(["INR", "USD"]);
    const inr = balanceOf(balances, "INR");
    const usd = balanceOf(balances, "USD");
    expect(inr.members.find((m) => m.userId === owner.id)?.netBalance).toBe(5000);
    expect(usd.members.find((m) => m.userId === member.id)?.netBalance).toBe(250);
  });

  it("a former member's historical shares still count, labeled isCurrentMember: false", async () => {
    const owner = await createTestUser();
    const leaver = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Former Member Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, leaver.id);

    await createExpense(groupId, owner.id, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await removeMember(trip.id, owner.id, leaver.id);

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    const leaverBalance = inr.members.find((m) => m.userId === leaver.id);
    expect(leaverBalance).toBeDefined();
    expect(leaverBalance?.netBalance).toBe(-500);
    expect(leaverBalance?.isCurrentMember).toBe(false);

    const ownerBalance = inr.members.find((m) => m.userId === owner.id);
    expect(ownerBalance?.isCurrentMember).toBe(true);

    // Still sums to zero even with a former member included.
    expect(inr.members.reduce((sum, m) => sum + m.netBalance, 0)).toBe(0);
  });

  it("rejects a non-member of the trip with 404", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Non Member Trip");
    const groupId = await getDefaultGroupId(trip.id);

    await expect(getMainGroupBalances(groupId, outsider.id)).rejects.toMatchObject({ status: 404 });
  });

  it("calculates a private group's balances independently of the main group", async () => {
    const { createExpenseGroup } = await import("@/services/expense-group.service");
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Balance Private Group Trip");
    const mainGroupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, mainGroupId, member.id);

    const { group } = await createExpenseGroup(trip.id, owner.id, "Side trip", [member.id]);

    // One expense in each scope, same two people, different amounts.
    await createExpense(mainGroupId, owner.id, {
      description: "Shared hotel",
      amount: 1000,
      currency: "INR",
      category: "accommodation",
      paidByUserId: owner.id,
    });
    await createExpense(group.id, owner.id, {
      description: "Side trip fuel",
      amount: 400,
      currency: "INR",
      category: "transport",
      paidByUserId: member.id,
    });

    const mainBalances = await getMainGroupBalances(mainGroupId, owner.id);
    const privateBalances = await getMainGroupBalances(group.id, owner.id);

    // Main: owner paid 1000, each owes 500 -> owner +500, member -500.
    const mainOwner = mainBalances[0]?.members.find((m) => m.userId === owner.id);
    expect(mainOwner?.netBalance).toBe(500);

    // Private: member paid 400, each owes 200 -> owner -200, member +200.
    // The main-group expense must not leak into these numbers.
    const privateOwner = privateBalances[0]?.members.find((m) => m.userId === owner.id);
    expect(privateOwner?.netBalance).toBe(-200);
    expect(privateOwner?.totalPaid).toBe(0);
  });
});
