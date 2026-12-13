/**
 * Deploys DrandBeacon and ZodiacSlots, funds the bankroll, and writes the addresses.
 *
 * Run a local node first: `npm run node -w @zodiac/contracts`.
 * Then run: `npm run deploy:local -w @zodiac/contracts`.
 *
 * Account 0 is the casino owner. Account 1 is the relayer.
 */
import fs from "node:fs";
import path from "node:path";
import hre from "hardhat";
import { parseEther } from "viem";
import { QUICKNET } from "@zodiac/game-core";

async function main() {
  const [owner, relayer] = await hre.viem.getWalletClients();
  const bankroll = parseEther(process.env.BANKROLL_ETH ?? "100");

  const beacon = await hre.viem.deployContract("DrandBeacon", [
    QUICKNET.chainHash,
    BigInt(QUICKNET.genesisTime),
    BigInt(QUICKNET.period),
    relayer.account.address,
  ]);
  // The app can start its event queries here, before the first possible bet.
  const client = await hre.viem.getPublicClient();
  const fromBlock = await client.getBlockNumber();
  const slots = await hre.viem.deployContract(
    "ZodiacSlots",
    [beacon.address, parseEther("0.001"), parseEther("0.1")],
    { value: bankroll },
  );

  const chainId = await client.getChainId();
  const deployment = {
    chainId,
    owner: owner.account.address,
    relayer: relayer.account.address,
    beacon: beacon.address,
    slots: slots.address,
  };

  const dir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${hre.network.name}.json`), JSON.stringify(deployment, null, 2) + "\n");

  // The app reads the addresses from Vite environment variables.
  const appEnv = path.join(__dirname, "..", "..", "app", ".env.local");
  fs.writeFileSync(
    appEnv,
    [
      `VITE_CHAIN_ID=${chainId}`,
      `VITE_RPC_URL=http://127.0.0.1:8545`,
      `VITE_SLOTS_ADDRESS=${slots.address}`,
      `VITE_SLOTS_FROM_BLOCK=${fromBlock}`,
      `VITE_BEACON_ADDRESS=${beacon.address}`,
      "",
    ].join("\n"),
  );

  console.log("DrandBeacon:", beacon.address);
  console.log("ZodiacSlots:", slots.address, `(bankroll ${process.env.BANKROLL_ETH ?? "100"} ETH)`);
  console.log("Wrote", appEnv);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
