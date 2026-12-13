// Run from the repository root.
const fs = require("node:fs");
const path = require("node:path");
const load = require("node:module").createRequire(path.resolve("package.json"));
const { createPublicClient, createWalletClient, http, parseEther, formatEther, encodeDeployData } = load("viem");
const { privateKeyToAccount } = load("viem/accounts");
const { sepolia, hardhat } = load("viem/chains");
load("ts-node").register({
  transpileOnly: true,
  skipProject: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "Node", target: "ES2020" },
});
const { QUICKNET } = load("./packages/game-core/src/beacon.ts");
const local = process.argv.includes("--rehearse");
const chain = local ? hardhat : sepolia;
const url = local ? "http://127.0.0.1:8556" : "https://ethereum-sepolia-rpc.publicnode.com";
const transport = http(url, { retryCount: 1 });
const client = createPublicClient({ chain, transport, cacheTime: 0 });
const account = (role) =>
  privateKeyToAccount(fs.readFileSync(`${process.env.HOME}/.config/zodiac-sepolia/${role}.key`, "utf8").trim());
const owner = account("owner"),
  relayer = account("relayer"),
  player = account("player");
const wallet = createWalletClient({ chain, transport, account: owner });
const file = path.join(__dirname, local ? "rehearsal.json" : "run.json");
const state = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file))
  : { chainId: chain.id, owner: owner.address, relayer: relayer.address, player: player.address };
const save = () => fs.writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
const artifact = (name) => load(`./contracts/artifacts/contracts/${name}.sol/${name}.json`);
async function submit(label, request) {
  if (!state[label]) {
    state[label] = await wallet.sendTransaction(request);
    save();
  }
  const receipt = await client.waitForTransactionReceipt({ hash: state[label], timeout: 120000 });
  if (receipt.status !== "success") throw Error("Reverted: " + label);
  console.log(label, state[label]);
  return receipt;
}
async function deploy(name, field, args, value) {
  const { abi, bytecode } = artifact(name);
  const receipt = await submit(field + "Tx", { data: encodeDeployData({ abi, bytecode, args }), value });
  state[field] = receipt.contractAddress;
  if (field === "slots") state.fromBlock = String(receipt.blockNumber);
  save();
}
async function main() {
  if (
    (await client.getChainId()) !== chain.id ||
    state.chainId !== chain.id ||
    state.owner !== owner.address ||
    state.player !== player.address ||
    state.relayer !== relayer.address
  )
    throw Error("Wrong network or account");
  if (local) await client.request({ method: "hardhat_setBalance", params: [owner.address, "0x16345785d8a0000"] });
  const balance = await client.getBalance({ address: owner.address });
  const gas = await client.getGasPrice();
  console.log(chain.name, owner.address, formatEther(balance), "ETH", gas, "wei/gas");
  if (!local && !process.argv.includes("--deploy")) return;
  if (!local && (gas > 30000000n || (!state.beaconTx && balance < parseEther("0.002"))))
    throw Error("Insufficient funds or high gas");
  await deploy(
    "DrandBeacon",
    "beacon",
    [QUICKNET.chainHash, BigInt(QUICKNET.genesisTime), 3n, relayer.address],
    0n,
  );
  await deploy(
    "ZodiacSlots",
    "slots",
    [state.beacon, parseEther("0.000001"), parseEther("0.00001")],
    parseEther("0.0007"),
  );
  for (const role of ["relayer", "player"])
    await submit(role + "Funding", { to: state[role], value: parseEther("0.0003") });
  const app = artifact("ZodiacSlots");
  if (!state.spinTx) {
    state.spinTx = await createWalletClient({ chain, transport, account: player }).writeContract({
      address: state.slots,
      abi: app.abi,
      functionName: "depositAndSpin",
      value: parseEther("0.000001"),
    });
    save();
  }
  const receipt = await client.waitForTransactionReceipt({ hash: state.spinTx, timeout: 120000 });
  if (receipt.status !== "success") throw Error("Spin reverted");
  console.log(
    "spin",
    state.spinTx,
    load("viem").parseEventLogs({ abi: app.abi, logs: receipt.logs, eventName: "SpinRequested" })[0].args,
  );
}
main().catch((e) => {
  console.error(e.shortMessage || e.message);
  process.exitCode = 1;
});
