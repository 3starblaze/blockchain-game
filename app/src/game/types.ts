import type { Hex } from "viem";
import type { Grid, LineWin, Stops } from "@zodiac/game-core";
import type { WinTier } from "./winTier";

/** One finished spin, for the history and the fairness check. */
export interface SpinRecord {
  betId: bigint;
  round: number;
  amount: bigint;
  payout: bigint;
  totalMultiplier: number;
  stops: Stops;
  grid: Grid;
  wins: LineWin[];
  randomness: Hex;
  seed: Hex;
  tier: WinTier;
  time: number;
  txHash?: Hex;
}

export type MachinePhase = "idle" | "placing" | "recovering" | "waiting" | "pending" | "revealing";
