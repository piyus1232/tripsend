import { describe, expect, it } from "bun:test";
import { app } from "@/app";
import { db } from "@/db/client";
import { tripMembers } from "@/models";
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

describe("POST /trips/:tripId/expense-groups", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/trips/${crypto.randomUUID()}/expense-groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Nope" }),
      }),
    );
    expect(response.status).toBe(401);
  });

  it("rejects an empty name with a validation error", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Validation Trip");

    const response = await app.handle(
      new Request(`http://localhost/trips/${tripId}/expense-groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "" }),
      }),
    );
    expect(response.status).toBe(422);
  });

  it("ignores client-supplied isDefault/createdByUserId/tripId and creates a normal group", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Trust Trip");
    const otherTripId = crypto.randomUUID();
    const impersonatedUserId = crypto.randomUUID();

    const response = await app.handle(
      new Request(`http://localhost/trips/${tripId}/expense-groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          name: "Trust Boundary Group",
          isDefault: true,
          createdByUserId: impersonatedUserId,
          tripId: otherTripId,
        }),
      }),
    );
    const body = (await response.json()) as {
      data: { group: { tripId: string; isDefault: boolean; createdByUserId: string } };
    };

    expect(response.status).toBe(200);
    expect(body.data.group.isDefault).toBe(false);
    expect(body.data.group.createdByUserId).toBe(owner.id);
    expect(body.data.group.tripId).toBe(tripId);
  });

  it("rejects a non-member of the trip", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Non Member Trip");

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/trips/${tripId}/expense-groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: outsiderCookie },
        body: JSON.stringify({ name: "Nope" }),
      }),
    );
    expect(response.status).toBe(403);
  });
});

describe("GET /trips/:tripId/expense-groups", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/trips/${crypto.randomUUID()}/expense-groups`),
    );
    expect(response.status).toBe(401);
  });

  it("returns the default group for a trip member", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route List Trip");

    const response = await app.handle(
      new Request(`http://localhost/trips/${tripId}/expense-groups`, { headers: { Cookie: cookie } }),
    );
    const body = (await response.json()) as { data: { groups: Array<{ isDefault: boolean }> } };

    expect(response.status).toBe(200);
    expect(body.data.groups.some((g) => g.isDefault)).toBe(true);
  });
});

describe("GET /expense-groups/:groupId", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(new Request(`http://localhost/expense-groups/${crypto.randomUUID()}`));
    expect(response.status).toBe(401);
  });

  it("returns 404 for a non-existent group", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${crypto.randomUUID()}`, { headers: { Cookie: cookie } }),
    );
    expect(response.status).toBe(404);
  });

  it("returns identical 404 shape for a private group the requester can't access", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Private Group Trip");

    const outsiderMember = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsiderMember);
    await db.insert(tripMembers).values({ tripId, userId: outsiderMember.id, permissions: "member" });

    const createRes = await app.handle(
      new Request(`http://localhost/trips/${tripId}/expense-groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: ownerCookie },
        body: JSON.stringify({ name: "Owner Only Group" }),
      }),
    );
    const createBody = (await createRes.json()) as { data: { group: { id: string } } };

    const realGroupRes = await app.handle(
      new Request(`http://localhost/expense-groups/${createBody.data.group.id}`, {
        headers: { Cookie: outsiderCookie },
      }),
    );
    const fakeGroupRes = await app.handle(
      new Request(`http://localhost/expense-groups/${crypto.randomUUID()}`, {
        headers: { Cookie: outsiderCookie },
      }),
    );

    expect(realGroupRes.status).toBe(fakeGroupRes.status);
    expect(await realGroupRes.json()).toEqual(await fakeGroupRes.json());
  });

  it("returns group details with members for an authorized member", async () => {
    const owner = await createTestUser();
    const cookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(cookie, "Route Detail Trip");

    const groups = await app.handle(
      new Request(`http://localhost/trips/${tripId}/expense-groups`, { headers: { Cookie: cookie } }),
    );
    const groupsBody = (await groups.json()) as { data: { groups: Array<{ id: string }> } };
    const groupId = groupsBody.data.groups[0]!.id;

    const response = await app.handle(
      new Request(`http://localhost/expense-groups/${groupId}`, { headers: { Cookie: cookie } }),
    );
    const body = (await response.json()) as {
      data: { id: string; members: Array<{ userId: string }> };
    };

    expect(response.status).toBe(200);
    expect(body.data.members.some((m) => m.userId === owner.id)).toBe(true);
  });
});
