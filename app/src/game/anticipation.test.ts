import { describe, expect, it } from "vitest";
import { REEL_STRIPS, gridFromStops, PAYLINES, type Stops } from "@zodiac/game-core";
import { shouldAnticipate } from "./anticipation";

describe("shouldAnticipate", () => {
  it("is true when the first two reels match on the middle line", () => {
    const sign = REEL_STRIPS[0][5];
    const stop1 = REEL_STRIPS[1].indexOf(sign);
    expect(shouldAnticipate([5, stop1, 0])).toBe(true);
  });

  it("agrees with a direct check over many stops", () => {
    for (let a = 0; a < 32; a += 3) {
      for (let b = 0; b < 32; b += 5) {
        const stops: Stops = [a, b, 0];
        const g = gridFromStops(stops);
        const expected = PAYLINES.some(([r0, r1]) => g[r0][0] === g[r1][1]);
        expect(shouldAnticipate(stops)).toBe(expected);
      }
    }
  });
});
