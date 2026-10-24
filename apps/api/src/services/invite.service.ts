import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, tripInvites, tripMembers, trips, users } from "@/models";
import { ensureDefaultGroup } from "@/services/expense-group.service";
import { createNotifications } from "@/services/notification.service";
import { publishNotification } from "@/services/realtime.service";
import type { GenerateInviteResult, JoinViaInviteResult, NotificationRow } from "@/types";
import {
  ForbiddenError,
  InvalidInviteError,
  InviteExhaustedError,
  InviteExpiredError,
  InviteRevokedError,
  NotFoundError,
} from "@/utils/errors";

const INVITE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export async function generateInvite(
  tripId: string,
  requesterUserId: string,
): Promise<GenerateInviteResult> {
  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) {
    throw new NotFoundError("Trip not found");
  }

  const [membership] = await db
    .select()
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, requesterUserId)))
    .limit(1);
  if (!membership) {
    throw new ForbiddenError("You are not a member of this trip");
  }

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + INVITE_EXPIRY_MS);

  const [invite] = await db
    .insert(tripInvites)
    .values({
      tripId,
      createdByUserId: requesterUserId,
      tokenHash,
      expiresAt,
    })
    .returning();

  if (!invite) {
    throw new Error("Failed to create invite");
  }

  return {
    invite: {
      id: invite.id,
      tripId: invite.tripId,
      expiresAt: invite.expiresAt,
      maxUses: invite.maxUses,
      usesCount: invite.usesCount,
      createdAt: invite.createdAt,
    },
    token: rawToken,
  };
}

export async function joinViaInvite(
  rawToken: string,
  userId: string,
): Promise<JoinViaInviteResult> {
  const tokenHash = hashToken(rawToken);

  const result = await db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(tripInvites)
      .where(eq(tripInvites.tokenHash, tokenHash))
      .for("update")
      .limit(1);

    if (!invite) {
      throw new InvalidInviteError();
    }

    if (invite.revokedAt) {
      throw new InviteRevokedError();
    }

    if (invite.expiresAt.getTime() < Date.now()) {
      throw new InviteExpiredError();
    }

    if (invite.maxUses !== null && invite.usesCount >= invite.maxUses) {
      throw new InviteExhaustedError();
    }

    const [existingMembership] = await tx
      .select()
      .from(tripMembers)
      .where(
        and(eq(tripMembers.tripId, invite.tripId), eq(tripMembers.userId, userId)),
      )
      .limit(1);

    if (existingMembership) {
      return {
        tripId: invite.tripId,
        membership: existingMembership,
        alreadyMember: true,
        notifications: [] as NotificationRow[],
      };
    }

    // Capture existing members before inserting the new one, so the joiner is
    // naturally excluded from their own "joined" notification.
    const existingMembers = await tx
      .select({ userId: tripMembers.userId })
      .from(tripMembers)
      .where(eq(tripMembers.tripId, invite.tripId));

    const [trip] = await tx.select().from(trips).where(eq(trips.id, invite.tripId)).limit(1);
    if (!trip) {
      throw new NotFoundError("Trip not found");
    }

    const [membership] = await tx
      .insert(tripMembers)
      .values({
        tripId: invite.tripId,
        userId,
        permissions: "member",
      })
      .onConflictDoNothing()
      .returning();

    if (!membership) {
      throw new Error("Failed to create membership");
    }

    const defaultGroup = await ensureDefaultGroup(tx, invite.tripId, trip.createdByUserId);
    await tx
      .insert(expenseGroupMembers)
      .values({ expenseGroupId: defaultGroup.id, tripId: invite.tripId, userId })
      .onConflictDoNothing();

    await tx
      .update(tripInvites)
      .set({ usesCount: invite.usesCount + 1 })
      .where(eq(tripInvites.id, invite.id));

    const [actor] = await tx
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const notifications = await createNotifications(tx, {
      recipientUserIds: existingMembers.map((member) => member.userId),
      type: "trip_member_joined",
      actorUserId: userId,
      tripId: invite.tripId,
      payload: {
        tripName: trip?.name ?? "the trip",
        actorDisplayName: actor?.name ?? actor?.email ?? "Someone",
      },
    });

    return { tripId: invite.tripId, membership, alreadyMember: false, notifications };
  });

  for (const notification of result.notifications) {
    publishNotification(notification.recipientUserId, notification);
  }

  return { tripId: result.tripId, membership: result.membership, alreadyMember: result.alreadyMember };
}
