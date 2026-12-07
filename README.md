# Zodiac Slots

Zodiac Slots is a prototype of a slot machine with an astrology theme.
The game runs in the browser. Bets and payouts run on Ethereum.
The drand network supplies the random values.

## Packages

| Folder | Content |
| --- | --- |
| `packages/game-core` | Game rules in TypeScript. The app, the contract tests and the relayer use this code. |
| `contracts` | Solidity contracts, Hardhat tests and scripts. |
| `app` | React app with PixiJS graphics. It has an offline mode that needs no blockchain. |

## Requirements

You need Node.js 22 and npm 10.

```bash
npm install
npm test
```
