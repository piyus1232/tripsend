"use client";

import { AlertCircle, Plus, Luggage } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shell/empty-state";
import { TripCard } from "@/components/trips/trip-card";
import { ApiError } from "@/lib/api/client";
import { listTrips, type TripWithMemberCount } from "@/lib/api/trips";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; trips: TripWithMemberCount[] };

export function TripsList() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let active = true;
    listTrips()
      .then((result) => {
        if (active) setState({ status: "ready", trips: result.trips });
      })
      .catch((err) => {
        if (!active) return;
        const message =
          err instanceof ApiError ? err.message : "Couldn't load your trips. Try again.";
        setState({ status: "error", message });
      });
    return () => {
      active = false;
    };
  }, []);

  if (state.status === "loading") {
    return (
      <div className="grid w-full grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Card key={i} className="gap-0 overflow-hidden py-0">
            <Skeleton className="h-40 w-full rounded-none" />
            <div className="space-y-4 p-5"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/3" /><Skeleton className="h-16 w-full" /></div>
          </Card>
        ))}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <Alert variant="destructive">
        <AlertCircle />
        <AlertDescription>{state.message}</AlertDescription>
      </Alert>
    );
  }

  if (state.trips.length === 0) {
    return (
      <EmptyState
        icon={Luggage}
        title="No trips yet"
        description="Create your first trip to get started."
        action={
          <Link href="/trips/new" className={buttonVariants()}>
            <Plus />
            Create trip
          </Link>
        }
      />
    );
  }

  return (
    <div className={`grid gap-5 grid-cols-[repeat(auto-fill,minmax(300px,340px))] ${state.trips.length >= 3 ? "xl:grid-cols-3" : ""}`}>
      {state.trips.map((trip) => (
        <TripCard key={trip.id} trip={trip} />
      ))}
    </div>
  );
}
