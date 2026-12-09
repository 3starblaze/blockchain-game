import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SpinRecord } from "@/game/types";
import { formatEth } from "@/lib/format";
import { MiniGrid } from "./MiniGrid";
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
              <li key={r.betId.toString()} className="flex items-center gap-3 rounded-lg border bg-background/30 p-2">
                <MiniGrid grid={r.grid} />
                <div className="min-w-0 flex-1 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono">#{r.betId.toString()}</span>
                    {r.payout > 0n ? (
                      <Badge>+{formatEth(r.payout)} ETH</Badge>
                    ) : (
                      <Badge variant="outline">-{formatEth(r.amount)} ETH</Badge>
                    )}
                  </div>
                  <div className="text-muted-foreground">round {r.round}</div>
                </div>
                <VerifyDialog record={r} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
