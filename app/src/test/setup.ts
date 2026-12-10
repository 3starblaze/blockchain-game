import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { setProjectAnnotations } from "@storybook/react-vite";
import preview from "../../.storybook/preview";

// Radix UI needs ResizeObserver. jsdom does not have it.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

// Use the decorators of Storybook in tests too.
setProjectAnnotations(preview);

// Remove rendered components after each test.
afterEach(cleanup);
