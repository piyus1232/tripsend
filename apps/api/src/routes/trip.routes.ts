import { Elysia, t } from "elysia";
import { createTripHandler } from "@/controllers/trip.controller";
import { generateInviteHandler } from "@/controllers/invite.controller";
import { requireAuth } from "@/middleware/auth.middleware";

export const tripRoutes = new Elysia({ prefix: "/trips" })
  .use(requireAuth)
  .post("/", createTripHandler, {
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 100 }),
    }),
  })
  .post("/:tripId/invites", generateInviteHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  });
