import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./user.model";

export const mediaExportJobStatus = pgEnum("media_export_job_status", [
  "queued",
  "processing",
  "ready",
  "failed",
  "cancelled",
  "expired",
]);

export const mediaExportJobs = pgTable(
  "media_export_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Intentionally not a FK: a trip can be hard-deleted, but the export job/archive
    // must survive for audit and so in-flight download links don't break. Mirrors
    // notifications.tripId.
    tripId: uuid("trip_id").notNull(),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: mediaExportJobStatus("status").notNull().default("queued"),
    totalFiles: integer("total_files").notNull().default(0),
    processedFiles: integer("processed_files").notNull().default(0),
    missingFiles: integer("missing_files").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
    archiveObjectKey: text("archive_object_key"),
    archiveSizeBytes: integer("archive_size_bytes"),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("media_export_jobs_requester_idx").on(table.requestedByUserId, table.createdAt.desc()),
    index("media_export_jobs_status_claim_idx").on(table.status, table.createdAt),
    index("media_export_jobs_expires_at_idx").on(table.expiresAt),
    index("media_export_jobs_trip_id_idx").on(table.tripId),
  ],
);

export type MediaExportJobRow = typeof mediaExportJobs.$inferSelect;
export type NewMediaExportJobRow = typeof mediaExportJobs.$inferInsert;
export type MediaExportJobStatus = (typeof mediaExportJobStatus.enumValues)[number];
