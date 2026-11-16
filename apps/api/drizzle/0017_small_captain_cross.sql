CREATE TYPE "public"."reel_job_status" AS ENUM('queued', 'processing', 'ready', 'failed', 'expired');--> statement-breakpoint
CREATE TABLE "reel_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"requested_by_user_id" uuid,
	"template_id" text NOT NULL,
	"title" text NOT NULL,
	"status" "reel_job_status" DEFAULT 'queued' NOT NULL,
	"total_frames" integer DEFAULT 0 NOT NULL,
	"rendered_frames" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"output_object_key" text,
	"output_size_bytes" integer,
	"duration_ms" integer,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reel_job_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reel_job_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"source_object_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"width" integer,
	"height" integer,
	"rotation" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reel_jobs" ADD CONSTRAINT "reel_jobs_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reel_job_items" ADD CONSTRAINT "reel_job_items_reel_job_id_reel_jobs_id_fk" FOREIGN KEY ("reel_job_id") REFERENCES "public"."reel_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reel_jobs_requester_idx" ON "reel_jobs" USING btree ("requested_by_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reel_jobs_status_claim_idx" ON "reel_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "reel_jobs_expires_at_idx" ON "reel_jobs" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "reel_jobs_trip_id_idx" ON "reel_jobs" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "reel_job_items_reel_job_id_idx" ON "reel_job_items" USING btree ("reel_job_id","position");