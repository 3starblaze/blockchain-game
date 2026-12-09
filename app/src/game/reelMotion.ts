/**
 * Motion of one reel, without any drawing code.
 *
 * `offset` is the position on the strip in symbol units. The middle row shows the
 * symbol at `round(offset)`. The row above shows `offset - 1`. When the offset goes down,
 * the symbols move down on the screen.
 *
 * Phases:
 * - idle: the reel does not move.
 * - spinning: the reel speeds up to `maxSpeed`.
 * - braking: the reel slows down at a constant rate and goes a little past the target.
 * - settling: the reel springs back to the target.
 */
import { STRIP_LENGTH } from "@zodiac/game-core";
import { easeOutBack } from "./easing";

export type ReelPhase = "idle" | "spinning" | "braking" | "settling";

export interface ReelMotionOptions {
  maxSpeed?: number;
  acceleration?: number;
  /** Distance past the target, in symbols, before the spring back. */
  overshoot?: number;
  settleTime?: number;
}

export class ReelMotion {
  offset: number;
  speed = 0;
  phase: ReelPhase = "idle";
  private target = 0;
  private brakeStart = 0;
  private brakeDistance = 0;
  private brakeTime = 0;
  private brakeElapsed = 0;
  private settleElapsed = 0;
  private readonly maxSpeed: number;
  private readonly acceleration: number;
  private readonly overshoot: number;
  private readonly settleTime: number;

  constructor(startStop = 0, opts: ReelMotionOptions = {}) {
    this.offset = startStop;
    this.maxSpeed = opts.maxSpeed ?? 40;
    this.acceleration = opts.acceleration ?? 160;
    this.overshoot = opts.overshoot ?? 0.3;
    this.settleTime = opts.settleTime ?? 0.28;
  }

  /** The stop that the middle row shows now, from 0 to 31. */
  get currentStop(): number {
    return mod(Math.round(this.offset), STRIP_LENGTH);
  }

  start() {
    this.phase = "spinning";
  }

  /**
   * Starts to brake so that the reel lands on `stop`.
   * `extraLaps` adds full turns of the strip, for a longer, slower stop.
   */
  stopAt(stop: number, extraLaps = 0, minDistance = 3) {
    if (this.phase === "idle") {
      this.offset = stop;
      return;
    }
    const speed = Math.max(this.speed, 8);
    const target = finalOffset(this.offset, stop, minDistance + extraLaps * STRIP_LENGTH);
    this.target = target;
    this.brakeStart = this.offset;
    this.brakeDistance = this.offset - target + this.overshoot;
    // Constant braking from `speed` to 0 over brakeDistance takes 2d/v seconds.
    this.brakeTime = (2 * this.brakeDistance) / speed;
    this.brakeElapsed = 0;
    this.speed = speed;
    this.phase = "braking";
  }

  /** Moves time forward by `dt` seconds. Returns true in the frame where the reel lands. */
  update(dt: number): boolean {
    switch (this.phase) {
      case "idle":
        return false;
      case "spinning":
        this.speed = Math.min(this.maxSpeed, this.speed + this.acceleration * dt);
        this.offset -= this.speed * dt;
        return false;
      case "braking": {
        this.brakeElapsed = Math.min(this.brakeTime, this.brakeElapsed + dt);
        const t = this.brakeElapsed / this.brakeTime;
        // distance(t) = d * (2t - t^2): the speed goes down in a straight line.
        this.offset = this.brakeStart - this.brakeDistance * (2 * t - t * t);
        this.speed = (2 * this.brakeDistance * (1 - t)) / this.brakeTime;
        if (this.brakeElapsed >= this.brakeTime) {
          this.phase = "settling";
          this.settleElapsed = 0;
          this.speed = 0;
        }
        return false;
      }
      case "settling": {
        this.settleElapsed = Math.min(this.settleTime, this.settleElapsed + dt);
        const t = this.settleElapsed / this.settleTime;
        const from = this.target - this.overshoot;
        this.offset = from + (this.target - from) * easeOutBack(t, 2.2);
        if (this.settleElapsed >= this.settleTime) {
          this.offset = this.target;
          this.phase = "idle";
          return true;
        }
        return false;
      }
    }
  }
}

export function mod(n: number, m: number) {
  return ((n % m) + m) % m;
}

/**
 * The largest offset that is at least `minDistance` below `current` and that shows `stop`
 * in the middle row.
 */
export function finalOffset(current: number, stop: number, minDistance: number): number {
  const limit = current - minDistance;
  const k = Math.floor((limit - stop) / STRIP_LENGTH);
  return stop + k * STRIP_LENGTH;
}

/**
 * Symbols to draw for a reel window of `rows` rows (plus one row above and below).
 * `y` is in rows from the middle row. The caller multiplies it by the cell height.
 */
export function visibleCells(offset: number, extra = 2): { position: number; y: number }[] {
  const base = Math.floor(offset);
  const cells = [];
  for (let i = base - extra; i <= base + extra + 1; i++) {
    cells.push({ position: mod(i, STRIP_LENGTH), y: i - offset });
  }
  return cells;
}
