import { describe, expect, it } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, mediaExportJobs, tripMedia, tripMembers } from "@/models";
import { createExpenseGroup, listCurrentGroupMemberIds, removeGroupMember } from "@/services/expense-group.service";
import { createExportJob } from "@/services/export.service";
import { generateInvite, joinViaInvite } from "@/services/invite.service";
import { startBoss } from "@/queue/boss";
import { createTrip } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

await startBoss();

async function addTripMember(tripId: string, userId: string) {
  await db.insert(tripMembers).values({ tripId, userId, permissions: "member" });
}

describe("removeGroupMember — concurrent requests", () => {
  it("two concurrent removals on a 2-member group never both succeed (group always keeps >= 1 member)", async () => {
    const owner = await createTestUser();
    const mate = await createTestUser();
    const { trip } = await createTrip(owner.id, "Group Race Trip");
    await addTripMember(trip.id, mate.id);

    const { group } = await createExpenseGroup(trip.id, owner.id, "Side trip", [mate.id]);
    // Exactly 2 members: owner (creator) and mate.

    const results = await Promise.allSettled([
      removeGroupMember(group.id, owner.id, owner.id),
      removeGroupMember(group.id, owner.id, mate.id),
    ]);

    const remaining = await listCurrentGroupMemberIds(db, group.id);
    // The documented invariant is "a group must keep at least one member" —
    // under a race, at most one of the two removals may actually succeed.
    expect(remaining.length).toBeGreaterThanOrEqual(1);

    const succeeded = results.filter((r) => r.status === "fulfilled").length;
    expect(succeeded).toBeLessThanOrEqual(1);
  });
});

describe("joinViaInvite — larger-scale concurrent redemption", () => {
  it("10 concurrent joiners against maxUses=3: exactly 3 succeed, count never overshoots", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Big Race Trip");
    const { token, invite } = await generateInvite(trip.id, owner.id);

    // generateInvite doesn't take maxUses, so set it directly for this test.
    const { tripInvites } = await import("@/models");
    await db.update(tripInvites).set({ maxUses: 3 }).where(eq(tripInvites.id, invite.id));

    const joiners = await Promise.all(Array.from({ length: 10 }, () => createTestUser()));
    const results = await Promise.allSettled(joiners.map((joiner) => joinViaInvite(token, joiner.id)));

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled).toHaveLength(3);

    const members = await db
      .select()
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, trip.id)));
    // owner + exactly 3 successful joiners, never more.
    expect(members).toHaveLength(4);

    const [finalInvite] = await db.select().from(tripInvites).where(eq(tripInvites.id, invite.id)).limit(1);
    expect(finalInvite?.usesCount).toBe(3);
  });
});

describe("createExportJob — concurrent requests", () => {
  it("two concurrent export requests from the same user never both become active", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Export Race Trip");
    await db.insert(tripMedia).values({
      tripId: trip.id,
      uploaderUserId: owner.id,
      objectKey: `test/${crypto.randomUUID()}.jpg`,
      originalFilename: "photo.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1000,
      status: "uploaded",
    });

    const results = await Promise.allSettled([
      createExportJob(trip.id, owner.id),
      createExportJob(trip.id, owner.id),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const activeJobs = await db
      .select()
      .from(mediaExportJobs)
      .where(
        and(eq(mediaExportJobs.tripId, trip.id), inArray(mediaExportJobs.status, ["queued", "processing"])),
      );
    expect(activeJobs).toHaveLength(1);
  });
});
