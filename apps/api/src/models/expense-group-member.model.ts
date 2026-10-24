import { foreignKey, index, pgTable, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { expenseGroups } from "./expense-group.model";
import { tripMembers } from "./trip-member.model";
import { users } from "./user.model";

export const expenseGroupMembers = pgTable(
  "expense_group_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // No single-column FK here — the composite FK below already enforces that
    // this is a valid expense_groups.id (jointly with tripId), so a second,
    // redundant single-column FK on the same column is unnecessary.
    expenseGroupId: uuid("expense_group_id").notNull(),
    // Denormalized — not a direct FK on its own; enforced jointly via the two
    // composite FKs below, which also guarantee it always matches the parent
    // group's tripId and that userId is a current member of that same trip.
    tripId: uuid("trip_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("expense_group_members_group_user_key").on(table.expenseGroupId, table.userId),
    foreignKey({
      columns: [table.expenseGroupId, table.tripId],
      foreignColumns: [expenseGroups.id, expenseGroups.tripId],
    }).onDelete("cascade"),
    // Deleting a trip_members row (member removed/left) cascades here automatically —
    // this is what keeps access revocation correct even if no app-layer cleanup runs.
    foreignKey({
      columns: [table.tripId, table.userId],
      foreignColumns: [tripMembers.tripId, tripMembers.userId],
    }).onDelete("cascade"),
    index("expense_group_members_user_trip_idx").on(table.userId, table.tripId),
  ],
);

export type ExpenseGroupMemberRow = typeof expenseGroupMembers.$inferSelect;
export type NewExpenseGroupMemberRow = typeof expenseGroupMembers.$inferInsert;
