import { generateInvite, joinViaInvite } from "@/services/invite.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export async function generateInviteHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await generateInvite(params.tripId, user.id);
  return ok(result);
}

export async function joinViaInviteHandler({
  user,
  body,
}: {
  user: AuthenticatedUser | null;
  body: { token: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await joinViaInvite(body.token, user.id);
  return ok(result);
}
