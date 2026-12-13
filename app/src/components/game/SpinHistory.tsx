import { History } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SpinRecord } from "@/game/types";
import { MiniGrid } from "./MiniGrid";
import { SpinAmounts } from "./SpinAmounts";
import { VerifyDialog } from "./VerifyDialog";

/** The last spins, newest first. Each spin has a fairness check. */
export function SpinHistory({ records }: { records: SpinRecord[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-4 text-primary" /> Spins
        </CardTitle>
      </CardHeader>
      <CardContent>
        {records.length === 0 ? (
          <p className="text-sm text-muted-foreground">No spins yet.</p>
        ) : (
          <ul className="max-h-96 space-y-3 overflow-y-auto pr-1">
            {records.map((r) => (
              <li key={r.betId.toString()} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-lg border bg-background/30 p-2">
                <MiniGrid grid={r.grid} />
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between">
                    <span className="break-all font-mono">#{r.betId.toString()}</span>
                    <VerifyDialog record={r} />
                  </div>
                  <SpinAmounts payout={r.payout} amount={r.amount} />
                  <div className="text-muted-foreground">round {r.round}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
