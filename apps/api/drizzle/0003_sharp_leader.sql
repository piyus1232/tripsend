CREATE TABLE "trip_media_favorites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_media_favorites" ADD CONSTRAINT "trip_media_favorites_media_id_trip_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."trip_media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_media_favorites" ADD CONSTRAINT "trip_media_favorites_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "trip_media_favorites_media_id_user_id_key" ON "trip_media_favorites" USING btree ("media_id","user_id");--> statement-breakpoint
CREATE INDEX "trip_media_favorites_user_id_idx" ON "trip_media_favorites" USING btree ("user_id");