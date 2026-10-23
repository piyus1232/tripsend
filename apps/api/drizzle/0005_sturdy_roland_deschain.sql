CREATE TYPE "public"."media_export_job_status" AS ENUM('queued', 'processing', 'ready', 'failed', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."media_export_job_item_status" AS ENUM('pending', 'included', 'missing');--> statement-breakpoint
CREATE TABLE "media_export_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"requested_by_user_id" uuid,
	"status" "media_export_job_status" DEFAULT 'queued' NOT NULL,
	"total_files" integer DEFAULT 0 NOT NULL,
	"processed_files" integer DEFAULT 0 NOT NULL,
	"missing_files" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"archive_object_key" text,
	"archive_size_bytes" integer,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "media_export_job_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"export_job_id" uuid NOT NULL,
	"source_object_key" text NOT NULL,
	"archive_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"status" "media_export_job_item_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media_export_jobs" ADD CONSTRAINT "media_export_jobs_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_export_job_items" ADD CONSTRAINT "media_export_job_items_export_job_id_media_export_jobs_id_fk" FOREIGN KEY ("export_job_id") REFERENCES "public"."media_export_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_export_jobs_requester_idx" ON "media_export_jobs" USING btree ("requested_by_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "media_export_jobs_status_claim_idx" ON "media_export_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "media_export_jobs_expires_at_idx" ON "media_export_jobs" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "media_export_jobs_trip_id_idx" ON "media_export_jobs" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "media_export_job_items_export_job_id_idx" ON "media_export_job_items" USING btree ("export_job_id");