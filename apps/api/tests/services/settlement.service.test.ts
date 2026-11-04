import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { expenseGroupMembers, expenseGroups, tripMembers } from "@/models";
import { getMainGroupBalances } from "@/services/balance.service";
import { createExpense } from "@/services/expense.service";
import { createExpenseGroup } from "@/services/expense-group.service";
import { listNotifications } from "@/services/notification.service";
import { deleteSettlement, listSettlements, recordSettlement } from "@/services/settlement.service";
import { removeMember } from "@/services/trip.service";
import { createTrip } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

async function getDefaultGroupId(tripId: string): Promise<string> {
  const [group] = await db
    .select()
    .from(expenseGroups)
    .where(and(eq(expenseGroups.tripId, tripId), eq(expenseGroups.isDefault, true)))
    .limit(1);
  if (!group) throw new Error("default group missing");
  return group.id;
}

async function addMainGroupMember(tripId: string, groupId: string, userId: string) {
  await db.insert(tripMembers).values({ tripId, userId, permissions: "member" });
  await db.insert(expenseGroupMembers).values({ expenseGroupId: groupId, tripId, userId });
}

function balanceOf(currencyBalances: Awaited<ReturnType<typeof getMainGroupBalances>>, currency: string) {
  const entry = currencyBalances.find((c) => c.currency === currency);
  if (!entry) throw new Error(`no balances for currency ${currency}`);
  return entry;
}

async function setupDebt(amount: number) {
  const owner = await createTestUser();
  const member = await createTestUser();
  const { trip } = await createTrip(owner.id, "Settlement Trip");
  const groupId = await getDefaultGroupId(trip.id);
  await addMainGroupMember(trip.id, groupId, member.id);

  await createExpense(groupId, owner.id, {
    description: "Dinner",
    amount,
    currency: "INR",
    category: "food",
    paidByUserId: owner.id,
  });
  // member owes owner amount/2
  return { owner, member, trip, groupId };
}

describe("recordSettlement", () => {
  it("fully settling a debt zeroes both net balances and removes the suggested transfer", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    await recordSettlement(groupId, member.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    expect(inr.members.find((m) => m.userId === owner.id)?.netBalance).toBe(0);
    expect(inr.members.find((m) => m.userId === member.id)?.netBalance).toBe(0);
    expect(inr.suggestedTransfers).toEqual([]);
  });

  it("a partial settlement reduces the balance and shrinks the suggested transfer", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    await recordSettlement(groupId, member.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 200,
      currency: "INR",
    });

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    expect(inr.members.find((m) => m.userId === owner.id)?.netBalance).toBe(300);
    expect(inr.members.find((m) => m.userId === member.id)?.netBalance).toBe(-300);
    expect(inr.suggestedTransfers).toEqual([{ fromUserId: member.id, toUserId: owner.id, amount: 300 }]);
  });

  it("two sequential partial settlements fully settle a debt", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    await recordSettlement(groupId, member.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 200,
      currency: "INR",
    });
    await recordSettlement(groupId, owner.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 300,
      currency: "INR",
    });

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    expect(inr.members.every((m) => m.netBalance === 0)).toBe(true);
    expect(inr.suggestedTransfers).toEqual([]);
  });

  it("either party (recipient too) can record the settlement", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    const settlement = await recordSettlement(groupId, owner.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });
    expect(settlement.recordedBy.userId).toBe(owner.id);
  });

  it("rejects a recorder who isn't the payer or recipient with 403", async () => {
    const { owner, member, groupId, trip } = await setupDebt(1000);
    const bystander = await createTestUser();
    await addMainGroupMember(trip.id, groupId, bystander.id);

    await expect(
      recordSettlement(groupId, bystander.id, {
        fromUserId: member.id,
        toUserId: owner.id,
        amount: 500,
        currency: "INR",
      }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("rejects settling with yourself", async () => {
    const { owner, groupId } = await setupDebt(1000);

    await expect(
      recordSettlement(groupId, owner.id, {
        fromUserId: owner.id,
        toUserId: owner.id,
        amount: 100,
        currency: "INR",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a payer who isn't actually a debtor", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    // owner is the creditor here, not a debtor
    await expect(
      recordSettlement(groupId, owner.id, {
        fromUserId: owner.id,
        toUserId: member.id,
        amount: 100,
        currency: "INR",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects an amount exceeding what is currently owed", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    await expect(
      recordSettlement(groupId, member.id, {
        fromUserId: member.id,
        toUserId: owner.id,
        amount: 501,
        currency: "INR",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects an unsupported currency", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    await expect(
      recordSettlement(groupId, member.id, {
        fromUserId: member.id,
        toUserId: owner.id,
        amount: 100,
        currency: "ZZZ",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a currency with no corresponding balances", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    await expect(
      recordSettlement(groupId, member.id, {
        fromUserId: member.id,
        toUserId: owner.id,
        amount: 100,
        currency: "USD",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a non-member of the trip with 404", async () => {
    const { owner, member, groupId } = await setupDebt(1000);
    const outsider = await createTestUser();

    await expect(
      recordSettlement(groupId, outsider.id, {
        fromUserId: member.id,
        toUserId: owner.id,
        amount: 100,
        currency: "INR",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("hides a private group's settlements from a trip member who is not in it", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Settlement Private Group Trip");
    const mainGroupId = await getDefaultGroupId(trip.id);
    await addMainGroupMember(trip.id, mainGroupId, outsider.id);

    const { group } = await createExpenseGroup(trip.id, owner.id, "Side trip", []);

    // Indistinguishable from "no such group" — the info-leak policy.
    await expect(listSettlements(group.id, outsider.id)).rejects.toMatchObject({ status: 404 });
    await expect(
      recordSettlement(group.id, outsider.id, {
        fromUserId: outsider.id,
        toUserId: owner.id,
        amount: 100,
        currency: "INR",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("can still settle with a member who has since left the trip", async () => {
    const { owner, member, trip, groupId } = await setupDebt(1000);
    await removeMember(trip.id, owner.id, member.id);

    const settlement = await recordSettlement(groupId, owner.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });
    expect(settlement.from.userId).toBe(member.id);

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    expect(inr.members.find((m) => m.userId === member.id)?.isCurrentMember).toBe(false);
    expect(inr.members.find((m) => m.userId === member.id)?.netBalance).toBe(0);
  });
});

describe("deleteSettlement", () => {
  it("removes a settlement and restores the balance (undo)", async () => {
    const { owner, member, groupId } = await setupDebt(1000);
    const settlement = await recordSettlement(groupId, member.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });

    await deleteSettlement(groupId, owner.id, settlement.id);

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    expect(inr.members.find((m) => m.userId === owner.id)?.netBalance).toBe(500);
  });

  it("any current trip member can undo a settlement, not just the two parties", async () => {
    const { owner, member, groupId, trip } = await setupDebt(1000);
    const bystander = await createTestUser();
    await addMainGroupMember(trip.id, groupId, bystander.id);
    const settlement = await recordSettlement(groupId, owner.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });

    await deleteSettlement(groupId, bystander.id, settlement.id);

    const balances = await getMainGroupBalances(groupId, owner.id);
    const inr = balanceOf(balances, "INR");
    expect(inr.members.find((m) => m.userId === owner.id)?.netBalance).toBe(500);
  });

  it("rejects deleting a settlement that belongs to a different group", async () => {
    const { owner, member, groupId } = await setupDebt(1000);
    const settlement = await recordSettlement(groupId, member.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });

    const otherOwner = await createTestUser();
    const { trip: otherTrip } = await createTrip(otherOwner.id, "Other Settlement Trip");
    const otherGroupId = await getDefaultGroupId(otherTrip.id);

    await expect(deleteSettlement(otherGroupId, otherOwner.id, settlement.id)).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe("listSettlements", () => {
  it("returns settlements newest-first with participant info", async () => {
    const { owner, member, groupId } = await setupDebt(1000);
    await recordSettlement(groupId, member.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 100,
      currency: "INR",
    });
    await recordSettlement(groupId, member.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 100,
      currency: "INR",
    });

    const settlements = await listSettlements(groupId, owner.id);
    expect(settlements).toHaveLength(2);
    expect(settlements[0]?.createdAt.getTime()).toBeGreaterThanOrEqual(settlements[1]?.createdAt.getTime() ?? 0);
    expect(settlements[0]?.from.userId).toBe(member.id);
    expect(settlements[0]?.to.userId).toBe(owner.id);
  });

  it("rejects a non-member of the trip with 404", async () => {
    const { groupId } = await setupDebt(1000);
    const outsider = await createTestUser();

    await expect(listSettlements(groupId, outsider.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe("expense_settled notification", () => {
  it("notifies only the counterparty, not the recorder", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    // member (the payer) records the settlement — owner (the recipient) is
    // the counterparty and should be the one notified.
    await recordSettlement(groupId, member.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });

    const { items: ownerNotifications } = await listNotifications(owner.id, undefined);
    const settledNotification = ownerNotifications.find((n) => n.type === "expense_settled");
    expect(settledNotification).toBeDefined();
    expect(settledNotification?.payload).toMatchObject({
      amount: 500,
      currency: "INR",
    });

    const { items: memberNotifications } = await listNotifications(member.id, undefined);
    expect(memberNotifications.some((n) => n.type === "expense_settled")).toBe(false);
  });

  it("notifies the counterparty regardless of which party recorded it", async () => {
    const { owner, member, groupId } = await setupDebt(1000);

    // owner (the recipient) records it this time — member is the counterparty.
    await recordSettlement(groupId, owner.id, {
      fromUserId: member.id,
      toUserId: owner.id,
      amount: 500,
      currency: "INR",
    });

    const { items: memberNotifications } = await listNotifications(member.id, undefined);
    expect(memberNotifications.some((n) => n.type === "expense_settled")).toBe(true);

    const { items: ownerNotifications } = await listNotifications(owner.id, undefined);
    expect(ownerNotifications.some((n) => n.type === "expense_settled")).toBe(false);
  });
});
