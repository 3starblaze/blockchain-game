// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice A source of public random values that come in numbered rounds, as drand does.
interface IRandomnessBeacon {
    /// @notice The latest round that the network publishes at or before `timestamp`.
    function latestRoundAt(uint256 timestamp) external view returns (uint64);

    /// @notice The random value of a round, or zero if the round is not on chain yet.
    function randomnessOf(uint64 round) external view returns (bytes32);
}

/// @notice Checks a drand BLS signature on chain.
/// @dev The prototype has no implementation. A BN254 verifier for the drand "evmnet"
///      network can implement this interface. Then the beacon does not need to trust the relayer.
interface IDrandSignatureVerifier {
    function verify(uint64 round, bytes calldata signature) external view returns (bool);
}
