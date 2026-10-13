import { createHash } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { tripInvites, tripMembers } from "@/models";
import { generateInvite, joinViaInvite } from "@/services/invite.service";
import { createTrip } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

async function insertRawInvite(
  tripId: string,
  createdByUserId: string,
  overrides: Partial<{
    expiresAt: Date;
    revokedAt: Date | null;
    maxUses: number | null;
    usesCount: number;
  }> = {},
) {
  const rawToken = crypto.randomUUID();
  const [invite] = await db
    .insert(tripInvites)
    .values({
      tripId,
      createdByUserId,
      tokenHash: hashToken(rawToken),
      expiresAt: overrides.expiresAt ?? new Date(Date.now() + 60_000),
      revokedAt: overrides.revokedAt ?? null,
      maxUses: overrides.maxUses ?? null,
      usesCount: overrides.usesCount ?? 0,
    })
    .returning();

  if (!invite) throw new Error("failed to insert raw invite");
  return { rawToken, invite };
}

describe("generateInvite", () => {
  it("throws NotFoundError for a non-existent trip", async () => {
    const user = await createTestUser();
    await expect(generateInvite(crypto.randomUUID(), user.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("throws ForbiddenError when the requester is not a trip member", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Members Only Trip");

    await expect(generateInvite(trip.id, outsider.id)).rejects.toMatchObject({
      status: 403,
    });
  });

  it("lets any existing member generate an invite and never stores the raw token", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Shared Invite Trip");

    const { token, invite } = await generateInvite(trip.id, owner.id);

    expect(token).toBeTruthy();
    expect((invite as { tokenHash?: string }).tokenHash).toBeUndefined();

    const [stored] = await db
      .select()
      .from(tripInvites)
      .where(eq(tripInvites.id, invite.id))
      .limit(1);

    expect(stored?.tokenHash).not.toBe(token);
    expect(stored?.tokenHash).toBe(hashToken(token));
  });
});

describe("joinViaInvite", () => {
  it("adds the user as a member with the default 'member' role", async () => {
    const owner = await createTestUser();
    const joiner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Join Me Trip");
    const { token } = await generateInvite(trip.id, owner.id);

    const result = await joinViaInvite(token, joiner.id);

    expect(result.tripId).toBe(trip.id);
    expect(result.alreadyMember).toBe(false);
    expect(result.membership.permissions).toBe("member");
  });

  it("rejects an invalid token", async () => {
    const user = await createTestUser();
    await expect(joinViaInvite("not-a-real-token", user.id)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("rejects an expired invite", async () => {
    const owner = await createTestUser();
    const joiner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Expired Trip");
    const { rawToken } = await insertRawInvite(trip.id, owner.id, {
      expiresAt: new Date(Date.now() - 60_000),
    });

    await expect(joinViaInvite(rawToken, joiner.id)).rejects.toMatchObject({ status: 410 });
  });

  it("rejects a revoked invite", async () => {
    const owner = await createTestUser();
    const joiner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Revoked Trip");
    const { rawToken } = await insertRawInvite(trip.id, owner.id, {
      revokedAt: new Date(),
    });

    await expect(joinViaInvite(rawToken, joiner.id)).rejects.toMatchObject({ status: 410 });
  });

  it("rejects an exhausted invite", async () => {
    const owner = await createTestUser();
    const joiner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Exhausted Trip");
    const { rawToken } = await insertRawInvite(trip.id, owner.id, {
      maxUses: 1,
      usesCount: 1,
    });

    await expect(joinViaInvite(rawToken, joiner.id)).rejects.toMatchObject({ status: 410 });
  });

  it("is idempotent for a user who already joined", async () => {
    const owner = await createTestUser();
    const joiner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Idempotent Trip");
    const { token } = await generateInvite(trip.id, owner.id);

    const first = await joinViaInvite(token, joiner.id);
    const second = await joinViaInvite(token, joiner.id);

    expect(first.alreadyMember).toBe(false);
    expect(second.alreadyMember).toBe(true);
    expect(second.membership.id).toBe(first.membership.id);

    const memberships = await db
      .select()
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, trip.id), eq(tripMembers.userId, joiner.id)));

    expect(memberships).toHaveLength(1);
  });

  it("does not exceed the usage limit under concurrent joins", async () => {
    const owner = await createTestUser();
    const [joinerA, joinerB] = await Promise.all([createTestUser(), createTestUser()]);
    const { trip } = await createTrip(owner.id, "Race Trip");
    const { rawToken, invite } = await insertRawInvite(trip.id, owner.id, { maxUses: 1 });

    const results = await Promise.allSettled([
      joinViaInvite(rawToken, joinerA!.id),
      joinViaInvite(rawToken, joinerB!.id),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const [finalInvite] = await db
      .select()
      .from(tripInvites)
      .where(eq(tripInvites.id, invite.id))
      .limit(1);

    expect(finalInvite?.usesCount).toBe(1);
  });

  it("does not create duplicate memberships under concurrent joins by the same user", async () => {
    const owner = await createTestUser();
    const joiner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Double Join Trip");
    const { token } = await generateInvite(trip.id, owner.id);

    const results = await Promise.allSettled([
      joinViaInvite(token, joiner.id),
      joinViaInvite(token, joiner.id),
    ]);

    expect(results.every((r) => r.status === "fulfilled")).toBe(true);

    const memberships = await db
      .select()
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, trip.id), eq(tripMembers.userId, joiner.id)));

    expect(memberships).toHaveLength(1);
  });
});
