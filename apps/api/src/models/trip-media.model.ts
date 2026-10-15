import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { trips } from "./trip.model";
import { users } from "./user.model";

export const tripMediaStatus = pgEnum("trip_media_status", [
  "pending",
  "uploaded",
  "failed",
]);

export const tripMedia = pgTable(
  "trip_media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    uploaderUserId: uuid("uploader_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    objectKey: text("object_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    status: tripMediaStatus("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("trip_media_object_key_key").on(table.objectKey),
    index("trip_media_trip_id_idx").on(table.tripId),
    index("trip_media_uploader_user_id_idx").on(table.uploaderUserId),
  ],
);

export type TripMediaRow = typeof tripMedia.$inferSelect;
export type NewTripMediaRow = typeof tripMedia.$inferInsert;
