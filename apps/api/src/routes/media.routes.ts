import { Elysia, t } from "elysia";
import {
  completeMediaUploadHandler,
  createMediaUploadsHandler,
  deleteTripMediaBulkHandler,
  deleteTripMediaHandler,
  favoriteMediaHandler,
  getMediaDownloadUrlHandler,
  listTripMediaHandler,
  notifyMediaUploadedHandler,
  unfavoriteMediaHandler,
} from "@/controllers/media.controller";
import { requireAuth } from "@/middleware/auth.middleware";
import { MAX_BATCH_SIZE } from "@/types";

export const mediaRoutes = new Elysia({ prefix: "/trips" })
  .use(requireAuth)
  .post("/:tripId/media/uploads", createMediaUploadsHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      files: t.Array(
        t.Object({
          clientFileId: t.String({ minLength: 1 }),
          filename: t.String({ minLength: 1 }),
          mimeType: t.String({ minLength: 1 }),
          size: t.Number({ minimum: 1 }),
        }),
        { minItems: 1 },
      ),
    }),
  })
  .post("/:tripId/media/uploads/:uploadId/complete", completeMediaUploadHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
      uploadId: t.String({ format: "uuid" }),
    }),
  })
  .get("/:tripId/media", listTripMediaHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  })
  .get("/:tripId/media/:mediaId/download-url", getMediaDownloadUrlHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
      mediaId: t.String({ format: "uuid" }),
    }),
  })
  .post("/:tripId/media/notify-upload", notifyMediaUploadedHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      mediaIds: t.Array(t.String({ format: "uuid" }), { minItems: 1, maxItems: MAX_BATCH_SIZE }),
    }),
  })
  .delete("/:tripId/media/:mediaId", deleteTripMediaHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
      mediaId: t.String({ format: "uuid" }),
    }),
  })
  .delete("/:tripId/media", deleteTripMediaBulkHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
    body: t.Object({
      mediaIds: t.Array(t.String({ format: "uuid" }), { minItems: 1, maxItems: MAX_BATCH_SIZE }),
    }),
  })
  .post("/:tripId/media/:mediaId/favorite", favoriteMediaHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
      mediaId: t.String({ format: "uuid" }),
    }),
  })
  .delete("/:tripId/media/:mediaId/favorite", unfavoriteMediaHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
      mediaId: t.String({ format: "uuid" }),
    }),
  });
