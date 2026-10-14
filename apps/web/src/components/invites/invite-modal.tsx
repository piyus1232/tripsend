"use client";

import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GenerateInviteBody } from "@/components/invites/generate-invite-body";
import { useTripName } from "@/components/invites/use-trip-name";

export function InviteModal({ tripId }: { tripId: string }) {
  const router = useRouter();
  const tripName = useTripName(tripId);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) router.back();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite friends{tripName ? ` to ${tripName}` : ""}</DialogTitle>
          <DialogDescription>Anyone with this link can join the trip.</DialogDescription>
        </DialogHeader>
        <GenerateInviteBody tripId={tripId} />
      </DialogContent>
    </Dialog>
  );
}
