# Architecture

Zodiac Slots has three packages. The game rules are in one package. The contract and the app both use the same rules.

```
packages/game-core      rules, outcome math, SimulatedCasino, LocalBeacon
        |                         |
        v                         v
contracts (Solidity)     app (React, PixiJS)
  DrandBeacon              SlotBackend
  ZodiacSlots                SimulatedBackend  -> SimulatedCasino (offline)
  relayer script             EthereumBackend   -> ZodiacSlots (MetaMask)
```

## game-core

game-core uses `viem` for `keccak256` and `sha256`. Only the HTTP draw path loads `drand-client` for quicknet signature checks.

| File | Content |
| --- | --- |
| `signs.ts` | The 12 signs. The element of a sign is `id % 4`: fire, earth, air, water. |
| `reels.ts` | 3 reel strips of 32 symbols, 5 paylines, and the grid from the stops. |
| `paytable.ts` | The multipliers and the line evaluation. Multipliers are in percent of the bet. |
| `outcome.ts` | The steps from a random value to the stops and the payout. |
| `stats.ts` | Exact return to player over all 32768 stop combinations. |
| `beacon.ts` | drand round math, `LocalBeacon`, and `fetchDrandRound` for the HTTP API. |
| `casino-sim.ts` | `SimulatedCasino`, an in-memory copy of the contract. |

The contract has a copy of the strips and the paytable, because Solidity cannot import TypeScript. The test `contracts/test/contract-parity.test.ts` makes sure that both copies give the same results.

## contracts

`DrandBeacon` keeps drand rounds on chain. `ZodiacSlots` keeps the money and runs the bets. [Money flow](money-flow.md) tells the steps.

Each contract has its own owner. To change it, the owner calls `transferOwnership(newOwner)`
with a nonzero address. The current owner keeps all permissions until that address calls
`acceptOwnership()` on the same contract. Check `pendingOwner()` for the nomination. The
owner can replace it or call `cancelOwnershipTransfer()` before acceptance.

Hardhat uses the solc-js compiler from npm. Thus the build works on machines that cannot connect to `binaries.soliditylang.org`.

The scripts are:

- `deploy.ts` deploys both contracts and writes the addresses to `app/.env.local`.
- `relayer.ts` watches for bets, publishes the rounds and settles the bets.
- `export-abi.ts` writes the ABIs to `app/src/chain/abis.ts`. Run it after a change to a contract.

## app

The app has these layers:

| Folder | Content |
| --- | --- |
| `src/backend` | The `SlotBackend` interface and its two implementations. |
| `src/hooks/useSlotMachine.ts` | The game loop. It connects the backend, the stage and the sounds. |
| `src/stage` | The PixiJS stage: background, zodiac wheel, reels, constellation lines, particles, win banner. |
| `src/game` | Logic without drawing code: reel motion, screen shake, easing, win tiers, near-win check. |
| `src/audio` | Sound effects made at run time with the Web Audio API. |
| `src/components/game` | Game UI made with shadcn/ui. Each component takes its data as props. |
| `src/components/ui` | shadcn/ui components. |

### The game loop

`useSlotMachine` normally moves through four phases:

1. `placing`: the app sends the bet. The reels start to spin at once.
2. `waiting`: the app waits for the drand round of the bet and for the settle transaction.
3. `revealing`: the app gives the stops to the stage. The reels stop one by one. If the first two reels match on a payline, the last reel spins longer.
4. `idle`: the celebration ended. The player can spin again.

If a submitted transaction or settlement cannot be confirmed, the machine pauses in `pending` and stops auto spin. A retry checks the existing transaction or bet. It does not place another stake. A refund or a cancelled placement adds no spin to history.

On wallet connection the Ethereum backend reads `SpinRequested`, `SpinSettled` and `SpinRefunded` for the player up to the same block. It resumes the open bets in order. The deployment script writes `VITE_SLOTS_FROM_BLOCK` to limit the search to this deployment. Older configurations start at block zero.

The tab remembers the selected mode and saves pending transaction hashes in `sessionStorage`, keyed by network, contract and player. This covers the gap before the placement is mined and lets the app show a result that arrived during a reload. The contract events supply the stake, round and result. If storage is unavailable, the app can still find mined open bets. The offline demo starts a fresh simulation on reload.

The stage tells the hook when each reel lands and when the reveal ends. The hook plays win sounds only if the payout exceeds the stake. The history shows the gross payout and the net result before gas fees.

### Game feel

The stage adds these effects:

- Screen shake with "trauma". Each reel stop adds a little trauma. Wins add more. The shake is trauma squared.
- Motion blur on the reels, with a vertical blur filter and a stretch of the symbols.
- Reels that brake at a constant rate, go a little past the stop, and spring back.
- Constellation lines that draw from star to star over each winning payline.
- Particle bursts for profitable spins and a star fountain for big wins.
- A screen flash and a large banner for big wins.
- Stars that fall fast while the reels spin, and a zodiac wheel that turns faster.

The sounds use a pentatonic scale, so all notes sound good together. The app has no audio files and no image files. It draws all textures on a canvas at run time.

### Offline build

`npm run build:offline` sets `VITE_OFFLINE_ONLY=true`. The app then shows only the offline demo. The offline demo is not a mock of the UI. It runs `SimulatedCasino`, which has the same rules, the same error codes and the same money flow as the contract.
