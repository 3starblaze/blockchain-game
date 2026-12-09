import { useCallback, useEffect, useRef } from "react";
import { useTick } from "@pixi/react";
import { BlurFilter, Container, Graphics, Sprite, type Ticker } from "pixi.js";
import { REEL_STRIPS, type Stops } from "@zodiac/game-core";
import { ReelMotion, visibleCells } from "@/game/reelMotion";
import {
  CELL_HEIGHT,
  CELL_WIDTH,
  CENTER_X,
  CENTER_Y,
  REEL_GAP,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
  reelCenterX,
} from "./layout";
import { glowTexture, reelShadeTexture, symbolTexture } from "./textures";
import "./pixi";

export interface ReelsProps {
  /** True from the spin click until the reels land. */
  spinning: boolean;
  /** The stops from the contract. When they come, the reels stop one by one. */
  target: Stops | null;
  /** Slow the last reel down for a near win. */
  anticipate?: boolean;
  initialStops?: Stops;
  /** Shortest spin time in seconds, so that a fast result still feels like a spin. */
  minSpinSeconds?: number;
  onReelStop?: (reel: number) => void;
  onAnticipation?: () => void;
  onAllStopped?: () => void;
}

const SPRITES_PER_REEL = 6;

export function Reels({
  spinning,
  target,
  anticipate = false,
  initialStops = [0, 0, 0],
  minSpinSeconds = 0.7,
  onReelStop,
  onAnticipation,
  onAllStopped,
}: ReelsProps) {
  const reelLayer = useRef<Container>(null);
  const anticipationGlow = useRef<Sprite | null>(null);
  const motions = useRef<ReelMotion[]>(initialStops.map((s) => new ReelMotion(s)));
  const sprites = useRef<Sprite[][]>([]);
  const filters = useRef<BlurFilter[]>([]);
  const seq = useRef({ elapsed: 0, nextReel: -1, nextAt: 0, anticipating: false, time: 0, skipped: -1 });

  // Keep the newest props for the tick callback.
  const props = useRef({ target, anticipate, minSpinSeconds, onReelStop, onAnticipation, onAllStopped });
  props.current = { target, anticipate, minSpinSeconds, onReelStop, onAnticipation, onAllStopped };

  useEffect(() => {
    const layer = reelLayer.current;
    if (!layer) return;
    const all: Sprite[][] = [];
    for (let r = 0; r < 3; r++) {
      const reel = new Container();
      const mask = new Graphics()
        .rect(reelCenterX(r) - CELL_WIDTH / 2, CENTER_Y - WINDOW_HEIGHT / 2, CELL_WIDTH, WINDOW_HEIGHT)
        .fill(0xffffff);
      reel.mask = mask;
      const blur = new BlurFilter({ strengthX: 0, strengthY: 0, quality: 2 });
      reel.filters = [blur];
      filters.current[r] = blur;
      layer.addChild(mask, reel);
      const list: Sprite[] = [];
      for (let i = 0; i < SPRITES_PER_REEL; i++) {
        const s = new Sprite();
        s.anchor.set(0.5);
        s.x = reelCenterX(r);
        reel.addChild(s);
        list.push(s);
      }
      all.push(list);
    }
    // Dark shade at the top and the bottom of the window gives depth.
    const shade = new Sprite(reelShadeTexture());
    shade.anchor.set(0.5);
    shade.position.set(CENTER_X, CENTER_Y);
    shade.width = WINDOW_WIDTH;
    shade.height = WINDOW_HEIGHT;
    layer.addChild(shade);

    const glow = new Sprite(glowTexture(256));
    glow.anchor.set(0.5);
    glow.blendMode = "add";
    glow.tint = 0xffc94d;
    glow.position.set(reelCenterX(2), CENTER_Y);
    glow.scale.set(1.3, 1.8);
    glow.alpha = 0;
    layer.addChild(glow);
    anticipationGlow.current = glow;

    sprites.current = all;
    return () => {
      layer.removeChildren().forEach((c) => c.destroy({ children: true }));
      sprites.current = [];
      filters.current = [];
    };
  }, []);

  // Start all reels when a spin starts.
  useEffect(() => {
    if (!spinning) return;
    for (const m of motions.current) m.start();
    seq.current = { elapsed: 0, nextReel: -1, nextAt: 0, anticipating: false, time: 0, skipped: -1 };
  }, [spinning]);

  useTick((ticker: Ticker) => {
    const dt = Math.min(ticker.deltaMS / 1000, 0.05);
    const s = seq.current;
    const p = props.current;
    s.elapsed += dt;
    s.time += dt;

    // Start the stop sequence when the result is here and the reels spun long enough.
    if (p.target && s.nextReel === -1 && motions.current[0].phase === "spinning" && s.elapsed >= p.minSpinSeconds) {
      s.nextReel = 0;
      s.nextAt = s.elapsed;
    }
    if (p.target && s.nextReel >= 0 && s.nextReel < 3 && s.elapsed >= s.nextAt) {
      const r = s.nextReel;
      let skipped = -1;
      if (motions.current[r].phase === "spinning") {
        const anticipating = r === 2 && p.anticipate;
        if (anticipating) {
          s.anticipating = true;
          p.onAnticipation?.();
        }
        motions.current[r].stopAt(p.target[r], anticipating ? 1 : 0, anticipating ? 8 : 3);
      } else {
        // The reel does not spin, so it jumps to the stop and lands now.
        motions.current[r].stopAt(p.target[r]);
        skipped = r;
      }
      s.nextReel = r + 3; // wait for the landing of reel r
      s.skipped = skipped;
    }

    motions.current.forEach((m, r) => {
      const landed = m.update(dt) || s.skipped === r;
      if (s.skipped === r) s.skipped = -1;
      if (landed) {
        p.onReelStop?.(r);
        if (r < 2) {
          s.nextReel = r + 1;
          s.nextAt = s.elapsed + 0.08;
        } else {
          s.anticipating = false;
          p.onAllStopped?.();
        }
      }
      const list = sprites.current[r];
      if (!list) return;
      const cells = visibleCells(m.offset);
      const blur = Math.min(1, m.speed / 40);
      list.forEach((sprite, i) => {
        const cell = cells[i];
        if (!cell) {
          sprite.visible = false;
          return;
        }
        sprite.visible = true;
        sprite.texture = symbolTexture(REEL_STRIPS[r][cell.position]);
        sprite.y = CENTER_Y + cell.y * CELL_HEIGHT;
        sprite.scale.set(1, 1 + blur * 0.22);
        sprite.alpha = 1 - blur * 0.25;
      });
      const f = filters.current[r];
      if (f) f.strengthY = blur * 10;
    });

    const glow = anticipationGlow.current;
    if (glow) {
      const want = s.anticipating ? 0.35 + Math.sin(s.time * 14) * 0.15 : 0;
      glow.alpha += (want - glow.alpha) * Math.min(1, dt * 8);
    }
  });

  const drawWindow = useCallback((g: Graphics) => {
    g.clear();
    const x = CENTER_X - WINDOW_WIDTH / 2;
    const y = CENTER_Y - WINDOW_HEIGHT / 2;
    g.roundRect(x - 6, y - 6, WINDOW_WIDTH + 12, WINDOW_HEIGHT + 12, 18).fill({ color: 0x0b0720, alpha: 0.92 });
    for (let r = 0; r < 3; r++) {
      g.roundRect(reelCenterX(r) - CELL_WIDTH / 2, y, CELL_WIDTH, WINDOW_HEIGHT, 12).fill({ color: 0x1a1240, alpha: 0.9 });
    }
  }, []);

  const drawFrame = useCallback((g: Graphics) => {
    g.clear();
    const pad = 16;
    const x = CENTER_X - WINDOW_WIDTH / 2 - pad;
    const y = CENTER_Y - WINDOW_HEIGHT / 2 - pad;
    const w = WINDOW_WIDTH + pad * 2;
    const h = WINDOW_HEIGHT + pad * 2;
    g.roundRect(x - 6, y - 6, w + 12, h + 12, 30).stroke({ width: 3, color: 0xf5c451, alpha: 0.35 });
    g.roundRect(x, y, w, h, 24).stroke({ width: 5, color: 0xf5c451 });
    g.roundRect(x + 7, y + 7, w - 14, h - 14, 20).stroke({ width: 1.5, color: 0xffe9a8, alpha: 0.7 });
    // separators between reels
    for (let r = 0; r < 2; r++) {
      const sx = reelCenterX(r) + CELL_WIDTH / 2 + REEL_GAP / 2;
      g.moveTo(sx, CENTER_Y - WINDOW_HEIGHT / 2 + 6)
        .lineTo(sx, CENTER_Y + WINDOW_HEIGHT / 2 - 6)
        .stroke({ width: 2, color: 0xf5c451, alpha: 0.45 });
    }
    // payline arrows on both sides of the middle row
    for (const side of [-1, 1]) {
      const ax = CENTER_X + side * (WINDOW_WIDTH / 2 + pad + 4);
      g.poly([ax, CENTER_Y - 10, ax + side * 14, CENTER_Y, ax, CENTER_Y + 10]).fill({ color: 0xf5c451 });
    }
    // four-point stars at the corners
    const corners = [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
    ];
    for (const [cx, cy] of corners) {
      const r1 = 16;
      const r2 = 4;
      const pts: number[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 === 0 ? r1 : r2;
        pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      g.poly(pts).fill({ color: 0xffe9a8 });
    }
  }, []);

  return (
    <pixiContainer>
      <pixiGraphics draw={drawWindow} />
      <pixiContainer ref={reelLayer} />
      <pixiGraphics draw={drawFrame} />
    </pixiContainer>
  );
}
