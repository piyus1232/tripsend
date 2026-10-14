"use client";

import { AlertCircle, ArrowLeft, Calendar, Check, Link2, Lock, SearchX, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TripStatusBadge } from "@/components/trips/trip-status-badge";
import { ApiError } from "@/lib/api/client";
import { getTrip, type TripDetail as TripDetailData } from "@/lib/api/trips";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import { initialsFor } from "@/lib/initials";

type State =
  | { status: "loading" }
  | { status: "not-found" }
  | { status: "unauthorized" }
  | { status: "error"; message: string }
  | { status: "ready"; trip: TripDetailData };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function BackToTrips() {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Link
        href="/trips"
        aria-label="Back to my trips"
        className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
      </Link>
      <Link href="/trips" className="hover:text-foreground">
        My trips
      </Link>
    </div>
  );
}

export function TripDetail({ tripId }: { tripId: string }) {
  const { status: authStatus, user } = useAuth();
  const router = useRouter();
  const isValidId = UUID_PATTERN.test(tripId);
  const [state, setState] = useState<State>({ status: "loading" });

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

  if (!isValidId) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <SearchX className="size-8 text-muted-foreground" />
        <p className="text-sm font-medium text-foreground">Trip not found</p>
        <Link href="/trips" className={buttonVariants({ variant: "outline" })}>
          Back to my trips
        </Link>
      </div>
    );
  }

  if (state.status === "loading" || authStatus !== "authenticated") {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-32 w-full max-w-md" />
      </div>
    );
  }

  if (state.status === "not-found") {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <SearchX className="size-8 text-muted-foreground" />
        <p className="text-sm font-medium text-foreground">Trip not found</p>
        <Link href="/trips" className={buttonVariants({ variant: "outline" })}>
          Back to my trips
        </Link>
      </div>
    );
  }

  if (state.status === "unauthorized") {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <Lock className="size-8 text-muted-foreground" />
        <p className="text-sm font-medium text-foreground">You don&apos;t have access to this trip</p>
        <Link href="/trips" className={buttonVariants({ variant: "outline" })}>
          Back to my trips
        </Link>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex flex-col gap-4">
        <BackToTrips />
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const { trip } = state;

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <BackToTrips />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">{trip.name}</h1>
            <p className="text-sm text-muted-foreground">Created {formatDate(trip.createdAt)}</p>
          </div>
          <TripStatusBadge status={trip.status} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <div className="grid grid-cols-2 gap-4">
            <Card className="gap-1 py-4">
              <CardContent className="flex flex-col gap-1 px-4">
                <Users className="size-4 text-muted-foreground" />
                <span className="text-2xl font-semibold text-foreground">{trip.memberCount}</span>
                <span className="text-xs text-muted-foreground">
                  {trip.memberCount === 1 ? "Member" : "Members"}
                </span>
              </CardContent>
            </Card>
            <Card className="gap-1 py-4">
              <CardContent className="flex flex-col gap-1 px-4">
                <Calendar className="size-4 text-muted-foreground" />
                <span className="text-2xl font-semibold text-foreground">
                  {new Date(trip.createdAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
                <span className="text-xs text-muted-foreground">Created</span>
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-foreground">Trip members</h2>
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {trip.members.map((member) => (
                <div key={member.userId} className="flex items-center gap-3 px-4 py-3">
                  <Avatar className="size-9">
                    <AvatarImage src={member.avatarUrl ?? undefined} alt="" />
                    <AvatarFallback className="text-xs">
                      {initialsFor(member.name, member.email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 overflow-hidden">
                    <p className="truncate text-sm font-medium text-foreground">
                      {member.name ?? member.email}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">{member.permissions}</p>
                  </div>
                  {user?.id === member.userId && (
                    <Check className="size-4 shrink-0 text-primary" aria-label="You" />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-1">
          <Card className="lg:sticky lg:top-6">
            <CardContent className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Link2 className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium text-foreground">Invite your friends</p>
                  <p className="text-xs text-muted-foreground">Plan your next trip together.</p>
                </div>
              </div>
              <Link
                href={`/trips/${trip.id}/invite`}
                className={buttonVariants({ className: "w-full" })}
              >
                <Link2 />
                Invite members
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
