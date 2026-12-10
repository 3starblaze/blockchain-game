import type { Meta, StoryObj } from "@storybook/react-vite";
import { RoundStatus } from "./RoundStatus";

const placed = { betId: 7n, round: 103_599_125, amount: 10n ** 16n };

const meta = {
  title: "Game/RoundStatus",
  component: RoundStatus,
  args: { phase: "idle", placed: null, settlement: null, latestRound: 103_599_123 },
} satisfies Meta<typeof RoundStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};
export const Placing: Story = { args: { phase: "placing" } };
export const WaitingForRound: Story = {
  args: {
    phase: "waiting",
    placed,
    settlement: { phase: "waiting-round", round: placed.round, latestRound: placed.round - 1, secondsLeft: 2.4 },
  },
};
export const Publishing: Story = { args: { phase: "waiting", placed, settlement: { phase: "publishing" } } };
export const Revealing: Story = { args: { phase: "revealing", placed, settlement: { phase: "settling" } } };
