/**
 * Payouts.
 *
 * All multipliers are in percent of the total bet. For example, 1750 means 17.5 times the bet.
 * The contract uses integers, so the app uses the same integer math.
 *
 * Each payline pays at most one win:
 * - Three of the same sign pay the multiplier of that sign.
 * - Else, three signs of the same element pay `ELEMENT_MULTIPLIER`.
 */
import { elementOf, type Element } from "./signs";
import { PAYLINES, type Grid } from "./reels";

export const RARE_SIGN_MULTIPLIER = 4800;
export const COMMON_SIGN_MULTIPLIER = 1750;
export const ELEMENT_MULTIPLIER = 50;
export const MULTIPLIER_DENOMINATOR = 100n;

/** Multiplier for three of the same sign, by sign id. */
export const SIGN_MULTIPLIERS: readonly number[] = [
  RARE_SIGN_MULTIPLIER, // Aries
  COMMON_SIGN_MULTIPLIER,
  COMMON_SIGN_MULTIPLIER,
  COMMON_SIGN_MULTIPLIER,
  RARE_SIGN_MULTIPLIER, // Leo
  COMMON_SIGN_MULTIPLIER,
  COMMON_SIGN_MULTIPLIER,
  COMMON_SIGN_MULTIPLIER,
  RARE_SIGN_MULTIPLIER, // Sagittarius
  COMMON_SIGN_MULTIPLIER,
  COMMON_SIGN_MULTIPLIER,
  RARE_SIGN_MULTIPLIER, // Pisces
];

/**
 * The highest total multiplier that one spin can pay, over all stop combinations.
 * The contract locks `bet * MAX_TOTAL_MULTIPLIER / 100` of the bankroll for each open bet.
 * A test calculates this value from all 32768 combinations.
 */
export const MAX_TOTAL_MULTIPLIER = 6550;

export type LineWin =
  | { line: number; kind: "sign"; sign: number; multiplier: number }
  | { line: number; kind: "element"; element: Element; multiplier: number };

export function evaluateLine(grid: Grid, line: number): LineWin | null {
  const rows = PAYLINES[line];
  const [a, b, c] = rows.map((row, reel) => grid[row][reel]);
  if (a === b && b === c) {
    return { line, kind: "sign", sign: a, multiplier: SIGN_MULTIPLIERS[a] };
  }
  const e = elementOf(a);
  if (e === elementOf(b) && e === elementOf(c)) {
    return { line, kind: "element", element: e, multiplier: ELEMENT_MULTIPLIER };
  }
  return null;
}

export function evaluateGrid(grid: Grid): { wins: LineWin[]; totalMultiplier: number } {
  const wins: LineWin[] = [];
  for (let line = 0; line < PAYLINES.length; line++) {
    const win = evaluateLine(grid, line);
    if (win) wins.push(win);
  }
  const totalMultiplier = wins.reduce((sum, w) => sum + w.multiplier, 0);
  return { wins, totalMultiplier };
}

export function payoutFor(bet: bigint, totalMultiplier: number): bigint {
  return (bet * BigInt(totalMultiplier)) / MULTIPLIER_DENOMINATOR;
}

export function maxPayoutFor(bet: bigint): bigint {
  return payoutFor(bet, MAX_TOTAL_MULTIPLIER);
}
