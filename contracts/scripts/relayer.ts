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
import { applySpinEvents, drandSource, processPending } from "./relayer-processing";

const POLL_MS = 1000;

async function main() {
  const source = drandSource(process.env.DRAND_SOURCE);
  const deployment = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "deployments", `${hre.network.name}.json`), "utf8"),
  ) as { beacon: Hex; slots: Hex };
  const [, relayer] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  const beacon = await hre.viem.getContractAt("DrandBeacon", deployment.beacon, { client: { wallet: relayer } });
  const slots = await hre.viem.getContractAt("ZodiacSlots", deployment.slots, { client: { wallet: relayer } });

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
        const events = parseEventLogs({ abi: slots.abi, logs });
        applySpinEvents(pending, events.filter((ev) =>
          ev.eventName === "SpinRequested" || ev.eventName === "SpinSettled" || ev.eventName === "SpinRefunded",
        ));
        fromBlock = head + 1n;
      }

      if (pending.size > 0) {
        // A local node's next block can lag the wall clock. Wait for both
        // clocks before fetching the draw and submitting a publication.
        const nextBlock = await publicClient.getBlock({ blockTag: "pending" });
        const latest = roundAt(QUICKNET, Math.min(Number(nextBlock.timestamp), Math.floor(Date.now() / 1000)));
        await processPending(pending, latest, {
          status: async (betId) => (await slots.read.bets([betId]))[3],
          randomness: (round) => beacon.read.randomnessOf([round]),
          signature: async (round) => (await getRound(round)).signature,
          publish: (round, signature) => beacon.write.publish([round, signature]),
          settle: (betId) => slots.write.settle([betId]),
          receipt: (hash) => publicClient.waitForTransactionReceipt({ hash }),
        });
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
