import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroups, expenses, tripMembers } from "@/models";
import { createExpenseGroup } from "@/services/expense-group.service";
import { createExpense, getExpense, listExpenses } from "@/services/expense.service";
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

  it("rejects creating an expense in a private (non-default) group", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Private Group Expense Trip");
    const { group: privateGroup } = await createExpenseGroup(trip.id, owner.id, "Just Us", []);

    await expect(
      createExpense(privateGroup.id, owner.id, {
        description: "Something",
        amount: 100,
        currency: "INR",
        category: "food",
        paidByUserId: owner.id,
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

  it("rejects listing a private group's expenses through these endpoints", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Private List Trip");
    const { group: privateGroup } = await createExpenseGroup(trip.id, owner.id, "Private", []);

    await expect(listExpenses(privateGroup.id, owner.id, undefined)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("returns a 404 for a non-existent expense", async () => {
    const owner = await createTestUser();
    await createTrip(owner.id, "Missing Expense Trip");

    await expect(getExpense(crypto.randomUUID(), owner.id)).rejects.toMatchObject({ status: 404 });
  });
});
