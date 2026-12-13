import { useCallback, useEffect, useRef, useState } from "react";
import { Application, useApplication, useTick } from "@pixi/react";
import { Container, Graphics, type Ticker } from "pixi.js";
import { PAYLINES, type LineWin, type Stops } from "@zodiac/game-core";
import { Shake } from "@/game/shake";
import type { WinTier } from "@/game/winTier";
import { CosmicBackground } from "./CosmicBackground";
import { ZodiacWheel } from "./ZodiacWheel";
import { Reels } from "./Reels";
import { Constellation, winColor } from "./Constellation";
import { WinBanner } from "./WinBanner";
import { ParticleSystem } from "./particles";
import { CENTER_Y, DESIGN_HEIGHT, DESIGN_WIDTH, WINDOW_HEIGHT, reelCenterX, rowCenterY } from "./layout";
import { glowTexture, loadStageFonts, sparkleTexture } from "./textures";
import "./pixi";

export interface StageResult {
  stops: Stops;
  wins: LineWin[];
  tier: WinTier;
  amountText: string;
}

export interface SlotStageProps {
  spinning: boolean;
  result: StageResult | null;
  anticipate?: boolean;
  initialStops?: Stops;
  /** Time in seconds before the reels can stop. */
  minSpinSeconds?: number;
  onReelStop?: (reel: number) => void;
  onAnticipation?: () => void;
  /** The reels landed. Matched lines can exist even without a net profit. */
  onLanded?: (wins: LineWin[], tier: WinTier) => void;
  /** The celebration ended. The machine can spin again. */
  onRevealDone?: () => void;
  className?: string;
}

const TRAUMA: Record<WinTier, number> = { none: 0, small: 0.35, big: 0.7, mega: 1 };
const CELEBRATE_MS: Record<WinTier, number> = { none: 250, small: 900, big: 1800, mega: 2800 };

/** The PixiJS canvas of the slot machine. */
export function SlotStage(props: SlotStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    let live = true;
    loadStageFonts().then(() => live && setFontsReady(true));
    return () => {
      live = false;
    };
  }, []);

  return (
    <div ref={host} className={`relative [&_canvas]:absolute [&_canvas]:inset-0 [&_canvas]:!h-full [&_canvas]:!w-full ${props.className ?? "aspect-[3/2] w-full"}`} data-testid="slot-stage">
      {fontsReady && (
        <Application resizeTo={host} backgroundAlpha={0} antialias autoDensity resolution={Math.min(2, window.devicePixelRatio || 1)}>
          <Scene {...props} />
        </Application>
      )}
    </div>
  );
}

function Scene({
  spinning,
  result,
  anticipate,
  initialStops,
  minSpinSeconds,
  onReelStop,
  onAnticipation,
  onLanded,
  onRevealDone,
}: SlotStageProps) {
  const { app, isInitialised } = useApplication();
  const root = useRef<Container>(null);
  const shakeLayer = useRef<Container>(null);
  const fxLayer = useRef<Container>(null);
  const flash = useRef<Graphics>(null);
  const shake = useRef(new Shake());
  const particles = useRef(new ParticleSystem());
  const flashAlpha = useRef(0);
  const fountain = useRef(0);
  const [wins, setWins] = useState<LineWin[]>([]);
  const [banner, setBanner] = useState<{ tier: WinTier; text: string; key: number }>({ tier: "none", text: "", key: 0 });
  const [energy, setEnergy] = useState(0);

  // Fit the design space into the canvas.
  useEffect(() => {
    if (!isInitialised) return;
    const fit = () => {
      const c = root.current;
      if (!c) return;
      const { width, height } = app.screen;
      const s = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
      c.scale.set(s);
      c.position.set((width - DESIGN_WIDTH * s) / 2, (height - DESIGN_HEIGHT * s) / 2);
    };
    fit();
    app.renderer.on("resize", fit);
    return () => {
      app.renderer?.off("resize", fit);
    };
  }, [app, isInitialised]);

  useEffect(() => {
    const layer = fxLayer.current;
    if (!layer) return;
    const ps = particles.current;
    layer.addChild(ps.container);
    return () => {
      ps.clear();
      layer.removeChild(ps.container);
    };
  }, []);

  useEffect(() => {
    if (spinning) {
      setWins([]);
      setBanner((previous) => ({ ...previous, tier: "none" }));
      particles.current.clear();
      fountain.current = 0;
      flashAlpha.current = 0;
      setEnergy(1);
      shake.current.add(0.15);
    }
  }, [spinning]);

  const handleReelStop = useCallback(
    (reel: number) => {
      shake.current.add(0.22);
      const x = reelCenterX(reel);
      for (const y of result && result.tier !== "none" ? [CENTER_Y - WINDOW_HEIGHT / 2, CENTER_Y + WINDOW_HEIGHT / 2] : []) {
        particles.current.burst({
          x,
          y,
          count: 14,
          color: 0xffe08a,
          texture: sparkleTexture(32),
          speed: [60, 220],
          life: [0.3, 0.7],
          scale: [0.3, 0.7],
        });
      }
      onReelStop?.(reel);
    },
    [onReelStop, result],
  );

  const handleAllStopped = useCallback(() => {
    setEnergy(0);
    const res = result;
    const w = res?.wins ?? [];
    const tier = res?.tier ?? "none";
    onLanded?.(w, tier);
    setWins(w);
    if (w.length > 0 && res && tier !== "none") {
      setBanner({ tier, text: res.amountText, key: Date.now() });
      shake.current.add(TRAUMA[tier]);
      if (tier === "mega") flashAlpha.current = 0.9;
      else if (tier === "big") flashAlpha.current = 0.4;
      fountain.current = tier === "mega" ? 2.6 : tier === "big" ? 1.4 : 0;
      for (const win of w) {
        PAYLINES[win.line].forEach((row, reel) => {
          particles.current.burst({
            x: reelCenterX(reel),
            y: rowCenterY(row),
            count: tier === "small" ? 18 : 40,
            color: winColor(win),
            texture: sparkleTexture(64),
            speed: [100, tier === "small" ? 280 : 520],
            life: [0.5, 1.3],
            scale: [0.25, 0.7],
            gravity: 120,
          });
        });
      }
    }
    setTimeout(() => onRevealDone?.(), CELEBRATE_MS[tier]);
  }, [result, onLanded, onRevealDone]);

  useTick((ticker: Ticker) => {
    const dt = Math.min(ticker.deltaMS / 1000, 0.05);
    const off = shake.current.update(dt);
    if (shakeLayer.current) {
      shakeLayer.current.position.set(DESIGN_WIDTH / 2 + off.x, DESIGN_HEIGHT / 2 + off.y);
      shakeLayer.current.rotation = off.rotation;
    }
    // A fountain of gold stars after big wins.
    if (fountain.current > 0) {
      fountain.current -= dt;
      particles.current.burst({
        x: DESIGN_WIDTH * (0.15 + Math.random() * 0.7),
        y: DESIGN_HEIGHT + 10,
        count: 6,
        color: [0xffe08a, 0xffffff, 0xffb627, 0x8be9ff][Math.floor(Math.random() * 4)],
        texture: Math.random() < 0.5 ? sparkleTexture(64) : glowTexture(32),
        speed: [450, 750],
        angle: [-Math.PI * 0.62, -Math.PI * 0.38],
        life: [1, 1.8],
        scale: [0.25, 0.6],
        gravity: 420,
        drag: 0.3,
      });
    }
    particles.current.update(dt);
    flashAlpha.current = Math.max(0, flashAlpha.current - dt * 2.2);
    const f = flash.current;
    if (f) f.alpha = flashAlpha.current;
  });

  const drawFlash = useCallback((g: Graphics) => {
    g.clear();
    g.rect(-50, -50, DESIGN_WIDTH + 100, DESIGN_HEIGHT + 100).fill({ color: 0xfff4d6 });
  }, []);

  return (
    <pixiContainer ref={root}>
      <CosmicBackground energy={energy} />
      {/* The shake layer turns around the center of the design space. */}
      <pixiContainer ref={shakeLayer} pivot={{ x: DESIGN_WIDTH / 2, y: DESIGN_HEIGHT / 2 }} x={DESIGN_WIDTH / 2} y={DESIGN_HEIGHT / 2}>
        <ZodiacWheel spinning={spinning} glow={wins.length > 0 ? 1 : energy} />
        <Reels
          spinning={spinning}
          target={result?.stops ?? null}
          anticipate={anticipate}
          initialStops={initialStops}
          minSpinSeconds={minSpinSeconds}
          onReelStop={handleReelStop}
          onAnticipation={onAnticipation}
          onAllStopped={handleAllStopped}
        />
        <Constellation wins={wins} />
        <pixiContainer ref={fxLayer} />
        {banner.tier !== "none" && <WinBanner tier={banner.tier} amountText={banner.text} showKey={banner.key} />}
      </pixiContainer>
      <pixiGraphics ref={flash} draw={drawFlash} alpha={0} blendMode="add" />
    </pixiContainer>
  );
}
