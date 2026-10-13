import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMembers, trips } from "@/models";
import { createTrip } from "@/services/trip.service";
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
