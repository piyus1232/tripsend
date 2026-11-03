import { deleteSettlement, listSettlements, recordSettlement } from "@/services/settlement.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export async function recordSettlementHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
  body: { fromUserId: string; toUserId: string; amount: number; currency: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const settlement = await recordSettlement(params.groupId, user.id, body);
  return ok(settlement);
}

export async function listSettlementsHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const settlements = await listSettlements(params.groupId, user.id);
  return ok({ settlements });
}

export async function deleteSettlementHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { groupId: string; settlementId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await deleteSettlement(params.groupId, user.id, params.settlementId);
  return ok({ deleted: true });
}
