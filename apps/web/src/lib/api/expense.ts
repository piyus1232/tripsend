import { apiFetch } from "./client";

export const EXPENSE_CATEGORIES = [
  "food",
  "accommodation",
  "transport",
  "activities",
  "shopping",
  "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

// Mirrors apps/api/src/types/expense.types.ts — no shared package between
// web/api, so keep these two in sync by hand.
export const MAX_EXPENSE_AMOUNT_MINOR_UNITS = 100_000_000;
export const MAX_EXPENSE_DESCRIPTION_LENGTH = 200;

export interface ExpenseParticipant {
  userId: string;
  name: string | null;
  email: string;
}

export interface ExpenseSplitShare extends ExpenseParticipant {
  shareAmount: number;
}

export interface Expense {
  id: string;
  expenseGroupId: string;
  description: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  expenseDate: string;
  paidByUserId: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  // Empty for expenses created before splitting existed (Modules 2/3) — never
  // fabricated after the fact. Always non-empty for anything created since.
  splits: ExpenseSplitShare[];
}

export interface ExpenseWithParticipants extends Expense {
  paidBy: ExpenseParticipant;
  createdBy: ExpenseParticipant;
}

export interface CreateExpenseInput {
  description: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  paidByUserId: string;
  expenseDate?: string;
}

export function createExpense(groupId: string, input: CreateExpenseInput): Promise<Expense> {
  return apiFetch<Expense>(`/expense-groups/${groupId}/expenses`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function listExpenses(
  groupId: string,
  cursor?: string,
): Promise<{ items: ExpenseWithParticipants[]; nextCursor: string | null }> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return apiFetch<{ items: ExpenseWithParticipants[]; nextCursor: string | null }>(
    `/expense-groups/${groupId}/expenses${query}`,
  );
}

export function getExpense(expenseId: string): Promise<ExpenseWithParticipants> {
  return apiFetch<ExpenseWithParticipants>(`/expenses/${expenseId}`);
}

export type UpdateExpenseInput = CreateExpenseInput;

export function updateExpense(expenseId: string, input: UpdateExpenseInput): Promise<Expense> {
  return apiFetch<Expense>(`/expenses/${expenseId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteExpense(expenseId: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/expenses/${expenseId}`, {
    method: "DELETE",
  });
}
