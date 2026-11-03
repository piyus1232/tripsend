import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { expenseGroups } from "./expense-group.model";
import { users } from "./user.model";

export const expenseSettlements = pgTable(
  "expense_settlements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    expenseGroupId: uuid("expense_group_id")
      .notNull()
      .references(() => expenseGroups.id, { onDelete: "cascade" }),
    // No composite FK into expense_group_members, deliberately — same reasoning
    // as expense_splits: a former member can still be settled with (their
    // historical balance doesn't disappear when they leave), so this can't be
    // tied to a table that CASCADE-deletes on member removal. Plain RESTRICT
    // FKs to users instead.
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull(),
    // Who actually clicked "mark as paid" — must be fromUserId or toUserId,
    // enforced in the service, not the DB (same pattern as expenses' creator
    // field: a fact worth recording, not a constraint worth modeling here).
    recordedByUserId: uuid("recorded_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("expense_settlements_group_created_idx").on(table.expenseGroupId, table.createdAt),
    check("expense_settlements_amount_positive", sql`${table.amount} > 0`),
    check("expense_settlements_not_self", sql`${table.fromUserId} != ${table.toUserId}`),
  ],
);

export type ExpenseSettlementRow = typeof expenseSettlements.$inferSelect;
export type NewExpenseSettlementRow = typeof expenseSettlements.$inferInsert;
