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
