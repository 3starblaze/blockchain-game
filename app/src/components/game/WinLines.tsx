import { ELEMENT_GLYPHS, PAYLINE_NAMES, type LineWin } from "@zodiac/game-core";
import { formatMultiplier } from "@/lib/format";
import { ZodiacGlyph } from "./ZodiacGlyph";

/** A list of the winning paylines of one spin. */
export function WinLines({ wins }: { wins: LineWin[] }) {
  if (wins.length === 0) return <p className="text-sm text-muted-foreground">No winning lines.</p>;
  return (
    <ul className="space-y-1">
      {wins.map((w) => (
        <li key={w.line} className="flex items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2">
            {w.kind === "sign" ? (
              <ZodiacGlyph sign={w.sign} size="sm" />
            ) : (
              <span className="inline-flex size-7 items-center justify-center rounded-lg border font-symbol">{ELEMENT_GLYPHS[w.element]}</span>
            )}
            <span>
              {PAYLINE_NAMES[w.line]}: {w.kind === "sign" ? "three of a sign" : `three ${w.element} signs`}
            </span>
          </span>
          <span className="font-display text-primary">{formatMultiplier(w.multiplier)}</span>
        </li>
      ))}
    </ul>
  );
}
