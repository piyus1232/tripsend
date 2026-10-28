import { check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { expenseGroups } from "./expense-group.model";
import { users } from "./user.model";

export const expenseCategory = pgEnum("expense_category", [
  "food",
  "accommodation",
  "transport",
  "activities",
  "shopping",
  "other",
]);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    expenseGroupId: uuid("expense_group_id")
      .notNull()
      .references(() => expenseGroups.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    // Minor units (e.g. paise, cents) — exact integer math, no floating point.
    amount: integer("amount").notNull(),
    // ISO 4217 code, e.g. "INR". No conversion logic — display/storage only.
    currency: text("currency").notNull(),
    category: expenseCategory("category").notNull(),
    // Who actually paid. RESTRICT (not cascade/set null): a user's expense
    // history must not be silently erased if their account is ever deleted —
    // deletion must be handled deliberately, not as an automatic side effect.
    paidByUserId: uuid("paid_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("expenses_group_created_idx").on(
      table.expenseGroupId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    check("expenses_amount_positive", sql`${table.amount} > 0`),
    check("expenses_currency_format", sql`${table.currency} ~ '^[A-Z]{3}$'`),
  ],
);

export type ExpenseRow = typeof expenses.$inferSelect;
export type NewExpenseRow = typeof expenses.$inferInsert;
export type ExpenseCategory = (typeof expenseCategory.enumValues)[number];
