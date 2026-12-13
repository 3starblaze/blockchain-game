import { formatEth } from "@/lib/format";

/** Gross payout and signed result after subtracting the stake, both in ETH. */
export function SpinAmounts({ payout, amount }: { payout: bigint; amount: bigint }) {
  const net = payout - amount;
  const signedNet = `${net > 0n ? "+" : ""}${formatEth(net)}`;
  return (
    <div className="space-y-0.5 break-words">
      <div>Gross payout: {formatEth(payout)} ETH</div>
      <div>Net after stake: {signedNet} ETH</div>
    </div>
  );
}
