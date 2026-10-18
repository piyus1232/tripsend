"use client";

import { AlertCircle, ArrowLeft, Check, ImageIcon, Link2, Loader2, Lock, SearchX, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TripActionsMenu } from "@/components/trips/trip-actions-menu";
import { TripStatusBadge } from "@/components/trips/trip-status-badge";
import { TripMediaSection } from "@/components/media/trip-media-section";
import { ApiError } from "@/lib/api/client";
import type { TripMedia } from "@/lib/api/media";
import { getTrip, removeMember, type TripDetail as TripDetailData } from "@/lib/api/trips";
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

const MAX_VISIBLE_AVATARS = 4;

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

function CoverThumb({ url }: { url?: string }) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote R2 presigned URL, not a static/known domain for next/image
      <img
        src={url}
        alt=""
        className="size-16 shrink-0 rounded-xl object-cover sm:size-20"
      />
    );
  }

  return (
    <div className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/15 to-primary/5 text-muted-foreground sm:size-20">
      <ImageIcon className="size-6" />
    </div>
  );
}

function RemoveMemberButton({
  tripId,
  member,
  onRemoved,
}: {
  tripId: string;
  member: { userId: string; name: string | null; email: string };
  onRemoved: (userId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  async function handleRemove() {
    setRemoving(true);
    try {
      await removeMember(tripId, member.userId);
      onRemoved(member.userId);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't remove member";
      toast.error(message);
      setRemoving(false);
      setOpen(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove ${member.name ?? member.email}`}
        onClick={() => setOpen(true)}
        className="shrink-0 text-muted-foreground hover:text-destructive"
      >
        <X className="size-4" />
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {member.name ?? member.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              They&apos;ll lose access to this trip and its photos. They can rejoin later with a
              new invite link.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={removing} onClick={handleRemove}>
              {removing && <Loader2 className="animate-spin" />}
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function TripDetail({ tripId }: { tripId: string }) {
  const { status: authStatus, user } = useAuth();
  const router = useRouter();
  const isValidId = UUID_PATTERN.test(tripId);
  const [state, setState] = useState<State>({ status: "loading" });
  const [coverUrl, setCoverUrl] = useState<string | undefined>(undefined);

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

  function handleMediaLoaded(media: TripMedia[]) {
    const firstImage = media.find((item) => item.mimeType.startsWith("image/"));
    setCoverUrl(firstImage?.url);
  }

  function handleRenamed(name: string) {
    setState((prev) => (prev.status === "ready" ? { status: "ready", trip: { ...prev.trip, name } } : prev));
  }

  function handleMemberRemoved(userId: string) {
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
  }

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
  const isTripOwner = trip.members.some(
    (member) => member.userId === user?.id && member.permissions === "owner",
  );
  const visibleMembers = trip.members.slice(0, MAX_VISIBLE_AVATARS);
  const hiddenMemberCount = trip.members.length - visibleMembers.length;

  return (
    <div className="flex max-w-7xl flex-col gap-8">
      <div className="flex flex-col gap-4">
        <BackToTrips />
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <CoverThumb url={coverUrl} />
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  {trip.name}
                </h1>
                <TripStatusBadge status={trip.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Created {formatDate(trip.createdAt)} · {trip.memberCount}{" "}
                {trip.memberCount === 1 ? "member" : "members"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex -space-x-2">
              {visibleMembers.map((member) => (
                <Avatar key={member.userId} className="size-8 border-2 border-background">
                  <AvatarImage src={member.avatarUrl ?? undefined} alt="" />
                  <AvatarFallback className="text-xs">
                    {initialsFor(member.name, member.email)}
                  </AvatarFallback>
                </Avatar>
              ))}
              {hiddenMemberCount > 0 && (
                <span className="flex size-8 items-center justify-center rounded-full border-2 border-background bg-muted text-xs font-medium text-muted-foreground">
                  +{hiddenMemberCount}
                </span>
              )}
            </div>
            <Link href={`/trips/${trip.id}/invite`} className={buttonVariants({ variant: "outline" })}>
              <Link2 />
              Invite members
            </Link>
            <TripActionsMenu
              tripId={trip.id}
              tripName={trip.name}
              isTripOwner={isTripOwner}
              onRenamed={handleRenamed}
            />
          </div>
        </div>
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
              {isTripOwner && member.permissions !== "owner" && (
                <RemoveMemberButton
                  tripId={trip.id}
                  member={member}
                  onRemoved={handleMemberRemoved}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      <TripMediaSection
        tripId={trip.id}
        currentUserId={user?.id}
        isTripOwner={isTripOwner}
        onMediaLoaded={handleMediaLoaded}
      />
    </div>
  );
}
