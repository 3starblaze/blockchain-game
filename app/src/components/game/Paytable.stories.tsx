import type { Meta, StoryObj } from "@storybook/react-vite";
import { PaytableContent, PaytableDialog } from "./PaytableDialog";
import { WinLines } from "./WinLines";
import { ZodiacGlyph } from "./ZodiacGlyph";
import { WIN_RECORD } from "./fixtures";

const meta = {
  title: "Game/Paytable",
  component: PaytableContent,
} satisfies Meta<typeof PaytableContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Content: Story = {};
export const Dialog: Story = { render: () => <PaytableDialog /> };
export const WinningLines: Story = { render: () => <WinLines wins={WIN_RECORD.wins} /> };
export const AllGlyphs: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      {Array.from({ length: 12 }, (_, i) => (
        <ZodiacGlyph key={i} sign={i} size="lg" showName />
      ))}
    </div>
  ),
};
