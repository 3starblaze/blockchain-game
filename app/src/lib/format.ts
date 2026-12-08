import { formatEther } from "viem";

/** Formats wei as ETH with at most `digits` decimals. */
export function formatEth(wei: bigint, digits = 4): string {
  const s = formatEther(wei);
  const [int, frac = ""] = s.split(".");
  const trimmed = frac.slice(0, digits).replace(/0+$/, "");
  return trimmed ? `${int}.${trimmed}` : int;
}

export function shortAddress(addr: string): string {
  if (!addr.startsWith("0x") || addr.length < 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

/** Formats a multiplier in percent (1750) as "17.5x". */
export function formatMultiplier(percent: number): string {
  return `${(percent / 100).toString()}x`;
}
