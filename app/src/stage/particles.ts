/**
 * A small particle system with a sprite pool. It has no React code.
 */
import { Container, Sprite, type Texture } from "pixi.js";

export interface BurstOptions {
  x: number;
  y: number;
  count: number;
  color: number;
  texture: Texture;
  /** Start speed in pixels per second. */
  speed?: [number, number];
  /** Direction in radians. The default is all directions. */
  angle?: [number, number];
  life?: [number, number];
  scale?: [number, number];
  gravity?: number;
  drag?: number;
  spin?: number;
}

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  scale: number;
  gravity: number;
  drag: number;
  spin: number;
}

const rand = ([a, b]: [number, number]) => a + Math.random() * (b - a);

export class ParticleSystem {
  readonly container = new Container();
  private readonly alive: Particle[] = [];
  private readonly pool: Sprite[] = [];
  private readonly max: number;

  constructor(max = 900) {
    this.max = max;
  }

  get count() {
    return this.alive.length;
  }

  burst(o: BurstOptions) {
    for (let i = 0; i < o.count; i++) {
      if (this.alive.length >= this.max) return;
      const sprite = this.pool.pop() ?? new Sprite();
      sprite.texture = o.texture;
      sprite.anchor.set(0.5);
      sprite.tint = o.color;
      sprite.blendMode = "add";
      sprite.position.set(o.x, o.y);
      sprite.alpha = 1;
      sprite.visible = true;
      this.container.addChild(sprite);
      const a = rand(o.angle ?? [0, Math.PI * 2]);
      const s = rand(o.speed ?? [80, 260]);
      const life = rand(o.life ?? [0.5, 1.2]);
      this.alive.push({
        sprite,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life,
        maxLife: life,
        scale: rand(o.scale ?? [0.15, 0.4]),
        gravity: o.gravity ?? 0,
        drag: o.drag ?? 1.2,
        spin: (Math.random() - 0.5) * (o.spin ?? 4),
      });
    }
  }

  update(dt: number) {
    for (let i = this.alive.length - 1; i >= 0; i--) {
      const p = this.alive[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        this.container.removeChild(p.sprite);
        this.pool.push(p.sprite);
        this.alive.splice(i, 1);
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.gravity * dt;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.rotation += p.spin * dt;
      const t = p.life / p.maxLife;
      p.sprite.alpha = Math.min(1, t * 2);
      p.sprite.scale.set(p.scale * (0.4 + 0.6 * t));
    }
  }

  clear() {
    for (const p of this.alive) {
      p.sprite.visible = false;
      this.container.removeChild(p.sprite);
      this.pool.push(p.sprite);
    }
    this.alive.length = 0;
  }
}
