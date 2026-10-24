import {
  createExpenseGroup,
  getExpenseGroup,
  listExpenseGroups,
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
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const groups = await listExpenseGroups(params.tripId, user.id);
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
