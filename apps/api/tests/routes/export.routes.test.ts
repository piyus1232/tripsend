import { describe, expect, it } from "bun:test";
import { app } from "@/app";
import { db } from "@/db/client";
import { tripMedia } from "@/models";
import { startBoss } from "@/queue/boss";
import { createTestUser, sessionCookieFor } from "../helpers/test-auth";

await startBoss();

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

describe("POST /trips/:tripId/exports", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(
      new Request(`http://localhost/trips/${crypto.randomUUID()}/exports`, { method: "POST" }),
    );
    expect(response.status).toBe(401);
  });

  it("rejects a non-member", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Export Trip");

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/trips/${tripId}/exports`, {
        method: "POST",
        headers: { Cookie: outsiderCookie },
      }),
    );
    expect(response.status).toBe(403);
  });

  it("rejects an empty trip and creates a job for a trip with media", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Export Media Trip");

    const emptyResponse = await app.handle(
      new Request(`http://localhost/trips/${tripId}/exports`, {
        method: "POST",
        headers: { Cookie: ownerCookie },
      }),
    );
    expect(emptyResponse.status).toBe(400);

    await db.insert(tripMedia).values({
      tripId,
      uploaderUserId: owner.id,
      objectKey: `test/${crypto.randomUUID()}.jpg`,
      originalFilename: "route.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1000,
      status: "uploaded",
    });

    const response = await app.handle(
      new Request(`http://localhost/trips/${tripId}/exports`, {
        method: "POST",
        headers: { Cookie: ownerCookie },
      }),
    );
    const body = (await response.json()) as { data: { id: string; status: string; totalFiles: number } };

    expect(response.status).toBe(200);
    expect(body.data.status).toBe("queued");
    expect(body.data.totalFiles).toBe(1);
  });
});

describe("GET /exports/:exportJobId", () => {
  it("rejects requests without a session cookie", async () => {
    const response = await app.handle(new Request(`http://localhost/exports/${crypto.randomUUID()}`));
    expect(response.status).toBe(401);
  });

  it("returns 404 for another user's export job", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Job Owner Trip");
    await db.insert(tripMedia).values({
      tripId,
      uploaderUserId: owner.id,
      objectKey: `test/${crypto.randomUUID()}.jpg`,
      originalFilename: "job.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1000,
      status: "uploaded",
    });

    const createRes = await app.handle(
      new Request(`http://localhost/trips/${tripId}/exports`, {
        method: "POST",
        headers: { Cookie: ownerCookie },
      }),
    );
    const createBody = (await createRes.json()) as { data: { id: string } };

    const outsider = await createTestUser();
    const outsiderCookie = await sessionCookieFor(outsider);

    const response = await app.handle(
      new Request(`http://localhost/exports/${createBody.data.id}`, {
        headers: { Cookie: outsiderCookie },
      }),
    );
    expect(response.status).toBe(404);
  });
});

describe("GET /exports/:exportJobId/download-url", () => {
  it("returns 409 before the export is ready", async () => {
    const owner = await createTestUser();
    const ownerCookie = await sessionCookieFor(owner);
    const tripId = await createTripViaRoute(ownerCookie, "Route Download Trip");
    await db.insert(tripMedia).values({
      tripId,
      uploaderUserId: owner.id,
      objectKey: `test/${crypto.randomUUID()}.jpg`,
      originalFilename: "download.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1000,
      status: "uploaded",
    });

    const createRes = await app.handle(
      new Request(`http://localhost/trips/${tripId}/exports`, {
        method: "POST",
        headers: { Cookie: ownerCookie },
      }),
    );
    const createBody = (await createRes.json()) as { data: { id: string } };

    const response = await app.handle(
      new Request(`http://localhost/exports/${createBody.data.id}/download-url`, {
        headers: { Cookie: ownerCookie },
      }),
    );
    expect(response.status).toBe(409);
  });
});
