import { expect, use } from "chai";
import chaiAsPromised from "chai-as-promised";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { parseEther, parseEventLogs } from "viem";
import { MAX_TOTAL_MULTIPLIER, maxPayoutFor, resolveSpin } from "@zodiac/game-core";
import hre from "hardhat";
import { deployBeacon, deployCasino, PERIOD } from "./helpers";

use(chaiAsPromised);

const BET = parseEther("0.01");

async function spinOnce(ctx: Awaited<ReturnType<typeof deployCasino>>, amount = BET) {
  const { slots, alice, publicClient } = ctx;
  const hash = await slots.write.depositAndSpin({ account: alice.account, value: amount });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const [ev] = parseEventLogs({ abi: slots.abi, logs: receipt.logs, eventName: "SpinRequested" });
  return ev.args;
}

describe("ZodiacSlots", () => {
  describe("constants", () => {
    it("has the same max multiplier as game-core", async () => {
      const { slots } = await deployCasino();
      expect(await slots.read.MAX_TOTAL_MULTIPLIER()).to.equal(BigInt(MAX_TOTAL_MULTIPLIER));
    });
  });

  describe("money flow", () => {
    it("funds the house from the constructor and from fundHouse", async () => {
      const { slots, bob } = await deployCasino();
      await slots.write.fundHouse({ account: bob.account, value: parseEther("5") });
      expect(await slots.read.houseBalance()).to.equal(parseEther("105"));
    });

    it("credits deposits, also plain ETH transfers", async () => {
      const { slots, alice, publicClient } = await deployCasino();
      await slots.write.deposit({ account: alice.account, value: parseEther("1") });
      const hash = await alice.sendTransaction({ to: slots.address, value: parseEther("0.5") });
      await publicClient.waitForTransactionReceipt({ hash });
      expect(await slots.read.balanceOf([alice.account.address])).to.equal(parseEther("1.5"));
    });

    it("locks bankroll for the highest win when a spin starts", async () => {
      const ctx = await deployCasino();
      const ev = await spinOnce(ctx);
      const locked = maxPayoutFor(BET) - BET;
      expect(ev.locked).to.equal(locked);
      expect(await ctx.slots.read.lockedLiability()).to.equal(locked);
      expect(await ctx.slots.read.houseBalance()).to.equal(parseEther("100") - locked);
      expect(await ctx.slots.read.balanceOf([ctx.alice.account.address])).to.equal(0n);
    });

    it("uses a round that is not published yet", async () => {
      const ctx = await deployCasino();
      const now = BigInt(await time.latest());
      const ev = await spinOnce(ctx);
      const latest = await ctx.beacon.read.latestRoundAt([now + 1n]);
      expect(ev.round > latest, `round ${ev.round} must be after ${latest}`).to.equal(true);
    });

    it("settles with the same result as game-core and keeps the books balanced", async () => {
      const ctx = await deployCasino();
      const { slots, alice, publicClient } = ctx;
      const ev = await spinOnce(ctx);
      await expect(slots.write.settle([ev.betId])).to.be.rejectedWith("RoundNotPublished");
      const r = await ctx.publishRound(ev.round);

      const hash = await slots.write.settle([ev.betId], { account: ctx.bob.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const [settled] = parseEventLogs({ abi: slots.abi, logs: receipt.logs, eventName: "SpinSettled" });

      const expected = resolveSpin(r.randomness, ev.betId, BET);
      expect(settled.args.payout).to.equal(expected.payout);
      expect(settled.args.stops.map(Number)).to.deep.equal([...expected.stops]);
      expect(settled.args.totalMultiplier).to.equal(BigInt(expected.totalMultiplier));

      expect(await slots.read.balanceOf([alice.account.address])).to.equal(expected.payout);
      expect(await slots.read.lockedLiability()).to.equal(0n);
      const contractBalance = await publicClient.getBalance({ address: slots.address });
      const house = await slots.read.houseBalance();
      expect(house + expected.payout).to.equal(contractBalance);
    });

    it("cannot settle a bet two times", async () => {
      const ctx = await deployCasino();
      const ev = await spinOnce(ctx);
      await ctx.publishRound(ev.round);
      await ctx.slots.write.settle([ev.betId]);
      await expect(ctx.slots.write.settle([ev.betId])).to.be.rejectedWith("BetNotPending");
    });

    it("cashes out the player balance to the wallet", async () => {
      const { slots, alice, publicClient } = await deployCasino();
      await slots.write.deposit({ account: alice.account, value: parseEther("1") });
      const before = await publicClient.getBalance({ address: alice.account.address });
      const hash = await slots.write.cashout({ account: alice.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const gas = receipt.gasUsed * receipt.effectiveGasPrice;
      const after = await publicClient.getBalance({ address: alice.account.address });
      expect(after - before + gas).to.equal(parseEther("1"));
      await expect(slots.write.cashout({ account: alice.account })).to.be.rejectedWith("NothingToCashOut");
    });

    it("refunds a bet if the round never comes", async () => {
      const ctx = await deployCasino();
      const ev = await spinOnce(ctx);
      await expect(ctx.slots.write.refund([ev.betId])).to.be.rejectedWith("TooEarlyForRefund");
      await time.increase(Number((100n + 3n) * PERIOD));
      await ctx.slots.write.refund([ev.betId]);
      expect(await ctx.slots.read.balanceOf([ctx.alice.account.address])).to.equal(BET);
      expect(await ctx.slots.read.houseBalance()).to.equal(parseEther("100"));
      expect(await ctx.slots.read.lockedLiability()).to.equal(0n);
      expect(await ctx.publicClient.getBalance({ address: ctx.slots.address })).to.equal(parseEther("100") + BET);
      await expect(ctx.slots.write.refund([ev.betId])).to.be.rejectedWith("BetNotPending");
      await expect(ctx.slots.write.settle([ev.betId])).to.be.rejectedWith("BetNotPending");
    });

    it("settles rather than refunds a round published after timeout", async () => {
      const ctx = await deployCasino();
      const ev = await spinOnce(ctx);
      await time.increase(Number((100n + 3n) * PERIOD));
      const r = await ctx.publishRound(ev.round);
      const before = await ctx.slots.read.houseBalance();
      await expect(ctx.slots.write.refund([ev.betId])).to.be.rejectedWith("RoundAlreadyPublished");
      expect(await ctx.slots.read.houseBalance()).to.equal(before);
      expect(await ctx.slots.read.lockedLiability()).to.equal(ev.locked);
      expect(await ctx.slots.read.balanceOf([ctx.alice.account.address])).to.equal(0n);
      await ctx.slots.write.settle([ev.betId], { account: ctx.bob.account });
      const payout = resolveSpin(r.randomness, ev.betId, BET).payout;
      expect(await ctx.slots.read.balanceOf([ctx.alice.account.address])).to.equal(payout);
      expect(await ctx.slots.read.lockedLiability()).to.equal(0n);
      expect(await ctx.slots.read.houseBalance()).to.equal(before + ev.locked + BET - payout);
      expect(await ctx.publicClient.getBalance({ address: ctx.slots.address })).to.equal(parseEther("100") + BET);
      await expect(ctx.slots.write.refund([ev.betId])).to.be.rejectedWith("BetNotPending");
      await expect(ctx.slots.write.settle([ev.betId])).to.be.rejectedWith("BetNotPending");
    });
  });

  describe("limits and access", () => {
    it("validates constructor and updated limits against packed bet storage", async () => {
      const { beacon } = await deployBeacon();
      const max = (1n << 96n) - 1n;
      for (const [min, upper] of [[0n, 1n], [2n, 1n], [1n, max + 1n]]) {
        await expect(hre.viem.deployContract("ZodiacSlots", [beacon.address, min, upper])).to.be.rejectedWith("BetOutOfRange");
      }
      const slots = await hre.viem.deployContract("ZodiacSlots", [beacon.address, 1n, max]);
      for (const [min, upper] of [[0n, 1n], [2n, 1n], [1n, max + 1n]]) {
        await expect(slots.write.setLimits([min, upper])).to.be.rejectedWith("BetOutOfRange");
      }
      expect(await slots.read.minBet()).to.equal(1n);
      expect(await slots.read.maxBet()).to.equal(max);
      expect(maxPayoutFor(max) - max < (1n << 128n)).to.equal(true);
    });

    it("rejects bets outside the limits", async () => {
      const ctx = await deployCasino();
      await expect(spinOnce(ctx, parseEther("0.0001"))).to.be.rejectedWith("BetOutOfRange");
      await expect(spinOnce(ctx, parseEther("1"))).to.be.rejectedWith("BetOutOfRange");
    });

    it("rejects a bet that the bankroll cannot cover", async () => {
      const ctx = await deployCasino({ bankroll: parseEther("0.1") });
      await expect(spinOnce(ctx)).to.be.rejectedWith("InsufficientHouseBalance");
    });

    it("lets only the owner withdraw free bankroll", async () => {
      const ctx = await deployCasino();
      await expect(ctx.slots.write.withdrawHouse([1n], { account: ctx.alice.account })).to.be.rejectedWith("NotOwner");
      await spinOnce(ctx);
      const free = await ctx.slots.read.houseBalance();
      await expect(ctx.slots.write.withdrawHouse([free + 1n])).to.be.rejectedWith("InsufficientHouseBalance");
      await ctx.slots.write.withdrawHouse([free]);
      expect(await ctx.slots.read.houseBalance()).to.equal(0n);
    });
  });
});
