import { asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMembers, trips, users } from "@/models";
import type { CreateTripResult, TripDetail, TripRow } from "@/types";
import { ForbiddenError, NotFoundError } from "@/utils/errors";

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

export async function getTripById(tripId: string, requesterId: string): Promise<TripDetail> {
  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) {
    throw new NotFoundError("Trip not found");
  }

  const members = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
      permissions: tripMembers.permissions,
      joinedAt: tripMembers.createdAt,
    })
    .from(tripMembers)
    .innerJoin(users, eq(users.id, tripMembers.userId))
    .where(eq(tripMembers.tripId, tripId))
    .orderBy(asc(tripMembers.createdAt));

  const isMember = members.some((member) => member.userId === requesterId);
  if (!isMember) {
    throw new ForbiddenError("You are not a member of this trip");
  }

  return { ...trip, members, memberCount: members.length };
}

export async function listTripsForUser(
  userId: string,
): Promise<Array<TripRow & { memberCount: number }>> {
  const userTrips = await db
    .select({ trip: trips })
    .from(tripMembers)
    .innerJoin(trips, eq(trips.id, tripMembers.tripId))
    .where(eq(tripMembers.userId, userId))
    .orderBy(desc(trips.createdAt));

  if (userTrips.length === 0) {
    return [];
  }

  const tripIds = userTrips.map((row) => row.trip.id);
  const counts = await db
    .select({ tripId: tripMembers.tripId, count: count() })
    .from(tripMembers)
    .where(inArray(tripMembers.tripId, tripIds))
    .groupBy(tripMembers.tripId);

  const countByTripId = new Map(counts.map((row) => [row.tripId, row.count]));

  return userTrips.map((row) => ({
    ...row.trip,
    memberCount: countByTripId.get(row.trip.id) ?? 0,
  }));
}
