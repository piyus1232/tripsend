import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { mediaExportJobs } from "./media-export-job.model";

export const mediaExportJobItemStatus = pgEnum("media_export_job_item_status", [
  "pending",
  "included",
  "missing",
]);

export const mediaExportJobItems = pgTable(
  "media_export_job_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    exportJobId: uuid("export_job_id")
      .notNull()
      .references(() => mediaExportJobs.id, { onDelete: "cascade" }),
    // Snapshot taken at job-creation time — trusted server-side, never re-derived
    // from client input, and intentionally decoupled from trip_media so a file
    // deleted mid-export just shows up as "missing" instead of breaking the job.
    sourceObjectKey: text("source_object_key").notNull(),
    archiveFilename: text("archive_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    status: mediaExportJobItemStatus("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("media_export_job_items_export_job_id_idx").on(table.exportJobId)],
);

export type MediaExportJobItemRow = typeof mediaExportJobItems.$inferSelect;
export type NewMediaExportJobItemRow = typeof mediaExportJobItems.$inferInsert;
