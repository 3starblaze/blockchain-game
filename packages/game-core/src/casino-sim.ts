/**
 * An in-memory copy of the `ZodiacSlots` contract.
 *
 * The offline build of the app uses this class in place of the blockchain.
 * The rules and the error names are the same as in `ZodiacSlots.sol`.
 * All amounts are in wei, as `bigint`.
 *
 * Money moves in these steps:
 * 1. The casino owner funds the house bankroll.
 * 2. A player deposits ETH from the wallet into a casino balance.
 * 3. A spin moves the bet from the player balance into the bet. The contract also locks
 *    part of the bankroll, so that it can always pay the highest possible win.
 * 4. When the drand round is published, anybody can settle the bet. The payout goes to the
 *    player balance. The rest goes back to the house bankroll.
 * 5. The player cashes out: the casino balance goes back to the wallet.
 */
import type { Hex } from "viem";
import { maxPayoutFor } from "./paytable";
import { resolveSpin, type SpinOutcome } from "./outcome";
import { ROUND_DELAY, type BeaconRound } from "./beacon";

export const REFUND_AFTER_ROUNDS = 100;

export type BetStatus = "pending" | "settled" | "refunded";

export interface Bet {
  id: bigint;
  player: string;
  amount: bigint;
  round: number;
  /** Bankroll that is locked for this bet, in addition to the bet amount. */
  locked: bigint;
  status: BetStatus;
  outcome?: SpinOutcome;
  randomness?: Hex;
}

export type CasinoEvent =
  | { type: "HouseFunded"; from: string; amount: bigint }
  | { type: "HouseWithdrawn"; to: string; amount: bigint }
  | { type: "Deposited"; player: string; amount: bigint }
  | { type: "SpinRequested"; betId: bigint; player: string; amount: bigint; round: number; locked: bigint }
  | { type: "SpinSettled"; betId: bigint; player: string; payout: bigint; stops: readonly number[]; totalMultiplier: number }
  | { type: "SpinRefunded"; betId: bigint; player: string; amount: bigint }
  | { type: "CashedOut"; player: string; amount: bigint };

export class CasinoError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "CasinoError";
  }
}

export interface BeaconSource {
  /** Latest round that is published at the given unix time. */
  latestRound(unixSeconds: number): number;
  roundIfPublished(round: number, unixSeconds: number): BeaconRound | null;
}

export interface SimulatedCasinoOptions {
  owner: string;
  beacon: BeaconSource;
  /** Returns the time in unix seconds. Tests give a fake clock. */
  now?: () => number;
  minBet?: bigint;
  maxBet?: bigint;
}

export interface CasinoSnapshot {
  houseBalance: bigint;
  lockedLiability: bigint;
  contractBalance: bigint;
}

export class SimulatedCasino {
  readonly owner: string;
  readonly minBet: bigint;
  readonly maxBet: bigint;
  houseBalance = 0n;
  lockedLiability = 0n;
  readonly balances = new Map<string, bigint>();
  /** ETH outside the casino, as in a MetaMask wallet. */
  readonly wallets = new Map<string, bigint>();
  readonly bets = new Map<bigint, Bet>();
  readonly events: CasinoEvent[] = [];
  private nextBetId = 1n;
  private readonly beacon: BeaconSource;
  private readonly now: () => number;
  private listeners = new Set<(e: CasinoEvent) => void>();

  constructor(opts: SimulatedCasinoOptions) {
    this.owner = opts.owner.toLowerCase();
    this.beacon = opts.beacon;
    this.now = opts.now ?? (() => Math.floor(Date.now() / 1000));
    this.minBet = opts.minBet ?? 10n ** 15n;
    this.maxBet = opts.maxBet ?? 10n ** 17n;
    if (this.minBet <= 0n || this.minBet > this.maxBet || this.maxBet > (1n << 96n) - 1n) {
      throw new CasinoError("BetOutOfRange");
    }
  }

  // ---- helpers -------------------------------------------------------------

  subscribe(listener: (e: CasinoEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: CasinoEvent) {
    this.events.push(e);
    for (const l of this.listeners) l(e);
  }

  private key(addr: string) {
    return addr.toLowerCase();
  }

  balanceOf(player: string): bigint {
    return this.balances.get(this.key(player)) ?? 0n;
  }

  walletOf(addr: string): bigint {
    return this.wallets.get(this.key(addr)) ?? 0n;
  }

  /** Gives test ETH to a wallet. Only the simulation has this. */
  faucet(addr: string, amount: bigint) {
    this.wallets.set(this.key(addr), this.walletOf(addr) + amount);
  }

  private takeFromWallet(addr: string, amount: bigint) {
    const w = this.walletOf(addr);
    if (w < amount) throw new CasinoError("InsufficientWallet");
    this.wallets.set(this.key(addr), w - amount);
  }

  snapshot(): CasinoSnapshot {
    let playerTotal = 0n;
    for (const v of this.balances.values()) playerTotal += v;
    let pendingStakes = 0n;
    for (const b of this.bets.values()) if (b.status === "pending") pendingStakes += b.amount;
    return {
      houseBalance: this.houseBalance,
      lockedLiability: this.lockedLiability,
      contractBalance: this.houseBalance + this.lockedLiability + playerTotal + pendingStakes,
    };
  }

  currentRound(): number {
    return this.beacon.latestRound(this.now());
  }

  // ---- casino owner --------------------------------------------------------

  fundHouse(from: string, amount: bigint) {
    if (amount <= 0n) throw new CasinoError("ZeroAmount");
    this.takeFromWallet(from, amount);
    this.houseBalance += amount;
    this.emit({ type: "HouseFunded", from: this.key(from), amount });
  }

  withdrawHouse(caller: string, amount: bigint) {
    if (this.key(caller) !== this.owner) throw new CasinoError("NotOwner");
    if (amount > this.houseBalance) throw new CasinoError("InsufficientHouseBalance");
    this.houseBalance -= amount;
    this.faucet(caller, amount);
    this.emit({ type: "HouseWithdrawn", to: this.key(caller), amount });
  }

  // ---- player --------------------------------------------------------------

  deposit(player: string, amount: bigint) {
    if (amount <= 0n) throw new CasinoError("ZeroAmount");
    this.takeFromWallet(player, amount);
    this.balances.set(this.key(player), this.balanceOf(player) + amount);
    this.emit({ type: "Deposited", player: this.key(player), amount });
  }

  spin(player: string, amount: bigint): Bet {
    if (amount < this.minBet || amount > this.maxBet) throw new CasinoError("BetOutOfRange");
    const bal = this.balanceOf(player);
    if (bal < amount) throw new CasinoError("InsufficientBalance");
    const maxPayout = maxPayoutFor(amount);
    const locked = maxPayout > amount ? maxPayout - amount : 0n;
    if (locked > this.houseBalance) throw new CasinoError("InsufficientHouseBalance");

    this.balances.set(this.key(player), bal - amount);
    this.houseBalance -= locked;
    this.lockedLiability += locked;

    const bet: Bet = {
      id: this.nextBetId++,
      player: this.key(player),
      amount,
      round: this.currentRound() + ROUND_DELAY,
      locked,
      status: "pending",
    };
    this.bets.set(bet.id, bet);
    this.emit({ type: "SpinRequested", betId: bet.id, player: bet.player, amount, round: bet.round, locked });
    return bet;
  }

  /** Anybody can call this after the round of the bet is published. */
  settle(betId: bigint): Bet {
    const bet = this.bets.get(betId);
    if (!bet) throw new CasinoError("UnknownBet");
    if (bet.status !== "pending") throw new CasinoError("BetNotPending");
    const r = this.beacon.roundIfPublished(bet.round, this.now());
    if (!r) throw new CasinoError("RoundNotPublished");

    const outcome = resolveSpin(r.randomness, bet.id, bet.amount);
    const pot = bet.amount + bet.locked;
    this.lockedLiability -= bet.locked;
    this.houseBalance += pot - outcome.payout;
    this.balances.set(bet.player, this.balanceOf(bet.player) + outcome.payout);

    bet.status = "settled";
    bet.outcome = outcome;
    bet.randomness = r.randomness;
    this.emit({
      type: "SpinSettled",
      betId,
      player: bet.player,
      payout: outcome.payout,
      stops: outcome.stops,
      totalMultiplier: outcome.totalMultiplier,
    });
    return bet;
  }

  /** After the timeout, anybody can refund a bet whose round is still unavailable. */
  refund(betId: bigint): Bet {
    const bet = this.bets.get(betId);
    if (!bet) throw new CasinoError("UnknownBet");
    if (bet.status !== "pending") throw new CasinoError("BetNotPending");
    if (this.currentRound() < bet.round + REFUND_AFTER_ROUNDS) throw new CasinoError("TooEarlyForRefund");
    if (this.beacon.roundIfPublished(bet.round, this.now())) throw new CasinoError("RoundAlreadyPublished");
    this.lockedLiability -= bet.locked;
    this.houseBalance += bet.locked;
    this.balances.set(bet.player, this.balanceOf(bet.player) + bet.amount);
    bet.status = "refunded";
    this.emit({ type: "SpinRefunded", betId, player: bet.player, amount: bet.amount });
    return bet;
  }

  cashout(player: string): bigint {
    const amount = this.balanceOf(player);
    if (amount === 0n) throw new CasinoError("NothingToCashOut");
    this.balances.set(this.key(player), 0n);
    this.faucet(player, amount);
    this.emit({ type: "CashedOut", player: this.key(player), amount });
    return amount;
  }
}
