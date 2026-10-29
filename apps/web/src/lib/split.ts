// Mirrors apps/api/src/services/expense-split.service.ts's calculateEqualSplits
// exactly — same remainder rule (ascending userId order gets the extra minor
// units first) — so the live preview here always matches what the backend
// will actually persist.
export function calculateEqualSplits(amount: number, participantUserIds: string[]): Map<string, number> {
  if (participantUserIds.length === 0) return new Map();

  const n = participantUserIds.length;
  const base = Math.floor(amount / n);
  const remainder = amount - base * n;
  const sorted = [...participantUserIds].sort();

  const shares = new Map<string, number>();
  sorted.forEach((userId, index) => {
    shares.set(userId, base + (index < remainder ? 1 : 0));
  });
  return shares;
}
