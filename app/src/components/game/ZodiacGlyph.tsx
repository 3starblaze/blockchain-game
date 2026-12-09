import { SIGNS } from "@zodiac/game-core";
import { cn } from "@/lib/utils";

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export interface ZodiacGlyphProps {
  sign: number;
  size?: "sm" | "md" | "lg";
  showName?: boolean;
  className?: string;
}

/** A zodiac sign as a small glowing badge. */
export function ZodiacGlyph({ sign, size = "md", showName = false, className }: ZodiacGlyphProps) {
  const s = SIGNS[sign];
  const color = hex(s.color);
  const box = { sm: "size-7 text-base", md: "size-10 text-2xl", lg: "size-14 text-4xl" }[size];
  return (
    <span className={cn("inline-flex items-center gap-2", className)} title={`${s.name} (${s.element})`}>
      <span
        className={cn("inline-flex items-center justify-center rounded-lg border font-symbol leading-none", box)}
        style={{ color, borderColor: `${color}88`, background: `${color}1a`, textShadow: `0 0 10px ${color}` }}
      >
        {s.glyph + "︎"}
      </span>
      {showName && <span className="text-sm">{s.name}</span>}
    </span>
  );
}
