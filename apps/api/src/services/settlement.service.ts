import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq } from "drizzle-orm";
import { db, isSerializationFailure } from "@/db/client";
import { expenseSettlements, trips, users } from "@/models";
import type { ExpenseSettlementRow } from "@/models";
import { getMainGroupBalances } from "@/services/balance.service";
import { assertCanAccessGroup } from "@/services/expense-group.service";
import { createNotifications } from "@/services/notification.service";
import { publishNotification } from "@/services/realtime.service";
import { getDisplayName } from "@/services/trip.service";
import { SUPPORTED_CURRENCIES } from "@/types";
import type { ExpenseParticipant } from "@/types";
import { ForbiddenError, InvalidSettlementError, NotFoundError } from "@/utils/errors";

const CURRENCY_SET = new Set(SUPPORTED_CURRENCIES);

const fromUser = alias(users, "settlement_from_user");
const toUser = alias(users, "settlement_to_user");
const recordedByUser = alias(users, "settlement_recorded_by_user");

export interface SettlementEntry {
  id: string;
  amount: number;
  currency: string;
  from: ExpenseParticipant;
  to: ExpenseParticipant;
  recordedBy: ExpenseParticipant;
  createdAt: Date;
}

export interface RecordSettlementInput {
  fromUserId: string;
  toUserId: string;
  amount: number;
  currency: string;
}

function withParticipantsSelect() {
  return {
    settlement: expenseSettlements,
    from: { userId: fromUser.id, name: fromUser.name, email: fromUser.email },
    to: { userId: toUser.id, name: toUser.name, email: toUser.email },
    recordedBy: { userId: recordedByUser.id, name: recordedByUser.name, email: recordedByUser.email },
  };
}

function toEntry(row: {
  settlement: ExpenseSettlementRow;
  from: ExpenseParticipant;
  to: ExpenseParticipant;
  recordedBy: ExpenseParticipant;
}): SettlementEntry {
  return {
    id: row.settlement.id,
    amount: row.settlement.amount,
    currency: row.settlement.currency,
    from: row.from,
    to: row.to,
    recordedBy: row.recordedBy,
    createdAt: row.settlement.createdAt,
  };
}

export async function recordSettlement(
  groupId: string,
  requesterId: string,
  input: RecordSettlementInput,
): Promise<SettlementEntry> {
  // Membership check first, same as every other group-scoped service — a
  // non-member gets a 404 (the group doesn't appear to exist to them) rather
  // than a 403 that would confirm the group's existence.
  const group = await assertCanAccessGroup(groupId, requesterId);

  if (requesterId !== input.fromUserId && requesterId !== input.toUserId) {
    throw new ForbiddenError("Only the payer or recipient can record this settlement");
  }
  if (input.fromUserId === input.toUserId) {
    throw new InvalidSettlementError("A settlement cannot be between the same user");
  }
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new InvalidSettlementError("Invalid amount");
  }

  const currency = input.currency.toUpperCase();
  if (!CURRENCY_SET.has(currency)) {
    throw new InvalidSettlementError("Unsupported currency code");
  }

  // The balance read and the settlement insert must see one consistent
  // snapshot — otherwise two concurrent "mark as paid" clicks can both read
  // "₹500 owed", both pass the maxSettleable check, and both insert, settling
  // ₹1000 against a ₹500 debt. SERIALIZABLE isolation makes Postgres abort
  // the loser of that race instead of letting it silently double-settle; we
  // retry the loser a few times since a conflict here just means "the other
  // request already covered this, re-read and decide again."
  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await attemptRecordSettlement(groupId, requesterId, input, currency, group.tripId);
    } catch (err) {
      if (isSerializationFailure(err) && attempt < MAX_ATTEMPTS) continue;
      if (isSerializationFailure(err)) {
        throw new InvalidSettlementError(
          "This settlement conflicts with another change that just happened — please try again.",
        );
      }
      throw err;
    }
  }
  throw new Error("unreachable");
}

async function attemptRecordSettlement(
  groupId: string,
  requesterId: string,
  input: RecordSettlementInput,
  currency: string,
  tripId: string,
): Promise<SettlementEntry> {
  const { settlementId, notifications } = await db.transaction(
    async (tx) => {
      // Re-derive live balances rather than trusting anything client-supplied
      // — a settlement is only valid if the payer is genuinely a debtor and
      // the recipient genuinely a creditor for at least this amount, right
      // now, inside this same transaction.
      const balances = await getMainGroupBalances(groupId, requesterId, tx);
      const currencyGroup = balances.find((group) => group.currency === currency);
      const payer = currencyGroup?.members.find((member) => member.userId === input.fromUserId);
      const recipient = currencyGroup?.members.find((member) => member.userId === input.toUserId);

      if (!payer || !recipient) {
        throw new InvalidSettlementError("Both users must have an existing balance in this currency");
      }
      if (payer.netBalance >= 0) {
        throw new InvalidSettlementError("The payer does not currently owe money in this currency");
      }
      if (recipient.netBalance <= 0) {
        throw new InvalidSettlementError("The recipient is not currently owed money in this currency");
      }

      const maxSettleable = Math.min(-payer.netBalance, recipient.netBalance);
      if (input.amount > maxSettleable) {
        throw new InvalidSettlementError("Amount exceeds what is currently owed between these two users");
      }

      const [trip] = await tx.select({ name: trips.name }).from(trips).where(eq(trips.id, tripId)).limit(1);
      const [fromDisplayName, toDisplayName] = await Promise.all([
        getDisplayName(input.fromUserId),
        getDisplayName(input.toUserId),
      ]);
      // The counterparty — whichever party did NOT click "mark as paid" — is
      // the only one who needs to find out; the actor already knows what
      // they just did, and nobody else's balance changes from a settlement
      // between these two.
      const counterpartyId = requesterId === input.fromUserId ? input.toUserId : input.fromUserId;

      const [row] = await tx
        .insert(expenseSettlements)
        .values({
          expenseGroupId: groupId,
          fromUserId: input.fromUserId,
          toUserId: input.toUserId,
          amount: input.amount,
          currency,
          recordedByUserId: requesterId,
        })
        .returning();

      if (!row) {
        throw new Error("Failed to record settlement");
      }

      const created = await createNotifications(tx, {
        recipientUserIds: [counterpartyId],
        type: "expense_settled",
        actorUserId: requesterId,
        tripId,
        payload: {
          tripName: trip?.name,
          fromDisplayName,
          toDisplayName,
          amount: input.amount,
          currency,
        },
      });

      return { settlementId: row.id, notifications: created };
    },
    { isolationLevel: "serializable" },
  );

  for (const notification of notifications) {
    publishNotification(notification.recipientUserId, notification);
  }

  return getSettlement(settlementId);
}

async function getSettlement(settlementId: string): Promise<SettlementEntry> {
  const [row] = await db
    .select(withParticipantsSelect())
    .from(expenseSettlements)
    .innerJoin(fromUser, eq(fromUser.id, expenseSettlements.fromUserId))
    .innerJoin(toUser, eq(toUser.id, expenseSettlements.toUserId))
    .innerJoin(recordedByUser, eq(recordedByUser.id, expenseSettlements.recordedByUserId))
    .where(eq(expenseSettlements.id, settlementId))
    .limit(1);

  if (!row) {
    throw new NotFoundError("Settlement not found");
  }
  return toEntry(row);
}

export async function listSettlements(groupId: string, requesterId: string): Promise<SettlementEntry[]> {
  await assertCanAccessGroup(groupId, requesterId);

  const rows = await db
    .select(withParticipantsSelect())
    .from(expenseSettlements)
    .innerJoin(fromUser, eq(fromUser.id, expenseSettlements.fromUserId))
    .innerJoin(toUser, eq(toUser.id, expenseSettlements.toUserId))
    .innerJoin(recordedByUser, eq(recordedByUser.id, expenseSettlements.recordedByUserId))
    .where(eq(expenseSettlements.expenseGroupId, groupId))
    .orderBy(desc(expenseSettlements.createdAt));

  return rows.map(toEntry);
}

// Any current trip member may undo a settlement (corrective action, same
// permission philosophy as Module 6's expense edit/delete — not restricted
// to the two original parties, since this is about fixing a mistake, not
// declaring a fact about money that moved).
export async function deleteSettlement(groupId: string, requesterId: string, settlementId: string): Promise<void> {
  await assertCanAccessGroup(groupId, requesterId);

  // Scoped by expenseGroupId too — knowing a settlement's ID alone must not
  // let someone target a settlement belonging to a different group just by
  // passing a groupId they do have access to.
  const [existing] = await db
    .select({ id: expenseSettlements.id })
    .from(expenseSettlements)
    .where(and(eq(expenseSettlements.id, settlementId), eq(expenseSettlements.expenseGroupId, groupId)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError("Settlement not found");
  }

  await db.delete(expenseSettlements).where(eq(expenseSettlements.id, settlementId));
}
