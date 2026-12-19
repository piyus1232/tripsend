import { describe, expect, it } from "bun:test";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { app } from "@/app";
import { db } from "@/db/client";
import { tripMedia } from "@/models";
import { createTrip } from "@/services/trip.service";
import { R2_BUCKET, r2 } from "@/storage/client";
import { createTestUser, sessionCookieFor } from "../helpers/test-auth";
import { deleteTestObjects } from "../helpers/test-r2";

describe("collage photo access", () => {
  it("authorizes a batch once and streams bytes only to the requesting member", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Collage source route trip");
    const key = `test/${crypto.randomUUID()}.png`;
    const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII="), (c) => c.charCodeAt(0));
    await r2.send(new PutObjectCommand({ Bucket: R2_BUCKET, Key: key, Body: bytes, ContentType: "image/png" }));
    try {
      const [media] = await db.insert(tripMedia).values({
        tripId: trip.id, uploaderUserId: owner.id, objectKey: key,
        originalFilename: "pixel.png", mimeType: "image/png", sizeBytes: bytes.length, status: "uploaded",
      }).returning();
      if (!media) throw new Error("Media insert failed");
      const accessPath = `http://localhost/trips/${trip.id}/collage-photos/access`;
      const accessBody = JSON.stringify({ mediaIds: [media.id, media.id], original: true });
      const requestAccess = (cookie?: string) => app.handle(new Request(accessPath, {
        method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: accessBody,
      }));
      expect((await requestAccess()).status).toBe(401);
      expect((await requestAccess(await sessionCookieFor(outsider))).status).toBe(403);
      const access = await requestAccess(await sessionCookieFor(owner));
      expect(access.status).toBe(200);
      const { data } = await access.json() as { data: { photos: Array<{ mediaId: string; token: string }> } };
      expect(data.photos).toHaveLength(1);
      const sourcePath = `http://localhost/trips/${trip.id}/collage-photos/source`;
      const requestSource = (cookie?: string) => app.handle(new Request(sourcePath, {
        method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
        body: JSON.stringify({ token: data.photos[0]!.token }),
      }));
      expect((await requestSource()).status).toBe(401);
      expect((await requestSource(await sessionCookieFor(outsider))).status).toBe(403);
      const response = await requestSource(await sessionCookieFor(owner));
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("image/png");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    } finally {
      await deleteTestObjects([key]);
    }
  });
});

describe("carousel draft route", () => {
  it("accepts an ordered version 2 document and rejects missing slides", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Carousel route trip");
    const slots = (ids: string[]) => ids.map((slotId) => ({ slotId, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 }));
    const slides = [
      { slideId: "weekend-opening", caption: "", slots: slots(["opening-left", "opening-right"]) },
      { slideId: "weekend-middle", caption: "", slots: slots(["middle-top", "middle-bottom"]) },
      { slideId: "weekend-ending", caption: "", slots: slots(["ending-left", "ending-right"]) },
    ];
    const path = `http://localhost/trips/${trip.id}/collages`;
    const cookie = await sessionCookieFor(owner);
    const create = (submitted: typeof slides) => app.handle(new Request(path, {
      method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ templateId: "weekend-frames-v1", title: "Weekend", document: { version: 2, slides: submitted } }),
    }));
    expect((await create(slides)).status).toBe(200);
    expect((await create(slides.slice(1))).status).toBe(400);
  });

  it("accepts scrapbook cutout placement in an ordered ten-slide draft", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Scrapbook route trip");
    const slots = (ids: string[]) => ids.map((slotId) => ({ slotId, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 }));
    const slides = Array.from({ length: 10 }, (_, index) => ({
      slideId: `scrapbook-page-${index + 1}`, caption: "",
      ...(index === 0 ? { cutout: true, cutoutX: 0.4, cutoutY: 0.12, cutoutScale: 0.9 } : {}),
      slots: slots([`page-photo-${index + 1}`, ...([2, 10].includes(index + 1) ? [`detail-photo-${index + 1}`] : [])]),
    }));
    const response = await app.handle(new Request(`http://localhost/trips/${trip.id}/collages`, {
      method: "POST", headers: { "Content-Type": "application/json", Cookie: await sessionCookieFor(owner) },
      body: JSON.stringify({ templateId: "scrapbook-journey-v1", title: "Scrapbook", document: {
        version: 2, slides, sharedSlots: slots(Array.from({ length: 9 }, (_, index) => `seam-${index + 1}`)),
      } }),
    }));
    expect(response.status).toBe(200);
  });
});
