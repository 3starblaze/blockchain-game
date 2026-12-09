import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { LineWin, Stops } from "@zodiac/game-core";
import { sfx } from "@/audio/sfx";
import { shouldAnticipate } from "@/game/anticipation";
import { winTier, type WinTier } from "@/game/winTier";
import type { MachinePhase, SpinRecord } from "@/game/types";
import { formatEth } from "@/lib/format";
import { errorMessage, type BackendState, type LedgerEntry, type PlacedBet, type SettlementStatus, type SlotBackend } from "@/backend";
import type { StageResult } from "@/stage/SlotStage";

const HISTORY_LIMIT = 30;

/**
 * The game loop. It connects the backend, the PixiJS stage and the sounds.
 *
 * Phases: idle -> placing (the bet transaction) -> waiting (for the drand round)
 * -> revealing (the reels stop and the win shows) -> idle.
 */
export function useSlotMachine(backend: SlotBackend) {
  const [phase, setPhase] = useState<MachinePhase>("idle");
  const [state, setState] = useState<BackendState | null>(null);
  const [connected, setConnected] = useState(backend.kind === "simulated");
  const [bet, setBet] = useState<bigint>(10n ** 16n);
  const [placed, setPlaced] = useState<PlacedBet | null>(null);
  const [settlement, setSettlement] = useState<SettlementStatus | null>(null);
  const [stageResult, setStageResult] = useState<StageResult | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [anticipate, setAnticipate] = useState(false);
  const [history, setHistory] = useState<SpinRecord[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>(() => backend.ledger());
  const [lastStops, setLastStops] = useState<Stops>([0, 0, 0]);
  const [autoSpins, setAutoSpins] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef<SpinRecord | null>(null);
  const abort = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    try {
      setState(await backend.getState());
    } catch {
      /* not connected yet */
    }
  }, [backend]);

  useEffect(() => {
    setLedger(backend.ledger());
    const stop = backend.subscribe((e) => setLedger((l) => [...l, e]));
    if (backend.kind === "simulated") void refresh();
    return () => {
      stop();
      abort.current?.abort();
    };
  }, [backend, refresh]);

  // Keep the round number and the balances fresh.
  useEffect(() => {
    if (!connected) return;
    const id = setInterval(refresh, 2000);
    return () => clearInterval(id);
  }, [connected, refresh]);

  // Keep the bet inside the table limits.
  useEffect(() => {
    if (!state) return;
    if (bet < state.minBet) setBet(state.minBet);
    if (bet > state.maxBet) setBet(state.maxBet);
  }, [state, bet]);

  const connect = useCallback(async () => {
    try {
      await backend.connect();
      setConnected(true);
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }, [backend, refresh]);

  const spin = useCallback(async () => {
    if (phase !== "idle" || !connected) return;
    sfx.unlock();
    sfx.click();
    sfx.spinStart();
    sfx.startSpinLoop();
    setStageResult(null);
    setAnticipate(false);
    setSettlement(null);
    setSpinning(true);
    setPhase("placing");
    abort.current = new AbortController();
    try {
      const p = await backend.spin(bet);
      setPlaced(p);
      setPhase("waiting");
      void refresh();
      const settled = await backend.waitForSettlement(p, setSettlement, abort.current.signal);
      const o = settled.outcome;
      const tier = winTier(o.totalMultiplier);
      pending.current = {
        betId: settled.betId,
        round: settled.round,
        amount: settled.amount,
        payout: o.payout,
        totalMultiplier: o.totalMultiplier,
        stops: o.stops,
        grid: o.grid,
        wins: o.wins,
        randomness: settled.randomness,
        seed: o.seed,
        tier,
        time: Date.now(),
        txHash: p.txHash,
      };
      setAnticipate(shouldAnticipate(o.stops));
      setStageResult({ stops: o.stops, wins: o.wins, tier, amountText: `+${formatEth(o.payout)} ETH` });
      setLastStops(o.stops);
      setPhase("revealing");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      sfx.stopSpinLoop();
      sfx.error();
      toast.error(errorMessage(err));
      setAutoSpins(0);
      pending.current = null;
      // Land the reels where they were, with no win.
      setStageResult({ stops: lastStops, wins: [], tier: "none", amountText: "" });
      setPhase("revealing");
    }
  }, [phase, connected, backend, bet, refresh, lastStops]);

  const onReelStop = useCallback((reel: number) => sfx.reelStop(reel), []);
  const onAnticipation = useCallback(() => sfx.anticipation(), []);

  const onLanded = useCallback((wins: LineWin[], tier: WinTier) => {
    sfx.stopSpinLoop();
    if (!pending.current) return;
    if (wins.length === 0) {
      sfx.lose();
      return;
    }
    sfx.win(tier);
    // Coin ticks, like a counter that rolls up.
    const ticks = tier === "small" ? 5 : tier === "big" ? 14 : 26;
    for (let i = 0; i < ticks; i++) setTimeout(() => sfx.coin(1 + i / ticks), 300 + i * 60);
  }, []);

  const onRevealDone = useCallback(() => {
    const record = pending.current;
    pending.current = null;
    if (record) setHistory((h) => [record, ...h].slice(0, HISTORY_LIMIT));
    setSpinning(false);
    setPlaced(null);
    setSettlement(null);
    setPhase("idle");
    void refresh();
    setAutoSpins((n) => Math.max(0, n - 1));
  }, [refresh]);

  // Auto spin: start the next spin when the machine is idle again.
  const spinRef = useRef(spin);
  spinRef.current = spin;
  useEffect(() => {
    if (autoSpins > 0 && phase === "idle") {
      const id = setTimeout(() => void spinRef.current(), 450);
      return () => clearTimeout(id);
    }
  }, [autoSpins, phase]);

  const run = useCallback(
    async (fn: () => Promise<unknown>, ok?: string) => {
      setBusy(true);
      try {
        sfx.unlock();
        await fn();
        sfx.transfer();
        if (ok) toast.success(ok);
      } catch (err) {
        sfx.error();
        toast.error(errorMessage(err));
      } finally {
        setBusy(false);
        void refresh();
      }
    },
    [refresh],
  );

  return {
    backend,
    phase,
    state,
    connected,
    bet,
    setBet,
    placed,
    settlement,
    stageResult,
    spinning,
    anticipate,
    history,
    ledger,
    lastStops,
    autoSpins,
    setAutoSpins,
    busy,
    connect,
    spin,
    onReelStop,
    onAnticipation,
    onLanded,
    onRevealDone,
    deposit: (amount: bigint) => run(() => backend.deposit(amount), `Deposited ${formatEth(amount)} ETH`),
    cashout: () => run(() => backend.cashout(), "Cashed out to your wallet"),
    fundHouse: (amount: bigint) => run(() => backend.fundHouse(amount), `Added ${formatEth(amount)} ETH to the bankroll`),
    withdrawHouse: (amount: bigint) => run(() => backend.withdrawHouse(amount), `Took ${formatEth(amount)} ETH from the bankroll`),
  };
}

export type SlotMachine = ReturnType<typeof useSlotMachine>;
