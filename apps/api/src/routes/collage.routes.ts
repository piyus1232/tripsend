import { Elysia, t } from "elysia";
import {
  createCollageHandler, deleteCollageHandler, getCollageHandler, listCollagesHandler,
  updateCollageHandler,
} from "@/controllers/collage.controller";
import { requireAuth } from "@/middleware/auth.middleware";
import { authorizeCollagePhotos, getCollagePhotoWithToken } from "@/services/collage.service";
import { fail } from "@/utils/response";

const params = t.Object({ tripId: t.String({ format: "uuid" }) });
const itemParams = t.Object({ tripId: t.String({ format: "uuid" }), projectId: t.String({ format: "uuid" }) });
const slots = t.Array(t.Object({
  slotId: t.String({ minLength: 1, maxLength: 80 }),
  mediaId: t.Nullable(t.String({ format: "uuid" })),
  zoom: t.Number({ minimum: 1, maximum: 3 }),
  offsetX: t.Number({ minimum: -1, maximum: 1 }),
  offsetY: t.Number({ minimum: -1, maximum: 1 }),
}), { minItems: 1, maxItems: 20 });
const body = t.Object({
  templateId: t.String({ minLength: 1, maxLength: 80 }),
  title: t.String({ minLength: 1, maxLength: 100 }),
  document: t.Union([t.Object({
    version: t.Literal(1),
    caption: t.String({ maxLength: 40 }),
    slots,
  }), t.Object({
    version: t.Literal(2),
    sharedSlots: t.Optional(t.Array(t.Object({
      slotId: t.String({ minLength: 1, maxLength: 80 }),
      mediaId: t.Nullable(t.String({ format: "uuid" })),
      zoom: t.Number({ minimum: 1, maximum: 3 }),
      offsetX: t.Number({ minimum: -1, maximum: 1 }),
      offsetY: t.Number({ minimum: -1, maximum: 1 }),
    }), { maxItems: 20 })),
    slides: t.Array(t.Object({
      slideId: t.String({ minLength: 1, maxLength: 80 }),
      caption: t.String({ maxLength: 40 }),
      cutout: t.Optional(t.Boolean()),
      cutoutX: t.Optional(t.Number({ minimum: 0, maximum: 1 })),
      cutoutY: t.Optional(t.Number({ minimum: -0.5, maximum: 1 })),
      cutoutScale: t.Optional(t.Number({ minimum: 0.2, maximum: 1.5 })),
      slots,
    }), { minItems: 2, maxItems: 10 }),
  })]),
});

export const collageRoutes = new Elysia({ prefix: "/trips" })
  .use(requireAuth)
  .get("/:tripId/collages", listCollagesHandler, { params })
  .post("/:tripId/collages", createCollageHandler, { params, body })
  .get("/:tripId/collages/:projectId", getCollageHandler, { params: itemParams })
  .put("/:tripId/collages/:projectId", updateCollageHandler, { params: itemParams, body })
  .delete("/:tripId/collages/:projectId", deleteCollageHandler, { params: itemParams })
  .post("/:tripId/collage-photos/access", async ({ user, params, body }) => {
    if (!user) return fail("Unauthorized", "UNAUTHORIZED");
    const photos = await authorizeCollagePhotos(params.tripId, user.id, body.mediaIds, body.original);
    return { success: true, data: { photos } };
  }, {
    params,
    body: t.Object({ mediaIds: t.Array(t.String({ format: "uuid" }), { minItems: 1, maxItems: 20 }), original: t.Boolean() }),
  })
  .post("/:tripId/collage-photos/source", ({ user, params, body }) => {
    if (!user) return fail("Unauthorized", "UNAUTHORIZED");
    return getCollagePhotoWithToken(params.tripId, user.id, body.token);
  }, { params, body: t.Object({ token: t.String({ minLength: 1, maxLength: 2048 }) }) });
