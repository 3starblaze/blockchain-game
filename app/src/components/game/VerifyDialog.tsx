import { CheckCircle2, ShieldCheck, XCircle } from "lucide-react";
import { resolveSpin } from "@zodiac/game-core";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { SpinRecord } from "@/game/types";
import { formatEth } from "@/lib/format";
import { MiniGrid } from "./MiniGrid";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <code className="break-all font-mono">{value}</code>
    </div>
  );
}

/**
 * Computes the result again in the browser, from the public drand value and the bet id.
 * Anybody can do this check. The casino cannot change the result.
 */
export function VerifyDialog({ record }: { record: SpinRecord }) {
  const again = resolveSpin(record.randomness, record.betId, record.amount);
  const ok = again.payout === record.payout && again.stops.every((s, i) => s === record.stops[i]);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" aria-label={`Verify bet ${record.betId}`}>
          <ShieldCheck /> Verify
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Check bet #{record.betId.toString()}</DialogTitle>
          <DialogDescription>
            The app computes the result again from the drand value. The contract uses the same steps.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Row label="drand round" value={String(record.round)} />
          <Row label="randomness" value={record.randomness} />
          <Row label="seed" value={`keccak256(randomness, betId) = ${again.seed}`} />
          <Row label="stops" value={`keccak256(seed, i) mod 32 = [${again.stops.join(", ")}]`} />
          <Row label="payout" value={`${formatEth(again.payout, 6)} ETH (${again.totalMultiplier / 100}x)`} />
        </div>
        <div className="flex items-center gap-4">
          <MiniGrid grid={again.grid} />
          <p className={ok ? "flex items-center gap-2 text-emerald-400" : "flex items-center gap-2 text-destructive"}>
            {ok ? <CheckCircle2 /> : <XCircle />}
            {ok ? "The result is equal to the result of the contract." : "The result is not equal to the result of the contract."}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
