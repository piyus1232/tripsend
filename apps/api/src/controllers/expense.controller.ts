import {
  createExpense,
  deleteExpense,
  getExpense,
  getExpenseHistory,
  listExpenses,
  updateExpense,
} from "@/services/expense.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export async function createExpenseHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
  body: {
    description: string;
    amount: number;
    currency: string;
    category: string;
    paidByUserId: string;
    expenseDate?: string;
  };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const expense = await createExpense(params.groupId, user.id, body);
  return ok(expense);
}

export async function listExpensesHandler({
  user,
  params,
  query,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
  query: { cursor?: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await listExpenses(params.groupId, user.id, query.cursor);
  return ok(result);
}

export async function getExpenseHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { expenseId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const expense = await getExpense(params.expenseId, user.id);
  return ok(expense);
}

export async function updateExpenseHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { expenseId: string };
  body: {
    description: string;
    amount: number;
    currency: string;
    category: string;
    paidByUserId: string;
    expenseDate?: string;
  };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const expense = await updateExpense(params.expenseId, user.id, body);
  return ok(expense);
}

export async function deleteExpenseHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { expenseId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await deleteExpense(params.expenseId, user.id);
  return ok({ deleted: true });
}

export async function getExpenseHistoryHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { expenseId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const history = await getExpenseHistory(params.expenseId, user.id);
  return ok({ history });
}
