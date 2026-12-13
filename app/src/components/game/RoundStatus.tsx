import { CheckCircle2, CircleDashed, Loader2, Orbit } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { PlacedBet, SettlementStatus } from "@/backend";
import type { MachinePhase } from "@/game/types";
import { cn } from "@/lib/utils";

export interface RoundStatusProps {
  phase: MachinePhase;
  placed: PlacedBet | null;
  settlement: SettlementStatus | null;
  latestRound?: number;
  simulated?: boolean;
}

type StepState = "done" | "active" | "todo";

/**
 * Shows where the bet is on its way through the chain:
 * bet sent, waiting for the drand round, round on chain, bet settled.
 */
export function RoundStatus({ phase, placed, settlement, latestRound, simulated }: RoundStatusProps) {
  const waiting = settlement?.phase === "waiting-round" ? settlement : null;
  const stepIndex =
    phase === "idle"
      ? -1
      : phase === "placing" || !placed
        ? 0
        : phase === "revealing"
          ? 4
          : !settlement || settlement.phase === "waiting-round"
            ? 1
            : settlement.phase === "publishing" || settlement.phase === "refundable"
              ? 2
              : 3;

  const steps = [
    { label: "Bet sent", detail: placed ? `bet #${placed.betId}` : "transaction" },
    { label: "Draw", detail: placed ? `round ${placed.round}` : "future round" },
    { label: simulated ? "Draw ready" : "Round on chain", detail: simulated ? "local" : "relayer" },
    { label: "Settled", detail: "payout" },
  ];
  const state = (i: number): StepState => (stepIndex > i ? "done" : stepIndex === i ? "active" : "todo");
  const progress = waiting ? Math.max(0, Math.min(100, 100 - (waiting.secondsLeft / 6) * 100)) : stepIndex >= 2 ? 100 : 0;

  return (
    <div className="rounded-xl border bg-card/80 p-4 backdrop-blur" data-testid="round-status">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-1 text-sm">
        <span className="flex items-center gap-2 font-display">
          <Orbit className="size-4 text-primary" /> {simulated ? "Simulated beacon" : "Round beacon"}
        </span>
        <span className="font-mono text-xs text-muted-foreground">latest round {latestRound ?? "-"}</span>
      </div>
      <ol className="grid grid-cols-2 gap-3 min-[400px]:grid-cols-4">
        {steps.map((s, i) => {
          const st = state(i);
          return (
            <li key={s.label} className={cn("flex flex-col items-center gap-1 text-center text-xs", st === "todo" && "opacity-50")}>
              {st === "done" ? (
                <CheckCircle2 className="size-5 text-emerald-400" />
              ) : st === "active" && phase !== "pending" ? (
                <Loader2 className="size-5 animate-spin text-primary" />
              ) : (
                <CircleDashed className="size-5" />
              )}
              <span className="font-medium">{s.label}</span>
              <span className="max-w-full break-words font-mono text-[10px] text-muted-foreground">{s.detail}</span>
            </li>
          );
        })}
      </ol>
      <Progress className="mt-3" value={progress} />
      <p className="mt-2 min-h-4 text-xs text-muted-foreground">
        {phase === "idle" && "Press Spin to select a draw two rounds ahead."}
        {phase === "placing" && (simulated ? "Reserving the stake." : "Sending the bet to the casino contract.")}
        {phase === "recovering" && "Checking the previous transaction. No new stake is sent."}
        {phase === "pending" && (placed ? "Settlement could not be confirmed." : "Waiting for a transaction receipt.")}
        {phase === "waiting" && waiting && `Waiting for round ${waiting.round}: about ${waiting.secondsLeft.toFixed(1)} s.`}
        {phase === "waiting" && settlement?.phase === "publishing" && (simulated ? "Preparing the local draw." : "Waiting for the relayer to publish the round.")}
        {phase === "waiting" && settlement?.phase === "refundable" && "The draw is still missing after 100 rounds. You can request a refund or keep waiting."}
        {phase === "waiting" && settlement?.phase === "settling" && "Settling the bet."}
        {phase === "revealing" && (placed ? "Settled. The reels show the result." : "Returning to the previous positions.")}
      </p>
    </div>
  );
}
