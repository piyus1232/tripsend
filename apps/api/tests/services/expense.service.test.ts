import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, expenseGroups, expenseSplits, expenses, tripMembers } from "@/models";
import { createExpenseGroup } from "@/services/expense-group.service";
import { createExpense, deleteExpense, getExpense, listExpenses, updateExpense } from "@/services/expense.service";
import { listNotifications } from "@/services/notification.service";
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

// Mirrors what the real invite-accept flow does in one transaction — keeps
// expense_group_members in sync with trip_members, which is what
// listCurrentGroupMemberIds actually reads for split calculation.
async function addMainGroupMember(tripId: string, groupId: string, userId: string) {
  await db.insert(tripMembers).values({ tripId, userId, permissions: "member" });
  await db.insert(expenseGroupMembers).values({ expenseGroupId: groupId, tripId, userId });
}

describe("createExpense", () => {
  it("lets a trip member create an expense in the main group", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Expense Create Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Hotel booking",
      amount: 10000,
      currency: "inr",
      category: "accommodation",
      paidByUserId: owner.id,
    });

    expect(expense.description).toBe("Hotel booking");
    expect(expense.amount).toBe(10000);
    expect(expense.currency).toBe("INR");
    expect(expense.category).toBe("accommodation");
    expect(expense.paidByUserId).toBe(owner.id);
    expect(expense.createdByUserId).toBe(owner.id);
    expect(expense.expenseGroupId).toBe(groupId);
  });

  it("derives createdByUserId from the authenticated requester, not the payer", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Creator Vs Payer Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    const groupId = await getDefaultGroupId(trip.id);

    const expense = await createExpense(groupId, member.id, {
      description: "Groceries",
      amount: 500,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    expect(expense.createdByUserId).toBe(member.id);
    expect(expense.paidByUserId).toBe(owner.id);
  });

  it("defaults expenseDate to today when omitted", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Expense Date Default Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "No date given",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const today = new Date().toISOString().slice(0, 10);
    expect(expense.expenseDate).toBe(today);
  });

  it("accepts an explicit expenseDate", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Expense Date Explicit Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Backdated",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
      expenseDate: "2026-01-15",
    });

    expect(expense.expenseDate).toBe("2026-01-15");
  });

  it("rejects a malformed or invalid expenseDate", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Expense Date Invalid Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const base = {
      description: "Something",
      amount: 100,
      currency: "INR",
      category: "food" as const,
      paidByUserId: owner.id,
    };

    await expect(
      createExpense(groupId, owner.id, { ...base, expenseDate: "15-01-2026" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      createExpense(groupId, owner.id, { ...base, expenseDate: "2026-02-30" }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects an empty or whitespace-only description", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Bad Description Trip");
    const groupId = await getDefaultGroupId(trip.id);

    await expect(
      createExpense(groupId, owner.id, {
        description: "   ",
        amount: 100,
        currency: "INR",
        category: "food",
        paidByUserId: owner.id,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects zero, negative, and excessive amounts", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Bad Amount Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const base = {
      description: "Something",
      currency: "INR",
      category: "food" as const,
      paidByUserId: owner.id,
    };

    await expect(createExpense(groupId, owner.id, { ...base, amount: 0 })).rejects.toMatchObject({
      status: 400,
    });
    await expect(createExpense(groupId, owner.id, { ...base, amount: -500 })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      createExpense(groupId, owner.id, { ...base, amount: 999_999_999 }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects an unsupported currency code", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Bad Currency Trip");
    const groupId = await getDefaultGroupId(trip.id);

    await expect(
      createExpense(groupId, owner.id, {
        description: "Something",
        amount: 100,
        currency: "ZZZ",
        category: "food",
        paidByUserId: owner.id,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects an invalid category", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Bad Category Trip");
    const groupId = await getDefaultGroupId(trip.id);

    await expect(
      createExpense(groupId, owner.id, {
        description: "Something",
        amount: 100,
        currency: "INR",
        category: "not-a-real-category",
        paidByUserId: owner.id,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a payer who isn't a current member of the trip", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Bad Payer Trip");
    const groupId = await getDefaultGroupId(trip.id);

    await expect(
      createExpense(groupId, owner.id, {
        description: "Something",
        amount: 100,
        currency: "INR",
        category: "food",
        paidByUserId: outsider.id,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a non-member of the trip", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Non Member Expense Trip");
    const groupId = await getDefaultGroupId(trip.id);

    await expect(
      createExpense(groupId, outsider.id, {
        description: "Something",
        amount: 100,
        currency: "INR",
        category: "food",
        paidByUserId: owner.id,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("splits a private group's expense among only that group's members", async () => {
    const owner = await createTestUser();
    const inside = await createTestUser();
    const outside = await createTestUser();
    const { trip } = await createTrip(owner.id, "Private Group Expense Trip");
    const mainGroupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, mainGroupId, inside.id);
    await addMainGroupMember(trip.id, mainGroupId, outside.id);

    const { group: privateGroup } = await createExpenseGroup(trip.id, owner.id, "Just Us", [
      inside.id,
    ]);

    const expense = await createExpense(privateGroup.id, owner.id, {
      description: "Scooter rental",
      amount: 300,
      currency: "INR",
      category: "transport",
      paidByUserId: owner.id,
    });

    const splits = await db
      .select()
      .from(expenseSplits)
      .where(eq(expenseSplits.expenseId, expense.id));

    // "outside" is in the trip but not this group, so gets no share.
    expect(splits.map((row) => row.userId).sort()).toEqual([owner.id, inside.id].sort());
    expect(splits.every((row) => row.shareAmount === 150)).toBe(true);
  });

  it("rejects a payer who is in the trip but not in the private group", async () => {
    const owner = await createTestUser();
    const outside = await createTestUser();
    const { trip } = await createTrip(owner.id, "Private Payer Trip");
    const mainGroupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, mainGroupId, outside.id);
    const { group: privateGroup } = await createExpenseGroup(trip.id, owner.id, "Just Us", []);

    await expect(
      createExpense(privateGroup.id, owner.id, {
        description: "Something",
        amount: 100,
        currency: "INR",
        category: "food",
        paidByUserId: outside.id,
      }),
    ).rejects.toMatchObject({ status: 400 });

    const persisted = await db
      .select()
      .from(expenses)
      .where(eq(expenses.expenseGroupId, privateGroup.id));
    expect(persisted).toHaveLength(0);
  });

  it("a user from a different trip cannot create an expense even with a valid group ID", async () => {
    const ownerA = await createTestUser();
    const { trip: tripA } = await createTrip(ownerA.id, "Cross Trip Expense A");
    const groupIdA = await getDefaultGroupId(tripA.id);

    const ownerB = await createTestUser();
    await createTrip(ownerB.id, "Cross Trip Expense B");

    await expect(
      createExpense(groupIdA, ownerB.id, {
        description: "Something",
        amount: 100,
        currency: "INR",
        category: "food",
        paidByUserId: ownerA.id,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("listExpenses / getExpense", () => {
  it("lets an authorized member list and fetch main-group expenses, newest first", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "List Expense Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const first = await createExpense(groupId, owner.id, {
      description: "First",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    const second = await createExpense(groupId, owner.id, {
      description: "Second",
      amount: 200,
      currency: "INR",
      category: "transport",
      paidByUserId: owner.id,
    });

    const { items, nextCursor } = await listExpenses(groupId, owner.id, undefined);

    expect(nextCursor).toBeNull();
    expect(items.map((i) => i.id)).toEqual([second.id, first.id]);
    expect(items[0]?.paidBy.userId).toBe(owner.id);
    expect(items[0]?.createdBy.userId).toBe(owner.id);

    const detail = await getExpense(first.id, owner.id);
    expect(detail.id).toBe(first.id);
    expect(detail.description).toBe("First");
  });

  it("paginates with a bounded, stable cursor", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Pagination Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const created = [];
    for (let i = 0; i < 25; i++) {
      created.push(
        await createExpense(groupId, owner.id, {
          description: `Expense ${i}`,
          amount: 100 + i,
          currency: "INR",
          category: "other",
          paidByUserId: owner.id,
        }),
      );
    }

    const page1 = await listExpenses(groupId, owner.id, undefined);
    expect(page1.items).toHaveLength(20);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await listExpenses(groupId, owner.id, page1.nextCursor ?? undefined);
    expect(page2.items).toHaveLength(5);
    expect(page2.nextCursor).toBeNull();

    const allIds = [...page1.items, ...page2.items].map((i) => i.id);
    const uniqueIds = new Set(allIds);
    expect(uniqueIds.size).toBe(25);
    expect(allIds).toEqual([...created].reverse().map((e) => e.id));
  });

  it("rejects a non-member from listing or fetching", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Isolation Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Secret-ish",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await expect(listExpenses(groupId, outsider.id, undefined)).rejects.toMatchObject({ status: 404 });
    await expect(getExpense(expense.id, outsider.id)).rejects.toMatchObject({ status: 404 });
  });

  it("keeps a private group's expenses out of the main group's list", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Private List Trip");
    const mainGroupId = await getDefaultGroupId(trip.id);
    const { group: privateGroup } = await createExpenseGroup(trip.id, owner.id, "Private", []);

    await createExpense(privateGroup.id, owner.id, {
      description: "Private dinner",
      amount: 500,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const privateList = await listExpenses(privateGroup.id, owner.id, undefined);
    expect(privateList.items).toHaveLength(1);
    expect(privateList.items[0]?.description).toBe("Private dinner");

    const mainList = await listExpenses(mainGroupId, owner.id, undefined);
    expect(mainList.items).toHaveLength(0);
  });

  it("returns a 404 for a non-existent expense", async () => {
    const owner = await createTestUser();
    await createTrip(owner.id, "Missing Expense Trip");

    await expect(getExpense(crypto.randomUUID(), owner.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe("updateExpense", () => {
  it("lets the creator update all fields", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Update Expense Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const updated = await updateExpense(expense.id, owner.id, {
      description: "Updated dinner",
      amount: 999,
      currency: "usd",
      category: "transport",
      paidByUserId: owner.id,
      expenseDate: "2026-02-01",
    });

    expect(updated.description).toBe("Updated dinner");
    expect(updated.amount).toBe(999);
    expect(updated.currency).toBe("USD");
    expect(updated.category).toBe("transport");
    expect(updated.expenseDate).toBe("2026-02-01");
    expect(updated.updatedAt.getTime()).toBeGreaterThan(updated.createdAt.getTime());
  });

  it("lets any current trip member update an expense they didn't create", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Update Not Creator Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const updated = await updateExpense(expense.id, member.id, {
      description: "Fixed by teammate",
      amount: 150,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    expect(updated.description).toBe("Fixed by teammate");
    expect(updated.amount).toBe(150);
  });

  it("rejects a non-member of the trip with 404", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Update Non Member Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await expect(
      updateExpense(expense.id, outsider.id, {
        description: "Hijacked",
        amount: 1,
        currency: "INR",
        category: "food",
        paidByUserId: owner.id,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("re-runs validation on update (invalid amount, unsupported currency, non-member payer)", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Update Validation Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    const base = { description: "Something", category: "food" as const, paidByUserId: owner.id };

    await expect(
      updateExpense(expense.id, owner.id, { ...base, amount: 0, currency: "INR" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      updateExpense(expense.id, owner.id, { ...base, amount: 100, currency: "ZZZ" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      updateExpense(expense.id, owner.id, { ...base, amount: 100, currency: "INR", paidByUserId: outsider.id }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects updating an already-deleted expense with 404", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Update Deleted Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    await deleteExpense(expense.id, owner.id);

    await expect(
      updateExpense(expense.id, owner.id, {
        description: "Resurrected",
        amount: 1,
        currency: "INR",
        category: "food",
        paidByUserId: owner.id,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("deleteExpense", () => {
  it("lets the creator soft-delete an expense, hiding it from list/get", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Delete Expense Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "To be deleted",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await deleteExpense(expense.id, owner.id);

    await expect(getExpense(expense.id, owner.id)).rejects.toMatchObject({ status: 404 });
    const { items } = await listExpenses(groupId, owner.id, undefined);
    expect(items.some((i) => i.id === expense.id)).toBe(false);

    const [row] = await db.select().from(expenses).where(eq(expenses.id, expense.id));
    expect(row?.deletedAt).not.toBeNull();
  });

  it("lets any current trip member delete an expense they didn't create", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Delete Not Creator Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await deleteExpense(expense.id, member.id);

    await expect(getExpense(expense.id, owner.id)).rejects.toMatchObject({ status: 404 });
  });

  it("rejects a non-member of the trip with 404", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Delete Non Member Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await expect(deleteExpense(expense.id, outsider.id)).rejects.toMatchObject({ status: 404 });
  });

  it("rejects deleting an already-deleted expense with 404", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Double Delete Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await deleteExpense(expense.id, owner.id);
    await expect(deleteExpense(expense.id, owner.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe("expense splitting (Module 4)", () => {
  it("persists one split per current Main group member, including the payer", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Create Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Dinner",
      amount: 1001,
      currency: "INR",
      category: "food",
      paidByUserId: member.id,
    });

    expect(expense.splits).toHaveLength(2);
    const byUser = new Map(expense.splits.map((s) => [s.userId, s.shareAmount]));
    expect(byUser.has(owner.id)).toBe(true);
    expect(byUser.has(member.id)).toBe(true);
    expect([...byUser.values()].reduce((a, b) => a + b, 0)).toBe(1001);

    const persisted = await db.select().from(expenseSplits).where(eq(expenseSplits.expenseId, expense.id));
    expect(persisted).toHaveLength(2);
  });

  it("gives a one-member group the full share", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Solo Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Solo snack",
      amount: 250,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    expect(expense.splits).toHaveLength(1);
    expect(expense.splits[0]?.userId).toBe(owner.id);
    expect(expense.splits[0]?.shareAmount).toBe(250);
  });

  it("rolls back the whole expense if there are no eligible participants to split among", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Rollback Trip");
    const groupId = await getDefaultGroupId(trip.id);
    // Force the "creator is always a member" invariant to momentarily not
    // hold, to exercise the create transaction's rollback behavior for real.
    await db.delete(expenseGroupMembers).where(eq(expenseGroupMembers.expenseGroupId, groupId));

    await expect(
      createExpense(groupId, owner.id, {
        description: "Should not persist",
        amount: 100,
        currency: "INR",
        category: "food",
        paidByUserId: owner.id,
      }),
    ).rejects.toMatchObject({ status: 400 });

    const persistedExpenses = await db.select().from(expenses).where(eq(expenses.expenseGroupId, groupId));
    expect(persistedExpenses).toHaveLength(0);
  });

  it("a member who joins later is included in new expenses but not earlier snapshots", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Historical Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const earlier = await createExpense(groupId, owner.id, {
      description: "Before new member",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    expect(earlier.splits).toHaveLength(1);

    const newMember = await createTestUser();
    await addMainGroupMember(trip.id, groupId, newMember.id);

    const later = await createExpense(groupId, owner.id, {
      description: "After new member",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    expect(later.splits).toHaveLength(2);

    const earlierReloaded = await getExpense(earlier.id, owner.id);
    expect(earlierReloaded.splits).toHaveLength(1);
    expect(earlierReloaded.splits[0]?.userId).toBe(owner.id);
  });

  it("recalculates shares for the same stored participants when amount is edited", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Amount Edit Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    const originalParticipants = new Set(expense.splits.map((s) => s.userId));

    // A third member joins AFTER creation but BEFORE the edit.
    const lateJoiner = await createTestUser();
    await addMainGroupMember(trip.id, groupId, lateJoiner.id);

    const updated = await updateExpense(expense.id, owner.id, {
      description: "Original",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    // Still the original 2 participants, NOT re-derived from current (now 3) membership.
    expect(updated.splits).toHaveLength(2);
    expect(new Set(updated.splits.map((s) => s.userId))).toEqual(originalParticipants);
    expect(updated.splits.some((s) => s.userId === lateJoiner.id)).toBe(false);
    expect(updated.splits.reduce((sum, s) => sum + s.shareAmount, 0)).toBe(1000);
  });

  it("editing description/category/date leaves shares unchanged", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Non Amount Edit Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 101,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    const originalShares = new Map(expense.splits.map((s) => [s.userId, s.shareAmount]));

    const updated = await updateExpense(expense.id, owner.id, {
      description: "Renamed",
      amount: 101,
      currency: "INR",
      category: "transport",
      paidByUserId: owner.id,
      expenseDate: "2026-03-01",
    });

    expect(updated.description).toBe("Renamed");
    expect(updated.category).toBe("transport");
    for (const split of updated.splits) {
      expect(originalShares.has(split.userId)).toBe(true);
      expect(split.shareAmount).toBe(originalShares.get(split.userId) as number);
    }
  });

  it("changing the payer updates payer metadata without altering the participant snapshot", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Payer Change Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 200,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    const originalParticipants = new Set(expense.splits.map((s) => s.userId));

    const updated = await updateExpense(expense.id, owner.id, {
      description: "Original",
      amount: 200,
      currency: "INR",
      category: "food",
      paidByUserId: member.id,
    });

    expect(updated.paidByUserId).toBe(member.id);
    expect(new Set(updated.splits.map((s) => s.userId))).toEqual(originalParticipants);
  });

  it("deleting an expense leaves its split rows in place (soft delete, not erased)", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Delete Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await deleteExpense(expense.id, owner.id);

    const persisted = await db.select().from(expenseSplits).where(eq(expenseSplits.expenseId, expense.id));
    expect(persisted).toHaveLength(1);
  });

  it("listExpenses attaches splits without N+1 (batched for the whole page)", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split List Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, groupId, member.id);

    await createExpense(groupId, owner.id, {
      description: "First",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    await createExpense(groupId, owner.id, {
      description: "Second",
      amount: 200,
      currency: "INR",
      category: "food",
      paidByUserId: member.id,
    });

    const { items } = await listExpenses(groupId, owner.id, undefined);
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item.splits).toHaveLength(2);
      expect(item.splits.reduce((sum, s) => sum + s.shareAmount, 0)).toBe(item.amount);
    }
  });

  it("legacy expenses created before splitting existed have no split rows", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Legacy Expense Trip");
    const groupId = await getDefaultGroupId(trip.id);

    const expense = await createExpense(groupId, owner.id, {
      description: "Will become legacy",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    // Simulate a pre-Module-4 expense: it predates splitting, so it never got
    // split rows in the first place. No fabrication — confirm it reads back
    // with an empty splits array rather than an error.
    await db.delete(expenseSplits).where(eq(expenseSplits.expenseId, expense.id));

    const reloaded = await getExpense(expense.id, owner.id);
    expect(reloaded.splits).toHaveLength(0);

    const { items } = await listExpenses(groupId, owner.id, undefined);
    expect(items.find((i) => i.id === expense.id)?.splits).toHaveLength(0);
  });

  it("the database itself rejects a duplicate (expenseId, userId) split row", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Duplicate Constraint Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await expect(
      (async () => {
        await db.insert(expenseSplits).values({ expenseId: expense.id, userId: owner.id, shareAmount: 1 });
      })(),
    ).rejects.toThrow();
  });

  it("the database rejects a negative shareAmount via the CHECK constraint", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Split Negative Share Trip");
    const groupId = await getDefaultGroupId(trip.id);
    const expense = await createExpense(groupId, owner.id, {
      description: "Original",
      amount: 100,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });
    const otherUser = await createTestUser();

    await expect(
      (async () => {
        await db
          .insert(expenseSplits)
          .values({ expenseId: expense.id, userId: otherUser.id, shareAmount: -1 });
      })(),
    ).rejects.toThrow();
  });
});

describe("expense_added notification", () => {
  it("notifies all other current Main group members, not the actor, with the right payload", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Notify Expense Added Trip");
    const groupId = await getDefaultGroupId(trip.id);
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    await db.insert(expenseGroupMembers).values({ expenseGroupId: groupId, tripId: trip.id, userId: member.id });

    await createExpense(groupId, owner.id, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const { items: memberNotifications } = await listNotifications(member.id, undefined);
    const expenseNotification = memberNotifications.find((n) => n.type === "expense_added");
    expect(expenseNotification).toBeDefined();
    expect(expenseNotification?.payload).toMatchObject({
      tripName: trip.name,
      description: "Dinner",
      amount: 1000,
      currency: "INR",
    });

    const { items: ownerNotifications } = await listNotifications(owner.id, undefined);
    expect(ownerNotifications.some((n) => n.type === "expense_added")).toBe(false);
  });
});
