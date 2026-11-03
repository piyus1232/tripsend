"use client";

import { AlertCircle, Lock, SearchX } from "lucide-react";
import { PageShell } from "@/components/layouts/page-shell";
import { StatusMessage } from "@/components/shell/status-message";
import { TripHero } from "@/components/trips/trip-hero";
import { TripTabs } from "@/components/trips/trip-tabs";
import { useTrip } from "@/components/trips/trip-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";

/** Renders the trip chrome once the trip loads, and the outcome state if it doesn't. */
export function TripFrame({ children }: { children: React.ReactNode }) {
  const { state, tripId } = useTrip();

  if (state.status === "loading") {
    return (
      <>
        <Skeleton className="h-[220px] w-full rounded-none" />
        <PageShell>
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-40 w-full" />
        </PageShell>
      </>
    );
  }

  if (state.status === "not-found") {
    return (
      <PageShell>
        <StatusMessage
          icon={SearchX}
          title="Trip not found"
          description="This trip may have been deleted."
        />
      </PageShell>
    );
  }

  if (state.status === "unauthorized") {
    return (
      <PageShell>
        <StatusMessage
          icon={Lock}
          title="You don't have access to this trip"
          description="Ask a member for a new invite link."
        />
      </PageShell>
    );
  }

  if (state.status === "error") {
    return (
      <PageShell>
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      </PageShell>
    );
  }

  return (
    <>
      <TripHero />
      <PageShell>
        <TripTabs tripId={tripId} />
        {children}
      </PageShell>
    </>
  );
}
