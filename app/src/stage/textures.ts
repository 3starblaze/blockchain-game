/**
 * Textures that the stage makes at run time with a 2D canvas. There are no image files.
 */
import { CanvasSource, Texture } from "pixi.js";
import { SIGNS, ELEMENT_COLORS } from "@zodiac/game-core";
import { CELL_HEIGHT, CELL_WIDTH } from "./layout";

const cache = new Map<string, Texture>();

function hex(color: number, alpha = 1) {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

/** A soft round glow. Use it with blend mode "add". */
export function glowTexture(size = 128): Texture {
  const key = `glow-${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = Texture.from(c);
  cache.set(key, t);
  return t;
}

/** A four-point star sparkle. */
export function sparkleTexture(size = 64): Texture {
  const key = `sparkle-${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(size, size);
  const m = size / 2;
  const g = ctx.createRadialGradient(m, m, 0, m, m, m);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.15, "rgba(255,255,255,0.8)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(m, 0);
  ctx.quadraticCurveTo(m, m, size, m);
  ctx.quadraticCurveTo(m, m, m, size);
  ctx.quadraticCurveTo(m, m, 0, m);
  ctx.quadraticCurveTo(m, m, m, 0);
  ctx.fill();
  const t = Texture.from(c);
  cache.set(key, t);
  return t;
}

/** A large colored cloud for the nebula background. */
export function nebulaTexture(color: number, size = 512): Texture {
  const key = `nebula-${color}-${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(size, size);
  const m = size / 2;
  for (let i = 0; i < 7; i++) {
    const x = m + (Math.random() - 0.5) * size * 0.35;
    const y = m + (Math.random() - 0.5) * size * 0.35;
    const r = size * (0.2 + Math.random() * 0.3);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hex(color, 0.22));
    g.addColorStop(1, hex(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const t = Texture.from(c);
  cache.set(key, t);
  return t;
}

/** A vertical gradient for the reel window background and the edge shade. */
export function reelShadeTexture(): Texture {
  const key = "reel-shade";
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas(4, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "rgba(8,5,20,0.95)");
  g.addColorStop(0.18, "rgba(8,5,20,0)");
  g.addColorStop(0.82, "rgba(8,5,20,0)");
  g.addColorStop(1, "rgba(8,5,20,0.95)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const t = Texture.from(c);
  cache.set(key, t);
  return t;
}

/**
 * The tile for one zodiac sign: a dark card with an element-colored rim, the glyph and the name.
 * The font must be loaded before this call. See `loadStageFonts`.
 */
export function symbolTexture(signId: number, resolution = 2): Texture {
  const key = `sign-${signId}-${resolution}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const sign = SIGNS[signId];
  const elementColor = ELEMENT_COLORS[sign.element];
  const w = (CELL_WIDTH - 12) * resolution;
  const h = (CELL_HEIGHT - 10) * resolution;
  const [c, ctx] = canvas(w, h);
  ctx.scale(resolution, resolution);
  const W = w / resolution;
  const H = h / resolution;

  // card
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#2a1f55");
  bg.addColorStop(1, "#120c2c");
  ctx.fillStyle = bg;
  roundRect(ctx, 2, 2, W - 4, H - 4, 16);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = hex(elementColor, 0.85);
  ctx.stroke();

  // inner halo
  const halo = ctx.createRadialGradient(W / 2, H * 0.43, 0, W / 2, H * 0.43, H * 0.5);
  halo.addColorStop(0, hex(sign.color, 0.35));
  halo.addColorStop(1, hex(sign.color, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // glyph
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 62px "Noto Sans Symbols", "Segoe UI Symbol", serif`;
  ctx.shadowColor = hex(sign.color, 0.95);
  ctx.shadowBlur = 18;
  ctx.fillStyle = hex(sign.color);
  ctx.fillText(sign.glyph + "︎", W / 2, H * 0.43);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillText(sign.glyph + "︎", W / 2, H * 0.43);
  ctx.fillStyle = hex(sign.color);
  ctx.globalAlpha = 0.55;
  ctx.fillText(sign.glyph + "︎", W / 2, H * 0.43);
  ctx.globalAlpha = 1;

  // name
  ctx.font = `600 12px "Cinzel", serif`;
  ctx.fillStyle = "rgba(240,230,255,0.85)";
  ctx.fillText(sign.name.toUpperCase(), W / 2, H - 16);

  const t = new Texture({ source: new CanvasSource({ resource: c, resolution }) });
  cache.set(key, t);
  return t;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Waits for the fonts that the canvas textures use. */
export async function loadStageFonts() {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.allSettled([
    document.fonts.load(`700 62px "Noto Sans Symbols"`, SIGNS.map((s) => s.glyph).join("")),
    document.fonts.load(`600 12px "Cinzel"`, "ARIES"),
    document.fonts.load(`800 48px "Cinzel"`, "WIN"),
  ]);
}
