import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { BalancePanel } from "./BalancePanel";
import { ETH } from "./fixtures";

const meta = {
  title: "Game/BalancePanel",
  component: BalancePanel,
  args: {
    address: "0x9a1e5a11ce000000000000000000000000000001",
    walletBalance: 9n * ETH,
    casinoBalance: ETH,
    onDeposit: fn(),
    onCashout: fn(),
  },
  decorators: [(Story) => <div className="max-w-sm">{Story()}</div>],
} satisfies Meta<typeof BalancePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { casinoBalance: 0n } };
export const Busy: Story = { args: { busy: true } };
