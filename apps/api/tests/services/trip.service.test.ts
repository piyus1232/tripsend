import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMembers, trips } from "@/models";
import { createExpense } from "@/services/expense.service";
import { createExpenseGroup } from "@/services/expense-group.service";
import { createTrip, getTripById, listTripsForUser } from "@/services/trip.service";
import { expenseGroups } from "@/models";
import { and } from "drizzle-orm";
import { createTestUser } from "../helpers/test-auth";

describe("createTrip", () => {
  it("creates a trip and an owner membership for the creator", async () => {
    const user = await createTestUser();

    const { trip, membership } = await createTrip(user.id, "  Goa   Trip  ");

    expect(trip.name).toBe("Goa Trip");
    expect(trip.createdByUserId).toBe(user.id);
    expect(membership.tripId).toBe(trip.id);
    expect(membership.userId).toBe(user.id);
    expect(membership.permissions).toBe("owner");
  });

  it("rolls back the trip insert if the membership insert in the same transaction fails", async () => {
    const user = await createTestUser();
    const nonExistentUserId = crypto.randomUUID();
    const tripName = `Rollback Test ${crypto.randomUUID()}`;

    await expect(
      db.transaction(async (tx) => {
        const [trip] = await tx
          .insert(trips)
          .values({ name: tripName, createdByUserId: user.id })
          .returning();

        if (!trip) throw new Error("trip insert failed");

        await tx.insert(tripMembers).values({
          tripId: trip.id,
          userId: nonExistentUserId,
          permissions: "owner",
        });
      }),
    ).rejects.toThrow();

    const [persisted] = await db
      .select()
      .from(trips)
      .where(eq(trips.name, tripName))
      .limit(1);

    expect(persisted).toBeUndefined();
  });
});

describe("getTripById", () => {
  it("returns the trip with its members for a member", async () => {
    const user = await createTestUser();
    const { trip } = await createTrip(user.id, "Detail Test Trip");

    const fetched = await getTripById(trip.id, user.id);

    expect(fetched.id).toBe(trip.id);
    expect(fetched.name).toBe("Detail Test Trip");
    expect(fetched.memberCount).toBe(1);
    expect(fetched.members).toHaveLength(1);
    expect(fetched.members[0]?.userId).toBe(user.id);
    expect(fetched.members[0]?.permissions).toBe("owner");
  });

  it("throws NotFoundError for a non-existent trip", async () => {
    const user = await createTestUser();

    await expect(getTripById(crypto.randomUUID(), user.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("throws ForbiddenError for a user who isn't a member", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Private Trip");

    await expect(getTripById(trip.id, outsider.id)).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe("listTripsForUser", () => {
  it("returns only trips the user is a member of, with member counts", async () => {
    const user = await createTestUser();
    const other = await createTestUser();

    const { trip: tripA } = await createTrip(user.id, "List Trip A");
    await createTrip(other.id, "List Trip B");

    const result = await listTripsForUser(user.id);

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(tripA.id);
    expect(result[0]?.memberCount).toBe(1);
  });

  it("returns an empty array for a user with no trips", async () => {
    const user = await createTestUser();

    const result = await listTripsForUser(user.id);

    expect(result).toEqual([]);
  });
});

describe("listTripsForUser spending total", () => {
  it("counts main-group spending but never a private group's", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Spending Scope Trip");

    const [mainGroup] = await db
      .select()
      .from(expenseGroups)
      .where(and(eq(expenseGroups.tripId, trip.id), eq(expenseGroups.isDefault, true)))
      .limit(1);
    if (!mainGroup) throw new Error("default group missing");

    const { group: privateGroup } = await createExpenseGroup(trip.id, owner.id, "Just Us", []);

    await createExpense(mainGroup.id, owner.id, {
      description: "Shared hotel",
      amount: 1000,
      currency: "INR",
      category: "accommodation",
      paidByUserId: owner.id,
    });
    await createExpense(privateGroup.id, owner.id, {
      description: "Secret gift",
      amount: 750,
      currency: "INR",
      category: "shopping",
      paidByUserId: owner.id,
    });

    const [listed] = await listTripsForUser(owner.id);

    // 1000, not 1750 — the private group's spend must not surface here, where
    // every trip member can see it regardless of group membership.
    expect(listed?.spending).toEqual([{ currency: "INR", amount: 1000 }]);
  });
});
