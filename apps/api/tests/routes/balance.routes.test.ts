import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { app } from "@/app";
import { db } from "@/db/client";
import { expenseGroups, tripMembers } from "@/models";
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

describe("GET /expense-groups/:groupId/balances", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${crypto.randomUUID()}/balances`),
    );
    expect(response.status).toBe(401);
  });

  it("rejects a malformed groupId", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);

    const response = await app.handle(
      new Request("http://localhost/expense-groups/not-a-uuid/balances", { headers: { Cookie: cookie } }),
    );
    expect(response.status).toBe(422);
  });

  it("returns an empty array for a Main group with no expenses", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Balance Empty Trip");
    const groupId = await getDefaultGroupId(tripId);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/balances`, { headers: { Cookie: cookie } }),
    );
    const body = (await response.json()) as { data: { balances: unknown[] } };

    expect(response.status).toBe(200);
    expect(body.data.balances).toEqual([]);
  });

  it("returns a 404 for a non-member of the trip", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Balance Non Member Trip");
    const groupId = await getDefaultGroupId(tripId);

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/balances`, { headers: { Cookie: outsiderCookie } }),
    );
    expect(response.status).toBe(404);
  });

  it("returns balances and suggested transfers for an authorized member", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Balance Trip");
    const groupId = await getDefaultGroupId(tripId);

    const member = await createTestUser();
    await db.insert(tripMembers).values({ tripId, userId: member.id, permissions: "member" });
    const { expenseGroupMembers } = await import("@/models");
    await db.insert(expenseGroupMembers).values({ expenseGroupId: groupId, tripId, userId: member.id });

    await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: ownerCookie },
        body: JSON.stringify({
          description: "Dinner",
          amount: 1000,
          currency: "INR",
          category: "food",
          paidByUserId: owner.id,
        }),
      }),
    );

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}/balances`, { headers: { Cookie: ownerCookie } }),
    );
    const body = (await response.json()) as {
      data: {
        balances: Array<{
          currency: string;
          members: Array<{ userId: string; netBalance: number }>;
          suggestedTransfers: Array<{ fromUserId: string; toUserId: string; amount: number }>;
        }>;
      };
    };

    expect(response.status).toBe(200);
    expect(body.data.balances).toHaveLength(1);
    const inr = body.data.balances[0];
    expect(inr?.currency).toBe("INR");
    expect(inr?.members.find((m) => m.userId === owner.id)?.netBalance).toBe(500);
    expect(inr?.members.find((m) => m.userId === member.id)?.netBalance).toBe(-500);
    expect(inr?.suggestedTransfers).toEqual([{ fromUserId: member.id, toUserId: owner.id, amount: 500 }]);
  });

  it("serves balances for a private group the requester belongs to", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Balance Private Group Trip");

    const createGroupRes = await app.handle(
      new Request(`http://localhost/trips/${tripId}/expense-groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Side trip" }),
      }),
    );
    const createGroupBody = (await createGroupRes.json()) as { data: { group: { id: string } } };

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${createGroupBody.data.group.id}/balances`, {
        headers: { Cookie: cookie },
      }),
    );
    expect(response.status).toBe(200);
  });
});
