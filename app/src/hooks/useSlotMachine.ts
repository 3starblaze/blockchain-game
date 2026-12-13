import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { LineWin, Stops } from "@zodiac/game-core";
import { sfx } from "@/audio/sfx";
import { shouldAnticipate } from "@/game/anticipation";
import { availableForBet } from "@/game/funding";
import { winTier, type WinTier } from "@/game/winTier";
import type { MachinePhase, SpinRecord } from "@/game/types";
import { formatEth } from "@/lib/format";
import {
  BackendError, PlacementPendingError, errorMessage, type BackendState, type LedgerEntry,
  type PlacedBet, type ResumeSpin, type SettlementStatus, type SlotBackend,
} from "@/backend";
import type { StageResult } from "@/stage/SlotStage";

const HISTORY_LIMIT = 30;

/**
 * The game loop. It connects the backend, the PixiJS stage and the sounds.
 *
 * Phases: idle -> placing (the bet transaction) -> waiting (for the drand round)
 * -> revealing (the reels stop and the result shows) -> idle.
 * A failed receipt or settlement check pauses at pending until the player retries.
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
  const [recoveries, setRecoveries] = useState<ResumeSpin[]>([]);
  const pending = useRef<SpinRecord | null>(null);
  const coinTimers = useRef<number[]>([]);
  const abort = useRef<AbortController | null>(null);
  const active = useRef(false);
  const connecting = useRef(false);
  const placementRetry = useRef<ResumeSpin | null>(null);
  const phaseRef = useRef<MachinePhase>("idle");
  const stoppingPending = useRef(false);
  const generation = useRef(0);
  const changePhase = useCallback((next: MachinePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const refresh = useCallback(async () => {
    const version = generation.current;
    try {
      const next = await backend.getState();
      if (version === generation.current) setState(next);
    } catch {
      /* not connected yet */
    }
  }, [backend]);

  useEffect(() => {
    generation.current++;
    active.current = false;
    connecting.current = false;
    placementRetry.current = null;
    phaseRef.current = "idle";
    stoppingPending.current = false;
    pending.current = null;
    setPhase("idle");
    setPlaced(null);
    setSettlement(null);
    setStageResult(null);
    setSpinning(false);
    setBusy(false);
    setRecoveries([]);
    setAutoSpins(0);
    setState(null);
    setConnected(backend.kind === "simulated");
    setLedger(backend.ledger());
    const stop = backend.subscribe((e) => setLedger((l) => [...l, e]));
    if (backend.kind === "simulated") void refresh();
    return () => {
      stop();
      abort.current?.abort();
      coinTimers.current.forEach((id) => window.clearTimeout(id));
      generation.current++;
      backend.dispose?.();
      sfx.stopSpinLoop();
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
    if (connecting.current || active.current || phaseRef.current !== "idle") return;
    connecting.current = true;
    setBusy(true);
    const version = generation.current;
    try {
      await backend.connect();
      if (version !== generation.current) return;
      const resume = await backend.recoverSpins?.();
      if (version !== generation.current) return;
      if (resume?.length) setRecoveries(resume);
      setConnected(true);
      await refresh();
    } catch (err) {
      if (version === generation.current) {
        backend.dispose?.();
        toast.error(errorMessage(err));
      }
    } finally {
      if (version === generation.current) {
        connecting.current = false;
        setBusy(false);
      }
    }
  }, [backend, refresh]);

  const settle = useCallback(async (p: PlacedBet, controller: AbortController, version: number) => {
    try {
      const settled = await backend.waitForSettlement(p, (status) => {
        if (!controller.signal.aborted && version === generation.current) setSettlement(status);
      }, controller.signal);
      if (controller.signal.aborted || version !== generation.current) return;
      const o = settled.outcome;
      const tier = o.payout > p.amount ? winTier(o.totalMultiplier) : "none";
      pending.current = {
        betId: settled.betId, round: settled.round, amount: settled.amount, payout: o.payout,
        totalMultiplier: o.totalMultiplier, stops: o.stops, grid: o.grid, wins: o.wins,
        randomness: settled.randomness, seed: o.seed, tier, time: Date.now(), txHash: p.txHash,
      };
      setAnticipate(shouldAnticipate(o.stops));
      setStageResult({ stops: o.stops, wins: o.wins, tier, amountText: tier === "none" ? "" : `+${formatEth(o.payout - p.amount)} ETH` });
      setLastStops(o.stops);
      changePhase("revealing");
    } catch (err) {
      if (controller.signal.aborted || version !== generation.current || (err as Error)?.name === "AbortError") return;
      sfx.stopSpinLoop();
      setAutoSpins(0);
      pending.current = null;
      setSettlement(null);
      // Stop at the previous positions without manufacturing an outcome.
      stoppingPending.current = true;
      setStageResult({ stops: lastStops, wins: [], tier: "none", amountText: "" });
      if (err instanceof BackendError && err.code === "BetRefunded") {
        toast.success("The stake was refunded to your casino balance.");
        setPlaced(null);
        changePhase("revealing");
      } else {
        sfx.error();
        toast.error(errorMessage(err));
        changePhase("pending");
      }
    } finally {
      if (version === generation.current) active.current = false;
    }
  }, [backend, changePhase, lastStops]);

  const completePlacement = useCallback(async (place: () => Promise<PlacedBet>, controller: AbortController, version: number) => {
    try {
      const p = await place();
      if (controller.signal.aborted || version !== generation.current) return;
      placementRetry.current = null;
      setPlaced(p);
      changePhase("waiting");
      void refresh();
      await settle(p, controller, version);
    } catch (err) {
      if (controller.signal.aborted || version !== generation.current || (err as Error)?.name === "AbortError") return;
      sfx.stopSpinLoop();
      sfx.error();
      toast.error(errorMessage(err));
      setAutoSpins(0);
      pending.current = null;
      setStageResult({ stops: lastStops, wins: [], tier: "none", amountText: "" });
      if (err instanceof PlacementPendingError) {
        placementRetry.current = err.retry;
        stoppingPending.current = true;
        changePhase("pending");
      } else {
        placementRetry.current = null;
        changePhase("revealing");
      }
      active.current = false;
    }
  }, [changePhase, lastStops, refresh, settle]);

  const startSpin = useCallback((place: () => Promise<PlacedBet>, phase: "placing" | "recovering") => {
    active.current = true;
    sfx.spinStart();
    sfx.startSpinLoop();
    setStageResult(null);
    setAnticipate(false);
    setSettlement(null);
    setSpinning(true);
    changePhase(phase);
    const controller = new AbortController();
    abort.current = controller;
    return completePlacement(place, controller, generation.current);
  }, [changePhase, completePlacement]);

  // Only process the next open bet once the previous reveal has finished.
  useEffect(() => {
    if (!connected || busy || phase !== "idle" || active.current || !recoveries.length) return;
    const [resume, ...rest] = recoveries;
    setRecoveries(rest);
    void startSpin(resume, "recovering");
  }, [connected, busy, phase, recoveries, startSpin]);

  const spin = useCallback(async () => {
    if (phaseRef.current !== "idle" || !connected || active.current || connecting.current || recoveries.length) return;
    if (!state || bet < state.minBet || bet > state.maxBet || bet > availableForBet(state, backend.kind)) {
      setAutoSpins(0);
      return;
    }
    sfx.unlock();
    sfx.click();
    await startSpin(() => backend.spin(bet), "placing");
  }, [connected, state, backend, bet, startSpin, recoveries]);

  const retrySettlement = useCallback(() => {
    if (phaseRef.current !== "pending" || (!placed && !placementRetry.current) || active.current || stoppingPending.current) return;
    active.current = true;
    setStageResult(null);
    setAnticipate(false);
    setSpinning(true);
    sfx.startSpinLoop();
    changePhase(placed ? "waiting" : "recovering");
    const controller = new AbortController();
    abort.current = controller;
    if (placed) void settle(placed, controller, generation.current);
    else if (placementRetry.current) void completePlacement(placementRetry.current, controller, generation.current);
  }, [placed, settle, completePlacement, changePhase]);

  const onReelStop = useCallback((reel: number) => sfx.reelStop(reel), []);
  const onAnticipation = useCallback(() => sfx.anticipation(), []);

  const onLanded = useCallback((wins: LineWin[], tier: WinTier) => {
    sfx.stopSpinLoop();
    if (!pending.current || pending.current.payout === pending.current.amount) return;
    if (wins.length === 0 || tier === "none") {
      sfx.lose();
      return;
    }
    sfx.win(tier);
    // Coin ticks, like a counter that rolls up.
    const ticks = tier === "small" ? 5 : tier === "big" ? 14 : 26;
    coinTimers.current = Array.from({ length: ticks }, (_, i) =>
      window.setTimeout(() => sfx.coin(1 + i / ticks), 300 + i * 60),
    );
  }, []);

  const onRevealDone = useCallback(() => {
    coinTimers.current.forEach((id) => window.clearTimeout(id));
    coinTimers.current = [];
    if (phaseRef.current === "pending") {
      stoppingPending.current = false;
      setSpinning(false);
      return;
    }
    if (phaseRef.current !== "revealing") return;
    stoppingPending.current = false;
    const record = pending.current;
    pending.current = null;
    if (record) setHistory((h) => [record, ...h].slice(0, HISTORY_LIMIT));
    setSpinning(false);
    setPlaced(null);
    setSettlement(null);
    changePhase("idle");
    void refresh();
    setAutoSpins((n) => Math.max(0, n - 1));
  }, [refresh, changePhase]);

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
      const version = generation.current;
      setBusy(true);
      try {
        sfx.unlock();
        await fn();
        if (version !== generation.current) return;
        sfx.transfer();
        if (ok) toast.success(ok);
      } catch (err) {
        if (version === generation.current) {
          sfx.error();
          toast.error(errorMessage(err));
        }
      } finally {
        if (version === generation.current) {
          setBusy(false);
          void refresh();
        }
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
    busy: busy || (phase === "idle" && recoveries.length > 0),
    connect,
    spin,
    retrySettlement,
    refund: placed && settlement?.phase === "refundable" && backend.refund
      ? () => run(() => backend.refund!(placed.betId))
      : undefined,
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
