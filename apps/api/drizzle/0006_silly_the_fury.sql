-- trip_members' existing unique index was never promoted to a formal UNIQUE
-- constraint, and Postgres composite FKs require a constraint, not just an
-- index. This is a metadata-only operation (no rebuild) since the index
-- already proves uniqueness holds.
ALTER TABLE "trip_members" ADD CONSTRAINT "trip_members_trip_id_user_id_key" UNIQUE USING INDEX "trip_members_trip_id_user_id_key";
--> statement-breakpoint
CREATE TABLE "expense_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_by_user_id" uuid,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_groups_id_trip_id_key" UNIQUE("id","trip_id"),
	CONSTRAINT "expense_groups_name_not_blank" CHECK (length(trim(both from "name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "expense_group_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"expense_group_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_group_members_group_user_key" UNIQUE("expense_group_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "expense_groups" ADD CONSTRAINT "expense_groups_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_groups" ADD CONSTRAINT "expense_groups_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_group_members" ADD CONSTRAINT "expense_group_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_group_members" ADD CONSTRAINT "expense_group_members_expense_group_id_trip_id_expense_groups_id_trip_id_fk" FOREIGN KEY ("expense_group_id","trip_id") REFERENCES "public"."expense_groups"("id","trip_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_group_members" ADD CONSTRAINT "expense_group_members_trip_id_user_id_trip_members_trip_id_user_id_fk" FOREIGN KEY ("trip_id","user_id") REFERENCES "public"."trip_members"("trip_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "expense_groups_trip_default_key" ON "expense_groups" USING btree ("trip_id") WHERE "expense_groups"."is_default" = true;--> statement-breakpoint
CREATE INDEX "expense_groups_trip_id_idx" ON "expense_groups" USING btree ("trip_id");--> statement-breakpoint
CREATE INDEX "expense_group_members_user_trip_idx" ON "expense_group_members" USING btree ("user_id","trip_id");
--> statement-breakpoint
-- Idempotent backfill: give every existing trip a default expense group
-- containing its current members. Safe to re-run — ON CONFLICT DO NOTHING
-- against the partial unique index / group-member unique constraint.
INSERT INTO "expense_groups" ("trip_id", "name", "created_by_user_id", "is_default")
SELECT "id", 'All members', "created_by_user_id", true FROM "trips"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "expense_group_members" ("expense_group_id", "trip_id", "user_id")
SELECT "eg"."id", "eg"."trip_id", "tm"."user_id"
FROM "expense_groups" "eg"
JOIN "trip_members" "tm" ON "tm"."trip_id" = "eg"."trip_id"
WHERE "eg"."is_default" = true
ON CONFLICT DO NOTHING;