import { describe, expect, it, vi } from "vitest";
import { Sfx, arpeggioFor } from "./sfx";

/** A small fake of the Web Audio API. It counts the nodes that the code makes. */
function fakeContext() {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const node = () => ({ connect: vi.fn((n: unknown) => n), start: vi.fn(), stop: vi.fn(), gain: param(), frequency: param(), type: "" });
  const counts = { oscillators: 0 };
  const ctx = {
    currentTime: 0,
    sampleRate: 100,
    state: "running",
    destination: {},
    resume: vi.fn(),
    createGain: () => node(),
    createOscillator: () => {
      counts.oscillators++;
      return node();
    },
    createBiquadFilter: () => node(),
    createBufferSource: () => ({ ...node(), buffer: null }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(100) }),
  };
  return { ctx: ctx as unknown as AudioContext, counts };
}

describe("arpeggioFor", () => {
  it("plays more notes for bigger wins", () => {
    expect(arpeggioFor("none")).toHaveLength(0);
    expect(arpeggioFor("small").length).toBeLessThan(arpeggioFor("big").length);
    expect(arpeggioFor("big").length).toBeLessThan(arpeggioFor("mega").length);
  });
});

describe("Sfx", () => {
  it("makes no sound before unlock", () => {
    const { ctx, counts } = fakeContext();
    const sfx = new Sfx(() => ctx);
    sfx.win("mega");
    expect(counts.oscillators).toBe(0);
  });

  it("makes sounds after unlock", () => {
    const { ctx, counts } = fakeContext();
    const sfx = new Sfx(() => ctx);
    sfx.unlock();
    sfx.click();
    sfx.reelStop(2);
    sfx.win("big");
    expect(counts.oscillators).toBeGreaterThan(5);
  });

  it("makes no sound when muted", () => {
    const { ctx, counts } = fakeContext();
    const sfx = new Sfx(() => ctx);
    sfx.unlock();
    sfx.setMuted(true);
    sfx.win("mega");
    sfx.startSpinLoop();
    expect(counts.oscillators).toBe(0);
  });
});
