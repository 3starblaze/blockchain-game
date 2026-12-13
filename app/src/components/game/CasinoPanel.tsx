import { useState } from "react";
import { Landmark, Lock, TrendingUp } from "lucide-react";
import { parseEther } from "viem";
import { MAX_TOTAL_MULTIPLIER, computeStats } from "@zodiac/game-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import type { SpinRecord } from "@/game/types";
import { formatEth, shortAddress } from "@/lib/format";

export interface CasinoPanelProps {
  owner: string;
  isOwner: boolean;
  houseBalance: bigint;
  lockedLiability: bigint;
  maxBet: bigint;
  /** Recent spins kept by the game. */
  records: SpinRecord[];
  busy?: boolean;
  onFund: (amount: bigint) => void;
  onWithdraw: (amount: bigint) => void;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-background/40 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="break-words font-display text-lg">{value}</div>
      {hint && <div className="break-words text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** The view of the casino: the bankroll, the locked funds, and the profit. */
export function CasinoPanel({ owner, isOwner, houseBalance, lockedLiability, maxBet, records, busy, onFund, onWithdraw }: CasinoPanelProps) {
  const [amount, setAmount] = useState("10");
  let parsed: bigint | null = null;
  try {
    parsed = parseEther(amount || "0");
  } catch {
    parsed = null;
  }
  const stats = computeStats();
  const wagered = records.reduce((s, r) => s + r.amount, 0n);
  const paid = records.reduce((s, r) => s + r.payout, 0n);
  const profit = wagered - paid;
  const maxLock = (maxBet * BigInt(MAX_TOTAL_MULTIPLIER)) / 100n - maxBet;
  const maxBetsCovered = maxLock > 0n ? houseBalance / maxLock : 0n;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Landmark className="size-4 text-primary" /> Casino
        </CardTitle>
        <CardDescription>
          Owner <span className="font-mono">{shortAddress(owner)}</span>
          {isOwner ? " (you)" : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Free bankroll" value={`${formatEth(houseBalance)} ETH`} hint={`covers ${maxBetsCovered} max bets at once`} />
          <Stat label="Locked for open bets" value={`${formatEth(lockedLiability)} ETH`} hint="reserved for possible payouts" />
          <Stat label="House edge" value={`${((1 - stats.rtp) * 100).toFixed(2)}%`} hint={`RTP ${(stats.rtp * 100).toFixed(2)}%`} />
          <Stat
            label="Recent house profit"
            value={`${formatEth(profit)} ETH`}
            hint={`${records.length} spins, ${formatEth(wagered)} ETH bet`}
          />
        </div>
        <Separator />
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Lock className="size-3" /> Only the owner can take money out. Locked funds stay until the bets settle.
          </div>
          <div className="flex flex-wrap gap-2">
            <Input className="min-w-24 flex-1" aria-label="Bankroll amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            <Button variant="secondary" disabled={busy || !parsed || parsed < 0n} onClick={() => parsed && onFund(parsed)}>
              <TrendingUp /> Fund
            </Button>
            <Button variant="outline" disabled={busy || !parsed || parsed < 0n || parsed > houseBalance || !isOwner} onClick={() => parsed && onWithdraw(parsed)}>
              Withdraw
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
