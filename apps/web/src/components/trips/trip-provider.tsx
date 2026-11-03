"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { getTrip, type TripDetail } from "@/lib/api/trips";
import { useAuth } from "@/lib/auth/auth-context";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type TripState =
  | { status: "loading" }
  | { status: "not-found" }
  | { status: "unauthorized" }
  | { status: "error"; message: string }
  | { status: "ready"; trip: TripDetail };

type TripContextValue = {
  tripId: string;
  state: TripState;
  currentUserId: string | undefined;
  isTripOwner: boolean;
  renameTrip: (name: string) => void;
  patchTrip: (updates: Partial<TripDetail>) => void;
  dropMember: (userId: string) => void;
};

const TripContext = createContext<TripContextValue | null>(null);

/**
 * Fetches the trip once for the whole `/trips/[tripId]` subtree so the hero,
 * the tab bar and each tab's page all read the same copy.
 */
export function TripProvider({
  tripId,
  children,
}: {
  tripId: string;
  children: React.ReactNode;
}) {
  const { status: authStatus, user } = useAuth();
  const router = useRouter();
  const isValidId = UUID_PATTERN.test(tripId);
  const [state, setState] = useState<TripState>(
    isValidId ? { status: "loading" } : { status: "not-found" },
  );

  useEffect(() => {
    if (authStatus !== "authenticated" || !isValidId) return;

    let active = true;
    getTrip(tripId)
      .then((trip) => {
        if (active) setState({ status: "ready", trip });
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setState({ status: "not-found" });
        } else if (err instanceof ApiError && err.status === 403) {
          setState({ status: "unauthorized" });
        } else if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
        } else {
          const message =
            err instanceof ApiError ? err.message : "Couldn't load this trip. Try again.";
          setState({ status: "error", message });
        }
      });
    return () => {
      active = false;
    };
  }, [tripId, authStatus, isValidId, router]);

  const renameTrip = useCallback((name: string) => {
    setState((prev) =>
      prev.status === "ready" ? { status: "ready", trip: { ...prev.trip, name } } : prev,
    );
  }, []);

  const patchTrip = useCallback((updates: Partial<TripDetail>) => {
    setState((prev) => prev.status === "ready" ? { status: "ready", trip: { ...prev.trip, ...updates } } : prev);
  }, []);

  const dropMember = useCallback((userId: string) => {
    setState((prev) =>
      prev.status === "ready"
        ? {
            status: "ready",
            trip: {
              ...prev.trip,
              members: prev.trip.members.filter((member) => member.userId !== userId),
              memberCount: prev.trip.memberCount - 1,
            },
          }
        : prev,
    );
  }, []);

  const isTripOwner =
    state.status === "ready" &&
    state.trip.members.some(
      (member) => member.userId === user?.id && member.permissions === "owner",
    );

  return (
    <TripContext
      value={{
        tripId,
        state: authStatus === "authenticated" || !isValidId ? state : { status: "loading" },
        currentUserId: user?.id,
        isTripOwner,
        renameTrip,
        patchTrip,
        dropMember,
      }}
    >
      {children}
    </TripContext>
  );
}

export function useTrip(): TripContextValue {
  const value = use(TripContext);
  if (!value) throw new Error("useTrip must be used inside a TripProvider");
  return value;
}

/** The loaded trip, for components that only render in the `ready` branch. */
export function useReadyTrip(): TripDetail {
  const { state } = useTrip();
  if (state.status !== "ready") {
    throw new Error("useReadyTrip must be used inside a ready TripFrame");
  }
  return state.trip;
}
