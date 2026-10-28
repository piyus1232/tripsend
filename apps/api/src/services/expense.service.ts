import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, lt, or } from "drizzle-orm";
import { db } from "@/db/client";
import { expenses, tripMembers, users } from "@/models";
import { assertCanAccessGroup } from "@/services/expense-group.service";
import type { ExpenseCategory, ExpenseParticipant, ExpenseRow } from "@/types";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAGE_SIZE,
  MAX_EXPENSE_AMOUNT_MINOR_UNITS,
  MAX_EXPENSE_DESCRIPTION_LENGTH,
  SUPPORTED_CURRENCIES,
} from "@/types";
import { InvalidExpenseError, NotFoundError } from "@/utils/errors";

const CATEGORY_SET = new Set<string>(EXPENSE_CATEGORIES);
const CURRENCY_SET = new Set(SUPPORTED_CURRENCIES);

const paidByUser = alias(users, "paid_by_user");
const createdByUser = alias(users, "created_by_user");

function normalizeDescription(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, MAX_EXPENSE_DESCRIPTION_LENGTH);
}

// This module only supports the trip's main (default) expense group — private
// groups are explicitly out of scope. Reuses Module 1's assertCanAccessGroup
// for the actual trip-membership + group-visibility check, then layers the
// "must be the default group" restriction on top.
async function assertCanAccessMainGroup(groupId: string, requesterId: string) {
  const group = await assertCanAccessGroup(groupId, requesterId);
  if (!group.isDefault) {
    throw new InvalidExpenseError("Expenses are only supported in the trip's main group for now");
  }
  return group;
}

export interface CreateExpenseInput {
  description: string;
  amount: number;
  currency: string;
  category: string;
  paidByUserId: string;
}

export async function createExpense(
  groupId: string,
  requesterId: string,
  input: CreateExpenseInput,
): Promise<ExpenseRow> {
  const group = await assertCanAccessMainGroup(groupId, requesterId);

  const description = normalizeDescription(input.description);
  if (!description) {
    throw new InvalidExpenseError("Description cannot be empty");
  }

  if (
    !Number.isInteger(input.amount) ||
    input.amount <= 0 ||
    input.amount > MAX_EXPENSE_AMOUNT_MINOR_UNITS
  ) {
    throw new InvalidExpenseError("Invalid amount");
  }

  const currency = input.currency.toUpperCase();
  if (!CURRENCY_SET.has(currency)) {
    throw new InvalidExpenseError("Unsupported currency code");
  }

  if (!CATEGORY_SET.has(input.category)) {
    throw new InvalidExpenseError("Invalid category");
  }

  const [payerMembership] = await db
    .select({ userId: tripMembers.userId })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, group.tripId), eq(tripMembers.userId, input.paidByUserId)))
    .limit(1);
  if (!payerMembership) {
    throw new InvalidExpenseError("The payer must be a current member of this trip");
  }

  const [expense] = await db
    .insert(expenses)
    .values({
      expenseGroupId: groupId,
      description,
      amount: input.amount,
      currency,
      category: input.category as ExpenseCategory,
      paidByUserId: input.paidByUserId,
      createdByUserId: requesterId,
    })
    .returning();

  if (!expense) {
    throw new Error("Failed to create expense");
  }

  return expense;
}

export interface ExpenseWithParticipants extends ExpenseRow {
  paidBy: ExpenseParticipant;
  createdBy: ExpenseParticipant;
}

interface Cursor {
  createdAt: Date;
  id: string;
}

function encodeCursor(row: Pick<ExpenseRow, "createdAt" | "id">): string {
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
  ).toString("base64url");
}

function decodeCursor(raw: string): Cursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf-8")) as {
      createdAt: string;
      id: string;
    };
    return { createdAt: new Date(parsed.createdAt), id: parsed.id };
  } catch {
    return null;
  }
}

function withParticipantsSelect() {
  return {
    expense: expenses,
    paidBy: { userId: paidByUser.id, name: paidByUser.name, email: paidByUser.email },
    createdBy: { userId: createdByUser.id, name: createdByUser.name, email: createdByUser.email },
  };
}

export async function listExpenses(
  groupId: string,
  requesterId: string,
  rawCursor: string | undefined,
): Promise<{ items: ExpenseWithParticipants[]; nextCursor: string | null }> {
  await assertCanAccessMainGroup(groupId, requesterId);

  const cursor = rawCursor ? decodeCursor(rawCursor) : null;
  const scope = eq(expenses.expenseGroupId, groupId);
  const pageCondition = cursor
    ? or(
        lt(expenses.createdAt, cursor.createdAt),
        and(eq(expenses.createdAt, cursor.createdAt), lt(expenses.id, cursor.id)),
      )
    : undefined;

  const rows = await db
    .select(withParticipantsSelect())
    .from(expenses)
    .innerJoin(paidByUser, eq(paidByUser.id, expenses.paidByUserId))
    .innerJoin(createdByUser, eq(createdByUser.id, expenses.createdByUserId))
    .where(pageCondition ? and(scope, pageCondition) : scope)
    .orderBy(desc(expenses.createdAt), desc(expenses.id))
    .limit(EXPENSE_PAGE_SIZE + 1);

  const hasMore = rows.length > EXPENSE_PAGE_SIZE;
  const page = hasMore ? rows.slice(0, EXPENSE_PAGE_SIZE) : rows;
  const last = page.at(-1)?.expense;

  return {
    items: page.map((row) => ({ ...row.expense, paidBy: row.paidBy, createdBy: row.createdBy })),
    nextCursor: hasMore && last ? encodeCursor(last) : null,
  };
}

export async function getExpense(
  expenseId: string,
  requesterId: string,
): Promise<ExpenseWithParticipants> {
  const [row] = await db
    .select(withParticipantsSelect())
    .from(expenses)
    .innerJoin(paidByUser, eq(paidByUser.id, expenses.paidByUserId))
    .innerJoin(createdByUser, eq(createdByUser.id, expenses.createdByUserId))
    .where(eq(expenses.id, expenseId))
    .limit(1);

  if (!row) {
    throw new NotFoundError("Expense not found");
  }

  // The expense's own group is the sole source of authorization here — this
  // endpoint takes no group/trip ID from the caller, so nothing client-supplied
  // is ever trusted for access control.
  try {
    await assertCanAccessMainGroup(row.expense.expenseGroupId, requesterId);
  } catch (err) {
    if (err instanceof NotFoundError) {
      throw new NotFoundError("Expense not found");
    }
    throw err;
  }

  return { ...row.expense, paidBy: row.paidBy, createdBy: row.createdBy };
}
