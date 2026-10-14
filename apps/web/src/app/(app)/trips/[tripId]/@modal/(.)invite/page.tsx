import { InviteModal } from "@/components/invites/invite-modal";

export const instant = false;

export default async function TripInviteModal({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  return <InviteModal tripId={tripId} />;
}
