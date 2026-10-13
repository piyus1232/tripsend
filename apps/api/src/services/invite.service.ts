import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { tripInvites, tripMembers, trips } from "@/models";
import type { GenerateInviteResult, JoinViaInviteResult } from "@/types";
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

  return db.transaction(async (tx) => {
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
      };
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

    await tx
      .update(tripInvites)
      .set({ usesCount: invite.usesCount + 1 })
      .where(eq(tripInvites.id, invite.id));

    return { tripId: invite.tripId, membership, alreadyMember: false };
  });
}
