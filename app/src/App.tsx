import { useEffect, useMemo, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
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
import { EthereumBackend, SimulatedBackend, ethereumConfigFromEnv, type BackendKind, type SlotBackend } from "@/backend";
import { useSlotMachine } from "@/hooks/useSlotMachine";
import { SlotStage } from "@/stage/SlotStage";
import { formatEth } from "@/lib/format";

const ethConfig = ethereumConfigFromEnv();

export default function App() {
  const [mode, setMode] = useState<BackendKind>("simulated");
  const [fastRounds, setFastRounds] = useState(true);
  const backend = useMemo<SlotBackend>(
    () =>
      mode === "ethereum" && ethConfig
        ? new EthereumBackend(ethConfig)
        : new SimulatedBackend({ periodSeconds: fastRounds ? 1 : 3 }),
    [mode, fastRounds],
  );
  useEffect(() => () => backend.dispose?.(), [backend]);

  return (
    <TooltipProvider>
      <Game
        key={`${mode}-${fastRounds}`}
        backend={backend}
        mode={mode}
        fastRounds={fastRounds}
        onModeChange={setMode}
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
  const busy = m.phase !== "idle";
  const last = m.history[0];

  // Space starts a spin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement)?.closest("input, button, [role=slider]")) return;
      e.preventDefault();
      void m.spin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [m]);

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-glow font-display text-3xl font-extrabold tracking-widest text-primary md:text-4xl">
            ✦ Zodiac Slots ✦
          </h1>
          <p className="text-xs text-muted-foreground">On-chain bets. drand randomness. Fair by design.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModeSwitcher
            mode={mode}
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
        <section className="space-y-4">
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
            bet={m.bet}
            minBet={s?.minBet ?? 10n ** 15n}
            maxBet={s?.maxBet ?? 10n ** 17n}
            // On Ethereum, a spin can take the bet from the wallet (depositAndSpin).
            balance={s ? s.casinoBalance + (mode === "ethereum" ? s.walletBalance : 0n) : undefined}
            disabled={busy || !m.connected}
            spinning={busy}
            autoSpins={m.autoSpins}
            onBetChange={m.setBet}
            onSpin={() => void m.spin()}
            onAutoSpin={m.setAutoSpins}
          />
          <RoundStatus phase={m.phase} placed={m.placed} settlement={m.settlement} latestRound={s?.latestRound} />
        </section>

        <aside>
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
                busy={m.busy || busy || !m.connected}
                onDeposit={m.deposit}
                onCashout={m.cashout}
              />
              {last && (
                <Card>
                  <CardContent className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-display">Last spin</span>
                      <span className={last.payout > 0n ? "font-display text-primary" : "text-muted-foreground"}>
                        {last.payout > 0n ? `+${formatEth(last.payout)} ETH` : "no win"}
                      </span>
                    </div>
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
                busy={m.busy || !m.connected}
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
