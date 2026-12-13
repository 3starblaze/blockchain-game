// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IRandomnessBeacon} from "./IRandomnessBeacon.sol";

/// @title ZodiacSlots
/// @notice A 3x3 slot machine with 5 paylines. The 12 zodiac signs are the symbols.
/// @dev Money flow:
///      1. The owner funds the house bankroll with `fundHouse`.
///      2. A player deposits ETH with `deposit` (or sends ETH to the contract).
///      3. `spin` moves the bet from the player balance into an open bet. It also locks
///         bankroll for the highest possible win, so that the contract can always pay.
///         The bet uses a drand round that is not published yet.
///      4. When the round is on the beacon, anybody calls `settle`. The payout goes to the
///         player balance. The rest of the stake and the lock go back to the bankroll.
///      5. The player calls `cashout` to get the balance back to the wallet.
///      After REFUND_AFTER_ROUNDS, anybody can refund if the round is still unavailable on chain.
///
///      The reel strips and the paytable are copies of `packages/game-core`.
///      The test `contract-parity` makes sure that both copies give the same results.
contract ZodiacSlots {
    // ---- game constants ----------------------------------------------------

    uint256 public constant STRIP_LENGTH = 32;
    uint256 public constant LINE_COUNT = 5;
    uint256 public constant RARE_SIGN_MULTIPLIER = 4800;
    uint256 public constant COMMON_SIGN_MULTIPLIER = 1750;
    uint256 public constant ELEMENT_MULTIPLIER = 50;
    uint256 public constant MAX_TOTAL_MULTIPLIER = 6550;
    uint256 public constant MULTIPLIER_DENOMINATOR = 100;
    uint64 public constant ROUND_DELAY = 2;
    uint64 public constant REFUND_AFTER_ROUNDS = 100;

    bytes internal constant STRIP_0 = hex"0b010607050b01030600020107050204050a0309040708090a03080009060a02";
    bytes internal constant STRIP_1 = hex"09020a030205060a0b07080605030b040107050907010a000401090302000806";
    bytes internal constant STRIP_2 = hex"04010809030a0602010705000a06050b08030b040307050200090a0109060702";

    // ---- state -------------------------------------------------------------

    enum Status {
        None,
        Pending,
        Settled,
        Refunded
    }

    struct Bet {
        address player;
        uint96 amount;
        uint64 round;
        Status status;
        uint128 locked;
    }

    IRandomnessBeacon public immutable beacon;
    address public owner;
    uint256 public minBet;
    uint256 public maxBet;

    /// @notice Bankroll that is free to cover new bets or to go back to the owner.
    uint256 public houseBalance;
    /// @notice Bankroll that is locked for open bets.
    uint256 public lockedLiability;
    /// @notice ETH that each player can bet or cash out.
    mapping(address => uint256) public balanceOf;
    mapping(uint256 => Bet) public bets;
    uint256 public nextBetId = 1;

    uint256 private _entered = 1;

    // ---- events and errors -------------------------------------------------

    event HouseFunded(address indexed from, uint256 amount);
    event HouseWithdrawn(address indexed to, uint256 amount);
    event Deposited(address indexed player, uint256 amount);
    event SpinRequested(uint256 indexed betId, address indexed player, uint256 amount, uint64 round, uint256 locked);
    event SpinSettled(
        uint256 indexed betId,
        address indexed player,
        uint256 payout,
        uint8[3] stops,
        uint256 totalMultiplier,
        bytes32 randomness
    );
    event SpinRefunded(uint256 indexed betId, address indexed player, uint256 amount);
    event CashedOut(address indexed player, uint256 amount);
    event LimitsChanged(uint256 minBet, uint256 maxBet);
    event OwnerChanged(address indexed newOwner);

    error NotOwner();
    error ZeroAmount();
    error BetOutOfRange();
    error InsufficientBalance();
    error InsufficientHouseBalance();
    error UnknownBet();
    error BetNotPending();
    error RoundNotPublished(uint64 round);
    error RoundAlreadyPublished(uint64 round);
    error TooEarlyForRefund();
    error NothingToCashOut();
    error TransferFailed();
    error Reentrancy();

    constructor(IRandomnessBeacon beacon_, uint256 minBet_, uint256 maxBet_) payable {
        _validateLimits(minBet_, maxBet_);
        beacon = beacon_;
        owner = msg.sender;
        minBet = minBet_;
        maxBet = maxBet_;
        if (msg.value > 0) {
            houseBalance = msg.value;
            emit HouseFunded(msg.sender, msg.value);
        }
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (_entered != 1) revert Reentrancy();
        _entered = 2;
        _;
        _entered = 1;
    }

    // ---- casino owner ------------------------------------------------------

    function fundHouse() external payable {
        if (msg.value == 0) revert ZeroAmount();
        houseBalance += msg.value;
        emit HouseFunded(msg.sender, msg.value);
    }

    /// @notice Take free bankroll out. Locked bankroll stays until its bets settle.
    function withdrawHouse(uint256 amount) external onlyOwner nonReentrant {
        if (amount > houseBalance) revert InsufficientHouseBalance();
        houseBalance -= amount;
        emit HouseWithdrawn(msg.sender, amount);
        _send(msg.sender, amount);
    }

    function setLimits(uint256 minBet_, uint256 maxBet_) external onlyOwner {
        _validateLimits(minBet_, maxBet_);
        minBet = minBet_;
        maxBet = maxBet_;
        emit LimitsChanged(minBet_, maxBet_);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        owner = newOwner;
        emit OwnerChanged(newOwner);
    }

    // ---- player ------------------------------------------------------------

    receive() external payable {
        _deposit();
    }

    function deposit() external payable {
        _deposit();
    }

    /// @notice Deposit `msg.value` and bet it in one transaction.
    function depositAndSpin() external payable returns (uint256 betId) {
        _deposit();
        return _spin(msg.value);
    }

    function spin(uint256 amount) external returns (uint256 betId) {
        return _spin(amount);
    }

    /// @notice Anybody can settle a bet after its round is on the beacon.
    function settle(uint256 betId) external {
        Bet storage bet = bets[betId];
        if (bet.status == Status.None) revert UnknownBet();
        if (bet.status != Status.Pending) revert BetNotPending();
        bytes32 randomness = beacon.randomnessOf(bet.round);
        if (randomness == bytes32(0)) revert RoundNotPublished(bet.round);

        (uint8[3] memory stops, uint256 totalMultiplier, uint256 payout) =
            previewOutcome(randomness, betId, bet.amount);

        bet.status = Status.Settled;
        uint256 pot = uint256(bet.amount) + bet.locked;
        lockedLiability -= bet.locked;
        houseBalance += pot - payout;
        balanceOf[bet.player] += payout;

        emit SpinSettled(betId, bet.player, payout, stops, totalMultiplier, randomness);
    }

    function refund(uint256 betId) external {
        Bet storage bet = bets[betId];
        if (bet.status == Status.None) revert UnknownBet();
        if (bet.status != Status.Pending) revert BetNotPending();
        if (beacon.latestRoundAt(block.timestamp) < bet.round + REFUND_AFTER_ROUNDS) revert TooEarlyForRefund();
        if (beacon.randomnessOf(bet.round) != bytes32(0)) revert RoundAlreadyPublished(bet.round);

        bet.status = Status.Refunded;
        lockedLiability -= bet.locked;
        houseBalance += bet.locked;
        balanceOf[bet.player] += bet.amount;
        emit SpinRefunded(betId, bet.player, bet.amount);
    }

    /// @notice Send the whole player balance back to the player wallet.
    function cashout() external nonReentrant {
        uint256 amount = balanceOf[msg.sender];
        if (amount == 0) revert NothingToCashOut();
        balanceOf[msg.sender] = 0;
        emit CashedOut(msg.sender, amount);
        _send(msg.sender, amount);
    }

    // ---- views -------------------------------------------------------------

    function maxPayoutFor(uint256 amount) public pure returns (uint256) {
        return (amount * MAX_TOTAL_MULTIPLIER) / MULTIPLIER_DENOMINATOR;
    }

    /// @notice The result of a bet for a given random value. The app uses the same math.
    function previewOutcome(bytes32 randomness, uint256 betId, uint256 amount)
        public
        pure
        returns (uint8[3] memory stops, uint256 totalMultiplier, uint256 payout)
    {
        bytes32 seed = keccak256(abi.encodePacked(randomness, betId));
        for (uint8 i = 0; i < 3; i++) {
            stops[i] = uint8(uint256(keccak256(abi.encodePacked(seed, i))) % STRIP_LENGTH);
        }
        totalMultiplier = multiplierForStops(stops);
        payout = (amount * totalMultiplier) / MULTIPLIER_DENOMINATOR;
    }

    function multiplierForStops(uint8[3] memory stops) public pure returns (uint256 total) {
        // grid[row][reel]
        uint8[3][3] memory grid;
        for (uint256 reel = 0; reel < 3; reel++) {
            for (uint256 row = 0; row < 3; row++) {
                grid[row][reel] = symbolAt(reel, uint256(stops[reel]) + STRIP_LENGTH + row - 1);
            }
        }
        // Paylines: middle, top, bottom, falling diagonal, rising diagonal.
        total += _lineMultiplier(grid[1][0], grid[1][1], grid[1][2]);
        total += _lineMultiplier(grid[0][0], grid[0][1], grid[0][2]);
        total += _lineMultiplier(grid[2][0], grid[2][1], grid[2][2]);
        total += _lineMultiplier(grid[0][0], grid[1][1], grid[2][2]);
        total += _lineMultiplier(grid[2][0], grid[1][1], grid[0][2]);
    }

    function symbolAt(uint256 reel, uint256 position) public pure returns (uint8) {
        uint256 p = position % STRIP_LENGTH;
        if (reel == 0) return uint8(STRIP_0[p]);
        if (reel == 1) return uint8(STRIP_1[p]);
        return uint8(STRIP_2[p]);
    }

    function signMultiplier(uint8 sign) public pure returns (uint256) {
        // Aries, Leo, Sagittarius and Pisces are rare.
        if (sign == 0 || sign == 4 || sign == 8 || sign == 11) return RARE_SIGN_MULTIPLIER;
        return COMMON_SIGN_MULTIPLIER;
    }

    // ---- internal ----------------------------------------------------------

    function _validateLimits(uint256 minBet_, uint256 maxBet_) internal pure {
        if (minBet_ == 0 || minBet_ > maxBet_ || maxBet_ > type(uint96).max) revert BetOutOfRange();
    }

    function _lineMultiplier(uint8 a, uint8 b, uint8 c) internal pure returns (uint256) {
        if (a == b && b == c) return signMultiplier(a);
        // The element of a sign is `sign % 4`: fire, earth, air, water.
        if (a % 4 == b % 4 && b % 4 == c % 4) return ELEMENT_MULTIPLIER;
        return 0;
    }

    function _deposit() internal {
        if (msg.value == 0) revert ZeroAmount();
        balanceOf[msg.sender] += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function _spin(uint256 amount) internal returns (uint256 betId) {
        if (amount < minBet || amount > maxBet) revert BetOutOfRange();
        uint256 bal = balanceOf[msg.sender];
        if (bal < amount) revert InsufficientBalance();
        uint256 maxPayout = maxPayoutFor(amount);
        uint256 locked = maxPayout > amount ? maxPayout - amount : 0;
        if (locked > houseBalance) revert InsufficientHouseBalance();

        balanceOf[msg.sender] = bal - amount;
        houseBalance -= locked;
        lockedLiability += locked;

        betId = nextBetId++;
        uint64 round = beacon.latestRoundAt(block.timestamp) + ROUND_DELAY;
        bets[betId] = Bet({
            player: msg.sender,
            amount: uint96(amount),
            round: round,
            status: Status.Pending,
            locked: uint128(locked)
        });
        emit SpinRequested(betId, msg.sender, amount, round, locked);
    }

    function _send(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
