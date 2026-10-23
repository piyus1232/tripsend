import { describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { mediaExportJobItems, mediaExportJobs, tripMedia, tripMembers } from "@/models";
import { startBoss } from "@/queue/boss";
import {
  createExportJob,
  getExportDownloadUrl,
  getExportJob,
  processExportJob,
} from "@/services/export.service";
import { createTrip } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";
import { deleteTestObjects, uploadTestObject } from "../helpers/test-r2";

await startBoss();

async function insertUploadedMedia(
  tripId: string,
  uploaderUserId: string,
  overrides: Partial<{
    objectKey: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
  }> = {},
) {
  const [media] = await db
    .insert(tripMedia)
    .values({
      tripId,
      uploaderUserId,
      objectKey: overrides.objectKey ?? `test/${crypto.randomUUID()}.jpg`,
      originalFilename: overrides.originalFilename ?? "photo.jpg",
      mimeType: overrides.mimeType ?? "image/jpeg",
      sizeBytes: overrides.sizeBytes ?? 1000,
      status: "uploaded",
    })
    .returning();
  if (!media) throw new Error("insert failed");
  return media;
}

describe("createExportJob", () => {
  it("creates a job and snapshots eligible media as job items", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Export Snapshot Trip");
    await insertUploadedMedia(trip.id, owner.id, { originalFilename: "a.jpg", mimeType: "image/jpeg" });
    await insertUploadedMedia(trip.id, owner.id, { originalFilename: "b.mp4", mimeType: "video/mp4" });

    const job = await createExportJob(trip.id, owner.id);

    expect(job.status).toBe("queued");
    expect(job.totalFiles).toBe(2);
    expect(job.archiveObjectKey).toContain(trip.id);

    const items = await db
      .select()
      .from(mediaExportJobItems)
      .where(eq(mediaExportJobItems.exportJobId, job.id));
    expect(items).toHaveLength(2);
    expect(items.some((i) => i.archiveFilename === "photos/a.jpg")).toBe(true);
    expect(items.some((i) => i.archiveFilename === "videos/b.mp4")).toBe(true);
  });

  it("lets any trip member (not just the owner) create an export", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Member Export Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });
    await insertUploadedMedia(trip.id, owner.id);

    const job = await createExportJob(trip.id, member.id);
    expect(job.status).toBe("queued");
  });

  it("throws ForbiddenError for a non-member", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Non Member Export Trip");
    await insertUploadedMedia(trip.id, owner.id);

    await expect(createExportJob(trip.id, outsider.id)).rejects.toMatchObject({ status: 403 });
  });

  it("throws NotFoundError for a non-existent trip", async () => {
    const user = await createTestUser();
    await expect(createExportJob(crypto.randomUUID(), user.id)).rejects.toMatchObject({ status: 404 });
  });

  it("rejects an empty trip with no eligible media", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Empty Export Trip");

    await expect(createExportJob(trip.id, owner.id)).rejects.toMatchObject({ status: 400 });
  });

  it("ignores pending/failed uploads when deciding if the trip is empty", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Incomplete Uploads Trip");
    await db.insert(tripMedia).values({
      tripId: trip.id,
      uploaderUserId: owner.id,
      objectKey: `test/${crypto.randomUUID()}.jpg`,
      originalFilename: "pending.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1000,
      status: "pending",
    });

    await expect(createExportJob(trip.id, owner.id)).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a trip exceeding the max file count", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Too Many Files Trip");

    const rows = Array.from({ length: 501 }, (_, i) => ({
      tripId: trip.id,
      uploaderUserId: owner.id,
      objectKey: `test/${crypto.randomUUID()}-${i}.jpg`,
      originalFilename: `img-${i}.jpg`,
      mimeType: "image/jpeg",
      sizeBytes: 100,
      status: "uploaded" as const,
    }));
    await db.insert(tripMedia).values(rows);

    await expect(createExportJob(trip.id, owner.id)).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a trip exceeding the max total bytes", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Too Big Trip");

    // trip_media.sizeBytes is a 32-bit int column, so simulate the overage with several
    // large-but-individually-valid files rather than one oversized row.
    const rows = Array.from({ length: 11 }, (_, i) => ({
      tripId: trip.id,
      uploaderUserId: owner.id,
      objectKey: `test/${crypto.randomUUID()}-${i}.mp4`,
      originalFilename: `clip-${i}.mp4`,
      mimeType: "video/mp4",
      sizeBytes: 200 * 1024 * 1024,
      status: "uploaded" as const,
    }));
    await db.insert(tripMedia).values(rows);

    await expect(createExportJob(trip.id, owner.id)).rejects.toMatchObject({ status: 400 });
  });

  it("rejects a second active export for the same trip and requester", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Duplicate Export Trip");
    await insertUploadedMedia(trip.id, owner.id);

    await createExportJob(trip.id, owner.id);
    await expect(createExportJob(trip.id, owner.id)).rejects.toMatchObject({ status: 400 });
  });

  it("sanitizes filenames and deduplicates collisions deterministically", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Filename Collision Trip");
    await insertUploadedMedia(trip.id, owner.id, { originalFilename: "IMG_2048.jpg" });
    await insertUploadedMedia(trip.id, owner.id, { originalFilename: "IMG_2048.jpg" });
    await insertUploadedMedia(trip.id, owner.id, { originalFilename: "../../etc/passwd.jpg" });

    const job = await createExportJob(trip.id, owner.id);
    const items = await db
      .select()
      .from(mediaExportJobItems)
      .where(eq(mediaExportJobItems.exportJobId, job.id));

    const names = items.map((i) => i.archiveFilename).sort();
    expect(names).toContain("photos/IMG_2048.jpg");
    expect(names).toContain("photos/IMG_2048 (2).jpg");
    expect(names.some((n) => n.includes(".."))).toBe(false);
    expect(names.some((n) => n.includes("/etc/"))).toBe(false);
  });
});

describe("getExportJob", () => {
  it("returns the job for its requester", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Get Job Trip");
    await insertUploadedMedia(trip.id, owner.id);
    const created = await createExportJob(trip.id, owner.id);

    const job = await getExportJob(created.id, owner.id);
    expect(job.id).toBe(created.id);
  });

  it("throws NotFoundError for a different user's job", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Other User Job Trip");
    await insertUploadedMedia(trip.id, owner.id);
    const created = await createExportJob(trip.id, owner.id);

    await expect(getExportJob(created.id, outsider.id)).rejects.toMatchObject({ status: 404 });
  });

  it("throws NotFoundError for a non-existent job id", async () => {
    const user = await createTestUser();
    await expect(getExportJob(crypto.randomUUID(), user.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe("processExportJob", () => {
  it("streams real R2 objects into a ready archive with correct counts", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Process Job Trip");

    const keyA = `test/${crypto.randomUUID()}-a.txt`;
    const keyB = `test/${crypto.randomUUID()}-b.txt`;
    await uploadTestObject(keyA, "content of file A");
    await uploadTestObject(keyB, "content of file B, slightly longer");

    try {
      await insertUploadedMedia(trip.id, owner.id, {
        objectKey: keyA,
        originalFilename: "a.txt",
        mimeType: "image/jpeg",
      });
      await insertUploadedMedia(trip.id, owner.id, {
        objectKey: keyB,
        originalFilename: "b.txt",
        mimeType: "image/jpeg",
      });

      const created = await createExportJob(trip.id, owner.id);
      await processExportJob(created.id);

      const [job] = await db.select().from(mediaExportJobs).where(eq(mediaExportJobs.id, created.id)).limit(1);
      expect(job?.status).toBe("ready");
      expect(job?.processedFiles).toBe(2);
      expect(job?.missingFiles).toBe(0);
      expect(job?.archiveSizeBytes).toBeGreaterThan(0);
      expect(job?.expiresAt).not.toBeNull();

      const items = await db
        .select()
        .from(mediaExportJobItems)
        .where(eq(mediaExportJobItems.exportJobId, created.id));
      expect(items.every((i) => i.status === "included")).toBe(true);

      if (job?.archiveObjectKey) {
        await deleteTestObjects([job.archiveObjectKey]);
      }
    } finally {
      await deleteTestObjects([keyA, keyB]);
    }
  });

  it("reports partial failure when a source object is missing, without failing the whole job", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Partial Failure Trip");

    const keyReal = `test/${crypto.randomUUID()}-real.txt`;
    await uploadTestObject(keyReal, "this one exists");
    const keyMissing = `test/${crypto.randomUUID()}-does-not-exist.txt`;

    try {
      await insertUploadedMedia(trip.id, owner.id, { objectKey: keyReal, originalFilename: "real.txt" });
      await insertUploadedMedia(trip.id, owner.id, { objectKey: keyMissing, originalFilename: "missing.txt" });

      const created = await createExportJob(trip.id, owner.id);
      await processExportJob(created.id);

      const [job] = await db.select().from(mediaExportJobs).where(eq(mediaExportJobs.id, created.id)).limit(1);
      expect(job?.status).toBe("ready");
      expect(job?.processedFiles).toBe(1);
      expect(job?.missingFiles).toBe(1);

      const items = await db
        .select()
        .from(mediaExportJobItems)
        .where(eq(mediaExportJobItems.exportJobId, created.id));
      const includedItem = items.find((i) => i.sourceObjectKey === keyReal);
      const missingItem = items.find((i) => i.sourceObjectKey === keyMissing);
      expect(includedItem?.status).toBe("included");
      expect(missingItem?.status).toBe("missing");

      if (job?.archiveObjectKey) {
        await deleteTestObjects([job.archiveObjectKey]);
      }
    } finally {
      await deleteTestObjects([keyReal]);
    }
  });

  it("is idempotent when called again on an already-ready job", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Idempotent Process Trip");
    const key = `test/${crypto.randomUUID()}.txt`;
    await uploadTestObject(key, "idempotent content");

    try {
      await insertUploadedMedia(trip.id, owner.id, { objectKey: key, originalFilename: "file.txt" });
      const created = await createExportJob(trip.id, owner.id);
      await processExportJob(created.id);

      const [beforeSecondRun] = await db
        .select()
        .from(mediaExportJobs)
        .where(eq(mediaExportJobs.id, created.id))
        .limit(1);

      await processExportJob(created.id);

      const [afterSecondRun] = await db
        .select()
        .from(mediaExportJobs)
        .where(eq(mediaExportJobs.id, created.id))
        .limit(1);

      expect(afterSecondRun?.status).toBe("ready");
      expect(afterSecondRun?.attempts).toBe(beforeSecondRun?.attempts);
      expect(afterSecondRun?.completedAt?.getTime()).toBe(beforeSecondRun?.completedAt?.getTime());

      if (afterSecondRun?.archiveObjectKey) {
        await deleteTestObjects([afterSecondRun.archiveObjectKey]);
      }
    } finally {
      await deleteTestObjects([key]);
    }
  });
});

describe("getExportDownloadUrl", () => {
  it("throws ExportNotReadyError before the job is processed", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Not Ready Trip");
    await insertUploadedMedia(trip.id, owner.id);
    const created = await createExportJob(trip.id, owner.id);

    await expect(getExportDownloadUrl(created.id, owner.id)).rejects.toMatchObject({ status: 409 });
  });

  it("returns a real presigned url once the job is ready", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Ready Download Trip");
    const key = `test/${crypto.randomUUID()}.txt`;
    await uploadTestObject(key, "download me");

    try {
      await insertUploadedMedia(trip.id, owner.id, { objectKey: key, originalFilename: "file.txt" });
      const created = await createExportJob(trip.id, owner.id);
      await processExportJob(created.id);

      const result = await getExportDownloadUrl(created.id, owner.id);
      expect(result.url).toBeTruthy();
      expect(new Date(result.expiresAt).getTime()).toBeGreaterThan(Date.now());

      const [job] = await db.select().from(mediaExportJobs).where(eq(mediaExportJobs.id, created.id)).limit(1);
      if (job?.archiveObjectKey) {
        await deleteTestObjects([job.archiveObjectKey]);
      }
    } finally {
      await deleteTestObjects([key]);
    }
  });

  it("denies a download url once the requester's trip access is revoked", async () => {
    const owner = await createTestUser();
    const member = await createTestUser();
    const { trip } = await createTrip(owner.id, "Revoke Before Download Trip");
    await db.insert(tripMembers).values({ tripId: trip.id, userId: member.id, permissions: "member" });

    const key = `test/${crypto.randomUUID()}.txt`;
    await uploadTestObject(key, "revoked access content");

    try {
      await insertUploadedMedia(trip.id, member.id, { objectKey: key, originalFilename: "file.txt" });
      const created = await createExportJob(trip.id, member.id);
      await processExportJob(created.id);

      await db
        .delete(tripMembers)
        .where(and(eq(tripMembers.tripId, trip.id), eq(tripMembers.userId, member.id)));

      await expect(getExportDownloadUrl(created.id, member.id)).rejects.toMatchObject({ status: 403 });

      const [job] = await db.select().from(mediaExportJobs).where(eq(mediaExportJobs.id, created.id)).limit(1);
      if (job?.archiveObjectKey) {
        await deleteTestObjects([job.archiveObjectKey]);
      }
    } finally {
      await deleteTestObjects([key]);
    }
  });

  it("throws NotFoundError for another user requesting the download url", async () => {
    const owner = await createTestUser();
    const outsider = await createTestUser();
    const { trip } = await createTrip(owner.id, "Other User Download Trip");
    await insertUploadedMedia(trip.id, owner.id);
    const created = await createExportJob(trip.id, owner.id);

    await expect(getExportDownloadUrl(created.id, outsider.id)).rejects.toMatchObject({ status: 404 });
  });
});
