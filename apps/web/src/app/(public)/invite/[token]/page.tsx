import { JoinInviteCard } from "@/components/invites/join-invite-card";

export const instant = false;

export default async function InviteJoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <JoinInviteCard token={token} />;
}
