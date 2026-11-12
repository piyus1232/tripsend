CREATE TYPE "public"."trip_media_processing_status" AS ENUM('pending', 'processing', 'ready', 'failed', 'skipped');--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "width" integer;--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "height" integer;--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "duration_ms" integer;--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "rotation" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "thumbnail_key" text;--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "preview_key" text;--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "processing_status" "trip_media_processing_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "processing_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_media" ADD COLUMN "processed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "trip_media_processing_pending_idx" ON "trip_media" USING btree ("processing_status") WHERE "trip_media"."processing_status" in ('pending', 'processing');