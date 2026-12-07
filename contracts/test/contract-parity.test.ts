import { expect } from "chai";
import hre from "hardhat";
import { keccak256, toHex } from "viem";
import { REEL_STRIPS, SIGN_MULTIPLIERS, STRIP_LENGTH, resolveSpin } from "@zodiac/game-core";

/**
 * The contract and game-core each have a copy of the strips and the paytable.
 * These tests make sure that the copies are equal.
 */
describe("contract parity with game-core", () => {
  async function deploy() {
    const [owner] = await hre.viem.getWalletClients();
    // The beacon is not used by the pure functions.
    return hre.viem.deployContract("ZodiacSlots", [owner.account.address, 1n, 1n]);
  }

  it("has the same reel strips", async () => {
    const slots = await deploy();
    for (let reel = 0; reel < 3; reel++) {
      for (let p = 0; p < STRIP_LENGTH; p++) {
        expect(await slots.read.symbolAt([BigInt(reel), BigInt(p)])).to.equal(REEL_STRIPS[reel][p]);
      }
    }
  });

  it("has the same sign multipliers", async () => {
    const slots = await deploy();
    for (let s = 0; s < 12; s++) {
      expect(await slots.read.signMultiplier([s])).to.equal(BigInt(SIGN_MULTIPLIERS[s]));
    }
  });

  it("gives the same outcome for 300 random values", async () => {
    const slots = await deploy();
    let wins = 0;
    for (let i = 0; i < 300; i++) {
      const randomness = keccak256(toHex(`round-${i}`));
      const betId = BigInt(i + 1);
      const amount = 12345678901234n;
      const [stops, mult, payout] = await slots.read.previewOutcome([randomness, betId, amount]);
      const expected = resolveSpin(randomness, betId, amount);
      expect(stops.map(Number)).to.deep.equal([...expected.stops]);
      expect(mult).to.equal(BigInt(expected.totalMultiplier));
      expect(payout).to.equal(expected.payout);
      if (payout > 0n) wins++;
    }
    // Make sure that the sample has wins, so that the test checks the paytable too.
    expect(wins).to.be.greaterThan(30);
  });
});
