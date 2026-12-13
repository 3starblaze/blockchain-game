import { afterEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "viem";
import { fetchDrandRound, LocalBeacon, QUICKNET, roundAt, timeOfRound } from "../src";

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

describe("fetchDrandRound", () => {
  // api.drand.sh quicknet, round 20986100.
  const vector = {
    round: 20986100,
    signature: "953d084520ddd6ce2c900759686055d9745e0209fcee397bbedd15b972836e4934893f5e47eaa384e006f0306032a732",
    randomness: "e86f0514486e7840970c95ab18d27f4f4ae6394e5a47a76d0da5d082c99ed1a4",
  };
  function respond(body: unknown) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => body }));
  }
  afterEach(() => vi.unstubAllGlobals());

  it("verifies the genuine quicknet vector", async () => {
    respond(vector);
    await expect(fetchDrandRound(vector.round, "https://example.test")).resolves.toEqual({
      round: vector.round, signature: `0x${vector.signature}`, randomness: `0x${vector.randomness}`,
    });
    expect(fetch).toHaveBeenCalledWith(`https://example.test/public/${vector.round}`, expect.anything());
  });

  it("rejects a returned round different from the requested round", async () => {
    respond(vector);
    await expect(fetchDrandRound(vector.round + 1)).rejects.toThrow();
  });

  it("rejects a signature for a different round", async () => {
    respond({ ...vector, round: vector.round + 1 });
    await expect(fetchDrandRound(vector.round + 1)).rejects.toThrow();
  });

  it("rejects a bogus signature even when its randomness hashes correctly", async () => {
    const signature = "01".repeat(48);
    respond({ ...vector, signature, randomness: sha256(`0x${signature}`).slice(2) });
    await expect(fetchDrandRound(vector.round)).rejects.toThrow();
  });

  it("rejects mismatched randomness", async () => {
    respond({ ...vector, randomness: "00".repeat(32) });
    await expect(fetchDrandRound(vector.round)).rejects.toThrow();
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
