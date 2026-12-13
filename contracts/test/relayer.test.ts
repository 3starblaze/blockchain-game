import { expect } from "chai";
import type { Hex } from "viem";
import { applySpinEvents, drandSource, processPending } from "../scripts/relayer-processing";

const zero = `0x${"0".repeat(64)}` as Hex;
const hash = "0x01" as Hex;

describe("relayer processing", () => {
  it("replays requests and removes settled and refunded bets in log order", () => {
    const pending = new Map<bigint, bigint>();
    applySpinEvents(pending, [
      { eventName: "SpinRequested", args: { betId: 1n, round: 10n } },
      { eventName: "SpinSettled", args: { betId: 1n } },
      { eventName: "SpinRequested", args: { betId: 2n, round: 11n } },
      { eventName: "SpinRefunded", args: { betId: 2n } },
      { eventName: "SpinRequested", args: { betId: 3n, round: 12n } },
    ]);
    expect([...pending]).to.deep.equal([[3n, 12n]]);
  });

  it("skips closed bets, keeps failures for retry, and processes later bets", async () => {
    const pending = new Map([[1n, 1n], [2n, 2n], [3n, 3n], [4n, 4n], [5n, 5n]]);
    const published: bigint[] = [];
    const settled: bigint[] = [];
    let reverted = false;
    await processPending(pending, 10, {
      status: async (id) => id === 1n ? 2 : 1,
      randomness: async () => zero,
      signature: async (round) => {
        if (round === 2) throw new Error("unavailable");
        return hash;
      },
      publish: async (round) => { published.push(round); reverted = round === 4n; return hash; },
      settle: async (id) => { settled.push(id); reverted = id === 3n; return hash; },
      receipt: async () => ({ status: reverted ? "reverted" : "success" }),
    });
    expect(published).to.deep.equal([3n, 4n, 5n]);
    expect(settled).to.deep.equal([3n, 5n]);
    expect([...pending.keys()]).to.deep.equal([2n, 3n, 4n]);
  });

  it("validates the drand source", () => {
    expect(drandSource(undefined)).to.equal("local");
    expect(drandSource("http")).to.equal("http");
    expect(() => drandSource("typo")).to.throw("Invalid DRAND_SOURCE");
  });
});
