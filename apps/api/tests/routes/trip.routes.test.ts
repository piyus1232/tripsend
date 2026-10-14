import { describe, expect, it } from "bun:test";
import { app } from "@/app";
import { createTestUser, sessionCookieFor } from "../helpers/test-auth";

describe("POST /trips", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request("http://localhost/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Goa" }),
      }),
    );

    expect(response.status).toBe(401);
  });

  it("rejects an empty trip name", async () => {
    const user = await createTestUser();
    const cookie = await sessionCookieFor(user);

    const response = await app.handle(
      new Request("http://localhost/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "" }),
      }),
    );

    expect(response.status).toBe(422);
  });

  it("creates a trip for an authenticated user", async () => {
    const user = await createTestUser();
    const cookie = await sessionCookieFor(user);

    const response = await app.handle(
      new Request("http://localhost/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Route Test Trip" }),
      }),
    );
    const body = (await response.json()) as {
      success: boolean;
      data: { trip: { name: string }; membership: { permissions: string } };
    };

    expect(response.status).toBe(200);
    expect(body.data.trip.name).toBe("Route Test Trip");
    expect(body.data.membership.permissions).toBe("owner");
  });
});

describe("POST /trips/:tripId/invites and POST /invites/join", () => {
  it("rejects invite generation without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/trips/${crypto.randomUUID()}/invites`, {
        method: "POST",
      }),
    );

    expect(response.status).toBe(401);
  });

  it("rejects invite generation from a non-member", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);

    const createRes = await app.handle(
      new Request("http://localhost/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: ownerCookie },
        body: JSON.stringify({ name: "Non Member Test Trip" }),
      }),
    );
    const createBody = (await createRes.json()) as { data: { trip: { id: string } } };

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/trips/${createBody.data.trip.id}/invites`, {
        method: "POST",
        headers: { Cookie: outsiderCookie },
      }),
    );

    expect(response.status).toBe(403);
  });

  it("generates an invite and lets another user join via it end to end", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);

    const createRes = await app.handle(
      new Request("http://localhost/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: ownerCookie },
        body: JSON.stringify({ name: "End To End Trip" }),
      }),
    );
    const createBody = (await createRes.json()) as { data: { trip: { id: string } } };
    const tripId = createBody.data.trip.id;

    const inviteRes = await app.handle(
      new Request(`http://localhost/trips/${tripId}/invites`, {
        method: "POST",
        headers: { Cookie: ownerCookie },
      }),
    );
    const inviteBody = (await inviteRes.json()) as { data: { token: string } };

    expect(inviteRes.status).toBe(200);
    expect(inviteBody.data.token).toBeTruthy();

    const joiner = await createTestUser();
    const joinerCookie = await sessionCookieFor(joiner);

    const joinRes = await app.handle(
      new Request("http://localhost/invites/join", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: joinerCookie },
        body: JSON.stringify({ token: inviteBody.data.token }),
      }),
    );
    const joinBody = (await joinRes.json()) as {
      data: { tripId: string; alreadyMember: boolean; membership: { permissions: string } };
    };

    expect(joinRes.status).toBe(200);
    expect(joinBody.data.tripId).toBe(tripId);
    expect(joinBody.data.alreadyMember).toBe(false);
    expect(joinBody.data.membership.permissions).toBe("member");
  });

  it("rejects joining without a session cookie", async () => {
    const response = await app.handle(
      new Request("http://localhost/invites/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "whatever" }),
      }),
    );

    expect(response.status).toBe(401);
  });
});

describe("GET /trips", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(new Request("http://localhost/trips"));
    expect(response.status).toBe(401);
  });

  it("lists only trips the authenticated user belongs to", async () => {
    const user = await createTestUser();
    const cookie = await sessionCookieFor(user);

    await app.handle(
      new Request("http://localhost/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "List Route Trip" }),
      }),
    );

    const response = await app.handle(
      new Request("http://localhost/trips", { headers: { Cookie: cookie } }),
    );
    const body = (await response.json()) as {
      data: { trips: Array<{ name: string; memberCount: number }> };
    };

    expect(response.status).toBe(200);
    expect(body.data.trips.some((t) => t.name === "List Route Trip")).toBe(true);
  });
});

describe("GET /trips/:tripId", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/trips/${crypto.randomUUID()}`),
    );
    expect(response.status).toBe(401);
  });

  it("returns 404 for a non-existent trip", async () => {
    const user = await createTestUser();
    const cookie = await sessionCookieFor(user);

    const response = await app.handle(
      new Request(`http://localhost/trips/${crypto.randomUUID()}`, {
        headers: { Cookie: cookie },
      }),
    );

    expect(response.status).toBe(404);
  });

  it("returns 403 for a user who isn't a member", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);

    const createRes = await app.handle(
      new Request("http://localhost/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: ownerCookie },
        body: JSON.stringify({ name: "Detail Route Trip" }),
      }),
    );
    const createBody = (await createRes.json()) as { data: { trip: { id: string } } };

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/trips/${createBody.data.trip.id}`, {
        headers: { Cookie: outsiderCookie },
      }),
    );

    expect(response.status).toBe(403);
  });

  it("returns the trip for a member", async () => {
    const user = await createTestUser();
    const cookie = await sessionCookieFor(user);

    const createRes = await app.handle(
      new Request("http://localhost/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Fetchable Trip" }),
      }),
    );
    const createBody = (await createRes.json()) as { data: { trip: { id: string } } };

    const response = await app.handle(
      new Request(`http://localhost/trips/${createBody.data.trip.id}`, {
        headers: { Cookie: cookie },
      }),
    );
    const body = (await response.json()) as {
      data: { name: string; memberCount: number; members: Array<{ userId: string; permissions: string }> };
    };

    expect(response.status).toBe(200);
    expect(body.data.name).toBe("Fetchable Trip");
    expect(body.data.memberCount).toBe(1);
    expect(body.data.members).toHaveLength(1);
    expect(body.data.members[0]?.permissions).toBe("owner");
  });
});
