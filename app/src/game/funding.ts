import type { BackendKind, BackendState } from "@/backend";

/** spin spends the casino balance; depositAndSpin sends the whole stake from the wallet. */
export function availableForBet(
  { casinoBalance, walletBalance }: Pick<BackendState, "casinoBalance" | "walletBalance">,
  mode: BackendKind,
): bigint {
  return mode === "ethereum" && walletBalance > casinoBalance ? walletBalance : casinoBalance;
}
