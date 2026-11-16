import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./user.model";

export const reelJobStatus = pgEnum("reel_job_status", [
  "queued",
  "processing",
  "ready",
  "failed",
  "expired",
]);

export const reelJobs = pgTable(
  "reel_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Not a FK, matching media_export_jobs: a trip can be hard-deleted while a
    // finished reel and its in-flight download link must still resolve.
    tripId: uuid("trip_id").notNull(),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Validated against the template registry on write. Stored as text rather
    // than an enum so adding a template is a code change, not a migration.
    templateId: text("template_id").notNull(),
    // Registry id, nullable for a silent reel. Text rather than an enum for
    // the same reason as templateId: adding a track is a code change, not a
    // migration.
    trackId: text("track_id"),
    title: text("title").notNull(),
    status: reelJobStatus("status").notNull().default("queued"),
    totalFrames: integer("total_frames").notNull().default(0),
    renderedFrames: integer("rendered_frames").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
    outputObjectKey: text("output_object_key"),
    outputSizeBytes: integer("output_size_bytes"),
    durationMs: integer("duration_ms"),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("reel_jobs_requester_idx").on(table.requestedByUserId, table.createdAt.desc()),
    index("reel_jobs_status_claim_idx").on(table.status, table.createdAt),
    index("reel_jobs_expires_at_idx").on(table.expiresAt),
    index("reel_jobs_trip_id_idx").on(table.tripId),
  ],
);

export type ReelJobRow = typeof reelJobs.$inferSelect;
export type NewReelJobRow = typeof reelJobs.$inferInsert;
export type ReelJobStatus = (typeof reelJobStatus.enumValues)[number];
