import type { NotificationType } from "@/models";

export type { NewNotificationRow, NotificationRow, NotificationType } from "@/models";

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

export interface CreateNotificationsInput {
  recipientUserIds: string[];
  type: NotificationType;
  actorUserId: string | null;
  tripId: string | null;
  payload: NotificationPayload;
}
