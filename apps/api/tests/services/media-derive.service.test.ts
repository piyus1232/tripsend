import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMedia } from "@/models";
import { processMediaDerivatives } from "@/services/media-derive.service";
import { createTrip } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

async function mediaRowWithMissingObject() {
  const user = await createTestUser();
  const { trip } = await createTrip(user.id, "Derive Trip");
  const [row] = await db
    .insert(tripMedia)
    .values({
      tripId: trip.id,
      uploaderUserId: user.id,
      // Deliberately points at nothing in R2.
      objectKey: `trips/${trip.id}/does-not-exist-${crypto.randomUUID()}.jpg`,
      originalFilename: "ghost.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1234,
      status: "uploaded",
      processingStatus: "pending",
    })
    .returning();
  return row!;
}

// These reach real R2 over the network; the 5s default is too tight for a
// round-trip to Cloudflare and makes them flake exactly like the export suite.
const R2_TIMEOUT_MS = 30_000;

describe("processMediaDerivatives", () => {
  it("parks media whose original is missing instead of retrying it", async () => {
    const row = await mediaRowWithMissingObject();

    await processMediaDerivatives(row.id);

    const [after] = await db.select().from(tripMedia).where(eq(tripMedia.id, row.id));
    // "skipped", not "failed": a missing object is terminal, and leaving it
    // retryable is what made a stale local database hammer R2 in a loop.
    expect(after?.processingStatus).toBe("skipped");
    expect(after?.processedAt).not.toBeNull();
    expect(after?.processingAttempts).toBe(1);

    // A second pass must be a no-op — the claim can't pick up "skipped".
    await processMediaDerivatives(row.id);
    const [again] = await db.select().from(tripMedia).where(eq(tripMedia.id, row.id));
    expect(again?.processingAttempts).toBe(1);
  }, R2_TIMEOUT_MS);

  it("ignores media whose upload never completed", async () => {
    const row = await mediaRowWithMissingObject();
    await db
      .update(tripMedia)
      .set({ status: "pending" })
      .where(eq(tripMedia.id, row.id));

    await processMediaDerivatives(row.id);

    const [after] = await db.select().from(tripMedia).where(eq(tripMedia.id, row.id));
    expect(after?.processingStatus).toBe("pending");
    expect(after?.processingAttempts).toBe(0);
  }, R2_TIMEOUT_MS);
});
