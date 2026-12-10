import type { Meta, StoryObj } from "@storybook/react-vite";
import { LedgerFeed } from "./LedgerFeed";
import { LEDGER } from "./fixtures";

const meta = {
  title: "Game/LedgerFeed",
  component: LedgerFeed,
  args: { entries: LEDGER },
  decorators: [(Story) => <div className="max-w-sm">{Story()}</div>],
} satisfies Meta<typeof LedgerFeed>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { entries: [] } };
