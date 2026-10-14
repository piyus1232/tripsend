import { GenerateInviteCard } from "@/components/invites/generate-invite-card";

export const instant = false;

export default async function TripInvitePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  return (
    <div className="flex flex-1 items-start justify-center pt-8 sm:pt-16">
      <GenerateInviteCard tripId={tripId} />
    </div>
  );
}
