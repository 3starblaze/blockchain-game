import { expect, use } from "chai";
import chaiAsPromised from "chai-as-promised";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { sha256 } from "viem";
import hre from "hardhat";
import { CHAIN_HASH, deployBeacon } from "./helpers";

use(chaiAsPromised);

describe("DrandBeacon", () => {
  it("rejects a zero round period and an empty publication", async () => {
    const { beacon, genesis, relayer, publishRound } = await deployBeacon();
    await expect(hre.viem.deployContract("DrandBeacon", [CHAIN_HASH, genesis, 0n, relayer.account.address]))
      .to.be.rejectedWith("ZeroPeriod");
    await expect(beacon.write.publish([1n, "0x"], { account: relayer.account })).to.be.rejectedWith("BadSignature");
    const round = await publishRound(1n);
    expect(await beacon.read.randomnessOf([1n])).to.equal(round.randomness);
  });

  it("computes the round number from the time", async () => {
    const { beacon, genesis } = await deployBeacon();
    expect(await beacon.read.latestRoundAt([genesis])).to.equal(1n);
    expect(await beacon.read.latestRoundAt([genesis + 2n])).to.equal(1n);
    expect(await beacon.read.latestRoundAt([genesis + 3n])).to.equal(2n);
    expect(await beacon.read.latestRoundAt([genesis - 1n])).to.equal(0n);
  });

  it("stores randomness = sha256(signature)", async () => {
    const { beacon, publishRound } = await deployBeacon();
    const r = await publishRound(3n);
    expect(await beacon.read.randomnessOf([3n])).to.equal(sha256(r.signature));
  });

  it("rejects future rounds", async () => {
    const { beacon, relayer, local } = await deployBeacon();
    const latest = await beacon.read.latestRoundAt([BigInt(await time.latest())]);
    await expect(
      beacon.write.publish([latest + 5n, local.round(Number(latest) + 5).signature], { account: relayer.account }),
    ).to.be.rejectedWith("RoundInFuture");
  });

  it("rejects a second publish of the same round", async () => {
    const { beacon, relayer, local, publishRound } = await deployBeacon();
    await publishRound(2n);
    await expect(beacon.write.publish([2n, local.round(2).signature], { account: relayer.account })).to.be.rejectedWith(
      "AlreadyPublished",
    );
  });

  it("accepts rounds only from a relayer", async () => {
    const { beacon, alice, local } = await deployBeacon();
    await time.increase(10);
    await expect(beacon.write.publish([1n, local.round(1).signature], { account: alice.account })).to.be.rejectedWith(
      "NotRelayer",
    );
  });

  it("lets only the owner change relayers", async () => {
    const { beacon, alice } = await deployBeacon();
    await expect(beacon.write.setRelayer([alice.account.address, true], { account: alice.account })).to.be.rejectedWith(
      "NotOwner",
    );
    await beacon.write.setRelayer([alice.account.address, true]);
    expect(await beacon.read.isRelayer([alice.account.address])).to.equal(true);
  });
});
