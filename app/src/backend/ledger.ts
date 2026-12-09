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
        note: `Bet #${e.betId} waits for drand round ${e.round}. The bankroll locks ${formatEth(e.locked, 6)} ETH for the top win.`,
      };
    case "SpinSettled":
      return {
        ...base,
        kind: "bet-settled",
        from: "Open bet",
        to: e.payout > 0n ? "Player casino balance" : "House bankroll",
        amount: e.payout,
        note:
          e.payout > 0n
            ? `Bet #${e.betId} won ${e.totalMultiplier / 100}x. The rest of the stake and the lock go back to the bankroll.`
            : `Bet #${e.betId} lost. The stake and the lock go to the bankroll.`,
      };
    case "SpinRefunded":
      return { ...base, kind: "bet-refunded", from: "Open bet", to: "Player casino balance", amount: e.amount };
    case "CashedOut":
      return { ...base, kind: "cashout", from: "Player casino balance", to: "Player wallet", amount: e.amount };
  }
}
