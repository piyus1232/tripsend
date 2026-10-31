export interface SuggestedTransfer {
  fromUserId: string;
  toUserId: string;
  amount: number;
}

/**
 * Deterministic greedy settle-up: sort debtors and creditors once (descending
 * by amount, ties broken by ascending userId), then walk both sorted lists
 * with two pointers, matching as much of the current debtor against the
 * current creditor as possible before advancing whichever side reaches zero.
 *
 * This is NOT guaranteed to produce the globally minimum number of transfers
 * (that's an NP-hard subset-matching problem in general) — it's the standard
 * "largest debtor vs largest creditor" greedy settle-up, which is simple,
 * deterministic, and bounded (at most debtors.length + creditors.length - 1
 * transfers), which is what this module asks for.
 */
export function calculateSuggestedTransfers(
  balances: Array<{ userId: string; netBalance: number }>,
): SuggestedTransfer[] {
  const byAmountDesc = (a: { userId: string; amount: number }, b: { userId: string; amount: number }) =>
    b.amount - a.amount || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0);

  const debtors = balances
    .filter((b) => b.netBalance < 0)
    .map((b) => ({ userId: b.userId, amount: -b.netBalance }))
    .sort(byAmountDesc);
  const creditors = balances
    .filter((b) => b.netBalance > 0)
    .map((b) => ({ userId: b.userId, amount: b.netBalance }))
    .sort(byAmountDesc);

  const transfers: SuggestedTransfer[] = [];
  let di = 0;
  let ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di] as { userId: string; amount: number };
    const creditor = creditors[ci] as { userId: string; amount: number };
    const amount = Math.min(debtor.amount, creditor.amount);
    if (amount > 0) {
      transfers.push({ fromUserId: debtor.userId, toUserId: creditor.userId, amount });
    }
    debtor.amount -= amount;
    creditor.amount -= amount;
    if (debtor.amount === 0) di++;
    if (creditor.amount === 0) ci++;
  }

  return transfers;
}
