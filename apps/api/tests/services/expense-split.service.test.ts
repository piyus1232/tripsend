import { describe, expect, it } from "bun:test";
import { calculateEqualSplits } from "@/services/expense-split.service";

function ids(n: number): string[] {
  // Fixed, deterministic ids so "stable ascending order" is actually exercised
  // regardless of the order they're passed in.
  return Array.from({ length: n }, (_, i) => `u${String(i).padStart(4, "0")}`);
}

describe("calculateEqualSplits", () => {
  it("splits evenly across 1, 2, 3, and many participants with no remainder", () => {
    for (const n of [1, 2, 3, 10]) {
      const participants = ids(n);
      const amount = 1000 * n;
      const shares = calculateEqualSplits(amount, participants);
      expect(shares.size).toBe(n);
      for (const userId of participants) {
        expect(shares.get(userId)).toBe(1000);
      }
      expect(Array.from(shares.values()).reduce((a, b) => a + b, 0)).toBe(amount);
    }
  });

  it("distributes the remainder to the lowest userIds first (100 / 3)", () => {
    const participants = ["b", "c", "a"];
    const shares = calculateEqualSplits(100, participants);
    // sorted: a, b, c — base=33, remainder=1 — "a" gets the extra paisa
    expect(shares.get("a")).toBe(34);
    expect(shares.get("b")).toBe(33);
    expect(shares.get("c")).toBe(33);
    expect(Array.from(shares.values()).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("40000 / 3 distributes the remainder deterministically regardless of input order", () => {
    const forward = calculateEqualSplits(40000, ["a", "b", "c"]);
    const shuffled = calculateEqualSplits(40000, ["c", "a", "b"]);
    expect(forward).toEqual(shuffled);
    expect(forward.get("a")).toBe(13334);
    expect(forward.get("b")).toBe(13333);
    expect(forward.get("c")).toBe(13333);
  });

  it("handles an amount smaller than the participant count (some shares are 0)", () => {
    const participants = ids(5);
    const shares = calculateEqualSplits(3, participants);
    expect(Array.from(shares.values()).sort((a, b) => a - b)).toEqual([0, 0, 1, 1, 1]);
    expect(Array.from(shares.values()).reduce((a, b) => a + b, 0)).toBe(3);
    for (const share of shares.values()) {
      expect(share).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(share)).toBe(true);
    }
  });

  it("gives a single-participant group the full amount", () => {
    const shares = calculateEqualSplits(12345, ["solo"]);
    expect(shares.get("solo")).toBe(12345);
  });

  it("handles the smallest (1) and a large valid amount", () => {
    expect(calculateEqualSplits(1, ["a", "b"]).get("a")).toBe(1);
    expect(calculateEqualSplits(1, ["a", "b"]).get("b")).toBe(0);

    const shares = calculateEqualSplits(100_000_000, ids(7));
    expect(Array.from(shares.values()).reduce((a, b) => a + b, 0)).toBe(100_000_000);
    for (const share of shares.values()) {
      expect(Number.isInteger(share)).toBe(true);
      expect(share).toBeGreaterThanOrEqual(0);
    }
  });

  it("rejects an empty participant list", () => {
    expect(() => calculateEqualSplits(100, [])).toThrow();
  });

  it("every share sums exactly to the amount across many random-ish combinations", () => {
    const amounts = [1, 7, 99, 101, 333, 1000, 12345, 999999];
    const counts = [1, 2, 3, 4, 7, 11];
    for (const amount of amounts) {
      for (const n of counts) {
        const shares = calculateEqualSplits(amount, ids(n));
        const sum = Array.from(shares.values()).reduce((a, b) => a + b, 0);
        expect(sum).toBe(amount);
        for (const share of shares.values()) {
          expect(Number.isInteger(share)).toBe(true);
          expect(share).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});
