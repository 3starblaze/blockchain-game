import { beforeEach, describe, expect, it } from "vitest";
import { CasinoError, LocalBeacon, QUICKNET, REFUND_AFTER_ROUNDS, SimulatedCasino, maxPayoutFor, timeOfRound } from "../src";

const ETH = 10n ** 18n;
const OWNER = "0xOwner";
const ALICE = "0xAlice";

function setup(available = true) {
  let t = timeOfRound(QUICKNET, 1000);
  const beacon = new LocalBeacon("0xbeef");
  const casino = new SimulatedCasino({
    owner: OWNER,
    beacon: {
      latestRound: (time) => beacon.latestRound(time),
      roundIfPublished: (round, time) => available ? beacon.roundIfPublished(round, time) : null,
    },
    now: () => t,
  });
  casino.faucet(OWNER, 100n * ETH);
  casino.faucet(ALICE, 10n * ETH);
  casino.fundHouse(OWNER, 50n * ETH);
  casino.deposit(ALICE, 1n * ETH);
  return {
    casino,
    publish: () => { available = true; },
    advance: (rounds: number) => {
      t += rounds * QUICKNET.period;
    },
  };
}

function totalMoney(c: SimulatedCasino) {
  let wallets = 0n;
  for (const v of c.wallets.values()) wallets += v;
  return wallets + c.snapshot().contractBalance;
}

describe("SimulatedCasino", () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it("moves ETH from wallet to casino balance on deposit", () => {
    expect(ctx.casino.walletOf(ALICE)).toBe(9n * ETH);
    expect(ctx.casino.balanceOf(ALICE)).toBe(1n * ETH);
  });

  it("locks the bankroll for the highest possible win", () => {
    const bet = ctx.casino.spin(ALICE, ETH / 100n);
    expect(bet.locked).toBe(maxPayoutFor(ETH / 100n) - ETH / 100n);
    expect(ctx.casino.lockedLiability).toBe(bet.locked);
    expect(ctx.casino.houseBalance).toBe(50n * ETH - bet.locked);
  });

  it("does not settle before the round is published", () => {
    const bet = ctx.casino.spin(ALICE, ETH / 100n);
    expect(() => ctx.casino.settle(bet.id)).toThrow(CasinoError);
    ctx.advance(2);
    expect(ctx.casino.settle(bet.id).status).toBe("settled");
  });

  it("never creates or loses money over many spins", () => {
    const start = totalMoney(ctx.casino);
    for (let i = 0; i < 300; i++) {
      const bet = ctx.casino.spin(ALICE, ETH / 1000n);
      ctx.advance(2);
      ctx.casino.settle(bet.id);
      expect(totalMoney(ctx.casino)).toBe(start);
      expect(ctx.casino.lockedLiability).toBe(0n);
    }
    ctx.casino.cashout(ALICE);
    expect(totalMoney(ctx.casino)).toBe(start);
  });

  it("refunds a bet after the timeout", () => {
    ctx = setup(false);
    const start = totalMoney(ctx.casino);
    const bet = ctx.casino.spin(ALICE, ETH / 100n);
    expect(() => ctx.casino.refund(bet.id)).toThrow("TooEarlyForRefund");
    ctx.advance(REFUND_AFTER_ROUNDS + 2);
    ctx.casino.refund(bet.id);
    expect(ctx.casino.balanceOf(ALICE)).toBe(1n * ETH);
    expect(ctx.casino.houseBalance).toBe(50n * ETH);
    expect(ctx.casino.lockedLiability).toBe(0n);
    expect(totalMoney(ctx.casino)).toBe(start);
    expect(() => ctx.casino.refund(bet.id)).toThrow("BetNotPending");
    expect(() => ctx.casino.settle(bet.id)).toThrow("BetNotPending");
  });

  it("settles a round published after the timeout instead of refunding", () => {
    ctx = setup(false);
    const start = totalMoney(ctx.casino);
    const bet = ctx.casino.spin(ALICE, ETH / 100n);
    ctx.advance(REFUND_AFTER_ROUNDS + 2);
    ctx.publish();
    const before = ctx.casino.snapshot();
    expect(() => ctx.casino.refund(bet.id)).toThrow("RoundAlreadyPublished");
    expect(ctx.casino.snapshot()).toEqual(before);
    expect(bet.status).toBe("pending");
    const result = ctx.casino.settle(bet.id);
    const payout = result.outcome!.payout;
    expect(ctx.casino.balanceOf(ALICE)).toBe(ETH - bet.amount + payout);
    expect(ctx.casino.houseBalance).toBe(before.houseBalance + bet.locked + bet.amount - payout);
    expect(ctx.casino.lockedLiability).toBe(0n);
    expect(totalMoney(ctx.casino)).toBe(start);
    expect(() => ctx.casino.refund(bet.id)).toThrow("BetNotPending");
    expect(() => ctx.casino.settle(bet.id)).toThrow("BetNotPending");
  });

  it("validates bet limits", () => {
    const beacon = new LocalBeacon("0x01");
    const max = (1n << 96n) - 1n;
    for (const [minBet, maxBet] of [[0n, 1n], [-1n, 1n], [2n, 1n], [1n, max + 1n]]) {
      expect(() => new SimulatedCasino({ owner: OWNER, beacon, minBet, maxBet })).toThrow("BetOutOfRange");
    }
    expect(new SimulatedCasino({ owner: OWNER, beacon, minBet: 1n, maxBet: max }).maxBet).toBe(max);
  });

  it("rejects bets outside the limits and bets the house cannot cover", () => {
    expect(() => ctx.casino.spin(ALICE, 1n)).toThrow("BetOutOfRange");
    const small = new SimulatedCasino({ owner: OWNER, beacon: new LocalBeacon("0x01") });
    small.faucet(ALICE, ETH);
    small.deposit(ALICE, ETH);
    expect(() => small.spin(ALICE, ETH / 100n)).toThrow("InsufficientHouseBalance");
  });

  it("lets only the owner take money from the house", () => {
    expect(() => ctx.casino.withdrawHouse(ALICE, 1n)).toThrow("NotOwner");
    ctx.casino.withdrawHouse(OWNER, 10n * ETH);
    expect(ctx.casino.walletOf(OWNER)).toBe(60n * ETH);
  });

  it("cashes out the whole balance", () => {
    expect(ctx.casino.cashout(ALICE)).toBe(1n * ETH);
    expect(ctx.casino.walletOf(ALICE)).toBe(10n * ETH);
    expect(() => ctx.casino.cashout(ALICE)).toThrow("NothingToCashOut");
  });

  it("records events in order", () => {
    const bet = ctx.casino.spin(ALICE, ETH / 100n);
    ctx.advance(2);
    ctx.casino.settle(bet.id);
    expect(ctx.casino.events.map((e) => e.type)).toEqual(["HouseFunded", "Deposited", "SpinRequested", "SpinSettled"]);
  });
});
