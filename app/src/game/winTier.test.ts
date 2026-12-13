import { describe, expect, it } from "vitest";
import { winTier } from "./winTier";

describe("winTier", () => {
  it("maps multipliers to tiers", () => {
    expect(winTier(0)).toBe("none");
    expect(winTier(50)).toBe("none");
    expect(winTier(100)).toBe("none");
    expect(winTier(101)).toBe("small");
    expect(winTier(1750)).toBe("big");
    expect(winTier(4800)).toBe("mega");
  });
});
