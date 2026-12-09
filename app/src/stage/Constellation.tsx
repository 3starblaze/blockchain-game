import { useEffect, useRef } from "react";
import { useTick } from "@pixi/react";
import { Container, Graphics, Sprite, type Ticker } from "pixi.js";
import { ELEMENT_COLORS, PAYLINES, SIGNS, type LineWin } from "@zodiac/game-core";
import { easeOutCubic } from "@/game/easing";
import { reelCenterX, rowCenterY } from "./layout";
import { glowTexture } from "./textures";
import "./pixi";

export function winColor(win: LineWin): number {
  return win.kind === "sign" ? SIGNS[win.sign].color : ELEMENT_COLORS[win.element];
}

/**
 * Draws each winning payline as a constellation: glowing stars on the winning cells,
 * and lines that draw from star to star.
 */
export function Constellation({ wins }: { wins: LineWin[] }) {
  const layer = useRef<Container>(null);
  const g = useRef<Graphics | null>(null);
  const nodes = useRef<{ sprite: Sprite; delay: number }[]>([]);
  const t = useRef(0);

  useEffect(() => {
    const c = layer.current;
    if (!c) return;
    t.current = 0;
    const graphics = new Graphics();
    graphics.blendMode = "add";
    c.addChild(graphics);
    g.current = graphics;
    nodes.current = [];
    wins.forEach((win, w) => {
      PAYLINES[win.line].forEach((row, reel) => {
        const s = new Sprite(glowTexture(128));
        s.anchor.set(0.5);
        s.blendMode = "add";
        s.tint = winColor(win);
        s.position.set(reelCenterX(reel), rowCenterY(row));
        s.scale.set(0);
        c.addChild(s);
        nodes.current.push({ sprite: s, delay: w * 0.35 + reel * 0.12 });
      });
    });
    return () => {
      c.removeChildren().forEach((ch) => ch.destroy());
      g.current = null;
      nodes.current = [];
    };
  }, [wins]);

  useTick((ticker: Ticker) => {
    if (!g.current || wins.length === 0) return;
    t.current += ticker.deltaMS / 1000;
    const time = t.current;
    const gr = g.current;
    gr.clear();
    wins.forEach((win, w) => {
      const start = w * 0.35;
      const p = easeOutCubic(Math.min(1, Math.max(0, (time - start) / 0.5)));
      if (p <= 0) return;
      const pts = PAYLINES[win.line].map((row, reel) => [reelCenterX(reel), rowCenterY(row)] as const);
      const color = winColor(win);
      const pulse = 0.7 + 0.3 * Math.sin(time * 6 + w);
      // The line grows from the first star to the last star.
      const total = 2 * p;
      for (let i = 0; i < 2; i++) {
        const seg = Math.min(1, Math.max(0, total - i));
        if (seg <= 0) continue;
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        const x = x0 + (x1 - x0) * seg;
        const y = y0 + (y1 - y0) * seg;
        gr.moveTo(x0, y0).lineTo(x, y).stroke({ width: 14, color, alpha: 0.18 * pulse });
        gr.moveTo(x0, y0).lineTo(x, y).stroke({ width: 4, color, alpha: 0.7 * pulse });
        gr.moveTo(x0, y0).lineTo(x, y).stroke({ width: 1.5, color: 0xffffff, alpha: 0.9 });
      }
    });
    for (const n of nodes.current) {
      const local = time - n.delay;
      if (local < 0) continue;
      const pop = local < 0.3 ? easeOutCubic(local / 0.3) * 1.4 : 1.1 + Math.sin(local * 5) * 0.12;
      n.sprite.scale.set(pop);
      n.sprite.alpha = 0.85;
    }
  });

  return <pixiContainer ref={layer} />;
}
