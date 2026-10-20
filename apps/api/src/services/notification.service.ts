import { and, count, desc, eq, isNull, lt, or } from "drizzle-orm";
import { db, type DbExecutor } from "@/db/client";
import { notifications } from "@/models";
import type { CreateNotificationsInput, NotificationRow } from "@/types";
import { NotFoundError } from "@/utils/errors";

const PAGE_SIZE = 20;

export function notificationRecipients(allUserIds: string[], excludeUserId: string): string[] {
  return [...new Set(allUserIds)].filter((id) => id !== excludeUserId);
}

export async function createNotifications(
  executor: DbExecutor,
  input: CreateNotificationsInput,
): Promise<NotificationRow[]> {
  if (input.recipientUserIds.length === 0) return [];

  return executor
    .insert(notifications)
    .values(
      input.recipientUserIds.map((recipientUserId) => ({
        recipientUserId,
        actorUserId: input.actorUserId,
        tripId: input.tripId,
        type: input.type,
        payload: input.payload,
      })),
    )
    .returning();
}

interface Cursor {
  createdAt: Date;
  id: string;
}

function encodeCursor(row: Pick<NotificationRow, "createdAt" | "id">): string {
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
  ).toString("base64url");
}

function decodeCursor(raw: string): Cursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf-8")) as {
      createdAt: string;
      id: string;
    };
    return { createdAt: new Date(parsed.createdAt), id: parsed.id };
  } catch {
    return null;
  }
}

export async function listNotifications(
  userId: string,
  rawCursor: string | undefined,
): Promise<{ items: NotificationRow[]; nextCursor: string | null }> {
  const cursor = rawCursor ? decodeCursor(rawCursor) : null;

  const scope = eq(notifications.recipientUserId, userId);
  const pageCondition = cursor
    ? or(
        lt(notifications.createdAt, cursor.createdAt),
        and(eq(notifications.createdAt, cursor.createdAt), lt(notifications.id, cursor.id)),
      )
    : undefined;

  const rows = await db
    .select()
    .from(notifications)
    .where(pageCondition ? and(scope, pageCondition) : scope)
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(PAGE_SIZE + 1);

  const hasMore = rows.length > PAGE_SIZE;
  const items = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
  const last = items.at(-1);

  return {
    items,
    nextCursor: hasMore && last ? encodeCursor(last) : null,
  };
}

export async function getUnreadCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(notifications)
    .where(and(eq(notifications.recipientUserId, userId), isNull(notifications.readAt)));
  return row?.count ?? 0;
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  const [existing] = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.id, notificationId), eq(notifications.recipientUserId, userId)))
    .limit(1);
  if (!existing) {
    throw new NotFoundError("Notification not found");
  }

  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.recipientUserId, userId),
        isNull(notifications.readAt),
      ),
    );
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.recipientUserId, userId), isNull(notifications.readAt)));
}

export interface PublicNotification {
  id: string;
  type: NotificationRow["type"];
  tripId: string | null;
  payload: unknown;
  readAt: Date | null;
  createdAt: Date;
}

export function toPublicNotification(row: NotificationRow): PublicNotification {
  return {
    id: row.id,
    type: row.type,
    tripId: row.tripId,
    payload: row.payload,
    readAt: row.readAt,
    createdAt: row.createdAt,
  };
}
