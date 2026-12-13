/** How big a win is. Sound, particles and screen shake grow with the tier. */
export type WinTier = "none" | "small" | "big" | "mega";

/** `totalMultiplier` is in percent of the bet, as in game-core. */
export function winTier(totalMultiplier: number): WinTier {
  if (totalMultiplier <= 100) return "none";
  if (totalMultiplier < 500) return "small";
  if (totalMultiplier < 4000) return "big";
  return "mega";
}
