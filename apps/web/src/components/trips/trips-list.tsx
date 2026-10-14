"use client";

import { AlertCircle, Plus, Luggage } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Card key={i} className="h-32 p-6">
            <Skeleton className="mb-3 h-5 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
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
      <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-border py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Luggage className="size-6" />
        </span>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-foreground">No trips yet</p>
          <p className="text-sm text-muted-foreground">Create your first trip to get started.</p>
        </div>
        <Link href="/trips/new" className={buttonVariants()}>
          <Plus />
          Create trip
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {state.trips.map((trip) => (
        <TripCard key={trip.id} trip={trip} />
      ))}
    </div>
  );
}
