import { Elysia, t } from "elysia";
import {
  createTripHandler,
  deleteTripHandler,
  getTripHandler,
  leaveTripHandler,
  listTripsHandler,
  removeMemberHandler,
  renameTripHandler,
  updateTripDetailsHandler,
} from "@/controllers/trip.controller";
import { generateInviteHandler } from "@/controllers/invite.controller";
import { requireAuth } from "@/middleware/auth.middleware";

export const tripRoutes = new Elysia({ prefix: "/trips" })
  .use(requireAuth)
  .post("/", createTripHandler, {
    body: t.Object({
      name: t.String({ minLength: 1, maxLength: 100 }),
      destination: t.Optional(t.String({ maxLength: 120 })),
      startDate: t.Optional(t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" })),
      endDate: t.Optional(t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" })),
      currency: t.Optional(t.String({ pattern: "^[A-Z]{3}$" })),
      coverGradient: t.Optional(t.Union([t.Literal("teal"), t.Literal("ocean"), t.Literal("sunset"), t.Literal("slate")])),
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
  .patch("/:tripId/details", updateTripDetailsHandler, {
    params: t.Object({ tripId: t.String({ format: "uuid" }) }),
    body: t.Object({
      destination: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
      startDate: t.Optional(t.Nullable(t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }))),
      endDate: t.Optional(t.Nullable(t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }))),
      currency: t.Optional(t.String({ pattern: "^[A-Z]{3}$" })),
      coverGradient: t.Optional(t.Union([t.Literal("teal"), t.Literal("ocean"), t.Literal("sunset"), t.Literal("slate")])),
      coverMediaId: t.Optional(t.Nullable(t.String({ format: "uuid" }))),
      status: t.Optional(t.Union([t.Literal("active"), t.Literal("completed"), t.Literal("archived")])),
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
