"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { GenerateInviteBody } from "@/components/invites/generate-invite-body";
import { useTripName } from "@/components/invites/use-trip-name";

export function GenerateInviteCard({ tripId }: { tripId: string }) {
  const tripName = useTripName(tripId);

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Invite friends{tripName ? ` to ${tripName}` : ""}</CardTitle>
        <CardDescription>Anyone with this link can join the trip.</CardDescription>
      </CardHeader>
      <CardContent>
        <GenerateInviteBody tripId={tripId} />
      </CardContent>
    </Card>
  );
}
