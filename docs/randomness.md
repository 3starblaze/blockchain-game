# Randomness and trust

## drand

drand is a network of independent servers that publish a random value at fixed times. Each publication is a "round". The servers make a BLS threshold signature over the round number. The random value of the round is `sha256(signature)`.

A valid signature requires a threshold of participants. The assumption is that fewer than that threshold collude and that the bet is included before the draw becomes available.

The game uses the drand "quicknet" network. Quicknet publishes a round every 3 seconds. Its genesis time is 1692803367 (unix seconds).

## How a bet uses drand

1. When the player calls `spin`, the contract computes the current round from `block.timestamp`. The bet uses the round two rounds later.
2. The contract records the target round in the bet. It cannot change rounds during settlement.
3. In HTTP mode the relayer checks the round number, the BLS signature against the pinned quicknet key, and the SHA-256 digest. It calls `DrandBeacon.publish(round, signature)`. The beacon stores `sha256(signature)`.
4. `settle` reads the value and computes the result:

   ```
   seed  = keccak256(abi.encodePacked(randomness, betId))
   stopI = uint256(keccak256(abi.encodePacked(seed, uint8(i)))) % 32
   ```

5. The Ethereum backend compares the settlement event with the stops, multiplier and payout from `packages/game-core/src/outcome.ts`. The Verify button can repeat the calculation later from the locally saved inputs without contacting a node.

The bet ID separates bets on the same round. Two different hashes can still produce the same three stops.

## What the prototype trusts

The [drand client](https://github.com/drand/drand-client/tree/v1.4.2) checks signatures **in the HTTP relayer**. The default beacon contract checks the caller, timing and uniqueness of a publication, but does not check BLS. An authorized publisher could bypass the script and send different bytes. A replay of those bytes alone cannot detect this.

For an independent check, compare `RoundPublished` with the signed quicknet round using the [drand API](https://docs.drand.love/developer/API-v1/drand-http-api#public-endpoints). `setVerifier` is an integration point for an on-chain verifier for the same key and scheme. The repository does not deploy one. Changing the verifier requires the owner, and publication still requires an authorized relayer.

Availability is separate from authentication. A relayer can withhold a round. A pending bet can be refunded after 100 additional rounds only if the beacon still has no result. See [money flow](money-flow.md).

## The offline demo

The offline demo uses `LocalBeacon` from game-core. Its "signature" is `sha256(secret || round)`, with a random secret for each page load. It is not a BLS signature, and it is not public. It acts like drand for play and for tests only.

The local relayer (`DRAND_SOURCE=local`) uses the same `LocalBeacon` with a fixed test secret unless configured otherwise. In HTTP mode, a failed fetch or invalid draw is retried rather than replaced with a simulated draw.
