import {
  addGroupMembers,
  createExpenseGroup,
  deleteExpenseGroup,
  getExpenseGroup,
  listExpenseGroups,
  removeGroupMember,
  renameExpenseGroup,
  setExpenseGroupArchived,
} from "@/services/expense-group.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export async function createExpenseGroupHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
  body: { name: string; memberIds?: string[] };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const { group, members } = await createExpenseGroup(
    params.tripId,
    user.id,
    body.name,
    body.memberIds ?? [],
  );
  return ok({ group, members });
}

export async function listExpenseGroupsHandler({
  user,
  params,
  query,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
  query: { includeArchived?: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const groups = await listExpenseGroups(params.tripId, user.id, query.includeArchived === "true");
  return ok({ groups });
}

export async function getExpenseGroupHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const { group, members } = await getExpenseGroup(params.groupId, user.id);
  return ok({ ...group, members });
}

export async function renameExpenseGroupHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
  body: { name: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const group = await renameExpenseGroup(params.groupId, user.id, body.name);
  return ok(group);
}

export async function addGroupMembersHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
  body: { userIds: string[] };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const members = await addGroupMembers(params.groupId, user.id, body.userIds);
  return ok({ members });
}

export async function removeGroupMemberHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string; userId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await removeGroupMember(params.groupId, user.id, params.userId);
  return ok({ removed: true });
}

export async function archiveExpenseGroupHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const group = await setExpenseGroupArchived(params.groupId, user.id, true);
  return ok(group);
}

export async function unarchiveExpenseGroupHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const group = await setExpenseGroupArchived(params.groupId, user.id, false);
  return ok(group);
}

export async function deleteExpenseGroupHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await deleteExpenseGroup(params.groupId, user.id);
  return ok({ deleted: true });
}
