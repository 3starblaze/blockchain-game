import { BookOpen } from "lucide-react";
import {
  ELEMENT_GLYPHS,
  ELEMENT_MULTIPLIER,
  ELEMENTS,
  PAYLINES,
  PAYLINE_NAMES,
  SIGNS,
  SIGN_MULTIPLIERS,
  computeStats,
} from "@zodiac/game-core";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatMultiplier } from "@/lib/format";
import { ZodiacGlyph } from "./ZodiacGlyph";

function PaylineIcon({ rows }: { rows: readonly number[] }) {
  return (
    <div className="inline-grid grid-cols-3 gap-0.5">
      {[0, 1, 2].flatMap((r) =>
        [0, 1, 2].map((c) => (
          <span key={`${r}${c}`} className={rows[c] === r ? "size-3 rounded-sm bg-primary" : "size-3 rounded-sm bg-muted"} />
        )),
      )}
    </div>
  );
}

/** The rules: what each sign pays, the element wins and the paylines. */
export function PaytableContent() {
  const stats = computeStats();
  return (
    <div className="space-y-5">
      <section>
        <h3 className="mb-2 font-display">Three of a sign</h3>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-2">
          {SIGNS.map((s) => (
            <div key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background/30 p-2">
              <ZodiacGlyph sign={s.id} size="sm" showName />
              <span className="font-display text-primary">{formatMultiplier(SIGN_MULTIPLIERS[s.id])}</span>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3 className="mb-2 font-display">Three of an element: {formatMultiplier(ELEMENT_MULTIPLIER)}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ELEMENTS.map((e) => (
            <div key={e} className="rounded-lg border bg-background/30 p-2 text-sm">
              <div className="flex items-center gap-2 capitalize">
                <span className="font-symbol text-lg">{ELEMENT_GLYPHS[e]}</span> {e}
              </div>
              <div className="mt-1 flex gap-1">
                {SIGNS.filter((s) => s.element === e).map((s) => (
                  <ZodiacGlyph key={s.key} sign={s.id} size="sm" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3 className="mb-2 font-display">5 paylines</h3>
        <div className="flex flex-wrap gap-4">
          {PAYLINES.map((rows, i) => (
            <div key={i} className="flex flex-col items-center gap-1 text-xs">
              <PaylineIcon rows={rows} />
              {PAYLINE_NAMES[i]}
            </div>
          ))}
        </div>
      </section>
      <p className="text-xs text-muted-foreground">
        Add the payouts from all matching lines, then subtract the stake once to get the net result.
        Across {stats.combinations.toLocaleString("en")} equally likely combinations, {(stats.hitRate * 100).toFixed(2)}%
        pay something and {(stats.netWinRate * 100).toFixed(2)}% pay more than the stake.
        The theoretical return is {(stats.rtp * 100).toFixed(2)}% before fees and rounding.
      </p>
    </div>
  );
}

export function PaytableDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <BookOpen /> Paytable
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Paytable</DialogTitle>
          <DialogDescription>The contract pays with these rules. Each payline pays one win at most.</DialogDescription>
        </DialogHeader>
        <PaytableContent />
      </DialogContent>
    </Dialog>
  );
}
