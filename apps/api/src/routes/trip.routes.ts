import { Elysia, t } from "elysia";
import {
  createTripHandler,
  deleteTripHandler,
  getTripHandler,
  leaveTripHandler,
  listTripsHandler,
  removeMemberHandler,
  renameTripHandler,
} from "@/controllers/trip.controller";
import { generateInviteHandler } from "@/controllers/invite.controller";
import { requireAuth } from "@/middleware/auth.middleware";

export const tripRoutes = new Elysia({ prefix: "/trips" })
  .use(requireAuth)
  .post("/", createTripHandler, {
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 100 }),
    }),
  })
  .get("/", listTripsHandler)
  .get("/:tripId", getTripHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  })
  .patch("/:tripId", renameTripHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 100 }),
    }),
  })
  .delete("/:tripId", deleteTripHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  })
  .delete("/:tripId/members/:userId", removeMemberHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
      userId: t.String({ format: "uuid" }),
    }),
  })
  .post("/:tripId/leave", leaveTripHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  })
  .post("/:tripId/invites", generateInviteHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  });
