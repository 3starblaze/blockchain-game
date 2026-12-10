import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { BetControls } from "./BetControls";
import { ETH } from "./fixtures";

const meta = {
  title: "Game/BetControls",
  component: BetControls,
  args: {
    bet: ETH / 100n,
    minBet: ETH / 1000n,
    maxBet: ETH / 10n,
    balance: ETH,
    onBetChange: fn(),
    onSpin: fn(),
    onAutoSpin: fn(),
  },
} satisfies Meta<typeof BetControls>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};

export const Spinning: Story = { args: { disabled: true, spinning: true } };

export const LowBalance: Story = { args: { balance: ETH / 1000n } };

export const AutoSpin: Story = { args: { autoSpins: 7, disabled: true, spinning: true } };

/** The slider and the buttons change the bet. */
export const Interactive: Story = {
  render: (args) => {
    const [bet, setBet] = useState(args.bet);
    return <BetControls {...args} bet={bet} onBetChange={setBet} />;
  },
};
