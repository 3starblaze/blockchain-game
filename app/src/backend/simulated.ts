import { bytesToHex, type Hex } from "viem";
import {
  LocalBeacon,
  QUICKNET,
  SimulatedCasino,
  timeOfRound,
  type DrandChainInfo,
} from "@zodiac/game-core";
import { ledgerEntryFromEvent } from "./ledger";
import {
  BackendError,
  ERROR_MESSAGES,
  type BackendState,
  type LedgerEntry,
  type PlacedBet,
  type SettledSpin,
  type SettlementStatus,
  type SlotBackend,
} from "./types";

export const SIM_PLAYER = "0x9a1e5a11ce000000000000000000000000000001";
export const SIM_OWNER = "0xca5100000000000000000000000000000000c0de";

const ETH = 10n ** 18n;

export interface SimulatedBackendOptions {
  /** Seconds between beacon rounds. drand quicknet uses 3. */
  periodSeconds?: number;
  /** Time in unix seconds. It can have a fraction. */
  now?: () => number;
  /** Secret of the local beacon. The default is a random value. */
  secret?: Hex;
  /** Delay that acts like the relayer and the blocks, in ms. */
  relayDelayMs?: number;
  /** Player ETH that goes into the casino at the start. */
  startDeposit?: bigint;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

function randomSecret(): Hex {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Runs the casino in the browser. It needs no wallet and no network.
 * The user can act as the player and as the casino owner.
 */
export class SimulatedBackend implements SlotBackend {
  readonly kind = "simulated" as const;
  readonly label = "Offline demo";
  readonly casino: SimulatedCasino;
  readonly beacon: LocalBeacon;
  private readonly now: () => number;
  private readonly relayDelayMs: number;
  private readonly entries: LedgerEntry[] = [];
  private readonly listeners = new Set<(e: LedgerEntry) => void>();

  constructor(opts: SimulatedBackendOptions = {}) {
    this.now = opts.now ?? (() => Date.now() / 1000);
    this.relayDelayMs = opts.relayDelayMs ?? 250;
    const period = opts.periodSeconds ?? QUICKNET.period;
    // Start the local chain of rounds at the drand quicknet genesis, so the round numbers look real.
    const info: DrandChainInfo = { ...QUICKNET, period };
    this.beacon = new LocalBeacon(opts.secret ?? randomSecret(), info);
    this.casino = new SimulatedCasino({ owner: SIM_OWNER, beacon: this.beacon, now: this.now });
    this.casino.subscribe((e) => {
      const entry = ledgerEntryFromEvent(e);
      this.entries.push(entry);
      for (const l of this.listeners) l(entry);
    });

    this.casino.faucet(SIM_OWNER, 1000n * ETH);
    this.casino.faucet(SIM_PLAYER, 10n * ETH);
    this.casino.fundHouse(SIM_OWNER, 100n * ETH);
    const startDeposit = opts.startDeposit ?? 1n * ETH;
    if (startDeposit > 0n) this.casino.deposit(SIM_PLAYER, startDeposit);
  }

  private wrap<T>(fn: () => T): T {
    try {
      return fn();
    } catch (err) {
      const code = (err as Error).message;
      throw new BackendError(ERROR_MESSAGES[code] ?? code, code);
    }
  }

  async connect() {
    return SIM_PLAYER;
  }

  async getState(): Promise<BackendState> {
    return {
      player: SIM_PLAYER,
      walletBalance: this.casino.walletOf(SIM_PLAYER),
      casinoBalance: this.casino.balanceOf(SIM_PLAYER),
      houseBalance: this.casino.houseBalance,
      lockedLiability: this.casino.lockedLiability,
      minBet: this.casino.minBet,
      maxBet: this.casino.maxBet,
      isOwner: true,
      owner: SIM_OWNER,
      latestRound: this.casino.currentRound(),
    };
  }

  /** Wallet of the casino owner. Only the simulation can show it. */
  ownerWalletBalance(): bigint {
    return this.casino.walletOf(SIM_OWNER);
  }

  async deposit(amount: bigint) {
    this.wrap(() => this.casino.deposit(SIM_PLAYER, amount));
  }

  async cashout() {
    return this.wrap(() => this.casino.cashout(SIM_PLAYER));
  }

  async spin(amount: bigint): Promise<PlacedBet> {
    const bet = this.wrap(() => this.casino.spin(SIM_PLAYER, amount));
    return { betId: bet.id, round: bet.round, amount: bet.amount };
  }

  async waitForSettlement(
    bet: PlacedBet,
    onStatus?: (s: SettlementStatus) => void,
    signal?: AbortSignal,
  ): Promise<SettledSpin> {
    for (;;) {
      const latest = this.casino.currentRound();
      if (latest >= bet.round) break;
      const secondsLeft = Math.max(0, timeOfRound(this.beacon.info, bet.round) - this.now());
      onStatus?.({ phase: "waiting-round", round: bet.round, latestRound: latest, secondsLeft });
      await sleep(100, signal);
    }
    onStatus?.({ phase: "publishing" });
    await sleep(this.relayDelayMs, signal);
    onStatus?.({ phase: "settling" });
    await sleep(this.relayDelayMs, signal);
    const settled = this.wrap(() => this.casino.settle(bet.betId));
    return { ...bet, randomness: settled.randomness!, outcome: settled.outcome! };
  }

  async fundHouse(amount: bigint) {
    this.wrap(() => this.casino.fundHouse(SIM_OWNER, amount));
  }

  async withdrawHouse(amount: bigint) {
    this.wrap(() => this.casino.withdrawHouse(SIM_OWNER, amount));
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
}
