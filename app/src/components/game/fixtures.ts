import { keccak256, toHex } from "viem";
import { resolveSpin } from "@zodiac/game-core";
import { winTier } from "@/game/winTier";
import type { SpinRecord } from "@/game/types";
import type { LedgerEntry } from "@/backend";

export const ETH = 10n ** 18n;

/** Makes a spin record from a fixed random value, for stories and tests. */
export function makeRecord(n: number, amount = ETH / 100n): SpinRecord {
  const randomness = keccak256(toHex(n));
  const betId = BigInt(n + 1);
  const o = resolveSpin(randomness, betId, amount);
  return {
    betId,
    round: 1000 + n,
    amount,
    payout: o.payout,
    totalMultiplier: o.totalMultiplier,
    stops: o.stops,
    grid: o.grid,
    wins: o.wins,
    randomness,
    seed: o.seed,
    tier: winTier(o.totalMultiplier),
    time: 1_700_000_000_000 + n * 10_000,
  };
}

/** n = 33 gives three Virgo on the top line and an earth diagonal. */
export const WIN_RECORD = makeRecord(33);
export const LOSS_RECORD = makeRecord(1);

export const LEDGER: LedgerEntry[] = [
  { id: "1", time: 1, kind: "house-funded", from: "Casino wallet", to: "House bankroll", amount: 100n * ETH },
  { id: "2", time: 2, kind: "deposit", from: "Player wallet", to: "Player casino balance", amount: ETH },
  {
    id: "3",
    time: 3,
    kind: "bet-placed",
    from: "Player casino balance",
    to: "Open bet",
    amount: ETH / 100n,
    note: "Bet #1 waits for drand round 1002. The bankroll locks 0.645 ETH for the top win.",
  },
  {
    id: "4",
    time: 4,
    kind: "bet-settled",
    from: "Open bet",
    to: "Player casino balance",
    amount: (ETH / 100n) * 18n,
    note: "Bet #1 won 18x. The rest of the stake and the lock go back to the bankroll.",
  },
  { id: "5", time: 5, kind: "cashout", from: "Player casino balance", to: "Player wallet", amount: ETH },
];
