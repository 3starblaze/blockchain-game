import { describe, expect, it } from "vitest";
import { keccak256, toHex } from "viem";
import { resolveSpin, spinSeed, stopsFromSeed, STRIP_LENGTH } from "../src";

const R = "0x" + "ab".repeat(32);

describe("outcome", () => {
  it("is deterministic", () => {
    expect(resolveSpin(R as `0x${string}`, 7n, 10n ** 16n)).toEqual(resolveSpin(R as `0x${string}`, 7n, 10n ** 16n));
  });

  it("gives a different seed for a different bet id", () => {
    expect(spinSeed(R as `0x${string}`, 1n)).not.toBe(spinSeed(R as `0x${string}`, 2n));
  });

  it("gives stops in range and spread over the strip", () => {
    const counts = new Array(STRIP_LENGTH).fill(0);
    for (let i = 0; i < 3200; i++) {
      const stops = stopsFromSeed(keccak256(toHex(i)));
      for (const s of stops) {
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThan(STRIP_LENGTH);
      }
      counts[stops[0]]++;
    }
    // expected 100 per bucket
    for (const c of counts) {
      expect(c).toBeGreaterThan(50);
      expect(c).toBeLessThan(160);
    }
  });

  it("pays bet * multiplier / 100", () => {
    for (let i = 0; i < 200; i++) {
      const o = resolveSpin(keccak256(toHex(i)), 1n, 1000n);
      expect(o.payout).toBe(BigInt(o.totalMultiplier) * 10n);
    }
  });
});
