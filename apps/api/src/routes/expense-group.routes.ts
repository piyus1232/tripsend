import { Elysia, t } from "elysia";
import {
  addGroupMembersHandler,
  archiveExpenseGroupHandler,
  createExpenseGroupHandler,
  deleteExpenseGroupHandler,
  getExpenseGroupHandler,
  listExpenseGroupsHandler,
  removeGroupMemberHandler,
  renameExpenseGroupHandler,
  unarchiveExpenseGroupHandler,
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
    query: t.Object({
      includeArchived: t.Optional(t.Union([t.Literal("true"), t.Literal("false")])),
    }),
  })
  .get("/expense-groups/:groupId", getExpenseGroupHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
  })
  .patch("/expense-groups/:groupId", renameExpenseGroupHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 100 }),
    }),
  })
  .delete("/expense-groups/:groupId", deleteExpenseGroupHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
  })
  .post("/expense-groups/:groupId/archive", archiveExpenseGroupHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
  })
  .post("/expense-groups/:groupId/unarchive", unarchiveExpenseGroupHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
  })
  .post("/expense-groups/:groupId/members", addGroupMembersHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      userIds: t.Array(t.String({ format: "uuid" }), { minItems: 1, maxItems: 100 }),
    }),
  })
  .delete("/expense-groups/:groupId/members/:userId", removeGroupMemberHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
      userId: t.String({ format: "uuid" }),
    }),
  });
