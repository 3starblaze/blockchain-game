/**
 * Sound effects, made at run time with the Web Audio API. There are no audio files.
 *
 * Browsers start an AudioContext only after a user gesture. Call `unlock()` in a click handler.
 */
import type { WinTier } from "@/game/winTier";

type AudioContextFactory = () => AudioContext;

/** Frequencies of a pentatonic scale on C5. A star-like, calm sound. */
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];

export function arpeggioFor(tier: WinTier): number[] {
  switch (tier) {
    case "none":
      return [];
    case "small":
      return [PENTATONIC[0], PENTATONIC[2], PENTATONIC[4]];
    case "big":
      return [0, 2, 3, 4, 5, 7].map((i) => PENTATONIC[i]);
    case "mega":
      return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => PENTATONIC[i]);
  }
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private loop: { stop: () => void } | null = null;
  private _muted = false;
  private _volume = 0.6;

  constructor(private readonly factory: AudioContextFactory = () => new AudioContext()) {}

  get muted() {
    return this._muted;
  }

  setMuted(m: boolean) {
    this._muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this._volume;
    if (m) this.stopSpinLoop();
  }

  setVolume(v: number) {
    this._volume = v;
    if (this.master && !this._muted) this.master.gain.value = v;
  }

  /** Call in a user gesture handler. */
  unlock() {
    if (!this.ctx) {
      try {
        this.ctx = this.factory();
      } catch {
        // No Web Audio, for example in tests. The game runs without sound.
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this._muted ? 0 : this._volume;
      this.master.connect(this.ctx.destination);
      this.noise = this.makeNoise(this.ctx);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  private ready(): AudioContext | null {
    if (this._muted || !this.ctx || !this.master) return null;
    return this.ctx;
  }

  private makeNoise(ctx: AudioContext) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.3, endFreq?: number) {
    const ctx = this.ready();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(gain, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g).connect(this.master!);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  private noiseBurst(start: number, dur: number, filterFreq: number, gain = 0.2, type: BiquadFilterType = "bandpass", endFreq?: number) {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(filterFreq, start);
    if (endFreq) filter.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter).connect(g).connect(this.master!);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  /** A bell: a sine with a soft overtone. */
  private bell(freq: number, start: number, dur = 0.6, gain = 0.18) {
    this.tone(freq, start, dur, "sine", gain);
    this.tone(freq * 2.01, start, dur * 0.6, "sine", gain * 0.35);
    this.tone(freq * 3.98, start, dur * 0.3, "triangle", gain * 0.12);
  }

  click() {
    const ctx = this.ready();
    if (!ctx) return;
    this.tone(880, ctx.currentTime, 0.05, "square", 0.08, 440);
  }

  spinStart() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noiseBurst(t, 0.45, 400, 0.35, "bandpass", 3000);
    this.tone(220, t, 0.35, "sawtooth", 0.06, 660);
  }

  /** A low hum with a tick, while the reels spin. */
  startSpinLoop() {
    const ctx = this.ready();
    if (!ctx || this.loop) return;
    const t = ctx.currentTime;
    const hum = ctx.createOscillator();
    hum.type = "triangle";
    hum.frequency.value = 110;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 14;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.04;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.2);
    lfo.connect(lfoGain).connect(g.gain);
    hum.connect(g).connect(this.master!);
    hum.start(t);
    lfo.start(t);
    const tick = setInterval(() => {
      const c = this.ready();
      if (c) this.noiseBurst(c.currentTime, 0.03, 5000, 0.05, "highpass");
    }, 70);
    this.loop = {
      stop: () => {
        clearInterval(tick);
        const now = ctx.currentTime;
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(g.gain.value, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
        hum.stop(now + 0.2);
        lfo.stop(now + 0.2);
      },
    };
  }

  stopSpinLoop() {
    this.loop?.stop();
    this.loop = null;
  }

  /** A thud when a reel lands. Each reel has a slightly higher pitch. */
  reelStop(reel: number) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(150 + reel * 25, t, 0.18, "sine", 0.5, 50);
    this.noiseBurst(t, 0.06, 1800, 0.25);
    this.bell(PENTATONIC[reel * 2], t + 0.02, 0.25, 0.05);
  }

  /** A rising tone while the last reel slows down near a win. */
  anticipation() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(300, t, 1.2, "sawtooth", 0.05, 1200);
    this.noiseBurst(t, 1.2, 800, 0.08, "bandpass", 6000);
  }

  win(tier: WinTier) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = arpeggioFor(tier);
    const step = tier === "mega" ? 0.07 : 0.09;
    notes.forEach((f, i) => this.bell(f, t + i * step, tier === "small" ? 0.5 : 0.9));
    if (tier === "big" || tier === "mega") {
      this.noiseBurst(t, 1.5, 8000, 0.08, "highpass");
      // a soft chord under the arpeggio
      [261.63, 329.63, 392.0].forEach((f) => this.tone(f, t, 1.6, "triangle", 0.05));
    }
    if (tier === "mega") {
      this.tone(65.41, t, 1.5, "sine", 0.4, 40);
      for (let i = 0; i < 12; i++) this.bell(PENTATONIC[(i * 3) % PENTATONIC.length] * 2, t + 0.8 + i * 0.06, 0.3, 0.06);
    }
  }

  /** A short ping, for the coin counter. */
  coin(pitch = 1) {
    const ctx = this.ready();
    if (!ctx) return;
    this.tone(1400 * pitch, ctx.currentTime, 0.08, "triangle", 0.06);
  }

  lose() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(330, t, 0.25, "sine", 0.08, 220);
  }

  error() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(110, t, 0.25, "square", 0.08);
    this.tone(104, t + 0.12, 0.25, "square", 0.08);
  }

  /** A swoosh for coins that move, for example a deposit or a cashout. */
  transfer() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noiseBurst(t, 0.35, 2000, 0.15, "bandpass", 500);
    this.bell(PENTATONIC[4], t + 0.15, 0.4, 0.08);
  }
}

/** One shared instance for the app. */
export const sfx = new Sfx();
