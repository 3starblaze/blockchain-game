import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { keccak256, toHex } from "viem";
import { resolveSpin } from "@zodiac/game-core";
import { Button } from "@/components/ui/button";
import { winTier } from "@/game/winTier";
import { SlotStage, type StageResult } from "./SlotStage";

/** Spins the stage with fixed random values, so a story always shows the same results. */
function StageDemo({ seeds, delayMs }: { seeds: number[]; delayMs: number }) {
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<StageResult | null>(null);
  const [i, setI] = useState(0);
  const spin = () => {
    setResult(null);
    setSpinning(true);
    const o = resolveSpin(keccak256(toHex(seeds[i % seeds.length])), 1n, 10n ** 16n);
    setI(i + 1);
    setTimeout(
      () => setResult({ stops: o.stops, wins: o.wins, tier: winTier(o.totalMultiplier), amountText: `${o.totalMultiplier / 100}x` }),
      delayMs,
    );
  };
  return (
    <div className="max-w-4xl space-y-3">
      <SlotStage spinning={spinning} result={result} onRevealDone={() => setSpinning(false)} />
      <Button onClick={spin} disabled={spinning}>
        Spin
      </Button>
    </div>
  );
}

const meta = {
  title: "Stage/SlotStage",
  component: StageDemo,
  args: { seeds: [33, 1, 48, 2], delayMs: 900 },
} satisfies Meta<typeof StageDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Seeds 33 and 48 win. Seeds 1 and 2 lose. */
export const Mixed: Story = {};
/** Every spin wins, to check the celebration effects. */
export const OnlyWins: Story = { args: { seeds: [33, 48, 56, 87, 97] } };
/** A slow result, as on a real chain with 3 s drand rounds. */
export const SlowChain: Story = { args: { delayMs: 5000 } };
