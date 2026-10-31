import { index, jsonb, pgEnum, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { expenses } from "./expense.model";
import { users } from "./user.model";

export const expenseAuditAction = pgEnum("expense_audit_action", ["created", "updated", "deleted"]);

// A snapshot of the editable fields at a point in time — deliberately loose
// (not a strict column-matching type) since this is write-once history data,
// never queried structurally, only read back and displayed.
export interface ExpenseFieldSnapshot {
  description: string;
  amount: number;
  currency: string;
  category: string;
  paidByUserId: string;
  expenseDate: string;
}

export const expenseAuditLog = pgTable(
  "expense_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    action: expenseAuditAction("action").notNull(),
    // Who performed the action — RESTRICT, same reasoning as expenses'
    // paidByUserId/createdByUserId: a user's audit history can't be silently
    // erased by deleting their account.
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    // null for "created" (nothing existed before); null for "deleted" (no new
    // field values — deletion is captured by action alone).
    previousValues: jsonb("previous_values").$type<ExpenseFieldSnapshot | null>(),
    newValues: jsonb("new_values").$type<ExpenseFieldSnapshot | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("expense_audit_log_expense_created_idx").on(table.expenseId, table.createdAt)],
);

export type ExpenseAuditLogRow = typeof expenseAuditLog.$inferSelect;
export type NewExpenseAuditLogRow = typeof expenseAuditLog.$inferInsert;
