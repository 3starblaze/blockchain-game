import type { Preview } from "@storybook/react-vite";
import { TooltipProvider } from "../src/components/ui/tooltip";
import "../src/index.css";

const preview: Preview = {
  parameters: {
    layout: "padded",
    backgrounds: { disable: true },
    controls: { matchers: { color: /(background|color)$/i } },
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="dark min-h-[200px] bg-background p-4 text-foreground">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
};

export default preview;
