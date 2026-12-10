# Randomness and trust

## drand

drand is a network of independent servers that publish a random value at fixed times. Each publication is a "round". The servers make a BLS threshold signature over the round number. The random value of the round is `sha256(signature)`.

A new round needs the signatures of many servers. Thus no single server, and nobody outside the network, can know the value of a round before the network publishes it.

The game uses the drand "quicknet" network. Quicknet publishes a round every 3 seconds. Its genesis time is 1692803367 (unix seconds).

## How a bet uses drand

1. When the player calls `spin`, the contract computes the current round from `block.timestamp`. The bet uses the round two rounds later.
2. At that time, nobody knows the value of this round. The casino cannot know it, and the player cannot know it.
3. After the round is public, the relayer calls `DrandBeacon.publish(round, signature)`. The beacon stores `sha256(signature)`.
4. `settle` reads the value and computes the result:

   ```
   seed  = keccak256(abi.encodePacked(randomness, betId))
   stopI = uint256(keccak256(abi.encodePacked(seed, uint8(i)))) % 32
   ```

5. The same code is in `packages/game-core/src/outcome.ts`. The app uses it to check each result. The Verify button in the spin history shows the steps.

The bet id is in the seed. Thus two bets on the same round get different results.

## What the prototype trusts

The prototype beacon does not check the BLS signature on chain. It trusts the relayer for the signature. A bad relayer can publish a false signature for a round.

The risk is smaller than it looks, for these reasons:

- The real signature of each round is public on the drand network. Anybody can compare it with the value on chain.
- The beacon rejects rounds in the future and rounds that are already stored.
- If the relayer does not publish a round, the player can get the stake back with `refund`.

Before a launch with real money, do these steps:

1. Use the drand "evmnet" network. It signs on the BN254 curve, which the EVM can check with its pairing precompile.
2. Deploy a BN254 BLS verifier and set it with `DrandBeacon.setVerifier`. Then `publish` rejects false signatures, and anybody can be the relayer.
3. Get an audit of the contracts.

## The offline demo

The offline demo uses `LocalBeacon` from game-core. Its "signature" is `sha256(secret || round)`, with a random secret for each page load. It is not a BLS signature, and it is not public. It acts like drand for play and for tests only.

The local relayer (`DRAND_SOURCE=local`) uses the same `LocalBeacon`. With `DRAND_SOURCE=http`, the relayer reads the real quicknet rounds from `api.drand.sh` and makes sure that the randomness is `sha256(signature)`.
