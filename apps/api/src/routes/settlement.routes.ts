import { Elysia, t } from "elysia";
import {
  deleteSettlementHandler,
  listSettlementsHandler,
  recordSettlementHandler,
} from "@/controllers/settlement.controller";
import { requireAuth } from "@/middleware/auth.middleware";
import { MAX_EXPENSE_AMOUNT_MINOR_UNITS } from "@/types";

export const settlementRoutes = new Elysia()
  .use(requireAuth)
  .post("/expense-groups/:groupId/settlements", recordSettlementHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      fromUserId: t.String({ format: "uuid" }),
      toUserId: t.String({ format: "uuid" }),
      amount: t.Integer({ minimum: 1, maximum: MAX_EXPENSE_AMOUNT_MINOR_UNITS }),
      currency: t.String({ pattern: "^[A-Z]{3}$" }),
    }),
  })
  .get("/expense-groups/:groupId/settlements", listSettlementsHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
  })
  .delete("/expense-groups/:groupId/settlements/:settlementId", deleteSettlementHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
      settlementId: t.String({ format: "uuid" }),
    }),
  });
