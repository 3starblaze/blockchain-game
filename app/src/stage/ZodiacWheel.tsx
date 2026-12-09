import { useCallback, useRef } from "react";
import { useTick } from "@pixi/react";
import type { Container, Graphics, Ticker } from "pixi.js";
import { SIGNS, ELEMENT_COLORS } from "@zodiac/game-core";
import { CENTER_X, CENTER_Y } from "./layout";
import "./pixi";

const RADIUS = 330;

/**
 * A large zodiac wheel behind the reels. It turns slowly, and fast while the reels spin.
 * This component uses the declarative Pixi React style: the rings are a `draw` callback,
 * and the glyphs are `pixiText` elements.
 */
export function ZodiacWheel({ spinning = false, glow = 0 }: { spinning?: boolean; glow?: number }) {
  const wheel = useRef<Container>(null);
  const speed = useRef(0.03);

  useTick((ticker: Ticker) => {
    const dt = ticker.deltaMS / 1000;
    const target = spinning ? 0.9 : 0.03;
    speed.current += (target - speed.current) * Math.min(1, dt * (spinning ? 2 : 0.8));
    if (wheel.current) {
      wheel.current.rotation += speed.current * dt;
      wheel.current.alpha = 0.55 + glow * 0.45;
    }
  });

  const drawRings = useCallback((g: Graphics) => {
    g.clear();
    g.circle(0, 0, RADIUS + 34).stroke({ width: 1, color: 0xf5c451, alpha: 0.35 });
    g.circle(0, 0, RADIUS + 22).stroke({ width: 2, color: 0xf5c451, alpha: 0.55 });
    g.circle(0, 0, RADIUS - 22).stroke({ width: 2, color: 0xf5c451, alpha: 0.55 });
    g.circle(0, 0, RADIUS - 34).stroke({ width: 1, color: 0xf5c451, alpha: 0.3 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.moveTo(c * (RADIUS - 22), s * (RADIUS - 22))
        .lineTo(c * (RADIUS + 22), s * (RADIUS + 22))
        .stroke({ width: 2, color: 0xf5c451, alpha: 0.55 });
    }
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const len = i % 6 === 0 ? 10 : 5;
      g.moveTo(Math.cos(a) * (RADIUS + 22), Math.sin(a) * (RADIUS + 22))
        .lineTo(Math.cos(a) * (RADIUS + 22 + len), Math.sin(a) * (RADIUS + 22 + len))
        .stroke({ width: 1, color: 0xf5c451, alpha: 0.45 });
    }
    // element triangles inside the wheel
    const elements = [0, 1, 2, 3];
    for (const e of elements) {
      const color = Object.values(ELEMENT_COLORS)[e];
      const pts = [0, 4, 8].map((k) => {
        const a = (((k + e) / 12) * Math.PI * 2) + Math.PI / 12;
        return [Math.cos(a) * (RADIUS - 40), Math.sin(a) * (RADIUS - 40)];
      });
      g.poly(pts.flat()).stroke({ width: 1, color, alpha: 0.18 });
    }
  }, []);

  return (
    <pixiContainer ref={wheel} x={CENTER_X} y={CENTER_Y}>
      <pixiGraphics draw={drawRings} />
      {SIGNS.map((s, i) => {
        const a = ((i + 0.5) / 12) * Math.PI * 2;
        return (
          <pixiText
            key={s.key}
            text={s.glyph + "︎"}
            anchor={0.5}
            x={Math.cos(a) * RADIUS}
            y={Math.sin(a) * RADIUS}
            rotation={a + Math.PI / 2}
            style={{ fontFamily: "Noto Sans Symbols", fontSize: 26, fill: s.color, fontWeight: "700" }}
          />
        );
      })}
    </pixiContainer>
  );
}
