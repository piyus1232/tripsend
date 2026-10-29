import { and, asc, count, desc, eq, exists, inArray, or } from "drizzle-orm";
import { db, type DbExecutor } from "@/db/client";
import { expenseGroupMembers, expenseGroups, tripMembers, trips, users } from "@/models";
import type {
  ExpenseGroupMemberRow,
  ExpenseGroupMemberSummary,
  ExpenseGroupRow,
  TripMemberRow,
} from "@/types";
import { ForbiddenError, InvalidExpenseGroupError, NotFoundError } from "@/utils/errors";

const DEFAULT_GROUP_NAME = "All members";
const MAX_NAME_LENGTH = 100;
const MAX_MEMBER_IDS = 100;

function normalizeGroupName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH);
}

// Trip-scoped membership check, mirroring the existing requireMembership
// pattern already used independently in media.service.ts/export.service.ts —
// 404 for a nonexistent trip, 403 for a trip that exists but isn't yours.
// This is the codebase's established convention for trip-scoped endpoints
// (distinct from assertCanAccessGroup's flat 404 for group-scoped access).
async function requireTripMembership(
  tripId: string,
  requesterId: string,
): Promise<TripMemberRow> {
  const [[trip], [membership]] = await Promise.all([
    db.select({ id: trips.id }).from(trips).where(eq(trips.id, tripId)).limit(1),
    db
      .select()
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, requesterId)))
      .limit(1),
  ]);

  if (!trip) {
    throw new NotFoundError("Trip not found");
  }
  if (!membership) {
    throw new ForbiddenError("You are not a member of this trip");
  }

  return membership;
}

export async function ensureDefaultGroup(
  executor: DbExecutor,
  tripId: string,
  createdByUserId: string,
): Promise<ExpenseGroupRow> {
  await executor
    .insert(expenseGroups)
    .values({ tripId, name: DEFAULT_GROUP_NAME, createdByUserId, isDefault: true })
    .onConflictDoNothing();

  const [group] = await executor
    .select()
    .from(expenseGroups)
    .where(and(eq(expenseGroups.tripId, tripId), eq(expenseGroups.isDefault, true)))
    .limit(1);

  if (!group) {
    throw new Error("Failed to ensure default expense group");
  }

  return group;
}

// Single combined query — group existence, current trip membership, and group
// visibility are checked together so "doesn't exist", "not a trip member", and
// "private group you're not in" are indistinguishable to the caller (same
// NotFoundError, same status, same body) per the spec's information-leak policy.
//
// Built with exists() + real subquery builders rather than raw sql template
// fragments: a hand-written `sql\`...\`` correlated subquery doesn't
// auto-qualify interpolated ${column} references with their table name, so a
// column shared by both the outer and inner table (e.g. tripId, or every
// table's own `id`) silently resolves against the wrong table inside the
// subquery's scope instead of correlating to the outer row. eq()-built
// subqueries always render both sides fully table-qualified.
export async function assertCanAccessGroup(
  groupId: string,
  requesterId: string,
): Promise<ExpenseGroupRow> {
  const isTripMember = exists(
    db
      .select({ id: tripMembers.id })
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, expenseGroups.tripId), eq(tripMembers.userId, requesterId))),
  );
  const isPrivateGroupMember = exists(
    db
      .select({ id: expenseGroupMembers.id })
      .from(expenseGroupMembers)
      .where(
        and(
          eq(expenseGroupMembers.expenseGroupId, expenseGroups.id),
          eq(expenseGroupMembers.userId, requesterId),
        ),
      ),
  );

  const [row] = await db
    .select({
      group: expenseGroups,
      isTripMember,
      isGroupMember: or(eq(expenseGroups.isDefault, true), isPrivateGroupMember)!,
    })
    .from(expenseGroups)
    .where(eq(expenseGroups.id, groupId))
    .limit(1);

  if (!row || !row.isTripMember || !row.isGroupMember) {
    throw new NotFoundError("Expense group not found");
  }

  return row.group;
}

// Reusable for future modules (expense edit/delete, group management) even
// though this module doesn't expose any management endpoints yet.
export async function assertCanManageGroup(
  groupId: string,
  requesterId: string,
): Promise<ExpenseGroupRow> {
  const group = await assertCanAccessGroup(groupId, requesterId);

  const [membership] = await db
    .select({ permissions: tripMembers.permissions })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, group.tripId), eq(tripMembers.userId, requesterId)))
    .limit(1);

  const isOwner = membership?.permissions === "owner";
  const isCreator = group.createdByUserId === requesterId;

  if (!isOwner && !isCreator) {
    throw new ForbiddenError("You cannot manage this expense group");
  }

  return group;
}

export async function createExpenseGroup(
  tripId: string,
  requesterId: string,
  rawName: string,
  rawMemberIds: string[] = [],
): Promise<{ group: ExpenseGroupRow; members: ExpenseGroupMemberRow[] }> {
  await requireTripMembership(tripId, requesterId);

  const name = normalizeGroupName(rawName);
  if (!name) {
    throw new InvalidExpenseGroupError("Group name cannot be empty");
  }

  const memberIds = Array.from(new Set(rawMemberIds)).filter((id) => id !== requesterId);
  if (memberIds.length > MAX_MEMBER_IDS) {
    throw new InvalidExpenseGroupError(`A group can have at most ${MAX_MEMBER_IDS} selected members`);
  }

  if (memberIds.length > 0) {
    const validMembers = await db
      .select({ userId: tripMembers.userId })
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), inArray(tripMembers.userId, memberIds)));

    if (validMembers.length !== memberIds.length) {
      throw new InvalidExpenseGroupError("One or more selected members are not part of this trip");
    }
  }

  const allMemberIds = [requesterId, ...memberIds];

  return db.transaction(async (tx) => {
    const [group] = await tx
      .insert(expenseGroups)
      .values({ tripId, name, createdByUserId: requesterId, isDefault: false })
      .returning();
    if (!group) {
      throw new Error("Failed to create expense group");
    }

    const members = await tx
      .insert(expenseGroupMembers)
      .values(allMemberIds.map((userId) => ({ expenseGroupId: group.id, tripId, userId })))
      .returning();

    return { group, members };
  });
}

export async function listExpenseGroups(
  tripId: string,
  requesterId: string,
): Promise<Array<ExpenseGroupRow & { memberCount: number }>> {
  await requireTripMembership(tripId, requesterId);

  const isGroupMember = exists(
    db
      .select({ id: expenseGroupMembers.id })
      .from(expenseGroupMembers)
      .where(
        and(
          eq(expenseGroupMembers.expenseGroupId, expenseGroups.id),
          eq(expenseGroupMembers.userId, requesterId),
        ),
      ),
  );

  const groups = await db
    .select({ group: expenseGroups })
    .from(expenseGroups)
    .where(and(eq(expenseGroups.tripId, tripId), or(eq(expenseGroups.isDefault, true), isGroupMember)))
    .orderBy(desc(expenseGroups.isDefault), asc(expenseGroups.createdAt));

  if (groups.length === 0) {
    return [];
  }

  const groupIds = groups.map((row) => row.group.id);
  const counts = await db
    .select({ expenseGroupId: expenseGroupMembers.expenseGroupId, count: count() })
    .from(expenseGroupMembers)
    .where(inArray(expenseGroupMembers.expenseGroupId, groupIds))
    .groupBy(expenseGroupMembers.expenseGroupId);
  const countByGroupId = new Map(counts.map((row) => [row.expenseGroupId, row.count]));

  return groups.map((row) => ({
    ...row.group,
    memberCount: countByGroupId.get(row.group.id) ?? 0,
  }));
}

// Current Main group member ids, for split calculation — same defensive
// inner-join-to-current-trip_members filter as getExpenseGroup's member list,
// parameterized by executor so it can run inside a transaction (Module 4's
// create/update-expense writes need this read to be part of the same tx).
export async function listCurrentGroupMemberIds(
  executor: DbExecutor,
  groupId: string,
): Promise<string[]> {
  const rows = await executor
    .select({ userId: expenseGroupMembers.userId })
    .from(expenseGroupMembers)
    .innerJoin(
      tripMembers,
      and(
        eq(tripMembers.tripId, expenseGroupMembers.tripId),
        eq(tripMembers.userId, expenseGroupMembers.userId),
      ),
    )
    .where(eq(expenseGroupMembers.expenseGroupId, groupId));

  return rows.map((row) => row.userId);
}

export async function getExpenseGroup(
  groupId: string,
  requesterId: string,
): Promise<{ group: ExpenseGroupRow; members: ExpenseGroupMemberSummary[] }> {
  const group = await assertCanAccessGroup(groupId, requesterId);

  // Inner-joined to current trip_members as a defensive read-time filter per
  // spec 7.3 ("members limited to users who are still current trip members") —
  // the composite CASCADE FK should already keep this in sync, but this makes
  // the guarantee explicit at the query that actually serves the response.
  const members = await db
    .select({ userId: users.id, name: users.name, email: users.email })
    .from(expenseGroupMembers)
    .innerJoin(users, eq(users.id, expenseGroupMembers.userId))
    .innerJoin(
      tripMembers,
      and(
        eq(tripMembers.tripId, expenseGroupMembers.tripId),
        eq(tripMembers.userId, expenseGroupMembers.userId),
      ),
    )
    .where(eq(expenseGroupMembers.expenseGroupId, groupId));

  return { group, members };
}
