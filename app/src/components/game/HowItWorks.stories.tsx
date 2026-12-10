import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { HowItWorks } from "./HowItWorks";
import { ModeSwitcher } from "./ModeSwitcher";

const meta = {
  title: "Game/HowItWorks",
  component: HowItWorks,
} satisfies Meta<typeof HowItWorks>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const ModeSwitch: Story = {
  render: () => (
    <ModeSwitcher
      mode="ethereum"
      ethereumAvailable
      connected={false}
      onModeChange={fn()}
      onConnect={fn()}
      onFastRoundsChange={fn()}
    />
  ),
};
