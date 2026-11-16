import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { reelJobs } from "./reel-job.model";

export const reelJobItems = pgTable(
  "reel_job_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reelJobId: uuid("reel_job_id")
      .notNull()
      .references(() => reelJobs.id, { onDelete: "cascade" }),
    // Zero-based position in the reel. The render reads items in this order;
    // it never re-sorts by created_at, which would be non-deterministic for
    // rows inserted in the same statement.
    position: integer("position").notNull(),
    // Snapshot of trip_media at creation time, same reasoning as
    // media_export_job_items: a file deleted mid-render must not change the
    // reel's shape or crash the worker.
    sourceObjectKey: text("source_object_key").notNull(),
    mimeType: text("mime_type").notNull(),
    width: integer("width"),
    height: integer("height"),
    rotation: integer("rotation").notNull().default(0),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("reel_job_items_reel_job_id_idx").on(table.reelJobId, table.position)],
);

export type ReelJobItemRow = typeof reelJobItems.$inferSelect;
export type NewReelJobItemRow = typeof reelJobItems.$inferInsert;
