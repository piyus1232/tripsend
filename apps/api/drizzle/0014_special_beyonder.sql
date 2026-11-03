ALTER TYPE "public"."trip_status" ADD VALUE 'completed';--> statement-breakpoint
ALTER TYPE "public"."trip_status" ADD VALUE 'archived';--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "destination" text;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "currency" text DEFAULT 'INR' NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "cover_gradient" text DEFAULT 'teal' NOT NULL;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "cover_media_id" uuid;