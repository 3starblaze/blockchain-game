import { describe, expect, it } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { SimulatedBackend } from "@/backend";
import { useSlotMachine } from "./useSlotMachine";

const ETH = 10n ** 18n;

function setup() {
  const backend = new SimulatedBackend({ periodSeconds: 0.05, relayDelayMs: 0, secret: "0x42" });
  return renderHook(() => useSlotMachine(backend));
}

describe("useSlotMachine", () => {
  it("loads the state of the simulated casino", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.state).not.toBeNull());
    expect(result.current.state?.casinoBalance).toBe(ETH);
    expect(result.current.phase).toBe("idle");
  });

  it("runs a full spin: placing, waiting, revealing, idle", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.state).not.toBeNull());

    act(() => void result.current.spin());
    expect(result.current.spinning).toBe(true);
    await waitFor(() => expect(result.current.phase).toBe("revealing"));
    const stage = result.current.stageResult!;
    expect(stage.stops).toHaveLength(3);

    // The stage calls these when the reels land and the celebration ends.
    act(() => result.current.onLanded(stage.wins, stage.tier));
    act(() => result.current.onRevealDone());

    expect(result.current.phase).toBe("idle");
    expect(result.current.spinning).toBe(false);
    expect(result.current.history).toHaveLength(1);
    const rec = result.current.history[0];
    expect(rec.stops).toEqual(stage.stops);
    await waitFor(() => expect(result.current.state?.casinoBalance).toBe(ETH - rec.amount + rec.payout));
    expect(result.current.ledger.map((e) => e.kind)).toEqual(["house-funded", "deposit", "bet-placed", "bet-settled"]);
  });

  it("lands the reels with no win when the bet fails", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.state).not.toBeNull());
    act(() => result.current.setBet(5n * ETH));
    // The bet is above the limit. The effect clamps it, so set it after the clamp.
    await waitFor(() => expect(result.current.bet).toBe(ETH / 10n));
    await act(async () => {
      await result.current.cashout();
    });
    await act(async () => {
      await result.current.spin();
    });
    expect(result.current.phase).toBe("revealing");
    expect(result.current.stageResult?.wins).toEqual([]);
    act(() => result.current.onRevealDone());
    expect(result.current.history).toHaveLength(0);
  });
});
