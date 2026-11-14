import { sse, type HTTPHeaders } from "elysia";
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  toPublicNotification,
} from "@/services/notification.service";
import { subscribeToNotifications, unsubscribeFromNotifications } from "@/services/realtime.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

const HEARTBEAT_INTERVAL_MS = 20_000;

export async function listNotificationsHandler({
  user,
  query,
}: {
  user: AuthenticatedUser | null;
  query: { cursor?: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await listNotifications(user.id, query.cursor);
  return ok({
    items: result.items.map(toPublicNotification),
    nextCursor: result.nextCursor,
  });
}

export async function unreadCountHandler({ user }: { user: AuthenticatedUser | null }) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const count = await getUnreadCount(user.id);
  return ok({ count });
}

export async function markReadHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { id: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await markNotificationRead(user.id, params.id);
  return ok({ read: true });
}

export async function markAllReadHandler({ user }: { user: AuthenticatedUser | null }) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await markAllNotificationsRead(user.id);
  return ok({ read: true });
}

export async function* notificationStreamHandler({
  user,
  set,
}: {
  user: AuthenticatedUser | null;
  set: { status?: number | string; headers: HTTPHeaders };
}) {
  if (!user) {
    set.status = 401;
    return;
  }

  set.headers["Content-Type"] = "text/event-stream";
  set.headers["Cache-Control"] = "no-cache, no-transform";
  set.headers["X-Accel-Buffering"] = "no";

  const queue = subscribeToNotifications(user.id);
  const heartbeat = setInterval(() => queue.push({ kind: "heartbeat" }), HEARTBEAT_INTERVAL_MS);

  try {
    yield sse({ event: "connected", data: "{}" });

    while (true) {
      const message = await queue.next();
      if (message === null) return;

      if (message.kind === "heartbeat") {
        yield sse({ event: "heartbeat", data: "" });
      } else if (message.kind === "media-processed") {
        yield sse({
          event: "media-processed",
          data: JSON.stringify({ tripId: message.tripId, mediaId: message.mediaId }),
        });
      } else {
        const notification = toPublicNotification(message.notification);
        yield sse({ id: notification.id, event: "notification", data: JSON.stringify(notification) });
      }
    }
  } finally {
    clearInterval(heartbeat);
    unsubscribeFromNotifications(user.id, queue);
  }
}
