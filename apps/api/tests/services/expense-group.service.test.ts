import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, expenseGroups, tripMembers } from "@/models";
import {
  addGroupMembers,
  assertCanAccessGroup,
  createExpenseGroup,
  deleteExpenseGroup,
  ensureDefaultGroup,
  getExpenseGroup,
  listExpenseGroups,
  removeGroupMember,
  renameExpenseGroup,
  setExpenseGroupArchived,
} from "@/services/expense-group.service";
import { joinViaInvite, generateInvite } from "@/services/invite.service";
import { createExpense } from "@/services/expense.service";
import { createTrip, leaveTrip, removeMember } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

describe("createExpenseGroup", () => {
  it("lets a trip member create a group and always includes the creator", async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    const { trip } = await createTrip(owner.id, "Group Create Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: other.id, permissions: "member" });

    const { group, members } = await createExpenseGroup(trip.id, owner.id, "Dinner crew", [other.id]);

    expect(group.name).toBe("Dinner crew");
    expect(group.isDefault).toBe(false);
    expect(group.createdByUserId).toBe(owner.id);
    expect(members.map((m) => m.userId).sort()).toEqual([other.id, owner.id].sort());
  });

  it("includes the creator even when omitted from memberIds", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Creator Omitted Trip");

    const { members } = await createExpenseGroup(trip.id, owner.id, "Solo Group", []);

    expect(members).toHaveLength(1);
    expect(members[0]?.userId).toBe(owner.id);
  });

  it("dedupes duplicate memberIds into a single membership row", async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    const { trip } = await createTrip(owner.id, "Dedup Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: other.id, permissions: "member" });

    const { members } = await createExpenseGroup(trip.id, owner.id, "Dup Group", [
      other.id,
      other.id,
      other.id,
    ]);

    expect(members).toHaveLength(2);
  });

  it("rejects an empty or whitespace-only name", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Bad Name Trip");

    await expect(createExpenseGroup(trip.id, owner.id, "   ", [])).rejects.toMatchObject({
      status: 400,
    });
  });

  it("rejects a non-member of the trip", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Non Member Create Trip");

    await expect(createExpenseGroup(trip.id, outsider.id, "Nope", [])).rejects.toMatchObject({
      status: 403,
    });
  });

  it("throws NotFoundError for a non-existent trip", async () => {
    const user = await createTestUser();
    await expect(createExpenseGroup(crypto.randomUUID(), user.id, "Nope", [])).rejects.toMatchObject({
      status: 404,
    });
  });

  it("rejects members who aren't part of the trip, and persists nothing", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Cross Trip Member Trip");

    await expect(
      createExpenseGroup(trip.id, owner.id, "Bad Group", [outsider.id]),
    ).rejects.toMatchObject({ status: 400 });

    const groups = await db.select().from(expenseGroups).where(eq(expenseGroups.name, "Bad Group"));
    expect(groups).toHaveLength(0);
  });
});

describe("assertCanAccessGroup / getExpenseGroup", () => {
  it("is visible to a group member and invisible to a trip member who isn't in it", async () => {
    const owner = await createTestUser();
    const inGroup = await createTestUser();
    const notInGroup = await createTestUser();
    const { trip } = await createTrip(owner.id, "Private Group Trip");
    await db.insert(tripMembers).values([
      { tripId: trip.id, userId: inGroup.id, permissions: "member" },
      { tripId: trip.id, userId: notInGroup.id, permissions: "member" },
    ]);

    const { group } = await createExpenseGroup(trip.id, owner.id, "Just Us", [inGroup.id]);

    await expect(assertCanAccessGroup(group.id, owner.id)).resolves.toBeDefined();
    await expect(assertCanAccessGroup(group.id, inGroup.id)).resolves.toBeDefined();
    await expect(assertCanAccessGroup(group.id, notInGroup.id)).rejects.toMatchObject({ status: 404 });
  });

  it("gives identical 404 for a non-existent group and a group you can't access", async () => {
    const owner = await createTestUser();
    const notInGroup = await createTestUser();
    const { trip } = await createTrip(owner.id, "Identical 404 Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: notInGroup.id, permissions: "member" });
    const { group } = await createExpenseGroup(trip.id, owner.id, "Secret Group", []);

    let realGroupError: unknown;
    try {
      await assertCanAccessGroup(group.id, notInGroup.id);
    } catch (err) {
      realGroupError = err;
    }

    let fakeGroupError: unknown;
    try {
      await assertCanAccessGroup(crypto.randomUUID(), notInGroup.id);
    } catch (err) {
      fakeGroupError = err;
    }

    expect(realGroupError).toMatchObject({ status: 404, message: "Expense group not found" });
    expect(fakeGroupError).toMatchObject({ status: 404, message: "Expense group not found" });
  });

  it("a user from a different trip cannot access a group even with a valid ID", async () => {
    const ownerA = await createTestUser();
    const { trip: tripA } = await createTrip(ownerA.id, "Trip A");
    const { group } = await createExpenseGroup(tripA.id, ownerA.id, "A's Group", []);

    const ownerB = await createTestUser();
    await createTrip(ownerB.id, "Trip B");

    await expect(assertCanAccessGroup(group.id, ownerB.id)).rejects.toMatchObject({ status: 404 });
  });

  it("returns members limited to current trip members only", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Group Detail Trip");

    const { group } = await createExpenseGroup(trip.id, owner.id, "Detail Group", []);
    const { members } = await getExpenseGroup(group.id, owner.id);

    expect(members).toHaveLength(1);
    expect(members[0]?.userId).toBe(owner.id);
  });
});

describe("listExpenseGroups", () => {
  it("excludes private groups the requester isn't a member of", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "List Isolation Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    await createExpenseGroup(trip.id, owner.id, "Owner Private Group", []);

    const groups = await listExpenseGroups(trip.id, member.id);

    expect(groups.some((g) => g.isDefault)).toBe(true);
    expect(groups.some((g) => g.name === "Owner Private Group")).toBe(false);
  });

  it("rejects a non-member of the trip", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "List Non Member Trip");

    await expect(listExpenseGroups(trip.id, outsider.id)).rejects.toMatchObject({ status: 403 });
  });

  it("lists the default group first, then by createdAt, with correct member counts", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "List Order Trip");
    await createExpenseGroup(trip.id, owner.id, "Second Group", []);

    const groups = await listExpenseGroups(trip.id, owner.id);

    expect(groups[0]?.isDefault).toBe(true);
    expect(groups[0]?.memberCount).toBe(1);
    expect(groups[1]?.name).toBe("Second Group");
    expect(groups[1]?.memberCount).toBe(1);
  });
});

describe("cross-trip & membership integrity (DB-level)", () => {
  it("a direct insert of a cross-trip member violates the composite FK", async () => {
    const ownerA = await createTestUser();
    const { trip: tripA } = await createTrip(ownerA.id, "FK Trip A");
    const { group } = await createExpenseGroup(tripA.id, ownerA.id, "FK Group", []);

    const ownerB = await createTestUser();
    const { trip: tripB } = await createTrip(ownerB.id, "FK Trip B");

    await expect(
      (async () => {
        await db.insert(expenseGroupMembers).values({
          expenseGroupId: group.id,
          tripId: tripA.id,
          userId: ownerB.id, // ownerB is a member of tripB, not tripA
        });
      })(),
    ).rejects.toThrow();
  });

  it("a duplicate (expenseGroupId, userId) insert violates the unique constraint", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Dup Member Trip");
    const { group } = await createExpenseGroup(trip.id, owner.id, "Dup Member Group", []);

    await expect(
      (async () => {
        await db.insert(expenseGroupMembers).values({
          expenseGroupId: group.id,
          tripId: trip.id,
          userId: owner.id,
        });
      })(),
    ).rejects.toThrow();
  });

  it("a second default group for the same trip violates the partial unique index", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Second Default Trip");

    await expect(
      (async () => {
        await db.insert(expenseGroups).values({
          tripId: trip.id,
          name: "Another Default",
          createdByUserId: owner.id,
          isDefault: true,
        });
      })(),
    ).rejects.toThrow();
  });

  it("rolls back the whole transaction if member assignment fails", async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    const { trip } = await createTrip(owner.id, "Rollback Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: other.id, permissions: "member" });
    const groupName = `Rollback Group ${crypto.randomUUID()}`;

    await expect(
      db.transaction(async (tx) => {
        const [group] = await tx
          .insert(expenseGroups)
          .values({ tripId: trip.id, name: groupName, createdByUserId: owner.id, isDefault: false })
          .returning();
        if (!group) throw new Error("insert failed");

        // Force a failure: insert a member row with an invalid cross-trip user.
        const outsider = await createTestUser();
        await tx.insert(expenseGroupMembers).values({
          expenseGroupId: group.id,
          tripId: trip.id,
          userId: outsider.id, // not a member of `trip` — violates composite FK
        });
      }),
    ).rejects.toThrow();

    const persisted = await db.select().from(expenseGroups).where(eq(expenseGroups.name, groupName));
    expect(persisted).toHaveLength(0);
  });
});

describe("ensureDefaultGroup concurrency", () => {
  it("concurrent calls result in exactly one default group", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Concurrent Default Trip");

    // trip already has a default group from createTrip — delete it to simulate
    // racing to create the first one, matching the spec's concurrency test.
    await db.delete(expenseGroups).where(and(eq(expenseGroups.tripId, trip.id), eq(expenseGroups.isDefault, true)));

    const results = await Promise.all(
      Array.from({ length: 5 }, () => ensureDefaultGroup(db, trip.id, owner.id)),
    );

    const uniqueIds = new Set(results.map((g) => g.id));
    expect(uniqueIds.size).toBe(1);

    const defaultGroups = await db
      .select()
      .from(expenseGroups)
      .where(and(eq(expenseGroups.tripId, trip.id), eq(expenseGroups.isDefault, true)));
    expect(defaultGroups).toHaveLength(1);
  });
});

describe("lifecycle", () => {
  it("a new trip has exactly one default group containing the creator", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Lifecycle Create Trip");

    const groups = await listExpenseGroups(trip.id, owner.id);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.isDefault).toBe(true);

    const members = await db
      .select()
      .from(expenseGroupMembers)
      .where(eq(expenseGroupMembers.expenseGroupId, groups[0]!.id));
    expect(members).toHaveLength(1);
    expect(members[0]?.userId).toBe(owner.id);
  });

  it("accepting an invite adds the new member to the default group", async () => {
    const owner = await createTestUser();
    const joiner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Lifecycle Invite Trip");
    const { token } = await generateInvite(trip.id, owner.id);

    await joinViaInvite(token, joiner.id);

    const [defaultGroup] = await db
      .select()
      .from(expenseGroups)
      .where(and(eq(expenseGroups.tripId, trip.id), eq(expenseGroups.isDefault, true)));
    const membership = await db
      .select()
      .from(expenseGroupMembers)
      .where(
        and(
          eq(expenseGroupMembers.expenseGroupId, defaultGroup!.id),
          eq(expenseGroupMembers.userId, joiner.id),
        ),
      );
    expect(membership).toHaveLength(1);
  });

  it("a duplicate join (retry) does not create a duplicate default-group membership", async () => {
    const owner = await createTestUser();
    const joiner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Duplicate Join Trip");
    const { token } = await generateInvite(trip.id, owner.id);

    await joinViaInvite(token, joiner.id);
    await joinViaInvite(token, joiner.id);

    const [defaultGroup] = await db
      .select()
      .from(expenseGroups)
      .where(and(eq(expenseGroups.tripId, trip.id), eq(expenseGroups.isDefault, true)));
    const membership = await db
      .select()
      .from(expenseGroupMembers)
      .where(
        and(
          eq(expenseGroupMembers.expenseGroupId, defaultGroup!.id),
          eq(expenseGroupMembers.userId, joiner.id),
        ),
      );
    expect(membership).toHaveLength(1);
  });

  it("removing a member immediately revokes access to all groups in the trip, via CASCADE", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Removal Revocation Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    const { group } = await createExpenseGroup(trip.id, owner.id, "Private Before Removal", [member.id]);

    await removeMember(trip.id, owner.id, member.id);

    const remainingMemberships = await db
      .select()
      .from(expenseGroupMembers)
      .where(eq(expenseGroupMembers.userId, member.id));
    expect(remainingMemberships).toHaveLength(0);

    await expect(listExpenseGroups(trip.id, member.id)).rejects.toMatchObject({ status: 403 });
    await expect(assertCanAccessGroup(group.id, member.id)).rejects.toMatchObject({ status: 404 });
  });

  it("a user who leaves and rejoins gets the default group again but not old private groups", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Rejoin Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    const { group: privateGroup } = await createExpenseGroup(trip.id, owner.id, "Old Private Group", [
      member.id,
    ]);

    await leaveTrip(trip.id, member.id);
    const { token } = await generateInvite(trip.id, owner.id);
    await joinViaInvite(token, member.id);

    const [defaultGroup] = await db
      .select()
      .from(expenseGroups)
      .where(and(eq(expenseGroups.tripId, trip.id), eq(expenseGroups.isDefault, true)));
    const defaultMembership = await db
      .select()
      .from(expenseGroupMembers)
      .where(
        and(
          eq(expenseGroupMembers.expenseGroupId, defaultGroup!.id),
          eq(expenseGroupMembers.userId, member.id),
        ),
      );
    expect(defaultMembership).toHaveLength(1);

    const oldPrivateMembership = await db
      .select()
      .from(expenseGroupMembers)
      .where(
        and(
          eq(expenseGroupMembers.expenseGroupId, privateGroup.id),
          eq(expenseGroupMembers.userId, member.id),
        ),
      );
    expect(oldPrivateMembership).toHaveLength(0);
  });
});

async function tripWithPrivateGroup(name = "Managed") {
  const owner = await createTestUser();
  const mate = await createTestUser();
  const outsider = await createTestUser();
  const { trip } = await createTrip(owner.id, name + " Trip");
  const [main] = await db
    .select()
    .from(expenseGroups)
    .where(and(eq(expenseGroups.tripId, trip.id), eq(expenseGroups.isDefault, true)))
    .limit(1);
  for (const u of [mate, outsider]) {
    await db.insert(tripMembers).values({ tripId: trip.id, userId: u.id, permissions: "member" });
    await db.insert(expenseGroupMembers).values({ expenseGroupId: main!.id, tripId: trip.id, userId: u.id });
  }
  const { group } = await createExpenseGroup(trip.id, owner.id, name, [mate.id]);
  return { owner, mate, outsider, trip, main: main!, group };
}

describe("renameExpenseGroup", () => {
  it("renames a private group", async () => {
    const { owner, group } = await tripWithPrivateGroup("Rename");
    const updated = await renameExpenseGroup(group.id, owner.id, "  Bike   Crew  ");
    expect(updated.name).toBe("Bike Crew");
  });

  it("refuses to rename the trip's main group", async () => {
    const { owner, main } = await tripWithPrivateGroup("RenameMain");
    await expect(renameExpenseGroup(main.id, owner.id, "Nope")).rejects.toMatchObject({ status: 400 });
  });

  it("refuses a member who neither created the group nor owns the trip", async () => {
    const { mate, group } = await tripWithPrivateGroup("RenameAuth");
    await expect(renameExpenseGroup(group.id, mate.id, "Nope")).rejects.toMatchObject({ status: 403 });
  });
});

describe("addGroupMembers / removeGroupMember", () => {
  it("adds a trip member and is idempotent", async () => {
    const { owner, outsider, group } = await tripWithPrivateGroup("Add");
    const members = await addGroupMembers(group.id, owner.id, [outsider.id]);
    expect(members.map((m) => m.userId)).toContain(outsider.id);

    const again = await addGroupMembers(group.id, owner.id, [outsider.id]);
    expect(again.filter((m) => m.userId === outsider.id)).toHaveLength(1);
  });

  it("refuses someone who is not in the parent trip", async () => {
    const { owner, group } = await tripWithPrivateGroup("AddStranger");
    const stranger = await createTestUser();
    await expect(addGroupMembers(group.id, owner.id, [stranger.id])).rejects.toMatchObject({
      status: 400,
    });
  });

  it("removes a member without touching their historical splits", async () => {
    const { owner, mate, group } = await tripWithPrivateGroup("Remove");
    await createExpense(group.id, owner.id, {
      description: "Shared cab",
      amount: 1000,
      currency: "INR",
      category: "transport",
      paidByUserId: owner.id,
    });

    await removeGroupMember(group.id, owner.id, mate.id);

    const { members } = await getExpenseGroup(group.id, owner.id);
    expect(members.map((m) => m.userId)).not.toContain(mate.id);

    // Their 500 share survives, so the ledger still balances.
    const { getMainGroupBalances } = await import("@/services/balance.service");
    const balances = await getMainGroupBalances(group.id, owner.id);
    const gone = balances[0]?.members.find((m) => m.userId === mate.id);
    expect(gone?.netBalance).toBe(-500);
    expect(gone?.isCurrentMember).toBe(false);
  });

  it("keeps at least one member", async () => {
    const { owner, mate, group } = await tripWithPrivateGroup("LastMember");
    await removeGroupMember(group.id, owner.id, mate.id);
    await expect(removeGroupMember(group.id, owner.id, owner.id)).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe("archive / delete", () => {
  it("hides an archived group from the list unless asked for", async () => {
    const { owner, trip, group } = await tripWithPrivateGroup("Archive");
    await setExpenseGroupArchived(group.id, owner.id, true);

    const visible = await listExpenseGroups(trip.id, owner.id);
    expect(visible.map((g) => g.id)).not.toContain(group.id);

    const all = await listExpenseGroups(trip.id, owner.id, true);
    expect(all.map((g) => g.id)).toContain(group.id);

    await setExpenseGroupArchived(group.id, owner.id, false);
    const back = await listExpenseGroups(trip.id, owner.id);
    expect(back.map((g) => g.id)).toContain(group.id);
  });

  it("deletes an empty private group", async () => {
    const { owner, group } = await tripWithPrivateGroup("DeleteEmpty");
    await deleteExpenseGroup(group.id, owner.id);
    const [row] = await db.select().from(expenseGroups).where(eq(expenseGroups.id, group.id));
    expect(row).toBeUndefined();
  });

  it("refuses to delete a group that holds financial history", async () => {
    const { owner, group } = await tripWithPrivateGroup("DeleteFull");
    const expense = await createExpense(group.id, owner.id, {
      description: "Lunch",
      amount: 200,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    await expect(deleteExpenseGroup(group.id, owner.id)).rejects.toMatchObject({ status: 409 });

    // Still refused after a soft delete — the row is retained history, and the
    // CASCADE would destroy it for good.
    const { deleteExpense } = await import("@/services/expense.service");
    await deleteExpense(expense.id, owner.id);
    await expect(deleteExpenseGroup(group.id, owner.id)).rejects.toMatchObject({ status: 409 });
  });

  it("refuses to delete or archive the main group", async () => {
    const { owner, main } = await tripWithPrivateGroup("DeleteMain");
    await expect(deleteExpenseGroup(main.id, owner.id)).rejects.toMatchObject({ status: 400 });
    await expect(setExpenseGroupArchived(main.id, owner.id, true)).rejects.toMatchObject({
      status: 400,
    });
  });
});
