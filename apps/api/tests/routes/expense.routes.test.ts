import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { app } from "@/app";
import { db } from "@/db/client";
import { expenseGroups } from "@/models";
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
