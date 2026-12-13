import { afterEach, describe, expect, it, vi } from "vitest";
import { QUICKNET, REFUND_AFTER_ROUNDS, resolveSpin, timeOfRound } from "@zodiac/game-core";
import { encodeAbiParameters, encodeEventTopics } from "viem";
import { zodiacSlotsAbi } from "@/chain/abis";
import { EthereumBackend, type EthereumConfig } from "./ethereum";
import { PlacementPendingError } from "./types";

const randomness = `0x${"12".repeat(32)}` as const;
const bet = { betId: 7n, round: 1, amount: 1000n };
const outcome = resolveSpin(randomness, bet.betId, bet.amount);
const settled = { args: { randomness, stops: outcome.stops, payout: outcome.payout, totalMultiplier: BigInt(outcome.totalMultiplier) } };

function setup(getContractEvents: ReturnType<typeof vi.fn>) {
  const backend = new EthereumBackend({
    chainId: 31337, rpcUrl: "http://localhost:8545",
    slots: "0x0000000000000000000000000000000000000001",
    beacon: "0x0000000000000000000000000000000000000002",
  });
  const readContract = vi.fn().mockResolvedValue(randomness);
  Object.assign(backend, { client: { getContractEvents, readContract } });
  return { backend, readContract };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe("Ethereum settlement", () => {
  it("finds a relayer settlement after the fallback wallet fails", async () => {
    let reads = 0;
    const events = vi.fn(({ eventName }: { eventName: string }) =>
      Promise.resolve(eventName === "SpinSettled" && ++reads > 1 ? [settled] : []));
    const { backend } = setup(events);
    const send = vi.fn().mockRejectedValue(new Error("wallet rejected"));
    Object.assign(backend, { send });
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValueOnce(now - 20_000).mockReturnValue(now);
    await expect(backend.waitForSettlement(bet)).resolves.toMatchObject({ betId: bet.betId, outcome });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("reports a refund instead of waiting forever", async () => {
    const { backend } = setup(vi.fn(({ eventName }: { eventName: string }) =>
      Promise.resolve(eventName === "SpinRefunded" ? [{}] : [])));
    await expect(backend.waitForSettlement(bet)).rejects.toMatchObject({ code: "BetRefunded" });
  });

  it.each([[-1, "publishing"], [0, "refundable"]])("offers a refund only from the deadline (offset %i)", async (offset, phase) => {
    vi.spyOn(Date, "now").mockReturnValue(1000 * timeOfRound(QUICKNET, bet.round + REFUND_AFTER_ROUNDS + offset));
    const { backend, readContract } = setup(vi.fn().mockResolvedValue([]));
    readContract.mockResolvedValue(`0x${"0".repeat(64)}`);
    const send = vi.fn();
    Object.assign(backend, { send });
    const status = vi.fn(() => { throw new Error("end of first poll"); });
    await expect(backend.waitForSettlement(bet, status)).rejects.toThrow("end of first poll");
    expect(status).toHaveBeenCalledWith({ phase });
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a settlement with an inconsistent multiplier", async () => {
    const { backend } = setup(vi.fn(({ eventName }: { eventName: string }) =>
      Promise.resolve(eventName === "SpinSettled" ? [{ args: { ...settled.args, totalMultiplier: 999n } }] : [])));
    await expect(backend.waitForSettlement(bet)).rejects.toThrow("not equal");
  });

  it("rechecks a submitted settlement receipt without another wallet request", async () => {
    const { backend } = setup(vi.fn().mockResolvedValue([]));
    const hash = `0x${"cd".repeat(32)}` as const;
    const send = vi.fn().mockResolvedValue(hash);
    const receipt = vi.fn().mockRejectedValue(new Error("RPC offline"));
    Object.assign(backend, { send, receipt });
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => { now += 20_000; return now; });
    await expect(backend.waitForSettlement(bet)).rejects.toThrow("RPC offline");
    await expect(backend.waitForSettlement(bet)).rejects.toThrow("RPC offline");
    expect(send).toHaveBeenCalledTimes(1);
    expect(receipt).toHaveBeenCalledTimes(2);
    expect(receipt).toHaveBeenLastCalledWith(hash);
  });
});

describe("Ethereum placement and ledger", () => {
  it("rechecks the submitted hash and parses the one successful receipt", async () => {
    const player = "0x0000000000000000000000000000000000000003";
    const slots = "0x0000000000000000000000000000000000000001";
    const hash = `0x${"ab".repeat(32)}` as const;
    const topics = encodeEventTopics({ abi: zodiacSlotsAbi, eventName: "SpinRequested", args: { betId: bet.betId, player } });
    const data = encodeAbiParameters(
      [{ type: "uint256" }, { type: "uint64" }, { type: "uint256" }],
      [bet.amount, 42n, 5000n],
    );
    const receipt = { status: "success", transactionHash: hash, blockNumber: 123n, logs: [{ address: slots, topics, data }] };
    const wait = vi.fn().mockRejectedValueOnce(new Error("RPC unavailable")).mockResolvedValue(receipt);
    const send = vi.fn().mockResolvedValue(hash);
    const { backend } = setup(vi.fn());
    Object.assign(backend, { account: player, wallet: {}, send, client: { readContract: vi.fn().mockResolvedValue(10000n), waitForTransactionReceipt: wait } });
    let pending: unknown;
    try { await backend.spin(bet.amount); } catch (e) { pending = e; }
    expect(pending).toBeInstanceOf(PlacementPendingError);
    expect((pending as PlacementPendingError).txHash).toBe(hash);
    await expect((pending as PlacementPendingError).retry()).resolves.toEqual({
      betId: bet.betId, round: 42, amount: bet.amount, txHash: hash, blockNumber: 123n,
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(wait).toHaveBeenNthCalledWith(1, { hash });
    expect(wait).toHaveBeenNthCalledWith(2, { hash });
  });

  it("treats a confirmed reverted placement as a failure, not pending", async () => {
    const hash = `0x${"ab".repeat(32)}` as const;
    const { backend } = setup(vi.fn());
    const send = vi.fn().mockResolvedValue(hash);
    Object.assign(backend, {
      account: "0x0000000000000000000000000000000000000003", wallet: {}, send,
      client: { readContract: vi.fn().mockResolvedValue(10000n), waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: "reverted" }) },
    });
    await expect(backend.spin(bet.amount)).rejects.toMatchObject({ name: "BackendError" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("converts native bigint events and ignores events without ledger entries", () => {
    let onLogs!: (logs: unknown[]) => void;
    const watch = vi.fn((options: { onLogs: (logs: unknown[]) => void; strict: boolean }) => {
      expect(options.strict).toBe(true);
      onLogs = options.onLogs;
      return () => {};
    });
    const { backend } = setup(vi.fn());
    Object.assign(backend, { client: { watchContractEvent: watch } });
    const received = vi.fn();
    backend.subscribe(received);
    (backend as unknown as { watchEvents(): void }).watchEvents();
    onLogs([
      { eventName: "SpinRequested", args: { betId: 7n, player: "0x1", amount: 10n, round: 42n, locked: 20n } },
      { eventName: "SpinSettled", args: { betId: 7n, player: "0x1", payout: 15n, stops: [0, 0, 0], totalMultiplier: 150n } },
      { eventName: "OwnerChanged", args: {} },
      { eventName: "LimitsChanged", args: {} },
    ]);
    expect(received).toHaveBeenCalledTimes(2);
    expect(backend.ledger()[0].note).toContain("round 42");
    expect(backend.ledger()[1].note).toContain("1.5x");
  });

  it("does not add a chain when the wallet rejects switching", async () => {
    const { backend } = setup(vi.fn());
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === "eth_requestAccounts") return ["0x0000000000000000000000000000000000000003"];
      if (method === "wallet_switchEthereumChain") throw Object.assign(new Error("User rejected"), { code: 4001 });
      throw new Error(`Unexpected ${method}`);
    });
    Object.defineProperty(window, "ethereum", { configurable: true, value: { request } });
    await expect(backend.connect()).rejects.toThrow();
    expect(request.mock.calls.some(([{ method }]) => method === "wallet_addEthereumChain")).toBe(false);
    delete window.ethereum;
  });

  it("does not connect if the selected account changed during connection", async () => {
    const { backend } = setup(vi.fn());
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === "eth_requestAccounts") return ["0x0000000000000000000000000000000000000003"];
      if (method === "wallet_switchEthereumChain") return null;
      if (method === "eth_accounts") return ["0x0000000000000000000000000000000000000004"];
      if (method === "eth_chainId") return "0x7a69";
      throw new Error(`Unexpected ${method}`);
    });
    Object.defineProperty(window, "ethereum", { configurable: true, value: { request } });
    await expect(backend.connect()).rejects.toThrow("account or network changed");
    delete window.ethereum;
  });
});

describe("Ethereum reconnect", () => {
  const player = "0x0000000000000000000000000000000000000003";
  const other = "0x0000000000000000000000000000000000000004";
  const config: EthereumConfig = {
    chainId: 31337, rpcUrl: "http://localhost:8545", fromBlock: 5n,
    slots: "0x0000000000000000000000000000000000000001",
    beacon: "0x0000000000000000000000000000000000000002",
  };
  const hash = `0x${"bc".repeat(32)}` as const;
  const request = { args: { ...bet, player, round: 1n }, transactionHash: hash, blockNumber: 23n };

  function reconnect(account = player, cfg = config) {
    const backend = new EthereumBackend(cfg);
    const send = vi.fn().mockResolvedValue(hash);
    const client = {
      getBlockNumber: vi.fn().mockResolvedValue(42n),
      getContractEvents: vi.fn().mockResolvedValue([]),
      waitForTransactionReceipt: vi.fn().mockRejectedValue(new Error("RPC offline")),
      readContract: vi.fn().mockResolvedValue(0n),
    };
    Object.assign(backend, { account, wallet: {}, client, send });
    return { backend, client, send };
  }

  it("finds open bets from one snapshot even when the browser blocks storage", async () => {
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
    const { backend, client, send } = reconnect();
    const older = (id: bigint) => ({ ...request, args: { ...request.args, betId: id } });
    client.getContractEvents.mockImplementation(async ({ address, args, eventName, fromBlock, toBlock }) => {
      expect([address, args.player, fromBlock, toBlock]).toEqual([config.slots, player, 5n, 42n]);
      if (eventName === "SpinRequested") return [older(5n), older(6n), request];
      return [{ args: { betId: eventName === "SpinSettled" ? 5n : 6n } }];
    });
    const resume = await backend.recoverSpins();
    expect(resume).toHaveLength(1);
    await expect(resume[0]()).resolves.toEqual({ ...bet, txHash: hash, blockNumber: 23n });
    expect(send).not.toHaveBeenCalled();
  });

  it("checks an unmined transaction only for the same account, contract and chain", async () => {
    const first = reconnect();
    await expect(first.backend.spin(bet.amount)).rejects.toBeInstanceOf(PlacementPendingError);
    first.backend.dispose();
    for (const { backend } of [
      reconnect(other), reconnect(player, { ...config, slots: other }), reconnect(player, { ...config, chainId: 1 }),
    ]) expect(await backend.recoverSpins()).toHaveLength(0);

    const { backend, client, send } = reconnect();
    const [resume] = await backend.recoverSpins();
    const topics = encodeEventTopics({ abi: zodiacSlotsAbi, eventName: "SpinRequested", args: { betId: bet.betId, player } });
    const data = encodeAbiParameters([{ type: "uint256" }, { type: "uint64" }, { type: "uint256" }], [bet.amount, 1n, 5000n]);
    client.waitForTransactionReceipt.mockResolvedValue({
      status: "success", transactionHash: hash, blockNumber: 43n, logs: [{ address: config.slots, topics, data }],
    });
    await expect(resume()).resolves.toEqual({ ...bet, txHash: hash, blockNumber: 43n });
    expect(client.waitForTransactionReceipt).toHaveBeenCalledWith(expect.objectContaining({ hash }));
    expect(send).not.toHaveBeenCalled();
  });

  it("recovers a settlement made while away exactly once and then forgets the hash", async () => {
    const first = reconnect();
    await expect(first.backend.spin(bet.amount)).rejects.toBeInstanceOf(PlacementPendingError);
    first.backend.dispose();
    const { backend, client, send } = reconnect();
    client.getContractEvents.mockImplementation(async ({ eventName }) => {
      if (eventName === "SpinRequested") return [request];
      if (eventName === "SpinSettled") return [{ args: { ...settled.args, betId: bet.betId } }];
      return [];
    });
    const resume = await backend.recoverSpins();
    expect(resume).toHaveLength(1);
    await expect(backend.waitForSettlement(await resume[0]())).resolves.toMatchObject({ outcome });
    expect(await backend.recoverSpins()).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("stops tracking a transaction that reverted during the reload", async () => {
    const first = reconnect();
    await expect(first.backend.spin(bet.amount)).rejects.toBeInstanceOf(PlacementPendingError);
    const { backend, client } = reconnect();
    client.waitForTransactionReceipt.mockResolvedValue({ status: "reverted" });
    const [resume] = await backend.recoverSpins();
    await expect(resume()).rejects.toThrow("failed");
    expect(await backend.recoverSpins()).toHaveLength(0);
  });

  it("reuses the pending refund transaction after reload instead of requesting a second signature", async () => {
    const first = reconnect();
    await expect(first.backend.refund(bet.betId)).rejects.toThrow("RPC offline");
    first.backend.dispose();
    const { backend, client, send } = reconnect();
    await expect(backend.refund(bet.betId)).rejects.toThrow("RPC offline");
    expect(client.waitForTransactionReceipt).toHaveBeenCalledWith({ hash });
    expect(send).not.toHaveBeenCalled();
  });
});
