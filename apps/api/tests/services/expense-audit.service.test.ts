import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroups, tripMembers } from "@/models";
import { createExpense, deleteExpense, getExpenseHistory, updateExpense } from "@/services/expense.service";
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

describe("getExpenseHistory", () => {
  it("records a 'created' entry with the creator as actor and no previous values", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Audit Create Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const history = await getExpenseHistory(expense.id, owner.id);
    expect(history).toHaveLength(1);
    expect(history[0]?.action).toBe("created");
    expect(history[0]?.actor.userId).toBe(owner.id);
    expect(history[0]?.previousValues).toBeNull();
    expect(history[0]?.newValues?.description).toBe("Dinner");
    expect(history[0]?.newValues?.amount).toBe(1000);
  });

  it("records an 'updated' entry with the acting member (not necessarily the creator) and before/after snapshots", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Audit Update Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 500,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await updateExpense(expense.id, member.id, {
      description: "Fixed by teammate",
      amount: 750,
      currency: "INR",
      category: "transport",
      paidByUserId: owner.id,
    });

    const history = await getExpenseHistory(expense.id, owner.id);
    expect(history).toHaveLength(2);
    const updateEntry = history[1];
    expect(updateEntry?.action).toBe("updated");
    expect(updateEntry?.actor.userId).toBe(member.id);
    expect(updateEntry?.previousValues?.description).toBe("Original");
    expect(updateEntry?.previousValues?.amount).toBe(500);
    expect(updateEntry?.newValues?.description).toBe("Fixed by teammate");
    expect(updateEntry?.newValues?.amount).toBe(750);
    expect(updateEntry?.newValues?.category).toBe("transport");
  });

  it("records a 'deleted' entry with a snapshot of the expense right before deletion, and no new values", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Audit Delete Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "To be deleted",
      amount: 300,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await deleteExpense(expense.id, member.id);

    // History must remain readable even though the expense itself is now soft-deleted.
    const history = await getExpenseHistory(expense.id, owner.id);
    expect(history).toHaveLength(2);
    const deleteEntry = history[1];
    expect(deleteEntry?.action).toBe("deleted");
    expect(deleteEntry?.actor.userId).toBe(member.id);
    expect(deleteEntry?.previousValues?.description).toBe("To be deleted");
    expect(deleteEntry?.newValues).toBeNull();
  });

  it("returns entries in chronological order across a full lifecycle", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Audit Lifecycle Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    await updateExpense(expense.id, owner.id, {
      description: "Updated",
      amount: 200,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    await deleteExpense(expense.id, owner.id);

    const history = await getExpenseHistory(expense.id, owner.id);
    expect(history.map((h) => h.action)).toEqual(["created", "updated", "deleted"]);
  });

  it("rejects a non-member of the trip with 404", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Audit Non Member Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await expect(getExpenseHistory(expense.id, outsider.id)).rejects.toMatchObject({ status: 404 });
  });

  it("returns a 404 for a non-existent expense", async () => {
    const owner = await createTestUser();
    await createTrip(owner.id, "Audit Missing Expense Trip");

    await expect(getExpenseHistory(crypto.randomUUID(), owner.id)).rejects.toMatchObject({ status: 404 });
  });
});
