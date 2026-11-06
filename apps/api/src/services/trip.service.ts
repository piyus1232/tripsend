import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { and, asc, count, desc, eq, inArray, isNull, sum } from "drizzle-orm";
import { db, isSerializationFailure } from "@/db/client";
import { expenseGroupMembers, expenseGroups, expenses, tripMedia, tripMembers, trips, users } from "@/models";
import { ensureDefaultGroup } from "@/services/expense-group.service";
import { deleteAllMediaObjectsForTrip } from "@/services/media.service";
import { createNotifications, notificationRecipients } from "@/services/notification.service";
import { publishNotification } from "@/services/realtime.service";
import { R2_BUCKET, r2 } from "@/storage/client";
import { PRESIGNED_VIEW_URL_EXPIRY_SECONDS } from "@/types";
import type { CreateTripResult, TripDetail, TripMemberRow, TripRow } from "@/types";
import { ForbiddenError, InvalidTripError, NotFoundError } from "@/utils/errors";

export async function getDisplayName(userId: string): Promise<string> {
  const [row] = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.name ?? row?.email ?? "Someone";
}

const MAX_TRIP_NAME_LENGTH = 100;

export interface TripDetailsInput {
  destination?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  currency?: string;
  coverGradient?: string;
  coverMediaId?: string | null;
  status?: "active" | "completed" | "archived";
}

const COVER_GRADIENTS = new Set(["teal", "ocean", "sunset", "slate"]);

function validateTripDetails(input: TripDetailsInput) {
  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    throw new InvalidTripError("End date must be after start date");
  }
  if (input.coverGradient && !COVER_GRADIENTS.has(input.coverGradient)) {
    throw new InvalidTripError("Invalid cover gradient");
  }
  if (input.currency && !/^[A-Z]{3}$/.test(input.currency)) {
    throw new InvalidTripError("Invalid currency");
  }
}

function normalizeTripName(rawName: string): string {
  const trimmed = rawName.trim().replace(/\s+/g, " ");
  return trimmed.slice(0, MAX_TRIP_NAME_LENGTH);
}

export async function createTrip(
  creatorUserId: string,
  rawName: string,
  details: TripDetailsInput = {},
): Promise<CreateTripResult> {
  const name = normalizeTripName(rawName);
  validateTripDetails(details);

  return db.transaction(async (tx) => {
    const [trip] = await tx
      .insert(trips)
      .values({
        name,
        createdByUserId: creatorUserId,
        destination: details.destination?.trim() || null,
        startDate: details.startDate || null,
        endDate: details.endDate || null,
        currency: details.currency ?? "INR",
        coverGradient: details.coverGradient ?? "teal",
      })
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
): Promise<Array<TripRow & { memberCount: number; spending: Array<{ currency: string; amount: number }>; coverUrl: string | null }>> {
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
  const coverIds = userTrips.map((row) => row.trip.coverMediaId).filter((id): id is string => Boolean(id));
  const [counts, spendingRows, covers] = await Promise.all([
    db.select({ tripId: tripMembers.tripId, count: count() })
      .from(tripMembers)
      .where(inArray(tripMembers.tripId, tripIds))
      .groupBy(tripMembers.tripId),
    // Main group only. Private groups are visible solely to their own members,
    // so folding their amounts into a trip-wide total would expose private
    // spending to every trip member on the trips list. Keeping it to the
    // default group also means the figure reads the same for everyone:
    // "what the trip shared", not "what I can see".
    db.select({ tripId: expenseGroups.tripId, currency: expenses.currency, amount: sum(expenses.amount) })
      .from(expenses)
      .innerJoin(expenseGroups, eq(expenses.expenseGroupId, expenseGroups.id))
      .where(
        and(
          inArray(expenseGroups.tripId, tripIds),
          eq(expenseGroups.isDefault, true),
          isNull(expenses.deletedAt),
        ),
      )
      .groupBy(expenseGroups.tripId, expenses.currency),
    coverIds.length === 0 ? Promise.resolve([]) : db
      .select({ id: tripMedia.id, objectKey: tripMedia.objectKey, mimeType: tripMedia.mimeType })
      .from(tripMedia)
      .where(and(inArray(tripMedia.id, coverIds), eq(tripMedia.status, "uploaded"))),
  ]);

  const countByTripId = new Map(counts.map((row) => [row.tripId, row.count]));
  const spendingByTripId = new Map<string, Array<{ currency: string; amount: number }>>();
  for (const row of spendingRows) {
    const spending = spendingByTripId.get(row.tripId) ?? [];
    spending.push({ currency: row.currency, amount: Number(row.amount ?? 0) });
    spendingByTripId.set(row.tripId, spending);
  }
  const coverUrls = new Map(await Promise.all(covers
    .filter((cover) => cover.mimeType.startsWith("image/"))
    .map(async (cover): Promise<[string, string | null]> => {
      try {
        const url = await getSignedUrl(r2, new GetObjectCommand({ Bucket: R2_BUCKET, Key: cover.objectKey }), {
          expiresIn: PRESIGNED_VIEW_URL_EXPIRY_SECONDS,
        });
        return [cover.id, url];
      } catch {
        return [cover.id, null];
      }
    })));

  return userTrips.map((row) => ({
    ...row.trip,
    memberCount: countByTripId.get(row.trip.id) ?? 0,
    spending: spendingByTripId.get(row.trip.id) ?? [],
    coverUrl: row.trip.coverMediaId ? coverUrls.get(row.trip.coverMediaId) ?? null : null,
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

export async function updateTripDetails(
  tripId: string,
  requesterId: string,
  details: TripDetailsInput,
): Promise<TripRow> {
  await requireOwnership(tripId, requesterId);

  if (details.coverMediaId) {
    const [cover] = await db
      .select({ id: tripMedia.id, mimeType: tripMedia.mimeType })
      .from(tripMedia)
      .where(and(eq(tripMedia.id, details.coverMediaId), eq(tripMedia.tripId, tripId), eq(tripMedia.status, "uploaded")))
      .limit(1);
    if (!cover || !cover.mimeType.startsWith("image/")) {
      throw new InvalidTripError("Cover image must be an uploaded trip photo");
    }
  }

  // The current-state read (to fill in whichever of startDate/endDate this
  // call didn't touch) and the write must see one consistent snapshot —
  // otherwise two concurrent requests that each change only ONE of the two
  // dates can both validate cleanly against the OLD value of the field they
  // didn't touch, and both write, landing the trip with endDate before
  // startDate even though neither request was individually invalid.
  // SERIALIZABLE isolation makes Postgres detect this exact "write skew"
  // pattern and abort the loser; we retry it against the now-current state.
  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await attemptUpdateTripDetails(tripId, details);
    } catch (err) {
      if (isSerializationFailure(err) && attempt < MAX_ATTEMPTS) continue;
      if (isSerializationFailure(err)) {
        throw new InvalidTripError("This change conflicts with another change that just happened — please try again.");
      }
      throw err;
    }
  }
  throw new Error("unreachable");
}

async function attemptUpdateTripDetails(tripId: string, details: TripDetailsInput): Promise<TripRow> {
  return db.transaction(
    async (tx) => {
      const [current] = await tx.select().from(trips).where(eq(trips.id, tripId)).limit(1);
      if (!current) throw new NotFoundError("Trip not found");
      validateTripDetails({
        ...details,
        startDate: details.startDate === undefined ? current.startDate : details.startDate,
        endDate: details.endDate === undefined ? current.endDate : details.endDate,
      });

      const [updated] = await tx
        .update(trips)
        .set({
          ...details,
          destination: details.destination === undefined ? undefined : details.destination?.trim() || null,
          updatedAt: new Date(),
        })
        .where(eq(trips.id, tripId))
        .returning();
      if (!updated) throw new NotFoundError("Trip not found");
      return updated;
    },
    { isolationLevel: "serializable" },
  );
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
