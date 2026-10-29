import { check, index, integer, pgTable, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { expenses } from "./expense.model";
import { users } from "./user.model";

export const expenseSplits = pgTable(
  "expense_splits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    // No composite FK into expense_group_members here, deliberately — that table
    // CASCADE-deletes rows when a member leaves the trip, and a split row must
    // survive that (historical shares can't be rewritten by a later membership
    // change). "Participant is a current Main group member" is checked once in
    // the service at creation time, not enforced as an ongoing DB constraint.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    // Minor units, same convention as expenses.amount. Can legitimately be 0
    // when amount < participant count (some participants get no remainder unit).
    shareAmount: integer("share_amount").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("expense_splits_expense_user_key").on(table.expenseId, table.userId),
    index("expense_splits_user_idx").on(table.userId),
    check("expense_splits_share_amount_non_negative", sql`${table.shareAmount} >= 0`),
  ],
);

export type ExpenseSplitRow = typeof expenseSplits.$inferSelect;
export type NewExpenseSplitRow = typeof expenseSplits.$inferInsert;
