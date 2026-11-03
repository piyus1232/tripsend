import { JoinInviteCard } from "@/components/invites/join-invite-card";
import { TripSendLogo } from "@/components/brand/trip-send-logo";

export const instant = false;

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  if (!token) {
    return (
      <div className="flex flex-col items-center gap-6 text-center">
        <TripSendLogo />
        <p className="text-sm text-muted-foreground">
          This invite link is missing its token. Ask for a new link.
        </p>
      </div>
    );
  }

  return <JoinInviteCard token={token} />;
}
