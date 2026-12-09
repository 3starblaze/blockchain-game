/**
 * Screen shake with "trauma", as in the GDC talk "Juicing your cameras with math".
 *
 * Events add trauma from 0 to 1. The shake is trauma squared, so small hits shake a
 * little and big hits shake a lot. Trauma goes down over time.
 */
export interface ShakeOffset {
  x: number;
  y: number;
  rotation: number;
}

export interface ShakeOptions {
  maxOffset?: number;
  maxRotation?: number;
  /** Trauma lost per second. */
  decay?: number;
  random?: () => number;
}

export class Shake {
  trauma = 0;
  private readonly maxOffset: number;
  private readonly maxRotation: number;
  private readonly decay: number;
  private readonly random: () => number;

  constructor(opts: ShakeOptions = {}) {
    this.maxOffset = opts.maxOffset ?? 18;
    this.maxRotation = opts.maxRotation ?? 0.03;
    this.decay = opts.decay ?? 1.6;
    this.random = opts.random ?? Math.random;
  }

  add(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Moves time forward by `dt` seconds and returns the offset for this frame. */
  update(dt: number): ShakeOffset {
    this.trauma = Math.max(0, this.trauma - this.decay * dt);
    const s = this.trauma * this.trauma;
    if (s === 0) return { x: 0, y: 0, rotation: 0 };
    const r = () => this.random() * 2 - 1;
    return { x: this.maxOffset * s * r(), y: this.maxOffset * s * r(), rotation: this.maxRotation * s * r() };
  }
}
