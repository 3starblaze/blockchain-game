import type { Grid } from "@zodiac/game-core";
import { ZodiacGlyph } from "./ZodiacGlyph";

/** A small 3x3 view of a spin result. */
export function MiniGrid({ grid }: { grid: Grid }) {
  return (
    <div className="inline-grid grid-cols-3 gap-0.5" aria-label="Spin result">
      {grid.flatMap((row, r) => row.map((sign, c) => <ZodiacGlyph key={`${r}-${c}`} sign={sign} size="sm" />))}
    </div>
  );
}
