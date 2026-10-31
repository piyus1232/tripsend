import { asc, eq } from "drizzle-orm";
import type { DbExecutor } from "@/db/client";
import { expenseAuditLog, users } from "@/models";
import type { ExpenseFieldSnapshot } from "@/models/expense-audit-log.model";
import type { ExpenseRow } from "@/types";

export function toFieldSnapshot(expense: ExpenseRow): ExpenseFieldSnapshot {
  return {
    description: expense.description,
    amount: expense.amount,
    currency: expense.currency,
    category: expense.category,
    paidByUserId: expense.paidByUserId,
    expenseDate: expense.expenseDate,
  };
}

export async function recordExpenseAudit(
  executor: DbExecutor,
  params: {
    expenseId: string;
    action: "created" | "updated" | "deleted";
    actorUserId: string;
    previousValues: ExpenseFieldSnapshot | null;
    newValues: ExpenseFieldSnapshot | null;
  },
): Promise<void> {
  await executor.insert(expenseAuditLog).values({
    expenseId: params.expenseId,
    action: params.action,
    actorUserId: params.actorUserId,
    previousValues: params.previousValues,
    newValues: params.newValues,
  });
}

export interface ExpenseAuditEntry {
  id: string;
  action: "created" | "updated" | "deleted";
  actor: { userId: string; name: string | null; email: string };
  previousValues: ExpenseFieldSnapshot | null;
  newValues: ExpenseFieldSnapshot | null;
  createdAt: Date;
}

// Deliberately not filtered by expenses.deletedAt — viewing the history of a
// deleted expense (including the "deleted" entry itself) is the whole point.
// Access authorization happens in the caller, same as getExpense's pattern.
export async function listExpenseHistory(
  executor: DbExecutor,
  expenseId: string,
): Promise<ExpenseAuditEntry[]> {
  const rows = await executor
    .select({
      id: expenseAuditLog.id,
      action: expenseAuditLog.action,
      actorUserId: users.id,
      actorName: users.name,
      actorEmail: users.email,
      previousValues: expenseAuditLog.previousValues,
      newValues: expenseAuditLog.newValues,
      createdAt: expenseAuditLog.createdAt,
    })
    .from(expenseAuditLog)
    .innerJoin(users, eq(users.id, expenseAuditLog.actorUserId))
    .where(eq(expenseAuditLog.expenseId, expenseId))
    .orderBy(asc(expenseAuditLog.createdAt));

  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    actor: { userId: row.actorUserId, name: row.actorName, email: row.actorEmail },
    previousValues: row.previousValues,
    newValues: row.newValues,
    createdAt: row.createdAt,
  }));
}
