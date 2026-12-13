import { describe, expect, it } from "vitest";
import { ledgerEntryFromEvent } from "./ledger";

describe("ledgerEntryFromEvent", () => {
  it("sends a win to the player balance", () => {
    const e = ledgerEntryFromEvent({ type: "SpinSettled", betId: 1n, player: "0x1", payout: 5n, stops: [0, 0, 0], totalMultiplier: 500 });
    expect(e.to).toBe("Player casino balance");
    expect(e.note).toMatch(/returned 5x/);
  });

  it("reports a partial return without calling it a win", () => {
    const e = ledgerEntryFromEvent({ type: "SpinSettled", betId: 1n, player: "0x1", payout: 5n, stops: [0, 0, 0], totalMultiplier: 50 });
    expect(e.note).toContain("returned 0.5x");
    expect(e.note).not.toContain("won");
  });

  it("shows a zero player payout when the stake goes to the house", () => {
    const e = ledgerEntryFromEvent({ type: "SpinSettled", betId: 1n, player: "0x1", payout: 0n, stops: [0, 0, 0], totalMultiplier: 0 });
    expect(e.to).toBe("Player casino balance");
    expect(e.amount).toBe(0n);
    expect(e.note).toMatch(/stake and the reserve go to the bankroll/);
  });

  it("names the wallets in a cashout", () => {
    const e = ledgerEntryFromEvent({ type: "CashedOut", player: "0x1", amount: 3n });
    expect([e.from, e.to]).toEqual(["Player casino balance", "Player wallet"]);
  });
});
