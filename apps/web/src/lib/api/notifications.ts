import { apiFetch } from "./client";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

export type NotificationType =
  | "trip_member_joined"
  | "trip_member_left"
  | "trip_member_removed"
  | "trip_deleted"
  | "trip_media_uploaded"
  | "expense_added"
  | "expense_settled";

export interface NotificationPayload {
  tripName?: string;
  actorDisplayName?: string;
  targetDisplayName?: string;
  mediaCount?: number;
  mediaKind?: "photo" | "video" | "mixed";
  description?: string;
  amount?: number;
  currency?: string;
  fromDisplayName?: string;
  toDisplayName?: string;
}

export interface Notification {
  id: string;
  type: NotificationType;
  tripId: string | null;
  payload: NotificationPayload;
  readAt: string | null;
  createdAt: string;
}

export function listNotifications(cursor?: string): Promise<{
  items: Notification[];
  nextCursor: string | null;
}> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return apiFetch(`/notifications${query}`);
}

export function getUnreadCount(): Promise<{ count: number }> {
  return apiFetch("/notifications/unread-count");
}

export function markNotificationRead(id: string): Promise<{ read: boolean }> {
  return apiFetch(`/notifications/${id}/read`, { method: "PATCH" });
}

export function markAllNotificationsRead(): Promise<{ read: boolean }> {
  return apiFetch("/notifications/read-all", { method: "PATCH" });
}

export function notificationsStreamUrl(): string {
  return `${API_URL}/notifications/stream`;
}
