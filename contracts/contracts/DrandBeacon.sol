// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IRandomnessBeacon, IDrandSignatureVerifier} from "./IRandomnessBeacon.sol";

/// @title DrandBeacon
/// @notice Keeps drand rounds on chain, so that contracts can read them.
/// @dev A relayer reads each round from the drand HTTP API and calls `publish`.
///      The random value is `sha256(signature)`, as drand defines it.
///      If the owner sets a verifier, the beacon also checks the BLS signature.
///      Without a verifier, the players must trust the relayer for the signature.
///      The time check prevents early publication, but cannot authenticate a draw.
contract DrandBeacon is IRandomnessBeacon {
    bytes32 public immutable chainHash;
    uint64 public immutable genesisTime;
    uint64 public immutable period;

    address public owner;
    IDrandSignatureVerifier public verifier;
    mapping(address => bool) public isRelayer;

    mapping(uint64 => bytes32) private _randomness;

    event RoundPublished(uint64 indexed round, bytes32 randomness, bytes signature);
    event RelayerSet(address indexed relayer, bool allowed);
    event VerifierSet(address indexed verifier);
    event OwnerChanged(address indexed newOwner);

    error NotOwner();
    error NotRelayer();
    error ZeroRound();
    error RoundInFuture(uint64 round, uint64 latest);
    error AlreadyPublished(uint64 round);
    error BadSignature(uint64 round);
    error ZeroPeriod();

    constructor(bytes32 chainHash_, uint64 genesisTime_, uint64 period_, address relayer) {
        if (period_ == 0) revert ZeroPeriod();
        chainHash = chainHash_;
        genesisTime = genesisTime_;
        period = period_;
        owner = msg.sender;
        isRelayer[relayer] = true;
        emit RelayerSet(relayer, true);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function setRelayer(address relayer, bool allowed) external onlyOwner {
        isRelayer[relayer] = allowed;
        emit RelayerSet(relayer, allowed);
    }

    function setVerifier(IDrandSignatureVerifier verifier_) external onlyOwner {
        verifier = verifier_;
        emit VerifierSet(address(verifier_));
    }

    function transferOwnership(address newOwner) external onlyOwner {
        owner = newOwner;
        emit OwnerChanged(newOwner);
    }

    /// @notice Store the signature of a drand round.
    function publish(uint64 round, bytes calldata signature) external {
        if (!isRelayer[msg.sender]) revert NotRelayer();
        if (round == 0) revert ZeroRound();
        uint64 latest = latestRoundAt(block.timestamp);
        if (round > latest) revert RoundInFuture(round, latest);
        if (_randomness[round] != bytes32(0)) revert AlreadyPublished(round);
        if (signature.length == 0 || (address(verifier) != address(0) && !verifier.verify(round, signature))) {
            revert BadSignature(round);
        }

        bytes32 randomness = sha256(signature);
        _randomness[round] = randomness;
        emit RoundPublished(round, randomness, signature);
    }

    function latestRoundAt(uint256 timestamp) public view returns (uint64) {
        if (timestamp < genesisTime) return 0;
        return uint64((timestamp - genesisTime) / period + 1);
    }

    function randomnessOf(uint64 round) external view returns (bytes32) {
        return _randomness[round];
    }
}
