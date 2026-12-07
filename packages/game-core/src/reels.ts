/**
 * Reel strips and paylines.
 *
 * Each reel is a loop of 32 symbols. A spin picks one stop position per reel.
 * The window shows three rows: the symbol before the stop, the stop, and the symbol after it.
 *
 * Do not change these values without a change to `ZodiacSlots.sol`. The contract has a copy of the strips.
 * The test `contract-parity` makes sure that both copies are equal.
 */

export const STRIP_LENGTH = 32;
export const REEL_COUNT = 3;
export const ROW_COUNT = 3;

/** Rare signs (Aries, Leo, Sagittarius, Pisces) show 2 times per strip. The other signs show 3 times. */
export const REEL_STRIPS: readonly (readonly number[])[] = [
  [11, 1, 6, 7, 5, 11, 1, 3, 6, 0, 2, 1, 7, 5, 2, 4, 5, 10, 3, 9, 4, 7, 8, 9, 10, 3, 8, 0, 9, 6, 10, 2],
  [9, 2, 10, 3, 2, 5, 6, 10, 11, 7, 8, 6, 5, 3, 11, 4, 1, 7, 5, 9, 7, 1, 10, 0, 4, 1, 9, 3, 2, 0, 8, 6],
  [4, 1, 8, 9, 3, 10, 6, 2, 1, 7, 5, 0, 10, 6, 5, 11, 8, 3, 11, 4, 3, 7, 5, 2, 0, 9, 10, 1, 9, 6, 7, 2],
];

/**
 * A payline gives the row index for each reel.
 * Row 0 is the top row, row 1 is the middle row, row 2 is the bottom row.
 */
export const PAYLINES: readonly (readonly [number, number, number])[] = [
  [1, 1, 1],
  [0, 0, 0],
  [2, 2, 2],
  [0, 1, 2],
  [2, 1, 0],
];

export const PAYLINE_NAMES = ["Middle", "Top", "Bottom", "Falling star", "Rising star"] as const;

export type Stops = readonly [number, number, number];

/** A grid is `grid[row][reel]`. */
export type Grid = number[][];

export function symbolAt(reel: number, position: number): number {
  const strip = REEL_STRIPS[reel];
  const p = ((position % STRIP_LENGTH) + STRIP_LENGTH) % STRIP_LENGTH;
  return strip[p];
}

export function gridFromStops(stops: Stops): Grid {
  const grid: Grid = [];
  for (let row = 0; row < ROW_COUNT; row++) {
    grid.push(stops.map((stop, reel) => symbolAt(reel, stop + row - 1)));
  }
  return grid;
}
