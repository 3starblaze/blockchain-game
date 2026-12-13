import { CheckCircle2, ShieldCheck, XCircle } from "lucide-react";
import { resolveSpin } from "@zodiac/game-core";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { SpinRecord } from "@/game/types";
import { formatEth, formatMultiplier } from "@/lib/format";
import { MiniGrid } from "./MiniGrid";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[40%_minmax(0,1fr)] gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <code className="break-all font-mono">{value}</code>
    </div>
  );
}

/**
 * Recomputes the result from locally recorded inputs; this does not authenticate them.
 */
export function VerifyDialog({ record }: { record: SpinRecord }) {
  const again = resolveSpin(record.randomness, record.betId, record.amount);
  const ok = again.seed === record.seed &&
    again.payout === record.payout &&
    again.totalMultiplier === record.totalMultiplier &&
    again.stops.length === record.stops.length &&
    again.stops.every((s, i) => s === record.stops[i]);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" aria-label={`Verify bet ${record.betId}`}>
          <ShieldCheck /> Verify
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Check bet #{record.betId.toString()}</DialogTitle>
          <DialogDescription>
            We replay the spin using the saved draw, bet ID and stake. This does not authenticate the draw or query the contract.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Row label="Recorded round" value={String(record.round)} />
          <Row label="Recorded bet ID" value={record.betId.toString()} />
          <Row label="Recorded stake" value={`${formatEth(record.amount)} ETH`} />
          <Row label="Recorded randomness" value={record.randomness} />
          <Row label="Recorded seed" value={record.seed} />
          <Row label="Computed seed" value={again.seed} />
          <Row label="Recorded stops" value={`[${record.stops.join(", ")}]`} />
          <Row label="Computed stops" value={`[${again.stops.join(", ")}]`} />
          <Row label="Recorded multiplier" value={formatMultiplier(record.totalMultiplier)} />
          <Row label="Computed multiplier" value={formatMultiplier(again.totalMultiplier)} />
          <Row label="Recorded gross payout" value={`${formatEth(record.payout)} ETH`} />
          <Row label="Computed gross payout" value={`${formatEth(again.payout)} ETH`} />
        </div>
        <div className="flex items-center gap-4">
          <MiniGrid grid={again.grid} />
          <p className={ok ? "flex items-center gap-2 text-emerald-400" : "flex items-center gap-2 text-destructive"}>
            {ok ? <CheckCircle2 /> : <XCircle />}
            {ok ? "Computed values match the local record." : "Computed values do not match the local record."}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
