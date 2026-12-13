# Zodiac Slots

Zodiac Slots is a prototype of a slot machine with an astrology theme.
The game runs in the browser. The bets, the payouts and the cashout run in a Solidity contract on Ethereum.
The relayer can use drand quicknet, a public randomness network. By default the local setup simulates the draws.

The project also has an offline build. The offline build runs the same game rules in the browser and needs no blockchain, no wallet and no network.

## Packages

| Folder | Content |
| --- | --- |
| `packages/game-core` | Game rules in TypeScript: signs, reels, paytable, outcome math, a simulated casino. |
| `contracts` | Solidity contracts `ZodiacSlots` and `DrandBeacon`, Hardhat tests, deploy and relayer scripts. |
| `app` | React app with shadcn/ui, PixiJS graphics, Web Audio sounds and Storybook. |
| `docs` | Architecture, money flow and randomness. |

## Requirements

You need Node.js 22 and npm 10. Install the packages from the root folder:

```bash
npm install
```

## Play offline

The offline mode needs no blockchain. It uses `SimulatedCasino` from game-core and a local beacon in place of drand.

```bash
npm run dev
```

Open the URL that Vite shows. To make a static build of the offline mode, run:

```bash
npm run build:offline
```

The build is in `app/dist`. It uses relative paths, so any static file host can serve it from any folder.

## Play on a local chain

You need four terminals and MetaMask.

1. Start a local Hardhat node:

   ```bash
   npm run chain
   ```

2. Deploy the contracts. The script writes the addresses to `app/.env.local`:

   ```bash
   npm run deploy:local
   ```

3. Start the relayer. The relayer puts the drand rounds on chain and settles the bets:

   ```bash
   npm run relayer:local
   ```

   The relayer uses a local beacon by default. Run `DRAND_SOURCE=http npm run relayer:local` to use quicknet. In HTTP mode it verifies the requested round, signature and randomness before publishing. The default beacon contract still trusts its authorized relayer.

4. Start the app and select "Ethereum" in the header:

   ```bash
   npm run dev
   ```

In MetaMask, add the network `http://127.0.0.1:8545` with chain id 31337. Import a Hardhat test account. Do not use account 0 or account 1, because they are the casino owner and the relayer. Account 0 sees the owner actions in the Casino tab.

If you reload during an Ethereum spin, reconnect the same wallet. The app finds its open bets on the contract and resumes them one at a time. In the same tab it also checks the previous transaction hash if the bet was still awaiting a receipt. Use **Check receipt** or **Retry settlement** after a connection error. Neither sends a new stake.

If the draw is still missing 100 rounds after its target, use **Refund stake**. The contract checks eligibility again when the transaction executes.

Each contract has its own [two-step ownership transfer](docs/architecture.md#contracts). After updating from the single-step version, redeploy the local contracts to use this feature.

**Verify** in the spin history replays the saved inputs. It checks the payout calculation, not the origin of the draw.

## Ethereum Sepolia

We tested [ZodiacSlots](https://sepolia.etherscan.io/address/0x839cc90389357369d725bd1833a8b9f58ee1451c) and [DrandBeacon](https://sepolia.etherscan.io/address/0xd4e7026acf2b7d372fb9a4c8a1bf1bd74895d893) on Sepolia (chain ID 11155111) using revision `e131013`.

1. [Bet 1](https://sepolia.etherscan.io/tx/0x71f03e07912c4c325a2fe268557d6daba1ea3bf43a4e2136174f305ca7a2db27) staked 0.000001 test ETH.
2. The relayer verified drand quicknet round 34790570 and [published its signature](https://sepolia.etherscan.io/tx/0x1a07eb3fd930b25b0c85665ab32127656cf6c7fe3d790f3ffcca697f89c1fa0f). The beacon trusts the authorized publisher.
3. [Settlement](https://sepolia.etherscan.io/tx/0x5d0458d4e0b3f327bc703f2c7a70626917c36db662ce5010481fc9725d5cb881) returned stops 5, 31, 30 and zero payout. The full reserve was released.

See [deployment addresses](contracts/scripts/sepolia/deploy.json) and the [recorded result](contracts/scripts/sepolia/receipt.json). Each `gas` row lists transaction hash, block, status, gas used and effective gas price in wei.

From the repository root, run `npm run compile -w @zodiac/contracts` and `node contracts/scripts/sepolia/relay.cjs` for a read-only check. The relayer runs once, not as a hosted service.

To reproduce with your own test accounts, store three distinct hex private keys (with `0x` prefix) outside the repository in `~/.config/zodiac-sepolia/{owner,relayer,player}.key`. Fund the owner with at least 0.002 Sepolia ETH. Run `node contracts/scripts/sepolia/deploy.cjs --deploy` to deploy a new pair, fund the test accounts and place one spin. The script saves progress in ignored `run.json`. Once the target round has passed, run `node contracts/scripts/sepolia/relay.cjs --send` to publish and settle one eligible bet for that deployment.

## Tests

```bash
npm test
```

The tests have three parts:

- game-core (Vitest): all 32768 reel combinations, the return to player, and the simulated casino.
- contracts (Hardhat and Mocha): the money flow, the access rules, and a parity test that compares 300 contract results with game-core.
- app (Vitest and jsdom): the reel motion, the screen shake, the sounds, the backends, the game hook, and each Storybook story.

On every push and pull request, [CI](.github/workflows/ci.yml) runs the tests and type checks, checks that the app's contract ABIs are up to date, and builds both the regular app and the offline demo. If you change a contract interface, run `npm run export-abi -w @zodiac/contracts` and commit the regenerated file.

To open Storybook, run `npm run storybook`.

## Documents

- [Architecture](docs/architecture.md)
- [Money flow for the casino and the player](docs/money-flow.md)
- [Randomness and trust](docs/randomness.md)

## Status

This is a prototype. Do not use it with real money. The contracts did not get an audit. The beacon trusts the relayer for the drand signature. [Randomness and trust](docs/randomness.md) tells what must change before a real launch.
