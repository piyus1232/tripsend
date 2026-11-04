import { apiFetch } from "./client";

export interface ExpenseGroup {
  id: string;
  tripId: string;
  name: string;
  createdByUserId: string | null;
  isDefault: boolean;
  /** Set once archived. Archived groups keep their history but leave the switcher. */
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseGroupWithMemberCount extends ExpenseGroup {
  memberCount: number;
}

export interface ExpenseGroupMember {
  userId: string;
  name: string | null;
  email: string;
}

export interface ExpenseGroupDetail extends ExpenseGroup {
  members: ExpenseGroupMember[];
}

export function listExpenseGroups(
  tripId: string,
  includeArchived = false,
): Promise<{ groups: ExpenseGroupWithMemberCount[] }> {
  const query = includeArchived ? "?includeArchived=true" : "";
  return apiFetch<{ groups: ExpenseGroupWithMemberCount[] }>(
    `/trips/${tripId}/expense-groups${query}`,
  );
}

export function getExpenseGroup(groupId: string): Promise<ExpenseGroupDetail> {
  return apiFetch<ExpenseGroupDetail>(`/expense-groups/${groupId}`);
}

export function createExpenseGroup(
  tripId: string,
  name: string,
  memberIds: string[],
): Promise<{ group: ExpenseGroup; members: { userId: string }[] }> {
  return apiFetch(`/trips/${tripId}/expense-groups`, {
    method: "POST",
    body: JSON.stringify({ name, memberIds }),
  });
}

export function renameExpenseGroup(groupId: string, name: string): Promise<ExpenseGroup> {
  return apiFetch<ExpenseGroup>(`/expense-groups/${groupId}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function addExpenseGroupMembers(
  groupId: string,
  userIds: string[],
): Promise<{ members: ExpenseGroupMember[] }> {
  return apiFetch(`/expense-groups/${groupId}/members`, {
    method: "POST",
    body: JSON.stringify({ userIds }),
  });
}

export function removeExpenseGroupMember(
  groupId: string,
  userId: string,
): Promise<{ removed: boolean }> {
  return apiFetch(`/expense-groups/${groupId}/members/${userId}`, { method: "DELETE" });
}

export function setExpenseGroupArchived(
  groupId: string,
  archived: boolean,
): Promise<ExpenseGroup> {
  return apiFetch<ExpenseGroup>(
    `/expense-groups/${groupId}/${archived ? "archive" : "unarchive"}`,
    { method: "POST" },
  );
}

/** Refused with 409 when the group still holds expenses — archive it instead. */
export function deleteExpenseGroup(groupId: string): Promise<{ deleted: boolean }> {
  return apiFetch(`/expense-groups/${groupId}`, { method: "DELETE" });
}
