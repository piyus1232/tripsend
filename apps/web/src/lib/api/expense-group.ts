import { apiFetch } from "./client";

export interface ExpenseGroup {
  id: string;
  tripId: string;
  name: string;
  createdByUserId: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseGroupWithMemberCount extends ExpenseGroup {
  memberCount: number;
}

export function listExpenseGroups(
  tripId: string,
): Promise<{ groups: ExpenseGroupWithMemberCount[] }> {
  return apiFetch<{ groups: ExpenseGroupWithMemberCount[] }>(`/trips/${tripId}/expense-groups`);
}
