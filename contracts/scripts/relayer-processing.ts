import type { Hex } from "viem";

type SpinEvent =
  | { eventName: "SpinRequested"; args: { betId: bigint; round: bigint } }
  | { eventName: "SpinSettled" | "SpinRefunded"; args: { betId: bigint } };

export function applySpinEvents(pending: Map<bigint, bigint>, events: SpinEvent[]) {
  for (const event of events) {
    if (event.eventName === "SpinRequested") pending.set(event.args.betId, event.args.round);
    else pending.delete(event.args.betId);
  }
}

export function drandSource(value: string | undefined): "local" | "http" {
  const source = value ?? "local";
  if (source !== "local" && source !== "http") throw new Error(`Invalid DRAND_SOURCE: ${source}`);
  return source;
}

type Processing = {
  status: (betId: bigint) => Promise<number>;
  randomness: (round: bigint) => Promise<Hex>;
  signature: (round: number) => Promise<Hex>;
  publish: (round: bigint, signature: Hex) => Promise<Hex>;
  settle: (betId: bigint) => Promise<Hex>;
  receipt: (hash: Hex) => Promise<{ status: "success" | "reverted" }>;
};

export async function processPending(pending: Map<bigint, bigint>, latest: number, io: Processing) {
  for (const [betId, round] of pending) {
    try {
      if (await io.status(betId) !== 1) {
        pending.delete(betId);
        continue;
      }
      if (Number(round) > latest) continue;
      if (await io.randomness(round) === `0x${"0".repeat(64)}`) {
        const signature = await io.signature(Number(round));
        const receipt = await io.receipt(await io.publish(round, signature));
        if (receipt.status !== "success") throw new Error(`round ${round} publication reverted`);
        console.log(`round ${round}: published`);
      }
      const receipt = await io.receipt(await io.settle(betId));
      if (receipt.status !== "success") throw new Error(`bet ${betId} settlement reverted`);
      console.log(`bet ${betId}: settled`);
      pending.delete(betId);
    } catch (err) {
      console.error(`bet ${betId}:`, (err as Error).message);
    }
  }
}
