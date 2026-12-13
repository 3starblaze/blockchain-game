import { ArrowRight, Coins } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LedgerEntry } from "@/backend";
import { formatEth } from "@/lib/format";
import { cn } from "@/lib/utils";

const KIND_COLOR: Record<LedgerEntry["kind"], string> = {
  "house-funded": "text-amber-300",
  "house-withdrawn": "text-amber-300",
  deposit: "text-sky-300",
  "bet-placed": "text-violet-300",
  "bet-settled": "text-emerald-300",
  "bet-refunded": "text-sky-300",
  cashout: "text-sky-300",
};

/** Every move of money, newest first. Each row says where the money comes from and where it goes. */
export function LedgerFeed({ entries, limit = 60 }: { entries: LedgerEntry[]; limit?: number }) {
  const rows = [...entries].reverse().slice(0, limit);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Coins className="size-4 text-primary" /> Money flow
        </CardTitle>
        <CardDescription>Recent events. Settlement amounts show gross payouts before subtracting the stake.</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No events yet.</p>
        ) : (
          <ul className="max-h-[28rem] space-y-2 overflow-y-auto pr-1">
            {rows.map((e) => (
              <li key={e.id} className="rounded-lg border bg-background/30 p-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("font-medium", KIND_COLOR[e.kind])}>{e.kind.replace("-", " ")}</span>
                  <span className="break-all text-right font-display text-sm">{formatEth(e.amount)} ETH</span>
                </div>
                <div className="mt-1 flex items-center gap-1 text-muted-foreground">
                  {e.from} <ArrowRight className="size-3" /> {e.to}
                </div>
                {e.note && <p className="mt-1 text-muted-foreground">{e.note}</p>}
                {e.txHash && <code className="mt-1 block truncate font-mono text-[10px] opacity-70">{e.txHash}</code>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
