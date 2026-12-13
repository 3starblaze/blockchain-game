# Money flow

This document tells how ETH moves between the casino, the player and the `ZodiacSlots` contract.
All amounts stay in the contract until somebody takes them out with a transaction.

## Balances in the contract

The contract accounts for four kinds of money. Their sum equals the ETH balance for the normal operations below. ETH forced into the contract outside those operations does not give anyone extra credit.

| Name | Owner | Content |
| --- | --- | --- |
| `houseBalance` | Casino | Free bankroll. It covers new bets. The owner can take it out. |
| `lockedLiability` | Casino | Bankroll that is locked for open bets. It cannot leave the contract. |
| `balanceOf[player]` | Player | ETH that the player can bet or cash out. |
| open bet amounts | Player, then casino or player | The stake of each bet that waits for its drand round. |

## The casino point of view

The casino is the owner of the contract. The owner wallet deploys the contract and funds the bankroll.

1. The owner calls `fundHouse` with ETH, or sends ETH to the constructor. The ETH goes to `houseBalance`.
2. For each spin, the contract locks part of the bankroll. The lock is the top possible win minus the stake: `bet * 65.5 - bet`. The lock moves from `houseBalance` to `lockedLiability`. Thus the contract can always pay the top win, also when many bets are open.
3. If the bankroll is too small for the lock, the contract rejects the bet with `InsufficientHouseBalance`.
4. When the bet settles, the stake and the lock go into a pot. The payout goes from the pot to the player. The rest of the pot goes back to `houseBalance`.
5. The owner calls `withdrawHouse` to take free bankroll out. The owner cannot take `lockedLiability` or player balances.

For equally likely reel stops, the theoretical return to the player is 95.90% and the house edge is 4.10% before fees and integer rounding. Of 32,768 stop combinations, 9,834 pay something (30.01%) but only 1,290 pay more than the stake (3.94%). The test `packages/game-core/test/paytable.test.ts` checks these counts.

The bankroll limits how many bets can be open at the same time. With a bet of 0.1 ETH, the lock is 6.45 ETH. A bankroll of 100 ETH covers 15 open bets of 0.1 ETH.

## The player point of view

The player uses MetaMask. The player never gives the casino control of the wallet.

1. The player calls `deposit` with ETH, or sends ETH to the contract address. The ETH goes to `balanceOf[player]`.
2. The player calls `spin(amount)`. The stake moves from the player balance into an open bet. If the balance is too low, the app calls `depositAndSpin` with the stake as the transaction value.
3. The bet uses the drand round that comes two rounds after the bet. On drand quicknet this is 3 to 6 seconds.
4. When the round is on chain, the relayer calls `settle`. Anybody can call `settle`, also the player. The payout goes to `balanceOf[player]`.
5. The player calls `cashout`. The contract sends the whole player balance to the player wallet.

At the target round plus 100 (five minutes later on quicknet), anybody can call `refund` if the draw is still absent from the beacon contract. The player gets the stake back and the house recovers the lock. Once published on chain, even after the timeout, a draw must be settled. The contract cannot tell whether somebody withheld a draw already available off chain.

## Example

The casino funds 100 ETH. A player deposits 1 ETH and bets 0.01 ETH.

| Step | Player wallet | Player balance | Open bet | Locked | Free bankroll |
| --- | --- | --- | --- | --- | --- |
| Start | 10 | 0 | 0 | 0 | 100 |
| Deposit 1 ETH | 9 | 1 | 0 | 0 | 100 |
| Spin 0.01 ETH | 9 | 0.99 | 0.01 | 0.645 | 99.355 |
| Win 17.5x (0.175 ETH) | 9 | 1.165 | 0 | 0 | 99.835 |
| Cash out | 10.165 | 0 | 0 | 0 | 99.835 |

If the spin loses, the pot of 0.655 ETH goes back to the bankroll. The free bankroll is then 100.01 ETH.

## Events

Each step emits an event. The app shows them in the Ledger tab.

| Event | Money move |
| --- | --- |
| `HouseFunded` | Casino wallet to free bankroll |
| `HouseWithdrawn` | Free bankroll to casino wallet |
| `Deposited` | Player wallet to player balance |
| `SpinRequested` | Player balance to open bet, free bankroll to locked |
| `SpinSettled` | Open bet and lock to player balance and free bankroll |
| `SpinRefunded` | Open bet to player balance, lock to free bankroll |
| `CashedOut` | Player balance to player wallet |
