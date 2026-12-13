import { describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { PlacementPendingError, SimulatedBackend } from "@/backend";
import { sfx } from "@/audio/sfx";
import { WIN_RECORD } from "@/components/game/fixtures";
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

  it("does not place an unaffordable bet", async () => {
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
    expect(result.current.phase).toBe("idle");
    expect(result.current.stageResult).toBeNull();
    expect(result.current.history).toHaveLength(0);
  });

  it("keeps a placed bet pending and retries settlement without a second stake", async () => {
    const backend = new SimulatedBackend({ periodSeconds: 0.05, relayDelayMs: 0, secret: "0x42" });
    const spin = vi.spyOn(backend, "spin");
    const original = backend.waitForSettlement.bind(backend);
    const wait = vi.spyOn(backend, "waitForSettlement").mockRejectedValueOnce(new Error("RPC offline"))
      .mockImplementation(original);
    const { result } = renderHook(() => useSlotMachine(backend));
    await waitFor(() => expect(result.current.state).not.toBeNull());
    act(() => { result.current.setAutoSpins(2); void result.current.spin(); });
    await waitFor(() => expect(result.current.phase).toBe("pending"));
    const placed = result.current.placed;
    expect(placed).not.toBeNull();
    expect(result.current.autoSpins).toBe(0);
    expect(result.current.history).toHaveLength(0);
    act(() => result.current.onRevealDone());
    expect(result.current.phase).toBe("pending");
    expect(result.current.spinning).toBe(false);
    act(() => result.current.retrySettlement());
    await waitFor(() => expect(result.current.phase).toBe("revealing"));
    expect(spin).toHaveBeenCalledTimes(1);
    expect(wait).toHaveBeenCalledTimes(2);
    expect(wait.mock.calls[1][0]).toEqual(placed);
    act(() => result.current.onRevealDone());
    expect(result.current.history).toHaveLength(1);
  });

  it("rechecks an unconfirmed placement without sending a second stake", async () => {
    const backend = new SimulatedBackend({ periodSeconds: 0.05, relayDelayMs: 0, secret: "0x42" });
    const original = backend.spin.bind(backend);
    const hash = `0x${"ab".repeat(32)}` as const;
    const retry = vi.fn();
    const spin = vi.spyOn(backend, "spin").mockImplementation(async (amount) => {
      const placed = await original(amount);
      retry.mockRejectedValueOnce(new PlacementPendingError(hash, retry)).mockResolvedValue(placed);
      throw new PlacementPendingError(hash, retry);
    });
    const { result } = renderHook(() => useSlotMachine(backend));
    await waitFor(() => expect(result.current.state).not.toBeNull());
    act(() => void result.current.spin());
    await waitFor(() => expect(result.current.phase).toBe("pending"));
    expect(result.current.placed).toBeNull();
    act(() => { result.current.onRevealDone(); result.current.retrySettlement(); });
    await waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.phase).toBe("pending"));
    act(() => { result.current.onRevealDone(); result.current.retrySettlement(); });
    await waitFor(() => expect(result.current.phase).toBe("revealing"));
    expect(retry).toHaveBeenCalledTimes(2);
    expect(spin).toHaveBeenCalledTimes(1);
    expect(result.current.placed).not.toBeNull();
  });

  it("blocks duplicate connect requests and reports busy", async () => {
    const backend = new SimulatedBackend();
    let finish!: (account: string) => void;
    const connect = vi.spyOn(backend, "connect").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const { result } = renderHook(() => useSlotMachine(backend));
    act(() => { void result.current.connect(); void result.current.connect(); });
    expect(connect).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBe(true);
    await act(async () => { finish("player"); });
    expect(result.current.busy).toBe(false);
  });

  it.each([["below stake", 5n, "none", ""], ["break even", 10n, "none", ""], ["profit", 15n, "small", "+0.005 ETH"]])(
    "shows net profit and suppresses win sounds for %s",
    async (_label, payoutUnits, tier, text) => {
      const backend = new SimulatedBackend({ periodSeconds: 0.05, relayDelayMs: 0, secret: "0x42" });
      const original = backend.waitForSettlement.bind(backend);
      vi.spyOn(backend, "waitForSettlement").mockImplementation(async (...args) => {
        const settled = await original(...args);
        return { ...settled, outcome: { ...settled.outcome, payout: payoutUnits * 10n ** 15n, totalMultiplier: Number(payoutUnits) * 10 } };
      });
      const win = vi.spyOn(sfx, "win");
      const coin = vi.spyOn(sfx, "coin");
      const { result, unmount } = renderHook(() => useSlotMachine(backend));
      await waitFor(() => expect(result.current.state).not.toBeNull());
      act(() => void result.current.spin());
      await waitFor(() => expect(result.current.phase).toBe("revealing"));
      expect(result.current.stageResult?.tier).toBe(tier);
      expect(result.current.stageResult?.amountText).toBe(text);
      vi.useFakeTimers();
      try {
        act(() => result.current.onLanded(WIN_RECORD.wins, result.current.stageResult!.tier));
        expect(win).toHaveBeenCalledTimes(tier === "none" ? 0 : 1);
        unmount();
        vi.advanceTimersByTime(2000);
        expect(coin).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
        win.mockRestore();
        coin.mockRestore();
      }
    },
  );
});
