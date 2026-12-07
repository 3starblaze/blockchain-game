/** Exact statistics over all stop combinations. Tests and the paytable view use them. */
import { STRIP_LENGTH, gridFromStops, type Stops } from "./reels";
import { evaluateGrid } from "./paytable";

export interface PaytableStats {
  combinations: number;
  /** Return to player, from 0 to 1. */
  rtp: number;
  /** Part of the spins that win something, from 0 to 1. */
  hitRate: number;
  maxTotalMultiplier: number;
}

let cached: PaytableStats | null = null;

export function computeStats(): PaytableStats {
  if (cached) return cached;
  let total = 0;
  let hits = 0;
  let max = 0;
  let combinations = 0;
  for (let a = 0; a < STRIP_LENGTH; a++) {
    for (let b = 0; b < STRIP_LENGTH; b++) {
      for (let c = 0; c < STRIP_LENGTH; c++) {
        const stops: Stops = [a, b, c];
        const { totalMultiplier } = evaluateGrid(gridFromStops(stops));
        combinations++;
        total += totalMultiplier;
        if (totalMultiplier > 0) hits++;
        if (totalMultiplier > max) max = totalMultiplier;
      }
    }
  }
  cached = {
    combinations,
    rtp: total / combinations / 100,
    hitRate: hits / combinations,
    maxTotalMultiplier: max,
  };
  return cached;
}
