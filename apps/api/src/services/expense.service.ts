import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db/client";
import { expenses, trips, tripMembers, users } from "@/models";
import {
  type ExpenseAuditEntry,
  listExpenseHistory,
  recordExpenseAudit,
  toFieldSnapshot,
} from "@/services/expense-audit.service";
import { assertCanAccessGroup, listCurrentGroupMemberIds } from "@/services/expense-group.service";
import {
  createSplitsForExpense,
  getSplitsForExpense,
  getSplitsForExpenseIds,
  recalculateSplitsForExpense,
} from "@/services/expense-split.service";
import { createNotifications, notificationRecipients } from "@/services/notification.service";
import { publishNotification } from "@/services/realtime.service";
import { getDisplayName } from "@/services/trip.service";
import type { ExpenseCategory, ExpenseParticipant, ExpenseRow, ExpenseSplitShare } from "@/types";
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
export async function assertCanAccessMainGroup(groupId: string, requesterId: string) {
  const group = await assertCanAccessGroup(groupId, requesterId);
  if (!group.isDefault) {
    throw new InvalidExpenseError("Expenses are only supported in the trip's main group for now");
  }
  return group;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(raw: string): boolean {
  if (!ISO_DATE_PATTERN.test(raw)) return false;
  const [year, month, day] = raw.split("-").map(Number);
  const parsed = new Date(Date.UTC(year as number, (month as number) - 1, day as number));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === (month as number) - 1 &&
    parsed.getUTCDate() === day
  );
}

export interface CreateExpenseInput {
  description: string;
  amount: number;
  currency: string;
  category: string;
  paidByUserId: string;
  expenseDate?: string;
}

interface ValidatedExpenseFields {
  description: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  expenseDate?: string;
}

// Shared by createExpense and updateExpense — both accept the same field shape
// and must enforce identical rules (full-replace semantics on edit, not partial).
function validateExpenseFields(input: CreateExpenseInput): ValidatedExpenseFields {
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

  if (input.expenseDate !== undefined && !isValidIsoDate(input.expenseDate)) {
    throw new InvalidExpenseError("Invalid expense date");
  }

  return {
    description,
    amount: input.amount,
    currency,
    category: input.category as ExpenseCategory,
    expenseDate: input.expenseDate,
  };
}

async function assertPayerIsTripMember(tripId: string, paidByUserId: string): Promise<void> {
  const [payerMembership] = await db
    .select({ userId: tripMembers.userId })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.userId, paidByUserId)))
    .limit(1);
  if (!payerMembership) {
    throw new InvalidExpenseError("The payer must be a current member of this trip");
  }
}

export interface ExpenseWithSplits extends ExpenseRow {
  splits: ExpenseSplitShare[];
}

export async function createExpense(
  groupId: string,
  requesterId: string,
  input: CreateExpenseInput,
): Promise<ExpenseWithSplits> {
  const group = await assertCanAccessMainGroup(groupId, requesterId);
  const fields = validateExpenseFields(input);
  await assertPayerIsTripMember(group.tripId, input.paidByUserId);

  const [trip] = await db.select({ name: trips.name }).from(trips).where(eq(trips.id, group.tripId)).limit(1);
  const actorDisplayName = await getDisplayName(requesterId);

  const { expense, splits, createdNotifications } = await db.transaction(async (tx) => {
    const [insertedExpense] = await tx
      .insert(expenses)
      .values({
        expenseGroupId: groupId,
        description: fields.description,
        amount: fields.amount,
        currency: fields.currency,
        category: fields.category,
        paidByUserId: input.paidByUserId,
        createdByUserId: requesterId,
        ...(fields.expenseDate !== undefined ? { expenseDate: fields.expenseDate } : {}),
      })
      .returning();

    if (!insertedExpense) {
      throw new Error("Failed to create expense");
    }

    // Equal split among every current Main group member, including the payer —
    // read inside the same transaction as the insert above so the snapshot is
    // consistent with whatever this transaction just committed to. The same
    // member list doubles as the notification recipient set below — no need
    // for a second query just for that.
    const memberIds = await listCurrentGroupMemberIds(tx, groupId);
    await createSplitsForExpense(tx, insertedExpense.id, insertedExpense.amount, memberIds);
    const insertedSplits = await getSplitsForExpense(tx, insertedExpense.id);

    await recordExpenseAudit(tx, {
      expenseId: insertedExpense.id,
      action: "created",
      actorUserId: requesterId,
      previousValues: null,
      newValues: toFieldSnapshot(insertedExpense),
    });

    const recipients = notificationRecipients(memberIds, requesterId);
    const created = await createNotifications(tx, {
      recipientUserIds: recipients,
      type: "expense_added",
      actorUserId: requesterId,
      tripId: group.tripId,
      payload: {
        tripName: trip?.name,
        actorDisplayName,
        description: insertedExpense.description,
        amount: insertedExpense.amount,
        currency: insertedExpense.currency,
      },
    });

    return { expense: insertedExpense, splits: insertedSplits, createdNotifications: created };
  });

  for (const notification of createdNotifications) {
    publishNotification(notification.recipientUserId, notification);
  }

  return { ...expense, splits };
}

// Loads a non-deleted expense and checks access (trip membership + main
// group, via assertCanAccessMainGroup — same identical-404 info-leak
// protection as getExpense). Any current trip member may modify any expense
// in the group — this is a shared, collaborative log, not a per-row
// ownership model (deliberate policy: see specs/features/007 "any member can
// edit/delete" section). The audit log is what keeps this safe, not an
// authorization restriction. Shared by update/delete.
async function loadModifiableExpense(
  expenseId: string,
  requesterId: string,
): Promise<{ expense: ExpenseRow; tripId: string }> {
  const [expense] = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.id, expenseId), isNull(expenses.deletedAt)))
    .limit(1);

  if (!expense) {
    throw new NotFoundError("Expense not found");
  }

  let tripId: string;
  try {
    const group = await assertCanAccessMainGroup(expense.expenseGroupId, requesterId);
    tripId = group.tripId;
  } catch (err) {
    if (err instanceof NotFoundError) {
      throw new NotFoundError("Expense not found");
    }
    throw err;
  }

  return { expense, tripId };
}

export async function updateExpense(
  expenseId: string,
  requesterId: string,
  input: CreateExpenseInput,
): Promise<ExpenseWithSplits> {
  const { expense: existing, tripId } = await loadModifiableExpense(expenseId, requesterId);
  const fields = validateExpenseFields(input);
  await assertPayerIsTripMember(tripId, input.paidByUserId);

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(expenses)
      .set({
        description: fields.description,
        amount: fields.amount,
        currency: fields.currency,
        category: fields.category,
        paidByUserId: input.paidByUserId,
        expenseDate: fields.expenseDate ?? undefined,
        updatedAt: new Date(),
      })
      .where(eq(expenses.id, expenseId))
      .returning();

    if (!updated) {
      throw new Error("Failed to update expense");
    }

    // Changing description/category/date/payer must never touch shares —
    // only an actual amount change recalculates them, and only for the
    // expense's existing stored participants (never re-derived from current
    // membership; see recalculateSplitsForExpense).
    if (updated.amount !== existing.amount) {
      await recalculateSplitsForExpense(tx, expenseId, updated.amount);
    }
    const splits = await getSplitsForExpense(tx, expenseId);

    await recordExpenseAudit(tx, {
      expenseId,
      action: "updated",
      actorUserId: requesterId,
      previousValues: toFieldSnapshot(existing),
      newValues: toFieldSnapshot(updated),
    });

    return { ...updated, splits };
  });
}

export async function deleteExpense(expenseId: string, requesterId: string): Promise<void> {
  const { expense: existing } = await loadModifiableExpense(expenseId, requesterId);

  await db.transaction(async (tx) => {
    await tx.update(expenses).set({ deletedAt: new Date() }).where(eq(expenses.id, expenseId));
    await recordExpenseAudit(tx, {
      expenseId,
      action: "deleted",
      actorUserId: requesterId,
      previousValues: toFieldSnapshot(existing),
      newValues: null,
    });
  });
}

export interface ExpenseWithParticipants extends ExpenseRow {
  paidBy: ExpenseParticipant;
  createdBy: ExpenseParticipant;
  splits: ExpenseSplitShare[];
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
  const scope = and(eq(expenses.expenseGroupId, groupId), isNull(expenses.deletedAt));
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

  // One batched query for the whole page's splits, regardless of page size or
  // participant counts — not a per-expense fetch.
  const splitsByExpenseId = await getSplitsForExpenseIds(db, page.map((row) => row.expense.id));

  return {
    items: page.map((row) => ({
      ...row.expense,
      paidBy: row.paidBy,
      createdBy: row.createdBy,
      splits: splitsByExpenseId.get(row.expense.id) ?? [],
    })),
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
    .where(and(eq(expenses.id, expenseId), isNull(expenses.deletedAt)))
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

  const splits = await getSplitsForExpense(db, row.expense.id);
  return { ...row.expense, paidBy: row.paidBy, createdBy: row.createdBy, splits };
}

// Deliberately does NOT filter by deletedAt — the whole point is to be able
// to see the history of a deleted expense, including the "deleted" entry
// itself. Authorization still goes through the expense's own group, same as
// getExpense, so a non-member gets the identical 404 whether or not the
// expense is soft-deleted.
export async function getExpenseHistory(
  expenseId: string,
  requesterId: string,
): Promise<ExpenseAuditEntry[]> {
  const [expense] = await db
    .select({ expenseGroupId: expenses.expenseGroupId })
    .from(expenses)
    .where(eq(expenses.id, expenseId))
    .limit(1);

  if (!expense) {
    throw new NotFoundError("Expense not found");
  }

  try {
    await assertCanAccessMainGroup(expense.expenseGroupId, requesterId);
  } catch (err) {
    if (err instanceof NotFoundError) {
      throw new NotFoundError("Expense not found");
    }
    throw err;
  }

  return listExpenseHistory(db, expenseId);
}
