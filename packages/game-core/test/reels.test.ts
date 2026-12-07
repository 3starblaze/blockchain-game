import { describe, expect, it } from "vitest";
import { REEL_STRIPS, STRIP_LENGTH, gridFromStops, symbolAt, SIGN_COUNT } from "../src";

describe("reel strips", () => {
  it("has 3 strips of 32 symbols", () => {
    expect(REEL_STRIPS).toHaveLength(3);
    for (const strip of REEL_STRIPS) expect(strip).toHaveLength(STRIP_LENGTH);
  });

  it("puts each sign on each strip 2 or 3 times", () => {
    for (const strip of REEL_STRIPS) {
      for (let sign = 0; sign < SIGN_COUNT; sign++) {
        const count = strip.filter((s) => s === sign).length;
        expect([2, 3]).toContain(count);
      }
    }
  });

  it("never shows the same sign two times in one reel window", () => {
    for (let reel = 0; reel < 3; reel++) {
      for (let p = 0; p < STRIP_LENGTH; p++) {
        const window = [symbolAt(reel, p - 1), symbolAt(reel, p), symbolAt(reel, p + 1)];
        expect(new Set(window).size).toBe(3);
      }
    }
  });

  it("wraps around the end of the strip", () => {
    const grid = gridFromStops([0, 31, 0]);
    expect(grid[0][0]).toBe(REEL_STRIPS[0][31]);
    expect(grid[2][1]).toBe(REEL_STRIPS[1][0]);
    expect(grid[1][2]).toBe(REEL_STRIPS[2][0]);
  });
});
