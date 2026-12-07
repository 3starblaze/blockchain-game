/**
 * drand helpers and a local beacon for offline play.
 *
 * drand is a public randomness network. Every `period` seconds it publishes a new "round".
 * A round has a BLS signature. The random value of the round is `sha256(signature)`.
 * Nobody can know the value of a future round before the network publishes it.
 *
 * The game uses the "quicknet" network. Quicknet is unchained: the signature of a round
 * signs only the round number, not the previous round.
 */
import { bytesToHex, hexToBytes, sha256, toHex, type Hex } from "viem";

export interface DrandChainInfo {
  chainHash: Hex;
  /** Unix time of round 1, in seconds. */
  genesisTime: number;
  /** Seconds between rounds. */
  period: number;
}

export const QUICKNET: DrandChainInfo = {
  chainHash: "0x52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971",
  genesisTime: 1692803367,
  period: 3,
};

export const QUICKNET_HTTP = "https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";

/** The number of rounds between a bet and the round that decides it. */
export const ROUND_DELAY = 2;

export function roundAt(info: DrandChainInfo, unixSeconds: number): number {
  if (unixSeconds < info.genesisTime) return 0;
  return Math.floor((unixSeconds - info.genesisTime) / info.period) + 1;
}

export function timeOfRound(info: DrandChainInfo, round: number): number {
  return info.genesisTime + (round - 1) * info.period;
}

export function randomnessFromSignature(signature: Hex): Hex {
  return sha256(signature);
}

export interface BeaconRound {
  round: number;
  signature: Hex;
  randomness: Hex;
}

/**
 * A local beacon that acts like drand. It is for offline play and for tests.
 *
 * The "signature" is `sha256(secret || round)`. It is not a real BLS signature.
 * Somebody who knows the secret can know future rounds, so do not use it with real money.
 */
export class LocalBeacon {
  readonly info: DrandChainInfo;
  private readonly secret: Uint8Array;

  constructor(secret: Hex, info: DrandChainInfo = QUICKNET) {
    this.secret = hexToBytes(secret);
    this.info = info;
  }

  round(round: number): BeaconRound {
    const roundBytes = hexToBytes(toHex(BigInt(round), { size: 8 }));
    const message = new Uint8Array(this.secret.length + roundBytes.length);
    message.set(this.secret);
    message.set(roundBytes, this.secret.length);
    const signature = sha256(bytesToHex(message));
    return { round, signature, randomness: randomnessFromSignature(signature) };
  }

  latestRound(unixSeconds: number): number {
    return roundAt(this.info, unixSeconds);
  }

  /** Returns the round if it is published at the given time, else null. */
  roundIfPublished(round: number, unixSeconds: number): BeaconRound | null {
    return round <= this.latestRound(unixSeconds) ? this.round(round) : null;
  }
}

/** Fetch a published round from the public drand HTTP API. */
export async function fetchDrandRound(round: number, baseUrl = QUICKNET_HTTP): Promise<BeaconRound> {
  const res = await fetch(`${baseUrl}/public/${round}`);
  if (!res.ok) throw new Error(`drand returned HTTP ${res.status} for round ${round}`);
  const body = (await res.json()) as { round: number; signature: string; randomness: string };
  const signature = `0x${body.signature}` as Hex;
  const randomness = randomnessFromSignature(signature);
  if (randomness !== `0x${body.randomness}`) {
    throw new Error(`drand round ${round}: randomness is not sha256(signature)`);
  }
  return { round: body.round, signature, randomness };
}
