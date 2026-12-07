/**
 * Turn a drand random value into reel stops.
 *
 * The contract does the same steps in Solidity:
 *   seed  = keccak256(abi.encodePacked(randomness, betId))
 *   stopI = uint256(keccak256(abi.encodePacked(seed, uint8(i)))) % 32
 *
 * 2^256 is a multiple of 32, so the modulo does not prefer any stop.
 */
import { encodePacked, keccak256, type Hex } from "viem";
import { REEL_COUNT, STRIP_LENGTH, gridFromStops, type Grid, type Stops } from "./reels";
import { evaluateGrid, payoutFor, type LineWin } from "./paytable";

export interface SpinOutcome {
  seed: Hex;
  stops: Stops;
  grid: Grid;
  wins: LineWin[];
  totalMultiplier: number;
  payout: bigint;
}

export function spinSeed(randomness: Hex, betId: bigint): Hex {
  return keccak256(encodePacked(["bytes32", "uint256"], [randomness, betId]));
}

export function stopsFromSeed(seed: Hex): Stops {
  const stops: number[] = [];
  for (let i = 0; i < REEL_COUNT; i++) {
    const h = keccak256(encodePacked(["bytes32", "uint8"], [seed, i]));
    stops.push(Number(BigInt(h) % BigInt(STRIP_LENGTH)));
  }
  return stops as unknown as Stops;
}

export function resolveSpin(randomness: Hex, betId: bigint, bet: bigint): SpinOutcome {
  const seed = spinSeed(randomness, betId);
  const stops = stopsFromSeed(seed);
  const grid = gridFromStops(stops);
  const { wins, totalMultiplier } = evaluateGrid(grid);
  return { seed, stops, grid, wins, totalMultiplier, payout: payoutFor(bet, totalMultiplier) };
}
