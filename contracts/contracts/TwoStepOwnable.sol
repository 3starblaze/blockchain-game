// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Ownership changes only when the nominated account accepts.
abstract contract TwoStepOwnable {
    address public owner;
    address public pendingOwner;

    event OwnerChanged(address indexed newOwner);
    event OwnershipTransferStarted(address indexed owner, address indexed pendingOwner);
    event OwnershipTransferCancelled(address indexed pendingOwner);

    error NotOwner();
    error NotPendingOwner();
    error ZeroOwner();

    constructor() {
        owner = msg.sender;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroOwner();
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function cancelOwnershipTransfer() external onlyOwner {
        emit OwnershipTransferCancelled(pendingOwner);
        delete pendingOwner;
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotPendingOwner();
        delete pendingOwner;
        owner = msg.sender;
        emit OwnerChanged(msg.sender);
    }
}
