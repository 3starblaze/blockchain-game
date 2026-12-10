import type { Meta, StoryObj } from "@storybook/react-vite";
import { VerifyDialog } from "./VerifyDialog";
import { LOSS_RECORD, WIN_RECORD } from "./fixtures";

const meta = {
  title: "Game/VerifyDialog",
  component: VerifyDialog,
  args: { record: WIN_RECORD },
} satisfies Meta<typeof VerifyDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Win: Story = {};
export const Loss: Story = { args: { record: LOSS_RECORD } };
/** A record that does not match the drand value. The check must fail. */
export const Tampered: Story = { args: { record: { ...WIN_RECORD, payout: WIN_RECORD.payout * 2n } } };
