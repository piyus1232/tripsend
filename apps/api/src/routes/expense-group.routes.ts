import { Elysia, t } from "elysia";
import {
  createExpenseGroupHandler,
  getExpenseGroupHandler,
  listExpenseGroupsHandler,
} from "@/controllers/expense-group.controller";
import { requireAuth } from "@/middleware/auth.middleware";

export const expenseGroupRoutes = new Elysia()
  .use(requireAuth)
  .post("/trips/:tripId/expense-groups", createExpenseGroupHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 100 }),
      memberIds: t.Optional(t.Array(t.String({ format: "uuid" }), { maxItems: 100 })),
    }),
  })
  .get("/trips/:tripId/expense-groups", listExpenseGroupsHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  })
  .get("/expense-groups/:groupId", getExpenseGroupHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
  });
