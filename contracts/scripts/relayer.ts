/**
 * The relayer publishes drand rounds to DrandBeacon and settles open bets.
 *
 * Settings, from environment variables:
 * - DRAND_SOURCE: "http" reads rounds from api.drand.sh. "local" uses a local
 *   beacon that acts like drand. The default is "local".
 * - LOCAL_BEACON_SECRET: the secret of the local beacon. Only for "local".
 *
 * The relayer uses Hardhat account 1. The deploy script makes this account the relayer.
 * Anybody can call settle, so the relayer is only a helper. A player can settle a bet too.
 */
import fs from "node:fs";
import path from "node:path";
import hre from "hardhat";
import { parseEventLogs, type Hex } from "viem";
import { LocalBeacon, fetchDrandRound, roundAt, QUICKNET, type BeaconRound } from "@zodiac/game-core";

const POLL_MS = 1000;

async function main() {
  const deployment = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "deployments", `${hre.network.name}.json`), "utf8"),
  ) as { beacon: Hex; slots: Hex };
  const [, relayer] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  const beacon = await hre.viem.getContractAt("DrandBeacon", deployment.beacon, { client: { wallet: relayer } });
  const slots = await hre.viem.getContractAt("ZodiacSlots", deployment.slots, { client: { wallet: relayer } });

  const source = process.env.DRAND_SOURCE ?? "local";
  const local = new LocalBeacon((process.env.LOCAL_BEACON_SECRET ?? "0x5ec7e7") as Hex);
  const getRound = (round: number): Promise<BeaconRound> =>
    source === "http" ? fetchDrandRound(round) : Promise.resolve(local.round(round));

  console.log(`Relayer ${relayer.account.address}, drand source: ${source}`);

  const pending = new Map<bigint, bigint>(); // betId -> round
  let fromBlock = 0n;

  for (;;) {
    try {
      const head = await publicClient.getBlockNumber();
      if (head >= fromBlock) {
        const logs = await publicClient.getLogs({ address: slots.address, fromBlock, toBlock: head });
        for (const ev of parseEventLogs({ abi: slots.abi, logs, eventName: "SpinRequested" })) {
          pending.set(ev.args.betId, ev.args.round);
          console.log(`bet ${ev.args.betId}: waiting for round ${ev.args.round}`);
        }
        fromBlock = head + 1n;
      }

      const latest = roundAt(QUICKNET, Math.floor(Date.now() / 1000));
      for (const [betId, round] of pending) {
        if (Number(round) > latest) continue;
        const stored = await beacon.read.randomnessOf([round]);
        if (stored === `0x${"0".repeat(64)}`) {
          const r = await getRound(Number(round));
          const hash = await beacon.write.publish([round, r.signature]);
          await publicClient.waitForTransactionReceipt({ hash });
          console.log(`round ${round}: published`);
        }
        const [, , , status] = await slots.read.bets([betId]);
        if (status === 1) {
          const hash = await slots.write.settle([betId]);
          await publicClient.waitForTransactionReceipt({ hash });
          console.log(`bet ${betId}: settled`);
        }
        pending.delete(betId);
      }
    } catch (err) {
      console.error("relayer error:", (err as Error).message);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
