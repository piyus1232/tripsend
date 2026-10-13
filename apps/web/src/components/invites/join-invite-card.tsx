"use client";

import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { TripSendLogo } from "@/components/brand/trip-send-logo";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { joinViaInvite, type JoinViaInviteResult } from "@/lib/api/trips";
import { useAuth } from "@/lib/auth/auth-context";

export function JoinInviteCard({ token }: { token: string }) {
  const { status } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "success"; result: JoinViaInviteResult }
  >({ status: "idle" });

  async function handleJoin() {
    setState({ status: "loading" });
    try {
      const result = await joinViaInvite(token);
      setState({ status: "success", result });
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : "Couldn't join this trip. Try again.";
      setState({ status: "error", message });
    }
  }

  if (status === "loading") {
    return (
      <div className="flex flex-col items-center gap-6">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }

  if (status === "unauthenticated") {
    return (
      <div className="flex flex-col items-center gap-8 text-center">
        <TripSendLogo />
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            You&apos;ve been invited to a trip
          </h1>
          <p className="text-sm text-muted-foreground">
            Sign in with Google to see the details and join.
          </p>
        </div>
        <div className="w-full">
          <GoogleSignInButton redirectTo={`/invite/${token}`} />
        </div>
      </div>
    );
  }

  if (state.status === "success") {
    return (
      <div className="flex flex-col items-center gap-6 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <CheckCircle2 className="size-6" />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {state.result.alreadyMember ? "You're already in" : "You're in!"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {state.result.alreadyMember
              ? "You're already a member of this trip."
              : "You've successfully joined this trip."}
          </p>
        </div>
        <Button onClick={() => router.push("/trips/new")} className="w-full">
          Continue
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-8 text-center">
      <TripSendLogo />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          You&apos;ve been invited to a trip
        </h1>
        <p className="text-sm text-muted-foreground">Join to see photos and expenses.</p>
      </div>

      {state.status === "error" && (
        <Alert variant="destructive" className="text-left">
          <AlertCircle />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      )}

      <Button onClick={handleJoin} disabled={state.status === "loading"} className="w-full">
        {state.status === "loading" && <Loader2 className="animate-spin" />}
        Join trip
      </Button>
    </div>
  );
}
