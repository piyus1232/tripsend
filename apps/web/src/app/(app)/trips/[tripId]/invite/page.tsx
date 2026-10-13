import { GenerateInviteCard } from "@/components/invites/generate-invite-card";

export const instant = false;

export default async function TripInvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ name?: string }>;
}) {
  const { tripId } = await params;
  const { name } = await searchParams;

  return (
    <div className="flex flex-1 items-start justify-center pt-8 sm:pt-16">
      <GenerateInviteCard tripId={tripId} tripName={name} />
    </div>
  );
}
