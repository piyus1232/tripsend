"use client";

import { useEffect, useState } from "react";
import { getTrip } from "@/lib/api/trips";

/**
 * Best-effort trip name for display in invite UI. Not critical — if the
 * fetch fails (e.g. the GET /trips/:tripId endpoint doesn't exist yet),
 * this just stays undefined and the invite UI omits the name rather than
 * blocking on it.
 */
export function useTripName(tripId: string): string | undefined {
  const [name, setName] = useState<string | undefined>(undefined);

  useEffect(() => {
    let active = true;
    getTrip(tripId)
      .then((trip) => {
        if (active) setName(trip.name);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tripId]);

  return name;
}
