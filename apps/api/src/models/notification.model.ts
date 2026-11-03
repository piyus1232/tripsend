import { index, jsonb, pgEnum, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./user.model";

export const notificationType = pgEnum("notification_type", [
  "trip_member_joined",
  "trip_member_left",
  "trip_member_removed",
  "trip_deleted",
  "trip_media_uploaded",
  "expense_added",
  "expense_settled",
]);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    // Intentionally not a FK: trips can be hard-deleted, but their notifications must survive
    // for history. Display metadata (trip name, etc.) is captured in `payload` instead.
    tripId: uuid("trip_id"),
    type: notificationType("type").notNull(),
    payload: jsonb("payload").notNull().default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("notifications_recipient_created_idx").on(
      table.recipientUserId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("notifications_recipient_unread_idx").on(table.recipientUserId, table.readAt),
  ],
);

export type NotificationRow = typeof notifications.$inferSelect;
export type NewNotificationRow = typeof notifications.$inferInsert;
export type NotificationType = (typeof notificationType.enumValues)[number];
