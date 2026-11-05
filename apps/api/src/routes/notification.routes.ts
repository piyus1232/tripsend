import { Elysia, t } from "elysia";
import {
  listNotificationsHandler,
  markAllReadHandler,
  markReadHandler,
  notificationStreamHandler,
  unreadCountHandler,
} from "@/controllers/notification.controller";
import { requireAuth } from "@/middleware/auth.middleware";

export const notificationRoutes = new Elysia({ prefix: "/notifications" })
  .use(requireAuth)
  .get("/", listNotificationsHandler, {
    query: t.Object({
      cursor: t.Optional(t.String({ maxLength: 512 })),
    }),
  })
  .get("/unread-count", unreadCountHandler)
  .get("/stream", notificationStreamHandler)
  .patch("/read-all", markAllReadHandler)
  .patch("/:id/read", markReadHandler, {
    params: t.Object({
      id: t.String({ format: "uuid" }),
    }),
  });
