import type { Meta, StoryObj } from "@storybook/react-vite";
import { SpinHistory } from "./SpinHistory";
import { makeRecord } from "./fixtures";

const meta = {
  title: "Game/SpinHistory",
  component: SpinHistory,
  args: { records: [33, 1, 2, 48, 5].map((n) => makeRecord(n)) },
  decorators: [(Story) => <div className="max-w-sm">{Story()}</div>],
} satisfies Meta<typeof SpinHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { records: [] } };
