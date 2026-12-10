import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { CasinoPanel } from "./CasinoPanel";
import { ETH, makeRecord } from "./fixtures";

const meta = {
  title: "Game/CasinoPanel",
  component: CasinoPanel,
  args: {
    owner: "0xca5100000000000000000000000000000000c0de",
    isOwner: true,
    houseBalance: 99n * ETH,
    lockedLiability: (ETH * 645n) / 1000n,
    maxBet: ETH / 10n,
    records: Array.from({ length: 20 }, (_, i) => makeRecord(i)),
    onFund: fn(),
    onWithdraw: fn(),
  },
  decorators: [(Story) => <div className="max-w-md">{Story()}</div>],
} satisfies Meta<typeof CasinoPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Owner: Story = {};
export const NotOwner: Story = { args: { isOwner: false } };
