// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {TradeRiftArena} from "./TradeRiftArena.sol";

contract TradeRiftMainnetArena is TradeRiftArena {
    bool public entriesPaused = true;
    uint128 public immutable maxStake;
    uint256 public immutable maxReserved;
    address public pendingOwner;

    error EntriesPaused();
    error ExposureLimit();
    event EntriesPauseChanged(bool paused);
    event OwnershipTransferStarted(address indexed owner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event OracleChanged(address indexed previousOracle, address indexed newOracle);

    constructor(IERC20 usdc, address oracle_, address owner_, uint128 maxStake_, uint256 maxReserved_)
        TradeRiftArena(usdc, oracle_)
    {
        if (address(usdc).code.length == 0 || IERC20Metadata(address(usdc)).decimals() != 6 ||
            owner_ == address(0) || owner_ == oracle_ || maxStake_ == 0 ||
            maxReserved_ < uint256(maxStake_) * WIN_BPS / BPS) revert InvalidInput();
        owner = owner_;
        maxStake = maxStake_;
        maxReserved = maxReserved_;
    }

    function setEntriesPaused(bool paused) external onlyOwner {
        entriesPaused = paused;
        emit EntriesPauseChanged(paused);
    }

    function deposit(uint256 amount) public override {
        if (entriesPaused) revert EntriesPaused();
        if (availableReserve() < uint256(maxStake) * (WIN_BPS - BPS) / BPS) revert InsufficientReserve();
        super.deposit(amount);
    }

    function transferOwnership(address next) external onlyOwner {
        if (next == address(0) || next == oracle) revert InvalidInput();
        pendingOwner = next;
        emit OwnershipTransferStarted(owner, next);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert Unauthorized();
        address previous = owner;
        owner = msg.sender;
        pendingOwner = address(0);
        emit OwnershipTransferred(previous, msg.sender);
    }

    function setOracle(address next) external override onlyOwner {
        if (!entriesPaused || next == address(0) || next == owner || next == pendingOwner) revert InvalidInput();
        address previous = oracle;
        oracle = next;
        emit OracleChanged(previous, next);
    }

    function _enter(uint256 roundId, address player, bool isLong, uint256 amount) internal override {
        if (entriesPaused) revert EntriesPaused();
        if (amount > maxStake || reserved + amount * WIN_BPS / BPS > maxReserved) revert ExposureLimit();
        super._enter(roundId, player, isLong, amount);
    }
}
