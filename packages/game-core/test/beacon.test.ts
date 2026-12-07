import { describe, expect, it } from "vitest";
import { sha256 } from "viem";
import { LocalBeacon, QUICKNET, roundAt, timeOfRound } from "../src";

describe("drand round math", () => {
  it("starts at round 1 at genesis", () => {
    expect(roundAt(QUICKNET, QUICKNET.genesisTime)).toBe(1);
    expect(roundAt(QUICKNET, QUICKNET.genesisTime + 2)).toBe(1);
    expect(roundAt(QUICKNET, QUICKNET.genesisTime + 3)).toBe(2);
    expect(roundAt(QUICKNET, 0)).toBe(0);
  });

  it("is the inverse of timeOfRound", () => {
    for (const r of [1, 2, 1000, 12345678]) expect(roundAt(QUICKNET, timeOfRound(QUICKNET, r))).toBe(r);
  });
});

describe("LocalBeacon", () => {
  const beacon = new LocalBeacon("0x1234");

  it("gives randomness = sha256(signature)", () => {
    const r = beacon.round(42);
    expect(r.randomness).toBe(sha256(r.signature));
  });

  it("is deterministic and different per round", () => {
    expect(beacon.round(5)).toEqual(beacon.round(5));
    expect(beacon.round(5).randomness).not.toBe(beacon.round(6).randomness);
  });

  it("hides future rounds", () => {
    const t = timeOfRound(QUICKNET, 100);
    expect(beacon.roundIfPublished(100, t)).not.toBeNull();
    expect(beacon.roundIfPublished(101, t)).toBeNull();
  });
});
