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

// Pin the key and scheme from drand-client v1.4.2 (lib/defaults.ts). A relay
// serving the draw must not also be able to choose its verification key.
const QUICKNET_INFO = {
  public_key: "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d106451" +
    "0d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a",
  hash: QUICKNET.chainHash.slice(2),
  period: QUICKNET.period,
  genesis_time: QUICKNET.genesisTime,
  groupHash: "f477d5c89f21a17c863a7f937c6a6d15859414d2be09cd448d4279af331c5d3e",
  schemeID: "bls-unchained-g1-rfc9380",
  metadata: { beaconID: "quicknet" },
};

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
  if (!Number.isSafeInteger(round) || round < 1) throw new Error("Invalid drand round");
  const res = await fetch(`${baseUrl}/public/${round}`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`drand returned HTTP ${res.status} for round ${round}`);
  const body = (await res.json()) as { round: number; signature: string; randomness: string };
  if (body.round !== round) throw new Error(`drand round ${round}: returned round does not match`);
  if (typeof body.signature !== "string" || !/^[0-9a-f]{96}$/i.test(body.signature) ||
      typeof body.randomness !== "string" || !/^[0-9a-f]{64}$/i.test(body.randomness)) {
    throw new Error(`drand round ${round}: invalid beacon encoding`);
  }
  // Import only for HTTP verification; the offline simulator does not load the drand client.
  const { fetchBeacon } = await import("drand-client");
  await fetchBeacon({
    options: { disableBeaconVerification: false, noCache: false },
    chain: () => ({ baseUrl, info: async () => QUICKNET_INFO }),
    get: async () => body,
    latest: async () => body,
  }, round);
  const signature = `0x${body.signature}` as Hex;
  const randomness = randomnessFromSignature(signature);
  return { round: body.round, signature, randomness };
}
