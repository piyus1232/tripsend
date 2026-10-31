import { getMainGroupBalances } from "@/services/balance.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export async function getMainGroupBalancesHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const balances = await getMainGroupBalances(params.groupId, user.id);
  return ok({ balances });
}
