CREATE TYPE "public"."expense_audit_action" AS ENUM('created', 'updated', 'deleted');--> statement-breakpoint
CREATE TABLE "expense_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"expense_id" uuid NOT NULL,
	"action" "expense_audit_action" NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"previous_values" jsonb,
	"new_values" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expense_audit_log" ADD CONSTRAINT "expense_audit_log_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_audit_log" ADD CONSTRAINT "expense_audit_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expense_audit_log_expense_created_idx" ON "expense_audit_log" USING btree ("expense_id","created_at");