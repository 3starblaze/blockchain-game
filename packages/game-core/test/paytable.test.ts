import { describe, expect, it } from "vitest";
import {
  ELEMENT_MULTIPLIER,
  MAX_TOTAL_MULTIPLIER,
  SIGN_MULTIPLIERS,
  computeStats,
  evaluateGrid,
  evaluateLine,
  maxPayoutFor,
  payoutFor,
} from "../src";

describe("evaluateLine", () => {
  it("pays the sign multiplier for three of the same sign", () => {
    const grid = [
      [0, 1, 2],
      [4, 4, 4],
      [5, 6, 7],
    ];
    expect(evaluateLine(grid, 0)).toEqual({ line: 0, kind: "sign", sign: 4, multiplier: SIGN_MULTIPLIERS[4] });
  });

  it("pays the element multiplier for three signs of one element", () => {
    // Aries, Leo, Sagittarius are all fire.
    const grid = [
      [1, 2, 3],
      [0, 4, 8],
      [5, 6, 7],
    ];
    expect(evaluateLine(grid, 0)).toEqual({ line: 0, kind: "element", element: "fire", multiplier: ELEMENT_MULTIPLIER });
  });

  it("pays nothing for mixed elements", () => {
    const grid = [
      [1, 2, 3],
      [0, 1, 2],
      [5, 6, 7],
    ];
    expect(evaluateLine(grid, 0)).toBeNull();
  });

  it("reads the diagonal lines", () => {
    const grid = [
      [3, 9, 6],
      [0, 3, 2],
      [5, 1, 3],
    ];
    // line 3 = top-left, middle, bottom-right
    expect(evaluateLine(grid, 3)?.kind).toBe("sign");
  });
});

describe("evaluateGrid", () => {
  it("adds the wins of all lines", () => {
    const grid = [
      [0, 0, 0],
      [4, 4, 4],
      [8, 8, 8],
    ];
    const { wins, totalMultiplier } = evaluateGrid(grid);
    // 3 sign lines + 2 fire diagonals
    expect(wins).toHaveLength(5);
    expect(totalMultiplier).toBe(SIGN_MULTIPLIERS[0] * 3 + ELEMENT_MULTIPLIER * 2);
  });
});

describe("payout math", () => {
  it("uses integer percent math", () => {
    expect(payoutFor(1000n, 1750)).toBe(17500n);
    expect(payoutFor(3n, 50)).toBe(1n);
    expect(maxPayoutFor(100n)).toBe(BigInt(MAX_TOTAL_MULTIPLIER));
  });
});

describe("exact stats", () => {
  const stats = computeStats();

  it("checks all 32768 stop combinations", () => {
    expect(stats.combinations).toBe(32 ** 3);
  });

  it("keeps MAX_TOTAL_MULTIPLIER equal to the real maximum", () => {
    expect(stats.maxTotalMultiplier).toBe(MAX_TOTAL_MULTIPLIER);
  });

  it("gives the house a small edge", () => {
    expect(stats.rtp).toBeGreaterThan(0.94);
    expect(stats.rtp).toBeLessThan(0.97);
  });

  it("distinguishes payouts from profits over the reel strips", () => {
    expect(stats.hitRate).toBe(9834 / 32768);
    expect(stats.netWinRate).toBe(1290 / 32768);
    expect(stats.rtp).toBe(31425 / 32768);
  });
});
