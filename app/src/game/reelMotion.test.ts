import { describe, expect, it } from "vitest";
import { STRIP_LENGTH } from "@zodiac/game-core";
import { ReelMotion, finalOffset, visibleCells } from "./reelMotion";

function run(m: ReelMotion, seconds: number, dt = 1 / 60) {
  let landed = false;
  for (let t = 0; t < seconds; t += dt) landed = m.update(dt) || landed;
  return landed;
}

describe("finalOffset", () => {
  it("is below the current offset and shows the stop", () => {
    for (const current of [0, 5.5, -100.2, 1000]) {
      for (const stop of [0, 7, 31]) {
        const f = finalOffset(current, stop, 3);
        expect(f).toBeLessThanOrEqual(current - 3);
        expect(f).toBeGreaterThan(current - 3 - STRIP_LENGTH);
        expect(((f % 32) + 32) % 32).toBe(stop);
      }
    }
  });
});

describe("ReelMotion", () => {
  it("speeds up to the max speed", () => {
    const m = new ReelMotion(0, { maxSpeed: 30 });
    m.start();
    run(m, 1);
    expect(m.speed).toBe(30);
    expect(m.offset).toBeLessThan(0);
  });

  it("lands exactly on the target stop", () => {
    for (const stop of [0, 13, 31]) {
      const m = new ReelMotion(5);
      m.start();
      run(m, 0.5);
      m.stopAt(stop);
      expect(m.phase).toBe("braking");
      const landed = run(m, 5);
      expect(landed).toBe(true);
      expect(m.phase).toBe("idle");
      expect(m.currentStop).toBe(stop);
      expect(Number.isInteger(m.offset)).toBe(true);
    }
  });

  it("never moves up while it brakes", () => {
    const m = new ReelMotion(0);
    m.start();
    run(m, 0.5);
    m.stopAt(9);
    let prev = m.offset;
    while (m.phase === "braking") {
      m.update(1 / 120);
      expect(m.offset).toBeLessThanOrEqual(prev + 1e-9);
      prev = m.offset;
    }
  });

  it("takes longer with extra laps", () => {
    const time = (laps: number) => {
      const m = new ReelMotion(0);
      m.start();
      run(m, 0.5);
      m.stopAt(4, laps);
      let t = 0;
      while (m.phase !== "idle") {
        m.update(1 / 60);
        t += 1 / 60;
      }
      return t;
    };
    expect(time(1)).toBeGreaterThan(time(0));
  });
});

describe("visibleCells", () => {
  it("puts the stop in the middle row when the offset is whole", () => {
    const cells = visibleCells(10);
    expect(cells.find((c) => c.y === 0)?.position).toBe(10);
    expect(cells.find((c) => c.y === -1)?.position).toBe(9);
    expect(cells.find((c) => c.y === 1)?.position).toBe(11);
  });

  it("wraps positions around the strip", () => {
    expect(visibleCells(0).map((c) => c.position)).toContain(31);
  });
});
