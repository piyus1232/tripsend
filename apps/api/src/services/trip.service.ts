import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, tripMembers, trips, users } from "@/models";
import { ensureDefaultGroup } from "@/services/expense-group.service";
import { deleteAllMediaObjectsForTrip } from "@/services/media.service";
import { createNotifications, notificationRecipients } from "@/services/notification.service";
import { publishNotification } from "@/services/realtime.service";
import type { CreateTripResult, TripDetail, TripMemberRow, TripRow } from "@/types";
import { ForbiddenError, InvalidTripError, NotFoundError } from "@/utils/errors";

async function getDisplayName(userId: string): Promise<string> {
  const [row] = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.name ?? row?.email ?? "Someone";
}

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

    const defaultGroup = await ensureDefaultGroup(tx, trip.id, creatorUserId);
    await tx
      .insert(expenseGroupMembers)
      .values({ expenseGroupId: defaultGroup.id, tripId: trip.id, userId: creatorUserId })
      .onConflictDoNothing();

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

async function requireOwnership(tripId: string, requesterId: string): Promise<TripMemberRow> {
  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) {
    throw new NotFoundError("Trip not found");
  }

  const [membership] = await db
    .select()
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, requesterId)))
    .limit(1);
  if (!membership) {
    throw new ForbiddenError("You are not a member of this trip");
  }

  if (membership.permissions !== "owner") {
    throw new ForbiddenError("Only the trip owner can do this");
  }

  return membership;
}

export async function renameTrip(
  tripId: string,
  requesterId: string,
  rawName: string,
): Promise<TripRow> {
  await requireOwnership(tripId, requesterId);
  const name = normalizeTripName(rawName);
  if (!name) {
    throw new InvalidTripError("Trip name cannot be empty");
  }

  const [updated] = await db
    .update(trips)
    .set({ name, updatedAt: new Date() })
    .where(eq(trips.id, tripId))
    .returning();

  if (!updated) {
    throw new NotFoundError("Trip not found");
  }

  return updated;
}

export async function deleteTrip(tripId: string, requesterId: string): Promise<void> {
  await requireOwnership(tripId, requesterId);

  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) {
    throw new NotFoundError("Trip not found");
  }

  const members = await db
    .select({ userId: tripMembers.userId })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId));
  const recipients = notificationRecipients(
    members.map((member) => member.userId),
    requesterId,
  );
  const actorDisplayName = await getDisplayName(requesterId);

  await deleteAllMediaObjectsForTrip(tripId);

  const created = await db.transaction(async (tx) => {
    await tx.delete(trips).where(eq(trips.id, tripId));
    return createNotifications(tx, {
      recipientUserIds: recipients,
      type: "trip_deleted",
      actorUserId: requesterId,
      tripId,
      payload: { tripName: trip.name, actorDisplayName },
    });
  });

  for (const notification of created) {
    publishNotification(notification.recipientUserId, notification);
  }
}

export async function removeMember(
  tripId: string,
  requesterId: string,
  targetUserId: string,
): Promise<void> {
  await requireOwnership(tripId, requesterId);

  if (targetUserId === requesterId) {
    throw new InvalidTripError(
      "You cannot remove yourself — delete the trip instead",
    );
  }

  const [target] = await db
    .select()
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, targetUserId)))
    .limit(1);
  if (!target) {
    throw new NotFoundError("This user is not a member of the trip");
  }

  if (target.permissions === "owner") {
    throw new InvalidTripError("The trip owner cannot be removed");
  }

  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) {
    throw new NotFoundError("Trip not found");
  }

  // Unlike other trip events, removal notifies everyone currently in the trip —
  // including the owner who performed it — per spec section 2.3.
  const allMembers = await db
    .select({ userId: tripMembers.userId })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId));
  const [actorDisplayName, targetDisplayName] = await Promise.all([
    getDisplayName(requesterId),
    getDisplayName(targetUserId),
  ]);

  const created = await db.transaction(async (tx) => {
    // expense_group_members' composite FK to (tripId, userId) cascades on this
    // delete — no explicit expense-group cleanup needed here.
    await tx
      .delete(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, targetUserId)));
    return createNotifications(tx, {
      recipientUserIds: allMembers.map((member) => member.userId),
      type: "trip_member_removed",
      actorUserId: requesterId,
      tripId,
      payload: { tripName: trip.name, actorDisplayName, targetDisplayName },
    });
  });

  for (const notification of created) {
    publishNotification(notification.recipientUserId, notification);
  }
}

export async function leaveTrip(tripId: string, requesterId: string): Promise<void> {
  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) {
    throw new NotFoundError("Trip not found");
  }

  const [membership] = await db
    .select()
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, requesterId)))
    .limit(1);
  if (!membership) {
    throw new ForbiddenError("You are not a member of this trip");
  }

  if (membership.permissions === "owner") {
    throw new InvalidTripError("The trip owner cannot leave — delete the trip instead");
  }

  const allMembers = await db
    .select({ userId: tripMembers.userId })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, tripId));
  const recipients = notificationRecipients(
    allMembers.map((member) => member.userId),
    requesterId,
  );
  const actorDisplayName = await getDisplayName(requesterId);

  const created = await db.transaction(async (tx) => {
    // expense_group_members' composite FK to (tripId, userId) cascades on this
    // delete — no explicit expense-group cleanup needed here.
    await tx
      .delete(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, requesterId)));
    return createNotifications(tx, {
      recipientUserIds: recipients,
      type: "trip_member_left",
      actorUserId: requesterId,
      tripId,
      payload: { tripName: trip.name, actorDisplayName },
    });
  });

  for (const notification of created) {
    publishNotification(notification.recipientUserId, notification);
  }
}
