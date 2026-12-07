import hre from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { type Hex } from "viem";
import { LocalBeacon } from "@zodiac/game-core";

export const PERIOD = 3n;
export const CHAIN_HASH: Hex = "0x52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";

/** Deploys a beacon whose round 1 starts now. The tests use a local beacon in place of drand. */
export async function deployBeacon() {
  const [owner, relayer, alice, bob] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  const genesis = BigInt(await time.latest());
  const beacon = await hre.viem.deployContract("DrandBeacon", [CHAIN_HASH, genesis, PERIOD, relayer.account.address]);
  const local = new LocalBeacon("0xc0ffee");

  /** Moves time forward to the round and publishes it from the local beacon. */
  async function publishRound(round: bigint) {
    const latest = await beacon.read.latestRoundAt([BigInt(await time.latest())]);
    if (latest < round) await time.increase(Number((round - latest) * PERIOD));
    const r = local.round(Number(round));
    await beacon.write.publish([round, r.signature], { account: relayer.account });
    return r;
  }

  return { beacon, owner, relayer, alice, bob, publicClient, genesis, local, publishRound };
}
