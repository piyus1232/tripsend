import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, expenseGroups, expenseSplits, tripMembers } from "@/models";
import { getMainGroupBalances } from "@/services/balance.service";
import { createExpenseGroup } from "@/services/expense-group.service";
import { createExpense, deleteExpense, getExpense, listExpenses } from "@/services/expense.service";
import { deleteSettlement, listSettlements, recordSettlement } from "@/services/settlement.service";
import { createTrip, removeMember } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

/**
 * Two private groups with IDENTICAL membership, plus the main group. If scope
 * were ever inferred from the participant set rather than the group id, these
 * three would collapse into each other — which is exactly what these tests
 * are here to catch.
 */
async function threeScopes() {
  const owner = await createTestUser();
  const mate = await createTestUser();
  const outsider = await createTestUser();
  const { trip } = await createTrip(owner.id, "Isolation Trip");

  const [main] = await db
    .select()
    .from(expenseGroups)
    .where(and(eq(expenseGroups.tripId, trip.id), eq(expenseGroups.isDefault, true)))
    .limit(1);

  for (const user of [mate, outsider]) {
    await db.insert(tripMembers).values({ tripId: trip.id, userId: user.id, permissions: "member" });
    await db
      .insert(expenseGroupMembers)
      .values({ expenseGroupId: main!.id, tripId: trip.id, userId: user.id });
  }

  const { group: a } = await createExpenseGroup(trip.id, owner.id, "Roommates", [mate.id]);
  const { group: b } = await createExpenseGroup(trip.id, owner.id, "Bike Rental", [mate.id]);

  const spend = (groupId: string, amount: number, paidBy: string) =>
    createExpense(groupId, owner.id, {
      description: "Expense",
      amount,
      currency: "INR",
      category: "other",
      paidByUserId: paidBy,
    });

  return { owner, mate, outsider, trip, main: main!, a, b, spend };
}

const netFor = async (groupId: string, requesterId: string, userId: string) => {
  const balances = await getMainGroupBalances(groupId, requesterId);
  return balances[0]?.members.find((m) => m.userId === userId)?.netBalance ?? 0;
};

describe("balance isolation across scopes", () => {
  it("keeps three scopes with the same two people completely independent", async () => {
    const { owner, mate, main, a, b, spend } = await threeScopes();

    await spend(main.id, 300, owner.id);
    await spend(a.id, 1000, owner.id);
    await spend(b.id, 600, mate.id);

    expect(await netFor(main.id, owner.id, owner.id)).toBe(200);
    expect(await netFor(a.id, owner.id, owner.id)).toBe(500);
    expect(await netFor(b.id, owner.id, owner.id)).toBe(-300);

    expect(await netFor(main.id, owner.id, mate.id)).toBe(-100);
    expect(await netFor(a.id, owner.id, mate.id)).toBe(-500);
    expect(await netFor(b.id, owner.id, mate.id)).toBe(300);
  });

  it("gives a user who is in both private groups separate split rows", async () => {
    const { owner, mate, a, b, spend } = await threeScopes();

    const inA = await spend(a.id, 1000, owner.id);
    const inB = await spend(b.id, 600, owner.id);

    const splitsA = await db.select().from(expenseSplits).where(eq(expenseSplits.expenseId, inA.id));
    const splitsB = await db.select().from(expenseSplits).where(eq(expenseSplits.expenseId, inB.id));

    expect(splitsA.find((s) => s.userId === mate.id)?.shareAmount).toBe(500);
    expect(splitsB.find((s) => s.userId === mate.id)?.shareAmount).toBe(300);
  });

  it("never produces a suggested transfer across scopes", async () => {
    const { owner, mate, a, b, spend } = await threeScopes();

    // Opposite directions, so a cross-scope net would cancel to zero transfers.
    await spend(a.id, 1000, owner.id);
    await spend(b.id, 1000, mate.id);

    const [balA] = await getMainGroupBalances(a.id, owner.id);
    const [balB] = await getMainGroupBalances(b.id, owner.id);

    expect(balA?.suggestedTransfers).toHaveLength(1);
    expect(balA?.suggestedTransfers[0]).toMatchObject({ fromUserId: mate.id, toUserId: owner.id, amount: 500 });
    expect(balB?.suggestedTransfers).toHaveLength(1);
    expect(balB?.suggestedTransfers[0]).toMatchObject({ fromUserId: owner.id, toUserId: mate.id, amount: 500 });
  });

  it("excludes a soft-deleted expense from its own scope only", async () => {
    const { owner, main, a, spend } = await threeScopes();

    await spend(main.id, 300, owner.id);
    const doomed = await spend(a.id, 1000, owner.id);
    await deleteExpense(doomed.id, owner.id);

    expect(await getMainGroupBalances(a.id, owner.id)).toEqual([]);
    expect(await netFor(main.id, owner.id, owner.id)).toBe(200);
  });
});

describe("settlement isolation", () => {
  it("settles one scope and leaves the others untouched", async () => {
    const { owner, mate, main, a, b, spend } = await threeScopes();

    await spend(main.id, 300, owner.id); // 3-way: owner +200
    await spend(a.id, 1000, owner.id); // mate owes 500
    await spend(b.id, 600, owner.id); // mate owes 300

    const settlement = await recordSettlement(a.id, mate.id, {
      fromUserId: mate.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });

    expect(await netFor(a.id, owner.id, owner.id)).toBe(0);
    expect(await netFor(main.id, owner.id, owner.id)).toBe(200);
    expect(await netFor(b.id, owner.id, owner.id)).toBe(300);

    // Undo restores only A.
    await deleteSettlement(a.id, mate.id, settlement.id);
    expect(await netFor(a.id, owner.id, owner.id)).toBe(500);
    expect(await netFor(main.id, owner.id, owner.id)).toBe(200);
    expect(await netFor(b.id, owner.id, owner.id)).toBe(300);
  });

  it("refuses to settle more than the debt in that scope, even if another scope has one", async () => {
    const { owner, mate, a, b, spend } = await threeScopes();

    await spend(a.id, 1000, owner.id); // A debt: 500
    await spend(b.id, 4000, owner.id); // B debt: 2000

    await expect(
      recordSettlement(a.id, mate.id, {
        fromUserId: mate.id,
        toUserId: owner.id,
        amount: 2000,
        currency: "INR",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("never mixes settlement history between scopes", async () => {
    const { owner, mate, a, b, spend } = await threeScopes();

    await spend(a.id, 1000, owner.id);
    await spend(b.id, 600, owner.id);
    await recordSettlement(a.id, mate.id, {
      fromUserId: mate.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });

    expect(await listSettlements(a.id, owner.id)).toHaveLength(1);
    expect(await listSettlements(b.id, owner.id)).toHaveLength(0);
  });
});

describe("private group access control", () => {
  it("hides a private group's expenses from a trip member who is not in it", async () => {
    const { owner, outsider, a, spend } = await threeScopes();
    const expense = await spend(a.id, 1000, owner.id);

    await expect(listExpenses(a.id, outsider.id, undefined)).rejects.toMatchObject({ status: 404 });
    await expect(getExpense(expense.id, outsider.id)).rejects.toMatchObject({ status: 404 });
    await expect(getMainGroupBalances(a.id, outsider.id)).rejects.toMatchObject({ status: 404 });
  });

  it("rejects a group id belonging to a different trip", async () => {
    const { a } = await threeScopes();
    const stranger = await createTestUser();
    await createTrip(stranger.id, "Unrelated Trip");

    await expect(listExpenses(a.id, stranger.id, undefined)).rejects.toMatchObject({ status: 404 });
    await expect(getMainGroupBalances(a.id, stranger.id)).rejects.toMatchObject({ status: 404 });
  });

  it("revokes every private group when someone is removed from the trip", async () => {
    const { owner, mate, trip, a, b } = await threeScopes();

    expect(await listExpenses(a.id, mate.id, undefined)).toMatchObject({ items: [] });

    await removeMember(trip.id, owner.id, mate.id);

    // The composite FK cascade removes their membership rows, so access to
    // every private group in the trip goes with it.
    await expect(listExpenses(a.id, mate.id, undefined)).rejects.toMatchObject({ status: 404 });
    await expect(listExpenses(b.id, mate.id, undefined)).rejects.toMatchObject({ status: 404 });
  });
});
