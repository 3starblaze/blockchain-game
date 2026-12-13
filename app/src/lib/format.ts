import { formatEther } from "viem";

/** Preserve every wei unless a compact display explicitly requests fewer decimals. */
export function formatEth(wei: bigint, digits = 18): string {
  const amount = formatEther(wei);
  const point = amount.indexOf(".");
  if (point < 0 || amount.length <= point + 1 + digits) return amount;
  return `${amount.slice(0, point + 1 + digits)}…`;
}

export function shortAddress(addr: string): string {
  if (!addr.startsWith("0x") || addr.length < 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

/** Formats a multiplier in percent (1750) as "17.5x". */
export function formatMultiplier(percent: number): string {
  return `${(percent / 100).toString()}x`;
}
