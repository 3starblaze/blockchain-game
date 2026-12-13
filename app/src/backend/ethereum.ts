import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  http,
  isHash,
  parseEventLogs,
  type Address,
  type EIP1193Provider,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { QUICKNET, REFUND_AFTER_ROUNDS, resolveSpin, roundAt, timeOfRound, type CasinoEvent } from "@zodiac/game-core";
import { drandBeaconAbi, zodiacSlotsAbi } from "@/chain/abis";
import { readSession, writeSession } from "@/lib/session";
import { ledgerEntryFromEvent } from "./ledger";
import {
  BackendError,
  PlacementPendingError,
  type BackendState,
  type LedgerEntry,
  type PlacedBet,
  type ResumeSpin,
  type SettledSpin,
  type SettlementStatus,
  type SlotBackend,
} from "./types";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

export interface EthereumConfig {
  chainId: number;
  rpcUrl: string;
  slots: Address;
  fromBlock?: bigint;
  beacon: Address;
}

export function ethereumConfigFromEnv(): EthereumConfig | null {
  const env = import.meta.env;
  if (env.VITE_OFFLINE_ONLY === "true" || !env.VITE_SLOTS_ADDRESS || !env.VITE_BEACON_ADDRESS) return null;
  return {
    chainId: Number(env.VITE_CHAIN_ID ?? 31337),
    rpcUrl: env.VITE_RPC_URL ?? "http://127.0.0.1:8545",
    slots: env.VITE_SLOTS_ADDRESS as Address,
    fromBlock: BigInt(env.VITE_SLOTS_FROM_BLOCK ?? "0"),
    beacon: env.VITE_BEACON_ADDRESS as Address,
  };
}

const ZERO32 = `0x${"0".repeat(64)}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function savedHash(key: string): Hex | null {
  const hash = readSession(key);
  return hash && isHash(hash) ? hash : null;
}

/** Plays on a real chain through MetaMask (or another EIP-1193 wallet). */
export class EthereumBackend implements SlotBackend {
  readonly kind = "ethereum" as const;
  readonly label = "Ethereum (MetaMask)";
  private wallet?: WalletClient;
  private client: PublicClient;
  private account?: Address;
  private readonly entries: LedgerEntry[] = [];
  private readonly listeners = new Set<(e: LedgerEntry) => void>();
  private unwatch?: () => void;
  private connectionVersion = 0;
  private readonly pendingTx = new Map<bigint, Hex>();
  private readonly chain;

  constructor(private readonly cfg: EthereumConfig) {
    this.chain = defineChain({
      id: cfg.chainId,
      name: cfg.chainId === 31337 ? "Hardhat local" : `Chain ${cfg.chainId}`,
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [cfg.rpcUrl] } },
    });
    this.client = createPublicClient({ chain: this.chain, transport: http(cfg.rpcUrl), pollingInterval: 1000 });
  }

  private requireAccount(): Address {
    if (!this.account || !this.wallet) throw new BackendError("Connect the wallet first.");
    return this.account;
  }

  async connect() {
    const version = ++this.connectionVersion;
    const provider = window.ethereum;
    if (!provider) throw new BackendError("No wallet found. Install MetaMask, or use the offline demo.");
    const wallet = createWalletClient({ chain: this.chain, transport: custom(provider) });
    const [account] = await wallet.requestAddresses();
    if (version !== this.connectionVersion || window.ethereum !== provider) throw new BackendError("Connection superseded.");
    if (!account) throw new BackendError("The wallet did not provide an account.");
    try {
      await wallet.switchChain({ id: this.cfg.chainId });
    } catch (error) {
      let cause: unknown = error;
      let unknownChain = false;
      while (cause && typeof cause === "object") {
        if ("code" in cause && cause.code === 4902) { unknownChain = true; break; }
        cause = "cause" in cause ? cause.cause : undefined;
      }
      if (!unknownChain) throw error;
      if (version !== this.connectionVersion || window.ethereum !== provider) throw new BackendError("Connection superseded.");
      await wallet.addChain({ chain: this.chain });
    }
    const [accounts, chainId] = await Promise.all([wallet.getAddresses(), wallet.getChainId()]);
    if (version !== this.connectionVersion || window.ethereum !== provider) throw new BackendError("Connection superseded.");
    if (chainId !== this.cfg.chainId || accounts[0]?.toLowerCase() !== account.toLowerCase()) {
      throw new BackendError("Wallet account or network changed while connecting.");
    }
    this.wallet = wallet;
    this.account = account;
    this.watchEvents();
    return account;
  }

  private watchEvents() {
    this.unwatch?.();
    this.unwatch = this.client.watchContractEvent({
      address: this.cfg.slots,
      abi: zodiacSlotsAbi,
      fromBlock: this.cfg.fromBlock ?? 0n,
      strict: true,
      onLogs: (logs) => {
        for (const log of logs) {
          let ev: CasinoEvent;
          switch (log.eventName) {
            case "HouseFunded": ev = { type: log.eventName, from: log.args.from, amount: log.args.amount }; break;
            case "HouseWithdrawn": ev = { type: log.eventName, to: log.args.to, amount: log.args.amount }; break;
            case "Deposited": ev = { type: log.eventName, ...log.args }; break;
            case "SpinRefunded": ev = { type: log.eventName, ...log.args }; break;
            case "CashedOut": ev = { type: log.eventName, ...log.args }; break;
            case "SpinRequested": ev = { type: log.eventName, ...log.args, round: Number(log.args.round) }; break;
            case "SpinSettled": ev = { type: log.eventName, ...log.args, totalMultiplier: Number(log.args.totalMultiplier) }; break;
            default: continue;
          }
          const entry = ledgerEntryFromEvent(ev, Date.now(), log.transactionHash ?? undefined);
          this.entries.push(entry);
          for (const l of this.listeners) l(entry);
        }
      },
    });
  }

  private read<T>(functionName: string, args: unknown[] = []): Promise<T> {
    return this.client.readContract({
      address: this.cfg.slots,
      abi: zodiacSlotsAbi,
      functionName: functionName as never,
      args: args as never,
    }) as Promise<T>;
  }

  private async send(functionName: string, args: unknown[] = [], value?: bigint): Promise<Hex> {
    const account = this.requireAccount();
    return this.wallet!.writeContract({
      account,
      chain: this.chain,
      address: this.cfg.slots,
      abi: zodiacSlotsAbi,
      functionName: functionName as never,
      args: args as never,
      value,
    } as never);
  }

  private async receipt(hash: Hex) {
    const receipt = await this.client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new BackendError(`Transaction ${hash} failed.`);
    return receipt;
  }

  private async write(functionName: string, args: unknown[] = [], value?: bigint): Promise<Hex> {
    const hash = await this.send(functionName, args, value);
    await this.receipt(hash);
    return hash;
  }

  async getState(): Promise<BackendState> {
    const player = this.requireAccount();
    const [walletBalance, casinoBalance, houseBalance, lockedLiability, minBet, maxBet, owner] = await Promise.all([
      this.client.getBalance({ address: player }),
      this.read<bigint>("balanceOf", [player]),
      this.read<bigint>("houseBalance"),
      this.read<bigint>("lockedLiability"),
      this.read<bigint>("minBet"),
      this.read<bigint>("maxBet"),
      this.read<Address>("owner"),
    ]);
    return {
      player,
      walletBalance,
      casinoBalance,
      houseBalance,
      lockedLiability,
      minBet,
      maxBet,
      owner,
      isOwner: owner.toLowerCase() === player.toLowerCase(),
      latestRound: roundAt(QUICKNET, Math.floor(Date.now() / 1000)),
    };
  }

  async deposit(amount: bigint) {
    await this.write("deposit", [], amount);
  }

  async cashout() {
    const before = await this.read<bigint>("balanceOf", [this.requireAccount()]);
    await this.write("cashout");
    return before;
  }

  private txKey(action: string) {
    return `${this.cfg.chainId}.${this.cfg.slots}.${this.account}.${action}`.toLowerCase();
  }

  /** Reconstruct open bets for this wallet, even in a tab with no saved transactions. */
  async recoverSpins(): Promise<ResumeSpin[]> {
    const player = this.requireAccount();
    const saved = savedHash(this.txKey("placement"));
    // Read all three event types at the same height so a concurrent settlement
    // cannot leave a partial snapshot. waitForSettlement checks again on resume.
    const filter = {
      address: this.cfg.slots, abi: zodiacSlotsAbi, args: { player }, strict: true,
      fromBlock: this.cfg.fromBlock ?? 0n, toBlock: await this.client.getBlockNumber({ cacheTime: 0 }),
    } as const;
    const [requests, settlements, refunds] = await Promise.all([
      this.client.getContractEvents({ ...filter, eventName: "SpinRequested" }),
      this.client.getContractEvents({ ...filter, eventName: "SpinSettled" }),
      this.client.getContractEvents({ ...filter, eventName: "SpinRefunded" }),
    ]);
    const closed = new Set([...settlements, ...refunds].map((e) => e.args.betId));
    const resume: ResumeSpin[] = [];
    let awaitingReceipt = true;
    for (const { args, transactionHash, blockNumber } of requests) {
      // Include this tab's interrupted spin even if the relayer finished it while away.
      if (transactionHash.toLowerCase() === saved?.toLowerCase()) awaitingReceipt = false;
      else if (closed.has(args.betId)) continue;
      resume.push(async () => ({
        betId: args.betId, round: Number(args.round), amount: args.amount, txHash: transactionHash, blockNumber,
      }));
    }
    // The wallet may have submitted a transaction that has not been mined yet.
    if (saved && awaitingReceipt) resume.push(() => this.checkPlacement(saved, player));
    return resume;
  }

  async spin(amount: bigint): Promise<PlacedBet> {
    const player = this.requireAccount();
    const key = this.txKey("placement");
    const balance = await this.read<bigint>("balanceOf", [player]);
    const hash = balance >= amount ? await this.send("spin", [amount]) : await this.send("depositAndSpin", [], amount);
    writeSession(key, hash);
    return this.checkPlacement(hash, player, amount);
  }

  private async checkPlacement(hash: Hex, player: Address, amount?: bigint): Promise<PlacedBet> {
    const key = this.txKey("placement");
    const retry = () => this.checkPlacement(hash, player, amount);
    let receipt;
    try {
      receipt = await this.client.waitForTransactionReceipt(amount === undefined ? { hash, timeout: 15_000 } : { hash });
    } catch {
      throw new PlacementPendingError(hash, retry);
    }
    if (receipt.status !== "success") {
      if (savedHash(key) === hash) writeSession(key, null);
      throw new BackendError(`Transaction ${hash} failed.`);
    }
    let events;
    try {
      events = parseEventLogs({ abi: zodiacSlotsAbi, logs: receipt.logs, eventName: "SpinRequested", strict: true });
    } catch {
      throw new PlacementPendingError(hash, retry);
    }
    const ev = events.find((e) => e.address.toLowerCase() === this.cfg.slots.toLowerCase()
      && e.args.player.toLowerCase() === player.toLowerCase() && (amount === undefined || e.args.amount === amount));
    if (!ev) {
      if (receipt.transactionHash.toLowerCase() !== hash.toLowerCase()) {
        if (savedHash(key) === hash) writeSession(key, null);
        throw new BackendError(`Transaction ${hash} was replaced without placing a bet.`);
      }
      // A malformed receipt is not evidence that the submitted stake failed.
      throw new PlacementPendingError(hash, retry);
    }
    if (receipt.transactionHash !== hash && savedHash(key) === hash) writeSession(key, receipt.transactionHash);
    return {
      betId: ev.args.betId, round: Number(ev.args.round), amount: ev.args.amount,
      txHash: receipt.transactionHash, blockNumber: receipt.blockNumber,
    };
  }

  /** If an RPC call failed after submission, recheck its receipt before asking the wallet again. */
  private async finishBet(action: "settle" | "refund", betId: bigint) {
    const key = this.txKey(`close.${betId}`);
    let hash = this.pendingTx.get(betId) ?? savedHash(key);
    if (!hash) {
      hash = await this.send(action, [betId]);
      this.pendingTx.set(betId, hash);
      writeSession(key, hash);
    }
    try {
      const receipt = await this.receipt(hash);
      if (!parseEventLogs({
        abi: zodiacSlotsAbi, logs: receipt.logs, eventName: ["SpinSettled", "SpinRefunded"],
      }).some((ev) => ev.args.betId === betId && ev.address.toLowerCase() === this.cfg.slots.toLowerCase())) {
        throw new BackendError("The transaction did not close this bet.");
      }
    } catch (err) {
      if (err instanceof BackendError) {
        this.pendingTx.delete(betId);
        writeSession(key, null);
      }
      throw err;
    }
  }

  private clearBet(bet: PlacedBet) {
    this.pendingTx.delete(bet.betId);
    writeSession(this.txKey(`close.${bet.betId}`), null);
    const key = this.txKey("placement");
    if (bet.txHash && savedHash(key)?.toLowerCase() === bet.txHash.toLowerCase()) writeSession(key, null);
  }

  async refund(betId: bigint) {
    await this.finishBet("refund", betId);
  }

  async waitForSettlement(bet: PlacedBet, onStatus?: (s: SettlementStatus) => void, signal?: AbortSignal) {
    const started = Date.now();
    let settlementSent = false;
    const checkResult = async (): Promise<SettledSpin | undefined> => {
      const logs = await this.client.getContractEvents({
        address: this.cfg.slots, abi: zodiacSlotsAbi, eventName: "SpinSettled",
        args: { betId: bet.betId }, fromBlock: bet.blockNumber ?? 0n, strict: true,
      });
      if (logs.length) {
        const args = logs[0].args;
        const outcome = resolveSpin(args.randomness, bet.betId, bet.amount);
        if (outcome.payout !== args.payout || BigInt(outcome.totalMultiplier) !== args.totalMultiplier ||
            args.stops.length !== 3 || outcome.stops.some((s, i) => s !== Number(args.stops[i]))) {
          throw new BackendError("The contract result is not equal to the result of game-core.");
        }
        this.clearBet(bet);
        return { ...bet, randomness: args.randomness, outcome };
      }
      const refunds = await this.client.getContractEvents({
        address: this.cfg.slots, abi: zodiacSlotsAbi, eventName: "SpinRefunded",
        args: { betId: bet.betId }, fromBlock: bet.blockNumber ?? 0n, strict: true,
      });
      if (refunds.length) {
        this.clearBet(bet);
        throw new BackendError("The bet was refunded.", "BetRefunded");
      }
    };
    for (;;) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const result = await checkResult();
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      if (result) return result;

      const now = Date.now() / 1000;
      const latest = roundAt(QUICKNET, Math.floor(now));
      if (latest < bet.round) {
        onStatus?.({
          phase: "waiting-round",
          round: bet.round,
          latestRound: latest,
          secondsLeft: Math.max(0, timeOfRound(QUICKNET, bet.round) - now),
        });
      } else {
        const randomness = (await this.client.readContract({
          address: this.cfg.beacon,
          abi: drandBeaconAbi,
          functionName: "randomnessOf",
          args: [BigInt(bet.round)],
        })) as Hex;
        if (randomness === ZERO32) {
          // Local time is an estimate. The contract rechecks block time and publication atomically.
          onStatus?.({ phase: latest >= bet.round + REFUND_AFTER_ROUNDS ? "refundable" : "publishing" });
        } else {
          onStatus?.({ phase: "settling" });
          // Anybody can settle. If the relayer is slow, the player settles the bet.
          if (!settlementSent && Date.now() - started > 15_000) {
            if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
            try {
              await this.finishBet("settle", bet.betId);
              settlementSent = true;
            } catch (err) {
              // A relayer may have won the race, including while the wallet was open.
              const raced = await checkResult();
              if (raced) return raced;
              throw err;
            }
          }
        }
      }
      await sleep(1000);
    }
  }

  async fundHouse(amount: bigint) {
    await this.write("fundHouse", [], amount);
  }

  async withdrawHouse(amount: bigint) {
    await this.write("withdrawHouse", [amount]);
  }

  subscribe(listener: (e: LedgerEntry) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  ledger() {
    return [...this.entries];
  }

  dispose() {
    this.connectionVersion++;
    this.pendingTx.clear();
    this.account = undefined;
    this.wallet = undefined;
    this.unwatch?.();
  }
}
