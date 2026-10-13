import { db } from "@/db/client";
import { tripMembers, trips } from "@/models";
import type { CreateTripResult } from "@/types";

const MAX_TRIP_NAME_LENGTH = 100;

function normalizeTripName(rawName: string): string {
  const trimmed = rawName.trim().replace(/\s+/g, " ");
  return trimmed.slice(0, MAX_TRIP_NAME_LENGTH);
}

export async function createTrip(
  creatorUserId: string,
  rawName: string,
): Promise<CreateTripResult> {
  const name = normalizeTripName(rawName);

  return db.transaction(async (tx) => {
    const [trip] = await tx
      .insert(trips)
      .values({ name, createdByUserId: creatorUserId })
      .returning();

    if (!trip) {
      throw new Error("Failed to create trip");
    }

    const [membership] = await tx
      .insert(tripMembers)
      .values({
        tripId: trip.id,
        userId: creatorUserId,
        permissions: "owner",
      })
      .returning();

    if (!membership) {
      throw new Error("Failed to create creator membership");
    }

    return { trip, membership };
  });
}
