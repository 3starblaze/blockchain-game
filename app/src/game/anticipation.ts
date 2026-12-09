import { PAYLINES, gridFromStops, type Stops } from "@zodiac/game-core";

/**
 * True if the first two reels show the same sign on a payline.
 * Then the last reel slows down to build tension, before the result shows.
 */
export function shouldAnticipate(stops: Stops): boolean {
  const grid = gridFromStops(stops);
  return PAYLINES.some(([r0, r1]) => grid[r0][0] === grid[r1][1]);
}
