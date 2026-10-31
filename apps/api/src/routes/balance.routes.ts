import { Elysia, t } from "elysia";
import { getMainGroupBalancesHandler } from "@/controllers/balance.controller";
import { requireAuth } from "@/middleware/auth.middleware";

export const balanceRoutes = new Elysia()
  .use(requireAuth)
  .get("/expense-groups/:groupId/balances", getMainGroupBalancesHandler, {
    params: t.Object({
      groupId: t.String({ format: "uuid" }),
    }),
  });
