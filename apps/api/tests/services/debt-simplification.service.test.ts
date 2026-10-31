import { describe, expect, it } from "bun:test";
import { calculateSuggestedTransfers } from "@/services/debt-simplification.service";

function applyTransfers(
  balances: Array<{ userId: string; netBalance: number }>,
  transfers: Array<{ fromUserId: string; toUserId: string; amount: number }>,
) {
  const byUser = new Map(balances.map((b) => [b.userId, b.netBalance]));
  for (const transfer of transfers) {
    byUser.set(transfer.fromUserId, (byUser.get(transfer.fromUserId) ?? 0) + transfer.amount);
    byUser.set(transfer.toUserId, (byUser.get(transfer.toUserId) ?? 0) - transfer.amount);
  }
  return byUser;
}

describe("calculateSuggestedTransfers", () => {
  it("one debtor, one creditor", () => {
    const balances = [
      { userId: "a", netBalance: 200 },
      { userId: "b", netBalance: -200 },
    ];
    const transfers = calculateSuggestedTransfers(balances);
    expect(transfers).toEqual([{ fromUserId: "b", toUserId: "a", amount: 200 }]);
    const result = applyTransfers(balances, transfers);
    expect(result.get("a")).toBe(0);
    expect(result.get("b")).toBe(0);
  });

  it("multiple debtors, one creditor (A +400, B -200, C -200)", () => {
    const balances = [
      { userId: "a", netBalance: 400 },
      { userId: "b", netBalance: -200 },
      { userId: "c", netBalance: -200 },
    ];
    const transfers = calculateSuggestedTransfers(balances);
    expect(transfers).toHaveLength(2);
    const totalToA = transfers.filter((t) => t.toUserId === "a").reduce((sum, t) => sum + t.amount, 0);
    expect(totalToA).toBe(400);
    const result = applyTransfers(balances, transfers);
    for (const balance of result.values()) expect(balance).toBe(0);
  });

  it("one debtor, multiple creditors", () => {
    const balances = [
      { userId: "a", netBalance: 300 },
      { userId: "b", netBalance: 100 },
      { userId: "c", netBalance: -400 },
    ];
    const transfers = calculateSuggestedTransfers(balances);
    const totalFromC = transfers.filter((t) => t.fromUserId === "c").reduce((sum, t) => sum + t.amount, 0);
    expect(totalFromC).toBe(400);
    const result = applyTransfers(balances, transfers);
    for (const balance of result.values()) expect(balance).toBe(0);
  });

  it("multiple debtors and creditors with uneven amounts", () => {
    const balances = [
      { userId: "a", netBalance: 500 },
      { userId: "b", netBalance: 150 },
      { userId: "c", netBalance: -300 },
      { userId: "d", netBalance: -250 },
      { userId: "e", netBalance: -100 },
    ];
    const transfers = calculateSuggestedTransfers(balances);

    // Each debtor's total outgoing equals their debt; each creditor's total incoming equals their credit.
    const outgoingByDebtor = new Map<string, number>();
    const incomingByCreditor = new Map<string, number>();
    for (const t of transfers) {
      expect(t.amount).toBeGreaterThan(0);
      expect(t.fromUserId).not.toBe(t.toUserId);
      outgoingByDebtor.set(t.fromUserId, (outgoingByDebtor.get(t.fromUserId) ?? 0) + t.amount);
      incomingByCreditor.set(t.toUserId, (incomingByCreditor.get(t.toUserId) ?? 0) + t.amount);
    }
    expect(outgoingByDebtor.get("c")).toBe(300);
    expect(outgoingByDebtor.get("d")).toBe(250);
    expect(outgoingByDebtor.get("e")).toBe(100);
    expect(incomingByCreditor.get("a")).toBe(500);
    expect(incomingByCreditor.get("b")).toBe(150);

    const result = applyTransfers(balances, transfers);
    for (const balance of result.values()) expect(balance).toBe(0);
  });

  it("produces no zero, negative, self-directed, or duplicate transfers", () => {
    const balances = [
      { userId: "a", netBalance: 100 },
      { userId: "b", netBalance: 100 },
      { userId: "c", netBalance: -100 },
      { userId: "d", netBalance: -100 },
    ];
    const transfers = calculateSuggestedTransfers(balances);
    const seenPairs = new Set<string>();
    for (const t of transfers) {
      expect(t.amount).toBeGreaterThan(0);
      expect(t.fromUserId).not.toBe(t.toUserId);
      const key = `${t.fromUserId}->${t.toUserId}`;
      expect(seenPairs.has(key)).toBe(false);
      seenPairs.add(key);
    }
  });

  it("empty, all-zero, and already-balanced groups produce no transfers", () => {
    expect(calculateSuggestedTransfers([])).toEqual([]);
    expect(
      calculateSuggestedTransfers([
        { userId: "a", netBalance: 0 },
        { userId: "b", netBalance: 0 },
      ]),
    ).toEqual([]);
  });

  it("is deterministic regardless of input order", () => {
    const balances = [
      { userId: "a", netBalance: 400 },
      { userId: "b", netBalance: -200 },
      { userId: "c", netBalance: -200 },
    ];
    const shuffled = [balances[2], balances[0], balances[1]] as typeof balances;
    expect(calculateSuggestedTransfers(balances)).toEqual(calculateSuggestedTransfers(shuffled));
  });

  it("tie-breaks equal amounts by ascending userId", () => {
    const balances = [
      { userId: "zz", netBalance: 100 },
      { userId: "aa", netBalance: 100 },
      { userId: "mm", netBalance: -200 },
    ];
    const transfers = calculateSuggestedTransfers(balances);
    // "aa" sorts before "zz" among equal-amount creditors — "aa" should be
    // matched first (receives from the first debtor processed).
    expect(transfers[0]?.toUserId).toBe("aa");
  });
});
