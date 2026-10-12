import { Elysia, t } from "elysia";
import {
  getMeHandler,
  googleCallbackHandler,
  logoutHandler,
  redirectToGoogleHandler,
} from "@/controllers/auth.controller";
import { requireAuth } from "@/middleware/auth.middleware";

const userResponseSchema = t.Union([
  t.Object({
    success: t.Literal(true),
    data: t.Object({
      id: t.String(),
      email: t.String(),
      name: t.Nullable(t.String()),
      avatarUrl: t.Nullable(t.String()),
      createdAt: t.Date(),
    }),
  }),
  t.Object({
    success: t.Literal(false),
    error: t.Object({
      message: t.String(),
      code: t.Optional(t.String()),
    }),
  }),
]);

export const authRoutes = new Elysia({ prefix: "/auth" })
  .get("/google", redirectToGoogleHandler)
  .get("/google/callback", googleCallbackHandler)
  .post("/logout", logoutHandler)
  .use(requireAuth)
  .get("/me", getMeHandler, { response: userResponseSchema });
