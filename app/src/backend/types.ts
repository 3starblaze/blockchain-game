import type { Hex } from "viem";
import type { SpinOutcome } from "@zodiac/game-core";

export type BackendKind = "simulated" | "ethereum";

/** One move of money, for the ledger view. */
export interface LedgerEntry {
  id: string;
  time: number;
  kind:
    | "house-funded"
    | "house-withdrawn"
    | "deposit"
    | "bet-placed"
    | "bet-settled"
    | "bet-refunded"
    | "cashout";
  /** Where the money comes from, for example "Player wallet". */
  from: string;
  /** Where the money goes, for example "Casino balance". */
  to: string;
  amount: bigint;
  note?: string;
  txHash?: Hex;
}

export interface BackendState {
  player: string;
  /** ETH in the player wallet, outside the casino. */
  walletBalance: bigint;
  /** ETH that the player has in the casino contract. */
  casinoBalance: bigint;
  /** Free bankroll of the casino. */
  houseBalance: bigint;
  /** Bankroll that is locked for open bets. */
  lockedLiability: bigint;
  minBet: bigint;
  maxBet: bigint;
  isOwner: boolean;
  /** Address of the casino owner. */
  owner: string;
  latestRound: number;
}

export interface PlacedBet {
  betId: bigint;
  round: number;
  amount: bigint;
  txHash?: Hex;
  /** Block containing the placement receipt, when known. */
  blockNumber?: bigint;
}

/** Recheck an existing placement without asking the wallet for another stake. */
export type ResumeSpin = () => Promise<PlacedBet>;

export interface SettledSpin extends PlacedBet {
  randomness: Hex;
  outcome: SpinOutcome;
}

export type SettlementStatus =
  | { phase: "waiting-round"; round: number; latestRound: number; secondsLeft: number }
  | { phase: "publishing" }
  | { phase: "refundable" }
  | { phase: "settling" };

/**
 * The app talks to the casino only through this interface.
 * The simulated backend runs in the browser. The Ethereum backend uses MetaMask.
 */
export interface SlotBackend {
  readonly kind: BackendKind;
  readonly label: string;
  connect(): Promise<string>;
  getState(): Promise<BackendState>;
  deposit(amount: bigint): Promise<void>;
  cashout(): Promise<bigint>;
  spin(amount: bigint): Promise<PlacedBet>;
  recoverSpins?(): Promise<ResumeSpin[]>;
  waitForSettlement(bet: PlacedBet, onStatus?: (s: SettlementStatus) => void, signal?: AbortSignal): Promise<SettledSpin>;
  /** Available on chain when a draw has not been posted by the timeout. */
  refund?(betId: bigint): Promise<void>;
  fundHouse(amount: bigint): Promise<void>;
  withdrawHouse(amount: bigint): Promise<void>;
  /** Calls the listener for each new ledger entry. Returns a function that stops the listener. */
  subscribe(listener: (entry: LedgerEntry) => void): () => void;
  /** Ledger entries so far, oldest first. */
  ledger(): LedgerEntry[];
  dispose?(): void;
}

export class BackendError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "BackendError";
  }
}

/** A stake was submitted, but its receipt is not yet available. Retry only reads that receipt. */
export class PlacementPendingError extends BackendError {
  constructor(public readonly txHash: Hex, public readonly retry: ResumeSpin) {
    super(`Placement transaction ${txHash} is awaiting confirmation. Retry to check it.`, "PlacementPending");
    this.name = "PlacementPendingError";
  }
}

/** Messages for the error codes of the contract and of the simulated casino. */
export const ERROR_MESSAGES: Record<string, string> = {
  BetOutOfRange: "The bet is outside the table limits.",
  InsufficientBalance: "Your casino balance is too low. Deposit more ETH.",
  InsufficientHouseBalance: "The casino bankroll cannot cover this bet.",
  InsufficientWallet: "Your wallet does not have enough ETH.",
  NothingToCashOut: "Your casino balance is zero.",
  NotOwner: "Only the casino owner can do this.",
  ZeroAmount: "The amount must be more than zero.",
  RoundNotPublished: "The drand round is not on chain yet.",
  RoundAlreadyPublished: "The draw was published. The bet can now be settled.",
  TooEarlyForRefund: "The chain has not reached the refund deadline yet.",
};

export function errorMessage(err: unknown): string {
  if (err instanceof BackendError) return err.message;
  const text = err instanceof Error ? err.message : String(err);
  for (const [code, msg] of Object.entries(ERROR_MESSAGES)) if (text.includes(code)) return msg;
  if (text.includes("User rejected") || text.includes("denied")) return "You rejected the transaction in the wallet.";
  return text.split("\n")[0].slice(0, 200);
}
