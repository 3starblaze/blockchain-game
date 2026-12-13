import type { CasinoEvent } from "@zodiac/game-core";
import type { Hex } from "viem";
import type { LedgerEntry } from "./types";
import { formatEth } from "@/lib/format";

let counter = 0;

/** Turns a casino event into a ledger entry that says where the money goes. */
export function ledgerEntryFromEvent(e: CasinoEvent, time = Date.now(), txHash?: Hex): LedgerEntry {
  const base = { id: `${time}-${counter++}`, time, txHash };
  switch (e.type) {
    case "HouseFunded":
      return { ...base, kind: "house-funded", from: "Casino wallet", to: "House bankroll", amount: e.amount };
    case "HouseWithdrawn":
      return { ...base, kind: "house-withdrawn", from: "House bankroll", to: "Casino wallet", amount: e.amount };
    case "Deposited":
      return { ...base, kind: "deposit", from: "Player wallet", to: "Player casino balance", amount: e.amount };
    case "SpinRequested":
      return {
        ...base,
        kind: "bet-placed",
        from: "Player casino balance",
        to: "Open bet",
        amount: e.amount,
        note: `Bet #${e.betId} waits for round ${e.round}. The bankroll locks ${formatEth(e.locked)} ETH for the maximum payout.`,
      };
    case "SpinSettled":
      return {
        ...base,
        kind: "bet-settled",
        from: "Stake and reserve",
        to: "Player casino balance",
        amount: e.payout,
        note:
          e.payout > 0n
            ? `Bet #${e.betId} returned ${e.totalMultiplier / 100}x the stake. The remainder goes to the bankroll.`
            : `Bet #${e.betId} paid nothing. The stake and the reserve go to the bankroll.`,
      };
    case "SpinRefunded":
      return { ...base, kind: "bet-refunded", from: "Open bet", to: "Player casino balance", amount: e.amount };
    case "CashedOut":
      return { ...base, kind: "cashout", from: "Player casino balance", to: "Player wallet", amount: e.amount };
  }
}
