import { Elysia, t } from "elysia";
import {
  createReelJobHandler,
  getReelDownloadUrlHandler,
  getReelJobHandler,
  listReelTemplatesHandler,
  listTripReelJobsHandler,
} from "@/controllers/reel.controller";
import { requireAuth } from "@/middleware/auth.middleware";
import { REEL_MAX_CLIPS } from "@/types";

export const reelRoutes = new Elysia()
  .use(requireAuth)
  .get("/reel-templates", listReelTemplatesHandler)
  .post("/trips/:tripId/reels", createReelJobHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      templateId: t.String({ minLength: 1, maxLength: 64 }),
      // Bounded here as well as in the service: this is the cheap rejection
      // that happens before any database work.
      mediaIds: t.Array(t.String({ format: "uuid" }), { minItems: 1, maxItems: REEL_MAX_CLIPS }),
      trackId: t.Optional(t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()])),
      title: t.Optional(t.String({ maxLength: 80 })),
    }),
  })
  .get("/trips/:tripId/reels", listTripReelJobsHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  })
  .get("/reels/:reelJobId", getReelJobHandler, {
    params: t.Object({
      reelJobId: t.String({ format: "uuid" }),
    }),
  })
  .get("/reels/:reelJobId/download-url", getReelDownloadUrlHandler, {
    params: t.Object({
      reelJobId: t.String({ format: "uuid" }),
    }),
  });
