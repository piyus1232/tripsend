import { Elysia, t } from "elysia";
import {
  createExpenseHandler,
  deleteExpenseHandler,
  getExpenseHandler,
  getExpenseHistoryHandler,
  listExpensesHandler,
  updateExpenseHandler,
} from "@/controllers/expense.controller";
import { requireAuth } from "@/middleware/auth.middleware";
import { EXPENSE_CATEGORIES, MAX_EXPENSE_AMOUNT_MINOR_UNITS, MAX_EXPENSE_DESCRIPTION_LENGTH } from "@/types";

const expenseBody = t.Object({
  description: t.String({ minLength: 1, maxLength: MAX_EXPENSE_DESCRIPTION_LENGTH }),
  amount: t.Integer({ minimum: 1, maximum: MAX_EXPENSE_AMOUNT_MINOR_UNITS }),
  currency: t.String({ pattern: "^[A-Z]{3}$" }),
  category: t.Union(EXPENSE_CATEGORIES.map((category) => t.Literal(category))),
  paidByUserId: t.String({ format: "uuid" }),
  expenseDate: t.Optional(t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" })),
});

export const expenseRoutes = new Elysia()
  .use(requireAuth)
  .post("/expense-groups/:groupId/expenses", createExpenseHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
    body: expenseBody,
  })
  .get("/expense-groups/:groupId/expenses", listExpensesHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
    query: t.Object({
      cursor: t.Optional(t.String({ maxLength: 512 })),
    }),
  })
  .get("/expenses/:expenseId", getExpenseHandler, {
    params: t.Object({
      expenseId: t.String({ format: "uuid" }),
    }),
  })
  .patch("/expenses/:expenseId", updateExpenseHandler, {
    params: t.Object({
      expenseId: t.String({ format: "uuid" }),
    }),
    body: expenseBody,
  })
  .delete("/expenses/:expenseId", deleteExpenseHandler, {
    params: t.Object({
      expenseId: t.String({ format: "uuid" }),
    }),
  })
  .get("/expenses/:expenseId/history", getExpenseHistoryHandler, {
    params: t.Object({
      expenseId: t.String({ format: "uuid" }),
    }),
  });
