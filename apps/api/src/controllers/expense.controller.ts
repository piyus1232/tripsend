import { createExpense, getExpense, listExpenses } from "@/services/expense.service";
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
