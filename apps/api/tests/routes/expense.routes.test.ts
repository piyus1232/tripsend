import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { app } from "@/app";
import { db } from "@/db/client";
import { expenseGroups, tripMembers } from "@/models";
import { generateInvite, joinViaInvite } from "@/services/invite.service";
import { createTestUser, sessionCookieFor } from "../helpers/test-auth";

// Real join flow (not a raw tripMembers insert) — keeps expense_group_members
// in sync the same way production joins do, which splitting relies on.
async function addMainGroupMemberViaInvite(tripId: string, ownerId: string, newUserId: string) {
  const { token } = await generateInvite(tripId, ownerId);
  await joinViaInvite(token, newUserId);
}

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

describe("POST /expense-groups/:groupId/expenses", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${crypto.randomUUID()}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "Nope",
          amount: 100,
          currency: "INR",
          category: "food",
          paidByUserId: crypto.randomUUID(),
        }),
      }),
    );
    expect(response.status).toBe(401);
  });

  it("rejects an invalid category with a validation error", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Expense Category Trip");
    const groupId = await getDefaultGroupId(tripId);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Nope",
          amount: 100,
          currency: "INR",
          category: "not-real",
          paidByUserId: owner.id,
        }),
      }),
    );
    expect(response.status).toBe(422);
  });

  it("rejects a malformed expenseDate with a validation error", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Expense Date Trip");
    const groupId = await getDefaultGroupId(tripId);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Nope",
          amount: 100,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
          expenseDate: "01/15/2026",
        }),
      }),
    );
    expect(response.status).toBe(422);
  });

  it("accepts an explicit expenseDate and returns it", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Expense Date Explicit Trip");
    const groupId = await getDefaultGroupId(tripId);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Backdated",
          amount: 100,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
          expenseDate: "2026-01-15",
        }),
      }),
    );
    const body = (await response.json()) as { data: { expenseDate: string } };

    expect(response.status).toBe(200);
    expect(body.data.expenseDate).toBe("2026-01-15");
  });

  it("creates an expense and ignores an overridden createdByUserId in the body", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Expense Trust Trip");
    const groupId = await getDefaultGroupId(tripId);
    const impersonatedId = crypto.randomUUID();

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Dinner",
          amount: 2500,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
          createdByUserId: impersonatedId,
        }),
      }),
    );
    const body = (await response.json()) as { data: { createdByUserId: string } };

    expect(response.status).toBe(200);
    expect(body.data.createdByUserId).toBe(owner.id);
  });

  it("rejects a non-member of the trip", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Non Member Expense Trip");
    const groupId = await getDefaultGroupId(tripId);

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: outsiderCookie },
        body: JSON.stringify({
          description: "Nope",
          amount: 100,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );
    expect(response.status).toBe(404);
  });
});

describe("GET /expense-groups/:groupId/expenses", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${crypto.randomUUID()}/expenses`),
    );
    expect(response.status).toBe(401);
  });

  it("returns created expenses for an authorized member", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route List Expense Trip");
    const groupId = await getDefaultGroupId(tripId);

    await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Snacks",
          amount: 150,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, { headers: { Cookie: cookie } }),
    );
    const body = (await response.json()) as {
      data: { items: Array<{ description: string }>; nextCursor: string | null };
    };

    expect(response.status).toBe(200);
    expect(body.data.items.some((e) => e.description === "Snacks")).toBe(true);
  });
});

describe("GET /expenses/:expenseId", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(new Request(`http://localhost/expenses/${crypto.randomUUID()}`));
    expect(response.status).toBe(401);
  });

  it("returns 404 for a non-existent expense", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);

    const response = await app.handle(
      new Request(`http://localhost/expenses/${crypto.randomUUID()}`, { headers: { Cookie: cookie } }),
    );
    expect(response.status).toBe(404);
  });

  it("a different trip's member gets 404 for someone else's expense", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Detail Isolation Trip");
    const groupId = await getDefaultGroupId(tripId);

    const createRes = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: ownerCookie },
        body: JSON.stringify({
          description: "Private-ish",
          amount: 100,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );
    const createBody = (await createRes.json()) as { data: { id: string } };

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);
    await createTripViaRoute(outsiderCookie, "Unrelated Trip");

    const response = await app.handle(
      new Request(`http://localhost/expenses/${createBody.data.id}`, { headers: { Cookie: outsiderCookie } }),
    );
    expect(response.status).toBe(404);
  });
});

async function createExpenseViaRoute(cookie: string, groupId: string, body: Record<string, unknown>) {
  const res = await app.handle(
    new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(body),
    }),
  );
  const parsed = (await res.json()) as { data: { id: string } };
  return parsed.data.id;
}

const SAMPLE_EXPENSE_BODY = {
  description: "Dinner",
  amount: 500,
  currency: "INR",
  category: "food",
};

describe("PATCH /expenses/:expenseId", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/expenses/${crypto.randomUUID()}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...SAMPLE_EXPENSE_BODY, paidByUserId: crypto.randomUUID() }),
      }),
    );
    expect(response.status).toBe(401);
  });

  it("lets the creator update the expense", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Update Trip");
    const groupId = await getDefaultGroupId(tripId);
    const expenseId = await createExpenseViaRoute(cookie, groupId, {
      ...SAMPLE_EXPENSE_BODY,
      paidByUserId: owner.id,
    });

    const response = await app.handle(
      new Request(`http://localhost/expenses/${expenseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Updated dinner",
          amount: 777,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );
    const body = (await response.json()) as { data: { description: string; amount: number } };

    expect(response.status).toBe(200);
    expect(body.data.description).toBe("Updated dinner");
    expect(body.data.amount).toBe(777);
  });

  it("lets any current trip member update an expense they didn't create", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Update Not Creator Trip");
    const groupId = await getDefaultGroupId(tripId);
    const expenseId = await createExpenseViaRoute(ownerCookie, groupId, {
      ...SAMPLE_EXPENSE_BODY,
      paidByUserId: owner.id,
    });

    const member = await createTestUser();
    await db.insert(tripMembers).values({ tripId, userId: member.id, permissions: "member" });
    const memberCookie = await sessionCookieFor(member);

    const response = await app.handle(
      new Request(`http://localhost/expenses/${expenseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: memberCookie },
        body: JSON.stringify({ ...SAMPLE_EXPENSE_BODY, description: "Fixed by teammate", paidByUserId: owner.id }),
      }),
    );
    const body = (await response.json()) as { data: { description: string } };
    expect(response.status).toBe(200);
    expect(body.data.description).toBe("Fixed by teammate");
  });

  it("rejects an invalid body with a validation error", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Update Validation Trip");
    const groupId = await getDefaultGroupId(tripId);
    const expenseId = await createExpenseViaRoute(cookie, groupId, {
      ...SAMPLE_EXPENSE_BODY,
      paidByUserId: owner.id,
    });

    const response = await app.handle(
      new Request(`http://localhost/expenses/${expenseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ ...SAMPLE_EXPENSE_BODY, amount: -5, paidByUserId: owner.id }),
      }),
    );
    expect(response.status).toBe(422);
  });
});

describe("DELETE /expenses/:expenseId", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/expenses/${crypto.randomUUID()}`, { method: "DELETE" }),
    );
    expect(response.status).toBe(401);
  });

  it("lets the creator delete the expense, then 404s on fetch", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Delete Trip");
    const groupId = await getDefaultGroupId(tripId);
    const expenseId = await createExpenseViaRoute(cookie, groupId, {
      ...SAMPLE_EXPENSE_BODY,
      paidByUserId: owner.id,
    });

    const deleteResponse = await app.handle(
      new Request(`http://localhost/expenses/${expenseId}`, { method: "DELETE", headers: { Cookie: cookie } }),
    );
    expect(deleteResponse.status).toBe(200);

    const getResponse = await app.handle(
      new Request(`http://localhost/expenses/${expenseId}`, { headers: { Cookie: cookie } }),
    );
    expect(getResponse.status).toBe(404);
  });

  it("lets any current trip member delete an expense they didn't create", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Delete Not Creator Trip");
    const groupId = await getDefaultGroupId(tripId);
    const expenseId = await createExpenseViaRoute(ownerCookie, groupId, {
      ...SAMPLE_EXPENSE_BODY,
      paidByUserId: owner.id,
    });

    const member = await createTestUser();
    await db.insert(tripMembers).values({ tripId, userId: member.id, permissions: "member" });
    const memberCookie = await sessionCookieFor(member);

    const response = await app.handle(
      new Request(`http://localhost/expenses/${expenseId}`, { method: "DELETE", headers: { Cookie: memberCookie } }),
    );
    expect(response.status).toBe(200);
  });
});

describe("expense splitting response contract (Module 4)", () => {
  it("POST response includes splits for every current Main group member", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Split Create Trip");
    const groupId = await getDefaultGroupId(tripId);
    const member = await createTestUser();
    await addMainGroupMemberViaInvite(tripId, owner.id, member.id);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Dinner",
          amount: 999,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );
    const body = (await response.json()) as {
      data: { splits: Array<{ userId: string; shareAmount: number }> };
    };

    expect(response.status).toBe(200);
    expect(body.data.splits).toHaveLength(2);
    expect(body.data.splits.reduce((sum, s) => sum + s.shareAmount, 0)).toBe(999);
  });

  it("GET list and detail responses both include splits consistently", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Split List Trip");
    const groupId = await getDefaultGroupId(tripId);

    const createRes = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Snacks",
          amount: 150,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );
    const createBody = (await createRes.json()) as { data: { id: string } };

    const listRes = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, { headers: { Cookie: cookie } }),
    );
    const listBody = (await listRes.json()) as {
      data: { items: Array<{ id: string; splits: Array<{ shareAmount: number }> }> };
    };
    const listed = listBody.data.items.find((i) => i.id === createBody.data.id);
    expect(listed?.splits).toHaveLength(1);
    expect(listed?.splits[0]?.shareAmount).toBe(150);

    const detailRes = await app.handle(
      new Request(`http://localhost/expenses/${createBody.data.id}`, { headers: { Cookie: cookie } }),
    );
    const detailBody = (await detailRes.json()) as { data: { splits: Array<{ shareAmount: number }> } };
    expect(detailBody.data.splits).toHaveLength(1);
    expect(detailBody.data.splits[0]?.shareAmount).toBe(150);
  });

  it("PATCH response reflects recalculated shares after an amount change", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Split Edit Trip");
    const groupId = await getDefaultGroupId(tripId);
    const member = await createTestUser();
    await addMainGroupMemberViaInvite(tripId, owner.id, member.id);

    const createRes = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Original",
          amount: 100,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );
    const createBody = (await createRes.json()) as { data: { id: string } };

    const patchRes = await app.handle(
      new Request(`http://localhost/expenses/${createBody.data.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          description: "Original",
          amount: 1000,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );
    const patchBody = (await patchRes.json()) as {
      data: { splits: Array<{ userId: string; shareAmount: number }> };
    };

    expect(patchRes.status).toBe(200);
    expect(patchBody.data.splits).toHaveLength(2);
    expect(patchBody.data.splits.reduce((sum, s) => sum + s.shareAmount, 0)).toBe(1000);
  });
});

describe("GET /expenses/:expenseId/history", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/expenses/${crypto.randomUUID()}/history`),
    );
    expect(response.status).toBe(401);
  });

  it("returns a 404 for a non-member of the trip", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route History Non Member Trip");
    const groupId = await getDefaultGroupId(tripId);
    const expenseId = await createExpenseViaRoute(ownerCookie, groupId, {
      ...SAMPLE_EXPENSE_BODY,
      paidByUserId: owner.id,
    });

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/expenses/${expenseId}/history`, { headers: { Cookie: outsiderCookie } }),
    );
    expect(response.status).toBe(404);
  });

  it("returns created/updated/deleted entries with actor info, even after deletion", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route History Trip");
    const groupId = await getDefaultGroupId(tripId);
    const expenseId = await createExpenseViaRoute(ownerCookie, groupId, {
      ...SAMPLE_EXPENSE_BODY,
      paidByUserId: owner.id,
    });

    await app.handle(
      new Request(`http://localhost/expenses/${expenseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: ownerCookie },
        body: JSON.stringify({ ...SAMPLE_EXPENSE_BODY, amount: 999, paidByUserId: owner.id }),
      }),
    );
    await app.handle(
      new Request(`http://localhost/expenses/${expenseId}`, { method: "DELETE", headers: { Cookie: ownerCookie } }),
    );

    const response = await app.handle(
      new Request(`http://localhost/expenses/${expenseId}/history`, { headers: { Cookie: ownerCookie } }),
    );
    const body = (await response.json()) as {
      data: { history: Array<{ action: string; actor: { userId: string } }> };
    };

    expect(response.status).toBe(200);
    expect(body.data.history.map((h) => h.action)).toEqual(["created", "updated", "deleted"]);
    for (const entry of body.data.history) {
      expect(entry.actor.userId).toBe(owner.id);
    }
  });
});
