#!/usr/bin/env node
"use strict";
// Run from the blockchain-game root. Dry-run unless --send is explicitly supplied.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const root = process.cwd();
const { createPublicClient, createWalletClient, http, isAddress, parseEventLogs } = require(
  root + "/node_modules/viem",
);
const { privateKeyToAccount } = require(root + "/node_modules/viem/accounts");
const { sepolia, hardhat } = require(root + "/node_modules/viem/chains");
require(root + "/node_modules/ts-node").register({
  transpileOnly: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "Node", target: "ES2020" },
  skipProject: true,
});
const { fetchDrandRound, QUICKNET, roundAt } = require(root + "/packages/game-core/src/beacon.ts");
const slotsAbi = require(root + "/contracts/artifacts/contracts/ZodiacSlots.sol/ZodiacSlots.json").abi;
const beaconAbi = require(root + "/contracts/artifacts/contracts/DrandBeacon.sol/DrandBeacon.json").abi;
const ZERO = "0x" + "00".repeat(32);
const local = process.argv.includes("--rehearse");
const chain = local ? hardhat : sepolia;
const url = local ? "http://127.0.0.1:8556" : "https://ethereum-sepolia-rpc.publicnode.com";
const CHUNK = 5000n;

async function main() {
  const args = process.argv.slice(2).filter((x) => x !== "--rehearse");
  if (args.some((x) => x !== "--send") || args.length > 1) throw Error("Usage: node relay.cjs [--send]");
  const send = args[0] === "--send";
  const file = path.join(__dirname, local ? "rehearsal.json" : "run.json");
  const d = JSON.parse(
    fs.readFileSync(!local && !send && !fs.existsSync(file) ? path.join(__dirname, "deploy.json") : file, "utf8"),
  );
  if (
    !isAddress(d.slots || "") ||
    !isAddress(d.beacon || "") ||
    typeof d.fromBlock !== "string" ||
    !/^\d+$/.test(d.fromBlock)
  )
    throw Error("deploy.json requires valid slots, beacon and decimal string fromBlock");
  const account = send
    ? privateKeyToAccount(
        fs.readFileSync(path.join(os.homedir(), ".config/zodiac-sepolia/relayer.key"), "utf8").trim(),
      )
    : { address: d.relayer };
  const client = createPublicClient({ chain, transport: http(url), cacheTime: 0 });
  const wallet = send ? createWalletClient({ account, chain, transport: http(url) }) : null;
  async function checkChain() {
    if ((await client.getChainId()) !== chain.id || d.chainId !== chain.id) throw Error("Wrong chain");
  }
  await checkChain();
  if (local) await client.request({ method: "evm_mine" });
  const GAS_PRICE = local ? 1000000000n : 2n * (await client.getGasPrice());
  if (!local && GAS_PRICE > 60000000n) throw Error("Gas cap exceeded");
  const read = (address, abi, functionName, args = []) =>
    client.readContract({ address, abi, functionName, args });
  const [linked, hash, genesis, period] = await Promise.all([
    read(d.slots, slotsAbi, "beacon"),
    read(d.beacon, beaconAbi, "chainHash"),
    read(d.beacon, beaconAbi, "genesisTime"),
    read(d.beacon, beaconAbi, "period"),
  ]);
  if (
    linked.toLowerCase() !== d.beacon.toLowerCase() ||
    hash.toLowerCase() !== QUICKNET.chainHash ||
    BigInt(genesis) !== BigInt(QUICKNET.genesisTime) ||
    BigInt(period) !== BigInt(QUICKNET.period)
  )
    throw Error("Slots/beacon linkage or quicknet configuration mismatch");
  const block = await client.getBlock({ blockTag: "latest" });
  const head = block.number;
  const latest = BigInt(roundAt(QUICKNET, Number(block.timestamp)));
  const pending = new Map();
  for (let from = BigInt(d.fromBlock); from <= head; from += CHUNK) {
    const to = from + CHUNK - 1n < head ? from + CHUNK - 1n : head;
    const logs = await client.getLogs({ address: d.slots, fromBlock: from, toBlock: to });
    const events = parseEventLogs({ abi: slotsAbi, logs }).filter((e) =>
      ["SpinRequested", "SpinSettled", "SpinRefunded"].includes(e.eventName),
    );
    events.sort((a, b) =>
      a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1,
    );
    for (const e of events) {
      if (e.eventName === "SpinRequested") pending.set(e.args.betId, e.args.round);
      else pending.delete(e.args.betId);
    }
  }
  console.log(
    `${send ? "SEND" : "DRY RUN"} relayer ${account.address}; block ${head}, timestamp ${block.timestamp}; ${pending.size} pending`,
  );
  async function submit(address, abi, functionName, args) {
    await checkChain();
    const currentBlock = await client.getBlock({ blockTag: "latest" });
    if (currentBlock.baseFeePerGas > GAS_PRICE) throw Error("Base fee exceeds cap; no transaction sent");
    const { request } = await client.simulateContract({
      address,
      abi,
      functionName,
      args,
      account,
      gasPrice: GAS_PRICE,
    });
    const tx = await wallet.writeContract(request);
    console.log(`${functionName} transaction ${tx}`);
    const receipt = await client.waitForTransactionReceipt({ hash: tx, timeout: 180_000 });
    if (receipt.status !== "success") throw Error(`${functionName} transaction reverted: ${tx}`);
    console.log(`${functionName} confirmed in block ${receipt.blockNumber}`);
    return receipt;
  }
  for (const [id, round] of pending) {
    if (round > latest) continue;
    const bet = await read(d.slots, slotsAbi, "bets", [id]);
    if (Number(bet[3]) !== 1 || BigInt(bet[2]) !== round) continue;
    console.log(`Selected bet ${id}, round ${round}`);
    let randomness = await read(d.beacon, beaconAbi, "randomnessOf", [round]);
    if (randomness === ZERO) {
      if (!(await read(d.beacon, beaconAbi, "isRelayer", [account.address])))
        throw Error("Key is not an authorized beacon relayer");
      if (round > BigInt(Number.MAX_SAFE_INTEGER)) throw Error("Round exceeds safe integer range");
      const result = await fetchDrandRound(Number(round)); // verifies BLS with pinned quicknet key
      console.log(`Verified quicknet round ${round}, randomness ${result.randomness}`);
      if (!send) {
        console.log("Would publish then settle; no transaction sent");
        return;
      }
      const receipt = await submit(d.beacon, beaconAbi, "publish", [round, result.signature]);
      randomness = parseEventLogs({ abi: beaconAbi, logs: receipt.logs, eventName: "RoundPublished" }).find(
        (e) => e.args.round === round && e.address.toLowerCase() === d.beacon.toLowerCase(),
      )?.args.randomness;
      if (randomness?.toLowerCase() !== result.randomness.toLowerCase())
        throw Error("Published randomness mismatch");
    }
    if (!send) {
      console.log("Would settle; no transaction sent");
      return;
    }
    await submit(d.slots, slotsAbi, "settle", [id]);
    return; // at most one bet per invocation
  }
  console.log("No eligible pending bet");
}
main().catch((e) => {
  console.error("Relayer error:", e.shortMessage || e.message);
  process.exitCode = 1;
});
