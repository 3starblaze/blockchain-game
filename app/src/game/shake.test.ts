import { describe, expect, it } from "vitest";
import { Shake } from "./shake";

describe("Shake", () => {
  it("does not move without trauma", () => {
    expect(new Shake().update(0.016)).toEqual({ x: 0, y: 0, rotation: 0 });
  });

  it("caps trauma at 1 and decays to 0", () => {
    const s = new Shake({ decay: 2, random: () => 1 });
    s.add(0.7);
    s.add(0.7);
    expect(s.trauma).toBe(1);
    s.update(0.25);
    expect(s.trauma).toBeCloseTo(0.5);
    s.update(1);
    expect(s.trauma).toBe(0);
  });

  it("shakes with trauma squared", () => {
    const s = new Shake({ maxOffset: 10, decay: 0, random: () => 1 });
    s.add(0.5);
    expect(s.update(0).x).toBeCloseTo(2.5);
  });
});
