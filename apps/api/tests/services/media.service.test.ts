import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMedia, tripMembers } from "@/models";
import { getMediaDownloadUrl } from "@/services/media.service";
import { createTrip } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";
import { deleteTestObjects, uploadTestObject } from "../helpers/test-r2";

describe("getMediaDownloadUrl", () => {
  it("returns a presigned download url for a trip member", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Download Url Trip");
    const key = `test/${crypto.randomUUID()}.txt`;
    await uploadTestObject(key, "hello world");

    try {
      const [media] = await db
        .insert(tripMedia)
        .values({
          tripId: trip.id,
          uploaderUserId: owner.id,
          objectKey: key,
          originalFilename: "hello.txt",
          mimeType: "text/plain",
          sizeBytes: 11,
          status: "uploaded",
        })
        .returning();
      if (!media) throw new Error("insert failed");

      const result = await getMediaDownloadUrl(trip.id, media.id, owner.id);

      expect(result.url).toContain(key);
      expect(result.filename).toBe("hello.txt");
      expect(new Date(result.expiresAt).getTime()).toBeGreaterThan(Date.now());
    } finally {
      await deleteTestObjects([key]);
    }
  });

  it("throws ForbiddenError for a non-member", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Private Download Trip");

    const [media] = await db
      .insert(tripMedia)
      .values({
        tripId: trip.id,
        uploaderUserId: owner.id,
        objectKey: `test/${crypto.randomUUID()}.txt`,
        originalFilename: "secret.txt",
        mimeType: "text/plain",
        sizeBytes: 5,
        status: "uploaded",
      })
      .returning();
    if (!media) throw new Error("insert failed");

    await expect(getMediaDownloadUrl(trip.id, media.id, outsider.id)).rejects.toMatchObject({
      status: 403,
    });
  });

  it("throws NotFoundError for media in a different trip", async () => {
    const owner = await createTestUser();
    const { trip: tripA } = await createTrip(owner.id, "Trip A");
    const { trip: tripB } = await createTrip(owner.id, "Trip B");

    const [media] = await db
      .insert(tripMedia)
      .values({
        tripId: tripB.id,
        uploaderUserId: owner.id,
        objectKey: `test/${crypto.randomUUID()}.txt`,
        originalFilename: "wrong-trip.txt",
        mimeType: "text/plain",
        sizeBytes: 5,
        status: "uploaded",
      })
      .returning();
    if (!media) throw new Error("insert failed");

    await expect(getMediaDownloadUrl(tripA.id, media.id, owner.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("throws NotFoundError for media that hasn't finished uploading", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Pending Media Trip");

    const [media] = await db
      .insert(tripMedia)
      .values({
        tripId: trip.id,
        uploaderUserId: owner.id,
        objectKey: `test/${crypto.randomUUID()}.txt`,
        originalFilename: "pending.txt",
        mimeType: "text/plain",
        sizeBytes: 5,
        status: "pending",
      })
      .returning();
    if (!media) throw new Error("insert failed");

    await expect(getMediaDownloadUrl(trip.id, media.id, owner.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("removed members can no longer get a download url", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Revoked Access Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });

    const [media] = await db
      .insert(tripMedia)
      .values({
        tripId: trip.id,
        uploaderUserId: owner.id,
        objectKey: `test/${crypto.randomUUID()}.txt`,
        originalFilename: "shared.txt",
        mimeType: "text/plain",
        sizeBytes: 5,
        status: "uploaded",
      })
      .returning();
    if (!media) throw new Error("insert failed");

    await expect(getMediaDownloadUrl(trip.id, media.id, member.id)).resolves.toBeDefined();

    await db
      .delete(tripMembers)
      .where(and(eq(tripMembers.tripId, trip.id), eq(tripMembers.userId, member.id)));

    await expect(getMediaDownloadUrl(trip.id, media.id, member.id)).rejects.toMatchObject({
      status: 403,
    });
  });
});
