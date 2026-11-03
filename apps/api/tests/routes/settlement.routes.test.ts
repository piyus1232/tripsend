import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { app } from "@/app";
import { db } from "@/db/client";
import { expenseGroups } from "@/models";
import { generateInvite, joinViaInvite } from "@/services/invite.service";
import { createTestUser, sessionCookieFor } from "../helpers/test-auth";

async function createTripViaRoute(cookie: string, name: string) {
  const res = await app.handle(
    new Request("http://localhost/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ name }),
    }),
  );
  const body = (await res.json()) as { data: { trip: { id: string } } };
  return body.data.trip.id;
}

async function getDefaultGroupId(tripId: string): Promise<string> {
  const [group] = await db
    .select()
    .from(expenseGroups)
    .where(and(eq(expenseGroups.tripId, tripId), eq(expenseGroups.isDefault, true)))
    .limit(1);
  if (!group) throw new Error("default group missing");
  return group.id;
}

async function addMainGroupMemberViaInvite(tripId: string, ownerId: string, newUserId: string) {
  const { token } = await generateInvite(tripId, ownerId);
  await joinViaInvite(token, newUserId);
}

async function createExpenseViaRoute(cookie: string, groupId: string, body: Record<string, unknown>) {
  const res = await app.handle(
    new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(body),
    }),
  );
  return res;
}

describe("POST /expense-groups/:groupId/settlements", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${crypto.randomUUID()}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromUserId: crypto.randomUUID(),
          toUserId: crypto.randomUUID(),
          amount: 100,
          currency: "INR",
        }),
      }),
    );
    expect(response.status).toBe(401);
  });

  it("records a settlement and reflects it in balances", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Settlement Trip");
    const groupId = await getDefaultGroupId(tripId);

    const member = await createTestUser();
    await addMainGroupMemberViaInvite(tripId, owner.id, member.id);
    const memberCookie = await sessionCookieFor(member);

    await createExpenseViaRoute(ownerCookie, groupId, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const settleResponse = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: memberCookie },
        body: JSON.stringify({ fromUserId: member.id, toUserId: owner.id, amount: 500, currency: "INR" }),
      }),
    );
    const settleBody = (await settleResponse.json()) as {
      data: { from: { userId: string }; to: { userId: string }; amount: number };
    };
    expect(settleResponse.status).toBe(200);
    expect(settleBody.data.from.userId).toBe(member.id);
    expect(settleBody.data.to.userId).toBe(owner.id);
    expect(settleBody.data.amount).toBe(500);

    const balancesResponse = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/balances`, { headers: { Cookie: ownerCookie } }),
    );
    const balancesBody = (await balancesResponse.json()) as {
      data: { balances: Array<{ currency: string; members: Array<{ userId: string; netBalance: number }> }> };
    };
    const inr = balancesBody.data.balances.find((b) => b.currency === "INR");
    expect(inr?.members.find((m) => m.userId === owner.id)?.netBalance).toBe(0);
    expect(inr?.members.find((m) => m.userId === member.id)?.netBalance).toBe(0);
  });

  it("rejects a recorder who isn't a party to the settlement with 403", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Settlement Bystander Trip");
    const groupId = await getDefaultGroupId(tripId);

    const member = await createTestUser();
    await addMainGroupMemberViaInvite(tripId, owner.id, member.id);
    const bystander = await createTestUser();
    await addMainGroupMemberViaInvite(tripId, owner.id, bystander.id);
    const bystanderCookie = await sessionCookieFor(bystander);

    await createExpenseViaRoute(ownerCookie, groupId, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: bystanderCookie },
        body: JSON.stringify({ fromUserId: member.id, toUserId: owner.id, amount: 100, currency: "INR" }),
      }),
    );
    expect(response.status).toBe(403);
  });

  it("rejects an amount exceeding what is owed with a validation error", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Settlement Excess Trip");
    const groupId = await getDefaultGroupId(tripId);

    const member = await createTestUser();
    await addMainGroupMemberViaInvite(tripId, owner.id, member.id);
    const memberCookie = await sessionCookieFor(member);

    await createExpenseViaRoute(ownerCookie, groupId, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: memberCookie },
        body: JSON.stringify({ fromUserId: member.id, toUserId: owner.id, amount: 5000, currency: "INR" }),
      }),
    );
    expect(response.status).toBe(400);
  });

  it("rejects a malformed body with a validation error", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Settlement Malformed Trip");
    const groupId = await getDefaultGroupId(tripId);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: ownerCookie },
        body: JSON.stringify({ fromUserId: "not-a-uuid", toUserId: owner.id, amount: -5, currency: "IN" }),
      }),
    );
    expect(response.status).toBe(422);
  });
});

describe("GET /expense-groups/:groupId/settlements", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${crypto.randomUUID()}/settlements`),
    );
    expect(response.status).toBe(401);
  });

  it("returns a 404 for a non-member of the trip", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Settlement List Non Member Trip");
    const groupId = await getDefaultGroupId(tripId);

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/settlements`, { headers: { Cookie: outsiderCookie } }),
    );
    expect(response.status).toBe(404);
  });
});

describe("DELETE /expense-groups/:groupId/settlements/:settlementId", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(
        `http://localhost/expense-groups/${crypto.randomUUID()}/settlements/${crypto.randomUUID()}`,
        { method: "DELETE" },
      ),
    );
    expect(response.status).toBe(401);
  });

  it("lets any current trip member undo a settlement", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Settlement Undo Trip");
    const groupId = await getDefaultGroupId(tripId);

    const member = await createTestUser();
    await addMainGroupMemberViaInvite(tripId, owner.id, member.id);
    const memberCookie = await sessionCookieFor(member);

    await createExpenseViaRoute(ownerCookie, groupId, {
      description: "Dinner",
      amount: 1000,
      currency: "INR",
      category: "food",
      paidByUserId: owner.id,
    });

    const settleResponse = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: memberCookie },
        body: JSON.stringify({ fromUserId: member.id, toUserId: owner.id, amount: 500, currency: "INR" }),
      }),
    );
    const settleBody = (await settleResponse.json()) as { data: { id: string } };

    const deleteResponse = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/settlements/${settleBody.data.id}`, {
        method: "DELETE",
        headers: { Cookie: ownerCookie },
      }),
    );
    expect(deleteResponse.status).toBe(200);

    const balancesResponse = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/balances`, { headers: { Cookie: ownerCookie } }),
    );
    const balancesBody = (await balancesResponse.json()) as {
      data: { balances: Array<{ currency: string; members: Array<{ userId: string; netBalance: number }> }> };
    };
    const inr = balancesBody.data.balances.find((b) => b.currency === "INR");
    expect(inr?.members.find((m) => m.userId === owner.id)?.netBalance).toBe(500);
  });
});
