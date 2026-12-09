import { useEffect, useRef } from "react";
import { useTick } from "@pixi/react";
import { Container, Text, type Ticker } from "pixi.js";
import { easeOutElastic } from "@/game/easing";
import type { WinTier } from "@/game/winTier";
import { CENTER_X, CENTER_Y } from "./layout";
import "./pixi";

const TITLES: Record<WinTier, string> = {
  none: "",
  small: "WIN",
  big: "BIG WIN",
  mega: "COSMIC WIN",
};

/** A title that pops in with an elastic scale, then fades out. */
export function WinBanner({ tier, amountText, showKey }: { tier: WinTier; amountText: string; showKey: number }) {
  const root = useRef<Container>(null);
  const t = useRef(99);
  const title = useRef<Text | null>(null);
  const amount = useRef<Text | null>(null);

  useEffect(() => {
    const c = root.current;
    if (!c) return;
    const tt = new Text({
      text: "",
      anchor: 0.5,
      style: {
        fontFamily: "Cinzel",
        fontWeight: "800",
        fontSize: 64,
        fill: 0xffe08a,
        stroke: { color: 0x2b1660, width: 8 },
        dropShadow: { color: 0xffb627, blur: 18, distance: 0, alpha: 0.9 },
        letterSpacing: 6,
      },
    });
    const at = new Text({
      text: "",
      anchor: 0.5,
      style: {
        fontFamily: "Cinzel",
        fontWeight: "800",
        fontSize: 34,
        fill: 0xffffff,
        stroke: { color: 0x2b1660, width: 6 },
        dropShadow: { color: 0x8be9ff, blur: 12, distance: 0, alpha: 0.9 },
      },
    });
    at.y = 58;
    c.addChild(tt, at);
    title.current = tt;
    amount.current = at;
    return () => {
      c.removeChildren().forEach((ch) => ch.destroy());
    };
  }, []);

  useEffect(() => {
    if (tier === "none" || !title.current || !amount.current) return;
    title.current.text = TITLES[tier];
    title.current.style.fontSize = tier === "mega" ? 76 : tier === "big" ? 66 : 54;
    amount.current.text = amountText;
    t.current = 0;
  }, [showKey, tier, amountText]);

  useTick((ticker: Ticker) => {
    const c = root.current;
    if (!c) return;
    t.current += ticker.deltaMS / 1000;
    const time = t.current;
    const hold = tier === "mega" ? 3 : tier === "big" ? 2.2 : 1.4;
    if (time > hold + 0.5) {
      c.visible = false;
      return;
    }
    c.visible = true;
    const s = easeOutElastic(Math.min(1, time / 0.9));
    c.scale.set(s);
    c.alpha = time > hold ? 1 - (time - hold) / 0.5 : 1;
    c.rotation = Math.sin(time * 3) * 0.03;
    if (title.current) title.current.style.fill = time % 0.24 < 0.12 && tier !== "small" ? 0xffffff : 0xffe08a;
  });

  return <pixiContainer ref={root} x={CENTER_X} y={CENTER_Y - 30} visible={false} />;
}
