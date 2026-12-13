import { useEffect, useMemo, useState } from "react";
import { Sparkle } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import {
  BalancePanel,
  BetControls,
  CasinoPanel,
  HowItWorks,
  LedgerFeed,
  ModeSwitcher,
  PaytableDialog,
  RoundStatus,
  SoundToggle,
  SpinHistory,
  WinLines,
} from "@/components/game";
import { SpinAmounts } from "@/components/game/SpinAmounts";
import { EthereumBackend, SimulatedBackend, ethereumConfigFromEnv, type BackendKind, type SlotBackend } from "@/backend";
import { availableForBet } from "@/game/funding";
import { useSlotMachine } from "@/hooks/useSlotMachine";
import { readSession, writeSession } from "@/lib/session";
import { SlotStage } from "@/stage/SlotStage";

const ethConfig = ethereumConfigFromEnv();

export default function App() {
  const [mode, setMode] = useState<BackendKind>(() =>
    ethConfig && readSession("mode") === "ethereum" ? "ethereum" : "simulated",
  );
  const [fastRounds, setFastRounds] = useState(true);
  const backend = useMemo<SlotBackend>(
    () =>
      mode === "ethereum" && ethConfig
        ? new EthereumBackend(ethConfig)
        : new SimulatedBackend({ periodSeconds: fastRounds ? 1 : 3 }),
    [mode, fastRounds],
  );
  return (
    <TooltipProvider>
      <Game
        key={`${mode}-${fastRounds}`}
        backend={backend}
        mode={mode}
        fastRounds={fastRounds}
        onModeChange={(next) => {
          writeSession("mode", next);
          setMode(next);
        }}
        onFastRoundsChange={setFastRounds}
      />
      <Toaster position="top-center" richColors />
    </TooltipProvider>
  );
}

interface GameProps {
  backend: SlotBackend;
  mode: BackendKind;
  fastRounds: boolean;
  onModeChange: (m: BackendKind) => void;
  onFastRoundsChange: (f: boolean) => void;
}

function Game({ backend, mode, fastRounds, onModeChange, onFastRoundsChange }: GameProps) {
  const m = useSlotMachine(backend);
  const s = m.state;
  const busy = m.busy || m.phase !== "idle";
  const last = m.history[0];

  // Space starts a spin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || e.defaultPrevented || busy || m.autoSpins > 0) return;
      if ((e.target as HTMLElement)?.closest("input, button, a, textarea, select, [role=slider], [role=dialog], [contenteditable]")) return;
      e.preventDefault();
      void m.spin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, m]);

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-glow flex items-center gap-2 font-display text-2xl font-extrabold tracking-widest text-primary sm:text-3xl md:text-4xl">
            <Sparkle className="size-[0.8em] fill-current" aria-hidden />
            Zodiac Slots
            <Sparkle className="size-[0.8em] fill-current" aria-hidden />
          </h1>
          <p className="text-xs text-muted-foreground">
            {mode === "simulated" ? "Simulated funds and draws." : "Ethereum contract."} Check each payout in your spin history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModeSwitcher
            mode={mode}
            disabled={busy || m.autoSpins > 0}
            ethereumAvailable={ethConfig !== null}
            connected={m.connected}
            address={s?.player}
            fastRounds={fastRounds}
            onModeChange={onModeChange}
            onConnect={m.connect}
            onFastRoundsChange={onFastRoundsChange}
          />
          <PaytableDialog />
          <SoundToggle />
        </div>
      </header>

      <main className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0 space-y-4">
          <Card className="overflow-hidden p-0">
            <SlotStage
              spinning={m.spinning}
              result={m.stageResult}
              anticipate={m.anticipate}
              initialStops={m.lastStops}
              onReelStop={m.onReelStop}
              onAnticipation={m.onAnticipation}
              onLanded={m.onLanded}
              onRevealDone={m.onRevealDone}
            />
          </Card>
          <BetControls
            bet={m.placed?.amount ?? m.bet}
            minBet={s?.minBet ?? 10n ** 15n}
            maxBet={s?.maxBet ?? 10n ** 17n}
            balance={s ? availableForBet(s, mode) : undefined}
            disabled={busy || !m.connected || !s || m.autoSpins > 0}
            spinning={m.spinning}
            autoSpins={m.autoSpins}
            onBetChange={m.setBet}
            onSpin={() => void m.spin()}
            onAutoSpin={m.setAutoSpins}
          />
          <RoundStatus
            phase={m.phase}
            placed={m.placed}
            settlement={m.settlement}
            latestRound={s?.latestRound}
            simulated={mode === "simulated"}
          />
          {m.refund && (
            <Button disabled={m.busy} variant="outline" onClick={m.refund}>Refund stake</Button>
          )}
          {m.phase === "pending" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
              <p role="status" className="text-sm">
                {m.placed ? `Check bet #${m.placed.betId} again.` : "Check the submitted transaction again."} No new stake is sent.
              </p>
              <Button disabled={m.busy || m.spinning} onClick={m.retrySettlement}>
                {m.placed ? "Retry settlement" : "Check receipt"}
              </Button>
            </div>
          )}
        </section>

        <aside className="min-w-0">
          <Tabs defaultValue="player">
            <TabsList className="w-full">
              <TabsTrigger value="player">Player</TabsTrigger>
              <TabsTrigger value="casino">Casino</TabsTrigger>
              <TabsTrigger value="ledger">Ledger</TabsTrigger>
            </TabsList>
            <TabsContent value="player" className="space-y-4">
              <BalancePanel
                address={s?.player}
                walletBalance={s?.walletBalance ?? 0n}
                casinoBalance={s?.casinoBalance ?? 0n}
                busy={busy || !m.connected || m.autoSpins > 0}
                onDeposit={m.deposit}
                onCashout={m.cashout}
              />
              {last && (
                <Card>
                  <CardContent className="space-y-2">
                    <div className="font-display">Last spin</div>
                    <SpinAmounts payout={last.payout} amount={last.amount} />
                    <WinLines wins={last.wins} />
                  </CardContent>
                </Card>
              )}
              <SpinHistory records={m.history} />
            </TabsContent>
            <TabsContent value="casino">
              <CasinoPanel
                owner={s?.owner ?? "-"}
                isOwner={s?.isOwner ?? false}
                houseBalance={s?.houseBalance ?? 0n}
                lockedLiability={s?.lockedLiability ?? 0n}
                maxBet={s?.maxBet ?? 0n}
                records={m.history}
                busy={busy || !m.connected || m.autoSpins > 0}
                onFund={m.fundHouse}
                onWithdraw={m.withdrawHouse}
              />
            </TabsContent>
            <TabsContent value="ledger">
              <LedgerFeed entries={m.ledger} />
            </TabsContent>
          </Tabs>
        </aside>
      </main>

      <HowItWorks />
      <footer className="pb-4 text-center text-xs text-muted-foreground">
        Prototype. Do not use with real money. The offline demo uses a local beacon, not the drand network.
      </footer>
    </div>
  );
}
