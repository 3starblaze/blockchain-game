import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  http,
  parseEventLogs,
  type Address,
  type EIP1193Provider,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { QUICKNET, resolveSpin, roundAt, timeOfRound, type CasinoEvent } from "@zodiac/game-core";
import { drandBeaconAbi, zodiacSlotsAbi } from "@/chain/abis";
import { ledgerEntryFromEvent } from "./ledger";
import {
  BackendError,
  type BackendState,
  type LedgerEntry,
  type PlacedBet,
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
  beacon: Address;
}

export function ethereumConfigFromEnv(): EthereumConfig | null {
  const env = import.meta.env;
  if (env.VITE_OFFLINE_ONLY === "true" || !env.VITE_SLOTS_ADDRESS || !env.VITE_BEACON_ADDRESS) return null;
  return {
    chainId: Number(env.VITE_CHAIN_ID ?? 31337),
    rpcUrl: env.VITE_RPC_URL ?? "http://127.0.0.1:8545",
    slots: env.VITE_SLOTS_ADDRESS as Address,
    beacon: env.VITE_BEACON_ADDRESS as Address,
  };
}

const ZERO32 = `0x${"0".repeat(64)}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
    const provider = window.ethereum;
    if (!provider) throw new BackendError("No wallet found. Install MetaMask, or use the offline demo.");
    this.wallet = createWalletClient({ chain: this.chain, transport: custom(provider) });
    const [account] = await this.wallet.requestAddresses();
    this.account = account;
    try {
      await this.wallet.switchChain({ id: this.cfg.chainId });
    } catch {
      await this.wallet.addChain({ chain: this.chain });
    }
    this.watchEvents();
    return account;
  }

  private watchEvents() {
    this.unwatch?.();
    this.unwatch = this.client.watchContractEvent({
      address: this.cfg.slots,
      abi: zodiacSlotsAbi,
      fromBlock: 0n,
      onLogs: (logs) => {
        for (const log of logs) {
          const ev = { type: log.eventName, ...(log.args as object) } as CasinoEvent;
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

  private async write(functionName: string, args: unknown[] = [], value?: bigint): Promise<Hex> {
    const account = this.requireAccount();
    const hash = await this.wallet!.writeContract({
      account,
      chain: this.chain,
      address: this.cfg.slots,
      abi: zodiacSlotsAbi,
      functionName: functionName as never,
      args: args as never,
      value,
    } as never);
    const receipt = await this.client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new BackendError(`Transaction ${hash} failed.`);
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

  async spin(amount: bigint): Promise<PlacedBet> {
    const player = this.requireAccount();
    const balance = await this.read<bigint>("balanceOf", [player]);
    const hash = balance >= amount ? await this.write("spin", [amount]) : await this.write("depositAndSpin", [], amount);
    const receipt = await this.client.getTransactionReceipt({ hash });
    const [ev] = parseEventLogs({ abi: zodiacSlotsAbi, logs: receipt.logs, eventName: "SpinRequested" });
    return { betId: ev.args.betId, round: Number(ev.args.round), amount, txHash: hash };
  }

  async waitForSettlement(bet: PlacedBet, onStatus?: (s: SettlementStatus) => void, signal?: AbortSignal) {
    const started = Date.now();
    for (;;) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const logs = await this.client.getContractEvents({
        address: this.cfg.slots,
        abi: zodiacSlotsAbi,
        eventName: "SpinSettled",
        args: { betId: bet.betId },
        fromBlock: 0n,
      });
      if (logs.length > 0) {
        const args = logs[0].args as { randomness: Hex; stops: readonly number[]; payout: bigint };
        const outcome = resolveSpin(args.randomness, bet.betId, bet.amount);
        if (outcome.payout !== args.payout || outcome.stops.some((s, i) => s !== Number(args.stops[i]))) {
          throw new BackendError("The contract result is not equal to the result of game-core.");
        }
        return { ...bet, randomness: args.randomness, outcome } satisfies SettledSpin;
      }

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
          onStatus?.({ phase: "publishing" });
        } else {
          onStatus?.({ phase: "settling" });
          // Anybody can settle. If the relayer is slow, the player settles the bet.
          if (Date.now() - started > 15_000) {
            await this.write("settle", [bet.betId]);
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
    this.unwatch?.();
  }
}

