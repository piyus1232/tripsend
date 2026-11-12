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
import { sql } from "drizzle-orm";
import { trips } from "./trip.model";
import { users } from "./user.model";

export const tripMediaStatus = pgEnum("trip_media_status", [
  "pending",
  "uploaded",
  "failed",
]);

// Derived-asset pipeline, separate from the upload lifecycle above: an object
// can be fully "uploaded" while its metadata and thumbnails are still being
// generated. "skipped" is for media we deliberately don't process.
export const tripMediaProcessingStatus = pgEnum("trip_media_processing_status", [
  "pending",
  "processing",
  "ready",
  "failed",
  "skipped",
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

    // --- derived metadata, filled in by the media worker ---
    // DISPLAY dimensions, with rotation already applied. ffprobe reports the
    // *coded* size, so a portrait phone video arrives as 1920x1080 + rotation
    // 90; storing that raw lays every phone video out sideways.
    width: integer("width"),
    height: integer("height"),
    durationMs: integer("duration_ms"),
    rotation: integer("rotation").notNull().default(0),
    thumbnailKey: text("thumbnail_key"),
    previewKey: text("preview_key"),
    processingStatus: tripMediaProcessingStatus("processing_status")
      .notNull()
      .default("pending"),
    processingAttempts: integer("processing_attempts").notNull().default(0),
    processedAt: timestamp("processed_at", { withTimezone: true }),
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
    // Partial: the sweeper only ever looks for unfinished work, so it must
    // never scan rows that are already ready/failed/skipped.
    index("trip_media_processing_pending_idx")
      .on(table.processingStatus)
      .where(sql`${table.processingStatus} in ('pending', 'processing')`),
  ],
);

export type TripMediaRow = typeof tripMedia.$inferSelect;
export type NewTripMediaRow = typeof tripMedia.$inferInsert;
