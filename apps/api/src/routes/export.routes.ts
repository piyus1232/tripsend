import { Elysia, t } from "elysia";
import {
  createExportJobHandler,
  getExportDownloadUrlHandler,
  getExportJobHandler,
} from "@/controllers/export.controller";
import { requireAuth } from "@/middleware/auth.middleware";

export const exportRoutes = new Elysia()
  .use(requireAuth)
  .post("/trips/:tripId/exports", createExportJobHandler, {
    params: t.Object({
      tripId: t.String({ format: "uuid" }),
    }),
  })
  .get("/exports/:exportJobId", getExportJobHandler, {
    params: t.Object({
      exportJobId: t.String({ format: "uuid" }),
    }),
  })
  .get("/exports/:exportJobId/download-url", getExportDownloadUrlHandler, {
    params: t.Object({
      exportJobId: t.String({ format: "uuid" }),
    }),
  });
