import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { trips } from "@/models";
import { createTrip, updateTripDetails } from "@/services/trip.service";
import { createTestUser } from "../helpers/test-auth";

describe("updateTripDetails — concurrent partial updates", () => {
  it("two requests each changing one date never combine into endDate before startDate", async () => {
    const owner = await createTestUser();
    const { trip } = await createTrip(owner.id, "Date Race Trip", {
      startDate: "2026-06-10",
      endDate: "2026-06-20",
    });

    // Each request only touches ONE field, and each is individually valid
    // against the trip's state right now (new start 06-15 is still before
    // old end 06-20; new end 06-12 is still after old start 06-10). The bug
    // this guards against: both land anyway, producing start=06-15 > end=06-12.
    await Promise.allSettled([
      updateTripDetails(trip.id, owner.id, { startDate: "2026-06-15" }),
      updateTripDetails(trip.id, owner.id, { endDate: "2026-06-12" }),
    ]);

    const [final] = await db.select().from(trips).where(eq(trips.id, trip.id)).limit(1);
    expect(final).toBeDefined();
    if (final!.startDate && final!.endDate) {
      expect(final!.endDate >= final!.startDate).toBe(true);
    }
  });

  it("holds under repeated runs, not just once (race window is timing-sensitive)", async () => {
    const owner = await createTestUser();

    for (let i = 0; i < 15; i++) {
      const { trip } = await createTrip(owner.id, `Date Race Trip ${i}`, {
        startDate: "2026-06-10",
        endDate: "2026-06-20",
      });

      await Promise.allSettled([
        updateTripDetails(trip.id, owner.id, { startDate: "2026-06-15" }),
        updateTripDetails(trip.id, owner.id, { endDate: "2026-06-12" }),
      ]);

      const [final] = await db.select().from(trips).where(eq(trips.id, trip.id)).limit(1);
      if (final?.startDate && final?.endDate) {
        expect(final.endDate >= final.startDate).toBe(true);
      }
    }
  });
});
