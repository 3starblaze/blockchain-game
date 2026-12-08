import { describe, expect, it } from "vitest";
import { QUICKNET, resolveSpin, timeOfRound } from "@zodiac/game-core";
import { SimulatedBackend, SIM_PLAYER } from "./simulated";
import { BackendError, errorMessage, type SettlementStatus } from "./types";

const ETH = 10n ** 18n;

function make() {
  let t = timeOfRound(QUICKNET, 5000) + 0.1;
  const backend = new SimulatedBackend({ now: () => t, secret: "0x01", relayDelayMs: 0, periodSeconds: 1 });
  return { backend, tick: (s: number) => (t += s) };
}

describe("SimulatedBackend", () => {
  it("starts with a funded house and a player deposit", async () => {
    const { backend } = make();
    const s = await backend.getState();
    expect(s.player).toBe(SIM_PLAYER);
    expect(s.houseBalance).toBe(100n * ETH);
    expect(s.casinoBalance).toBe(1n * ETH);
    expect(s.walletBalance).toBe(9n * ETH);
    expect(backend.ledger().map((e) => e.kind)).toEqual(["house-funded", "deposit"]);
  });

  it("settles a spin with the game-core result after the round", async () => {
    const { backend, tick } = make();
    const bet = await backend.spin(ETH / 100n);
    const statuses: SettlementStatus["phase"][] = [];
    const promise = backend.waitForSettlement(bet, (s) => {
      statuses.push(s.phase);
      if (s.phase === "waiting-round") tick(1);
    });
    const settled = await promise;
    const expected = resolveSpin(backend.beacon.round(bet.round).randomness, bet.betId, bet.amount);
    expect(settled.outcome).toEqual(expected);
    expect(statuses).toContain("waiting-round");
    expect(statuses.at(-1)).toBe("settling");
    const s = await backend.getState();
    expect(s.casinoBalance).toBe(ETH - ETH / 100n + expected.payout);
    expect(s.lockedLiability).toBe(0n);
  });

  it("turns casino errors into BackendError with a message", async () => {
    const { backend } = make();
    await expect(backend.spin(1n)).rejects.toBeInstanceOf(BackendError);
    await backend.spin(1n).catch((e) => expect(errorMessage(e)).toMatch(/table limits/));
  });

  it("lets the owner fund and withdraw the house", async () => {
    const { backend } = make();
    await backend.fundHouse(5n * ETH);
    await backend.withdrawHouse(2n * ETH);
    expect((await backend.getState()).houseBalance).toBe(103n * ETH);
    expect(backend.ownerWalletBalance()).toBe(897n * ETH);
  });

  it("sends ledger entries to listeners", async () => {
    const { backend } = make();
    const kinds: string[] = [];
    const stop = backend.subscribe((e) => kinds.push(e.kind));
    await backend.cashout();
    stop();
    await backend.deposit(ETH);
    expect(kinds).toEqual(["cashout"]);
  });
});
