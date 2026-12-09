import { useEffect, useRef } from "react";
import { useTick } from "@pixi/react";
import { Container, Sprite, type Ticker } from "pixi.js";
import { DESIGN_HEIGHT, DESIGN_WIDTH } from "./layout";
import { glowTexture, nebulaTexture, sparkleTexture } from "./textures";
import "./pixi";

interface Star {
  sprite: Sprite;
  phase: number;
  speed: number;
  base: number;
  depth: number;
}

interface Shooting {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
}

/**
 * Nebula clouds, twinkling stars and shooting stars.
 * `energy` goes from 0 to 1. With more energy the stars move faster and shine more.
 */
export function CosmicBackground({ energy = 0 }: { energy?: number }) {
  const root = useRef<Container>(null);
  const state = useRef<{ stars: Star[]; nebulae: Sprite[]; shooting: Shooting[]; time: number; energy: number }>({
    stars: [],
    nebulae: [],
    shooting: [],
    time: 0,
    energy: 0,
  });
  const targetEnergy = useRef(energy);
  targetEnergy.current = energy;

  useEffect(() => {
    const c = root.current;
    if (!c) return;
    const s = state.current;
    const colors = [0x7b2cbf, 0x3a0ca3, 0xb5179e, 0x4361ee];
    for (let i = 0; i < 4; i++) {
      const n = new Sprite(nebulaTexture(colors[i]));
      n.anchor.set(0.5);
      n.blendMode = "add";
      n.position.set(DESIGN_WIDTH * (0.15 + 0.25 * i), DESIGN_HEIGHT * (i % 2 ? 0.75 : 0.25));
      n.scale.set(1.6 + Math.random());
      n.alpha = 0.9;
      c.addChild(n);
      s.nebulae.push(n);
    }
    const glow = glowTexture(32);
    for (let i = 0; i < 220; i++) {
      const sp = new Sprite(i % 9 === 0 ? sparkleTexture(32) : glow);
      sp.anchor.set(0.5);
      sp.blendMode = "add";
      const depth = Math.random();
      sp.position.set(Math.random() * (DESIGN_WIDTH + 200) - 100, Math.random() * (DESIGN_HEIGHT + 200) - 100);
      const base = 0.06 + depth * 0.22;
      sp.scale.set(base);
      sp.tint = [0xffffff, 0xffe8a3, 0xc8b6ff, 0xa0e7ff][i % 4];
      c.addChild(sp);
      s.stars.push({ sprite: sp, phase: Math.random() * Math.PI * 2, speed: 0.5 + Math.random() * 2, base, depth });
    }
    return () => {
      c.removeChildren().forEach((ch) => ch.destroy());
      s.stars = [];
      s.nebulae = [];
      s.shooting = [];
    };
  }, []);

  useTick((ticker: Ticker) => {
    const dt = ticker.deltaMS / 1000;
    const s = state.current;
    s.time += dt;
    s.energy += (targetEnergy.current - s.energy) * Math.min(1, dt * 3);
    const e = s.energy;

    s.nebulae.forEach((n, i) => {
      n.rotation += dt * (0.01 + e * 0.05) * (i % 2 ? 1 : -1);
      n.alpha = 0.75 + Math.sin(s.time * 0.3 + i) * 0.15 + e * 0.2;
    });

    for (const st of s.stars) {
      const tw = 0.55 + 0.45 * Math.sin(s.time * st.speed * (1 + e * 3) + st.phase);
      st.sprite.alpha = tw * (0.5 + st.depth * 0.5);
      st.sprite.scale.set(st.base * (1 + e * 0.6));
      // Stars drift down. In a spin they fall fast, as in a warp jump.
      st.sprite.y += dt * (4 + st.depth * 10 + e * 260 * st.depth);
      if (st.sprite.y > DESIGN_HEIGHT + 100) {
        st.sprite.y = -100;
        st.sprite.x = Math.random() * (DESIGN_WIDTH + 200) - 100;
      }
    }

    // Shooting stars, more often when energy is high.
    if (Math.random() < dt * (0.15 + e * 2)) {
      const sp = new Sprite(glowTexture(64));
      sp.anchor.set(0.5);
      sp.blendMode = "add";
      sp.tint = 0xfff1c1;
      sp.scale.set(1.2, 0.08);
      const angle = Math.PI * (0.15 + Math.random() * 0.1);
      sp.rotation = angle;
      sp.position.set(Math.random() * DESIGN_WIDTH * 0.8, Math.random() * DESIGN_HEIGHT * 0.3);
      root.current?.addChild(sp);
      const speed = 700 + Math.random() * 400;
      s.shooting.push({ sprite: sp, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.9 });
    }
    for (let i = s.shooting.length - 1; i >= 0; i--) {
      const sh = s.shooting[i];
      sh.life -= dt;
      sh.sprite.x += sh.vx * dt;
      sh.sprite.y += sh.vy * dt;
      sh.sprite.alpha = Math.max(0, sh.life);
      if (sh.life <= 0) {
        sh.sprite.destroy();
        s.shooting.splice(i, 1);
      }
    }
  });

  return <pixiContainer ref={root} />;
}
