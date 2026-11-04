import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { trips } from "./trip.model";
import { users } from "./user.model";

export const expenseGroups = pgTable(
  "expense_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Historical metadata only — retained after the creator leaves the trip
    // (see trip.service.ts removeMember/leaveTrip). Never used to grant access.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    isDefault: boolean("is_default").notNull().default(false),
    // Archive rather than delete. expenses.expense_group_id and
    // expense_settlements.expense_group_id are both ON DELETE CASCADE, so
    // dropping a group row would hard-delete its financial history — past the
    // soft-delete that every other destructive path respects. A group that has
    // ever held money can only be archived; see deleteExpenseGroup.
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // FK target for expense_group_members' composite FK.
    unique("expense_groups_id_trip_id_key").on(table.id, table.tripId),
    // At most one default group per trip.
    uniqueIndex("expense_groups_trip_default_key")
      .on(table.tripId)
      .where(sql`${table.isDefault} = true`),
    index("expense_groups_trip_id_idx").on(table.tripId),
  ],
);

export type ExpenseGroupRow = typeof expenseGroups.$inferSelect;
export type NewExpenseGroupRow = typeof expenseGroups.$inferInsert;
