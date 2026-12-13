import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Wallet } from "lucide-react";
import { parseEther } from "viem";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatEth, shortAddress } from "@/lib/format";

export interface BalancePanelProps {
  address?: string;
  walletBalance: bigint;
  casinoBalance: bigint;
  busy?: boolean;
  onDeposit: (amount: bigint) => void;
  onCashout: () => void;
}

/** The player's two balances: the wallet, and the balance in the casino contract. */
export function BalancePanel({ address, walletBalance, casinoBalance, busy, onDeposit, onCashout }: BalancePanelProps) {
  const [amount, setAmount] = useState("0.5");
  let parsed: bigint | null = null;
  try {
    parsed = parseEther(amount || "0");
  } catch {
    parsed = null;
  }
  const canDeposit = parsed !== null && parsed > 0n && parsed <= walletBalance && !busy;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="size-4 text-primary" /> Player
        </CardTitle>
        {address && <CardDescription className="font-mono text-xs">{shortAddress(address)}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border bg-background/40 p-3">
            <div className="text-xs text-muted-foreground">Wallet</div>
            <div className="break-words font-display text-lg" data-testid="wallet-balance" title={`${formatEth(walletBalance)} ETH`}>
              {formatEth(walletBalance, 4)} ETH
            </div>
          </div>
          <div className="rounded-lg border border-primary/40 bg-primary/10 p-3">
            <div className="text-xs text-muted-foreground">In casino</div>
            <div className="break-words font-display text-lg text-primary" data-testid="casino-balance">
              {formatEth(casinoBalance)} ETH
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Input aria-label="Deposit amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
          <Button variant="secondary" disabled={!canDeposit} onClick={() => parsed && onDeposit(parsed)}>
            <ArrowDownToLine /> Deposit
          </Button>
        </div>
        <Button className="h-auto min-h-9 w-full whitespace-normal break-words" variant="outline" disabled={busy || casinoBalance === 0n} onClick={onCashout}>
          <ArrowUpFromLine /> Cash out {formatEth(casinoBalance)} ETH
        </Button>
      </CardContent>
    </Card>
  );
}
