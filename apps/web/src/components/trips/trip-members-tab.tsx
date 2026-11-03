"use client";

import { Check, Loader2, UserRoundPlus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/page-header";
import { useReadyTrip, useTrip } from "@/components/trips/trip-provider";
import { ApiError } from "@/lib/api/client";
import { removeMember } from "@/lib/api/trips";
import { avatarColorFor } from "@/lib/avatar-color";
import { initialsFor } from "@/lib/initials";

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

export function TripMembersTab() {
  const trip = useReadyTrip();
  const { currentUserId, isTripOwner, dropMember } = useTrip();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        level="section"
        title="Members"
        description={`${trip.memberCount} ${trip.memberCount === 1 ? "person has" : "people have"} access to this trip`}
        actions={
          <Link
            href={`/trips/${trip.id}/invite`}
            className={buttonVariants({ variant: "outline" })}
          >
            <UserRoundPlus />
            Invite
          </Link>
        }
      />

      <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
        {trip.members.map((member) => (
          <div key={member.userId} className="flex items-center gap-3 px-4 py-3">
            <Avatar className="size-9">
              <AvatarImage src={member.avatarUrl ?? undefined} alt="" />
              <AvatarFallback className={`text-xs font-semibold ${avatarColorFor(member.userId)}`}>
                {initialsFor(member.name, member.email)}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 overflow-hidden">
              <p className="truncate text-sm font-semibold text-foreground">
                {member.name ?? member.email}
              </p>
              <p className="text-xs text-muted-foreground capitalize">{member.permissions}</p>
            </div>
            {currentUserId === member.userId && (
              <Check className="size-4 shrink-0 text-primary" aria-label="You" />
            )}
            {isTripOwner && member.permissions !== "owner" && (
              <RemoveMemberButton
                tripId={trip.id}
                member={member}
                onRemoved={dropMember}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
