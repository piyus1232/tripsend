import { Elysia, t } from "elysia";
import { joinViaInviteHandler } from "@/controllers/invite.controller";
import { requireAuth } from "@/middleware/auth.middleware";

export const inviteRoutes = new Elysia({ prefix: "/invites" })
  .use(requireAuth)
  .post("/join", joinViaInviteHandler, {
    body: t.Object({
      token: t.String({ minLength: 1, maxLength: 256 }),
    }),
  });
