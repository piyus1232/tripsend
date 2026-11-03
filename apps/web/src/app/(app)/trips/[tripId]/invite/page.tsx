import { GenerateInviteCard } from "@/components/invites/generate-invite-card";

export const instant = false;

export default async function TripInvitePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  return (
    <div className="flex justify-center pt-2">
      <GenerateInviteCard tripId={tripId} />
    </div>
  );
}
