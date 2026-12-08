import { describe, expect, it } from "vitest";
import { ledgerEntryFromEvent } from "./ledger";

describe("ledgerEntryFromEvent", () => {
  it("sends a win to the player balance", () => {
    const e = ledgerEntryFromEvent({ type: "SpinSettled", betId: 1n, player: "0x1", payout: 5n, stops: [0, 0, 0], totalMultiplier: 500 });
    expect(e.to).toBe("Player casino balance");
    expect(e.note).toMatch(/won 5x/);
  });

  it("sends a loss to the bankroll", () => {
    const e = ledgerEntryFromEvent({ type: "SpinSettled", betId: 1n, player: "0x1", payout: 0n, stops: [0, 0, 0], totalMultiplier: 0 });
    expect(e.to).toBe("House bankroll");
  });

  it("names the wallets in a cashout", () => {
    const e = ledgerEntryFromEvent({ type: "CashedOut", player: "0x1", amount: 3n });
    expect([e.from, e.to]).toEqual(["Player casino balance", "Player wallet"]);
  });
});
