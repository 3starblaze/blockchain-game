import { Minus, Plus, Repeat, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { MAX_TOTAL_MULTIPLIER } from "@zodiac/game-core";
import { formatEth } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface BetControlsProps {
  bet: bigint;
  minBet: bigint;
  maxBet: bigint;
  /** Largest single balance available to pay the whole bet. */
  balance?: bigint;
  disabled?: boolean;
  spinning?: boolean;
  autoSpins?: number;
  onBetChange: (bet: bigint) => void;
  onSpin: () => void;
  onAutoSpin?: (count: number) => void;
}

const STEPS = 100;

/** Bet size, the spin button and auto spin. */
export function BetControls({
  bet,
  minBet,
  maxBet,
  balance,
  disabled,
  spinning,
  autoSpins = 0,
  onBetChange,
  onSpin,
  onAutoSpin,
}: BetControlsProps) {
  const range = maxBet - minBet;
  const toStep = (v: bigint) => (range === 0n ? 0 : Number(((v - minBet) * BigInt(STEPS)) / range));
  const fromStep = (s: number) => minBet + (range * BigInt(Math.round(s))) / BigInt(STEPS);
  const clamp = (v: bigint) => (v < minBet ? minBet : v > maxBet ? maxBet : v);
  const low = balance !== undefined && balance < bet;

  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card/80 p-4 backdrop-blur md:flex-row md:items-center">
      <div className="flex-1 space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Bet</span>
          <span className="break-all text-right font-display text-lg text-primary" data-testid="bet-amount">
            {formatEth(bet)} ETH
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button size="icon" variant="outline" aria-label="Halve bet" disabled={disabled} onClick={() => onBetChange(clamp(bet / 2n))}>
            <Minus />
          </Button>
          <Slider
            aria-label="Bet size"
            min={0}
            max={STEPS}
            step={1}
            value={[toStep(bet)]}
            disabled={disabled}
            onValueChange={([s]) => onBetChange(fromStep(s))}
          />
          <Button size="icon" variant="outline" aria-label="Double bet" disabled={disabled} onClick={() => onBetChange(clamp(bet * 2n))}>
            <Plus />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            Limits {formatEth(minBet)} to {formatEth(maxBet)} ETH
          </span>
          <Badge variant="outline" className="whitespace-normal">Max payout {formatEth((bet * BigInt(MAX_TOTAL_MULTIPLIER)) / 100n)} ETH</Badge>
          {low && <Badge variant="destructive">Balance too low</Badge>}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onAutoSpin && (
          <Button
            variant={autoSpins > 0 ? "secondary" : "outline"}
            onClick={() => onAutoSpin(autoSpins > 0 ? 0 : 10)}
            disabled={(disabled || low) && autoSpins === 0}
            aria-label={autoSpins > 0 ? "Stop auto spin" : "Auto spin 10 times"}
          >
            <Repeat />
            {autoSpins > 0 ? `Stop (${autoSpins})` : "Auto 10"}
          </Button>
        )}
        <Button
          size="lg"
          onClick={onSpin}
          disabled={disabled || low}
          className={cn(
            "h-14 min-w-40 rounded-full font-display text-xl tracking-widest shadow-[0_0_30px_-4px_var(--gold)] transition-transform active:scale-95",
            !disabled && !spinning && "hover:scale-105",
          )}
        >
          <Sparkles className={cn("size-5", spinning && "animate-spin")} />
          {spinning ? "Spinning" : "Spin"}
        </Button>
      </div>
    </div>
  );
}
