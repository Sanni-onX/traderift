// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

contract TradeRiftArena is ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    uint256 public constant WIN_BPS = 19_700;
    uint256 public constant DRAW_BPS = 9_700;
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_MARK_DELAY = 5;
    bytes32 private constant ENTRY_TYPEHASH = keccak256("Entry(address player,uint256 roundId,bool isLong,uint256 amount,uint256 nonce)");
    bytes32 private constant MARKET_ENTRY_TYPEHASH = keccak256("MarketEntry(address player,bytes32 market,uint64 opensAt,bool isLong,uint256 amount,uint256 nonce)");
    bytes32 private constant RETREAT_TYPEHASH = keccak256("Retreat(address player,uint256 roundId,uint256 nonce)");

    struct Session {
        address key;
        uint128 maxPerRound;
        uint128 remaining;
        uint64 expiresAt;
    }

    struct Round {
        bytes32 market;
        uint64 opensAt;
        uint64 closesAt;
        uint128 openPrice;
        uint128 closePrice;
        uint128 markPrice;
        uint64 markAt;
        bool cancelled;
        uint128 longMargin;
        uint128 shortMargin;
    }

    struct Position {
        uint128 margin;
        bool isLong;
        bool closed;
    }

    IERC20 public immutable token;
    address public owner;
    address public oracle;
    uint256 public nextRoundId = 1;
    uint256 public totalCredits;
    uint256 public reserved;
    mapping(address => uint256) public credits;
    mapping(address => Session) public sessions;
    mapping(address => uint256) public nonces;
    mapping(uint256 => Round) public rounds;
    mapping(bytes32 => mapping(uint64 => uint256)) public roundAt;
    mapping(uint256 => mapping(address => Position)) public positions;

    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, uint256 amount);
    event SessionAuthorized(address indexed player, address indexed key, uint256 maxPerRound, uint256 budget, uint256 expiresAt);
    event SessionRevoked(address indexed player);
    event RoundCreated(uint256 indexed roundId, bytes32 indexed market, uint256 opensAt, uint256 closesAt);
    event PriceMarked(uint256 indexed roundId, uint256 price, uint256 observedAt, uint8 kind);
    event Entered(uint256 indexed roundId, address indexed player, bool isLong, uint256 margin);
    event Exited(uint256 indexed roundId, address indexed player, uint256 payout, bool early);
    event RoundCancelled(uint256 indexed roundId);

    error Unauthorized();
    error InvalidInput();
    error InvalidPhase();
    error InsufficientCredit();
    error InsufficientReserve();
    error StaleMark();

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyOracle() {
        if (msg.sender != oracle) revert Unauthorized();
        _;
    }

    constructor(IERC20 token_, address oracle_) EIP712("TradeRiftArena", "1") {
        if (address(token_) == address(0) || oracle_ == address(0)) revert InvalidInput();
        token = token_;
        owner = msg.sender;
        oracle = oracle_;
    }

    function setOracle(address next) external virtual onlyOwner {
        if (next == address(0)) revert InvalidInput();
        oracle = next;
    }

    function deposit(uint256 amount) public virtual nonReentrant {
        if (amount == 0) revert InvalidInput();
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) - beforeBalance != amount) revert InvalidInput();
        credits[msg.sender] += amount;
        totalCredits += amount;
        emit Deposited(msg.sender, amount);
    }

    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0 || credits[msg.sender] < amount) revert InsufficientCredit();
        credits[msg.sender] -= amount;
        totalCredits -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    function availableReserve() public view returns (uint256) {
        uint256 balance = token.balanceOf(address(this));
        uint256 liabilities = totalCredits + reserved;
        return balance > liabilities ? balance - liabilities : 0;
    }

    function withdrawReserve(uint256 amount) external onlyOwner nonReentrant {
        if (amount > availableReserve()) revert InsufficientReserve();
        token.safeTransfer(owner, amount);
    }

    function authorizeSession(address key, uint128 maxPerRound, uint128 budget, uint64 expiresAt) external {
        if (key == address(0) || maxPerRound == 0 || budget == 0 || expiresAt <= block.timestamp) revert InvalidInput();
        sessions[msg.sender] = Session(key, maxPerRound, budget, expiresAt);
        emit SessionAuthorized(msg.sender, key, maxPerRound, budget, expiresAt);
    }

    function revokeSession() external {
        delete sessions[msg.sender];
        emit SessionRevoked(msg.sender);
    }

    function createRound(bytes32 market, uint64 opensAt) external returns (uint256 roundId) {
        if (msg.sender != owner && msg.sender != oracle) revert Unauthorized();
        if (market == bytes32(0) || opensAt < block.timestamp + 10 || roundAt[market][opensAt] != 0) revert InvalidInput();
        roundId = nextRoundId++;
        roundAt[market][opensAt] = roundId;
        rounds[roundId] = Round(market, opensAt, opensAt + 30, 0, 0, 0, 0, false, 0, 0);
        emit RoundCreated(roundId, market, opensAt, opensAt + 30);
    }

    function enterMarketWithSession(
        address player, bytes32 market, uint64 opensAt, bool isLong, uint256 amount, uint256 nonce, bytes calldata signature
    ) external {
        if ((market != bytes32("BTC") && market != bytes32("ETH") && market != bytes32("MON")) ||
            opensAt % 40 != 10 || block.timestamp < opensAt - 10 || block.timestamp >= opensAt) revert InvalidPhase();
        Session storage session = sessions[player];
        if (session.key == address(0) || block.timestamp > session.expiresAt || amount > session.maxPerRound || amount > session.remaining || nonce != nonces[player]) revert Unauthorized();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(MARKET_ENTRY_TYPEHASH, player, market, opensAt, isLong, amount, nonce)));
        if (ECDSA.recover(digest, signature) != session.key) revert Unauthorized();
        uint256 roundId = roundAt[market][opensAt];
        if (roundId == 0) {
            roundId = nextRoundId++;
            roundAt[market][opensAt] = roundId;
            rounds[roundId] = Round(market, opensAt, opensAt + 30, 0, 0, 0, 0, false, 0, 0);
            emit RoundCreated(roundId, market, opensAt, opensAt + 30);
        }
        nonces[player] = nonce + 1;
        session.remaining -= uint128(amount);
        _enter(roundId, player, isLong, amount);
    }

    function enter(uint256 roundId, bool isLong, uint256 amount) external {
        _enter(roundId, msg.sender, isLong, amount);
    }

    function enterWithSession(
        address player, uint256 roundId, bool isLong, uint256 amount, uint256 nonce, bytes calldata signature
    ) external {
        Session storage session = sessions[player];
        if (session.key == address(0) || block.timestamp > session.expiresAt || amount > session.maxPerRound || amount > session.remaining) revert Unauthorized();
        if (nonce != nonces[player]) revert Unauthorized();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(ENTRY_TYPEHASH, player, roundId, isLong, amount, nonce)));
        if (ECDSA.recover(digest, signature) != session.key) revert Unauthorized();
        nonces[player] = nonce + 1;
        session.remaining -= uint128(amount);
        _enter(roundId, player, isLong, amount);
    }

    function _enter(uint256 roundId, address player, bool isLong, uint256 amount) internal virtual {
        Round storage round = rounds[roundId];
        if (round.opensAt == 0 || block.timestamp >= round.opensAt || round.cancelled) revert InvalidPhase();
        if (amount == 0 || amount > type(uint128).max || positions[roundId][player].margin != 0) revert InvalidInput();
        if (credits[player] < amount) revert InsufficientCredit();
        uint256 liability = amount * WIN_BPS / BPS;
        if (availableReserve() + amount < liability) revert InsufficientReserve();
        credits[player] -= amount;
        totalCredits -= amount;
        reserved += liability;
        if (isLong) round.longMargin += uint128(amount);
        else round.shortMargin += uint128(amount);
        positions[roundId][player] = Position(uint128(amount), isLong, false);
        emit Entered(roundId, player, isLong, amount);
    }

    function reportOpen(uint256 roundId, uint128 price, uint64 observedAt) external onlyOracle {
        Round storage round = rounds[roundId];
        if (round.opensAt == 0 || round.cancelled || round.openPrice != 0 || price == 0 ||
            observedAt < round.opensAt || observedAt > round.opensAt + 2 ||
            block.timestamp < round.opensAt || block.timestamp > round.opensAt + MAX_MARK_DELAY || observedAt > block.timestamp) revert InvalidPhase();
        round.openPrice = price;
        round.markPrice = price;
        round.markAt = observedAt;
        emit PriceMarked(roundId, price, observedAt, 0);
    }

    function reportMark(uint256 roundId, uint128 price, uint64 observedAt) external onlyOracle {
        Round storage round = rounds[roundId];
        if (round.openPrice == 0 || round.cancelled || round.closePrice != 0 || price == 0 ||
            block.timestamp >= round.closesAt || observedAt < round.markAt || observedAt > block.timestamp ||
            block.timestamp - observedAt > 2) revert InvalidPhase();
        round.markPrice = price;
        round.markAt = observedAt;
        emit PriceMarked(roundId, price, observedAt, 1);
    }

    function retreat(uint256 roundId) external {
        _retreat(roundId, msg.sender);
    }

    function retreatWithSession(address player, uint256 roundId, uint256 nonce, bytes calldata signature) external {
        Session storage session = sessions[player];
        if (session.key == address(0) || block.timestamp > session.expiresAt || nonce != nonces[player]) revert Unauthorized();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(RETREAT_TYPEHASH, player, roundId, nonce)));
        if (ECDSA.recover(digest, signature) != session.key) revert Unauthorized();
        nonces[player] = nonce + 1;
        _retreat(roundId, player);
    }

    function _retreat(uint256 roundId, address player) private {
        Round storage round = rounds[roundId];
        Position storage position = positions[roundId][player];
        if (round.openPrice == 0 || round.cancelled || block.timestamp >= round.closesAt || position.margin == 0 || position.closed) revert InvalidPhase();
        if (block.timestamp - round.markAt > 2) revert StaleMark();
        uint256 payout = previewRetreat(roundId, player);
        _exit(roundId, player, payout, true);
    }

    function previewRetreat(uint256 roundId, address player) public view returns (uint256) {
        Round storage round = rounds[roundId];
        Position storage position = positions[roundId][player];
        if (round.openPrice == 0 || position.margin == 0 || position.closed) return 0;
        uint256 elapsed = block.timestamp > round.opensAt ? block.timestamp - round.opensAt : 0;
        if (elapsed > 30) elapsed = 30;
        uint256 progress = elapsed * BPS / 30;
        uint256 commitment = 2_000 + 8_000 * progress / BPS;
        uint256 move = round.markPrice > round.openPrice ? round.markPrice - round.openPrice : round.openPrice - round.markPrice;
        uint256 moveCentiBps = move * 1_000_000 / round.openPrice;
        uint256 remaining = 30 - elapsed;
        uint256 uncertaintyCentiBps = (300 * remaining * remaining + 899) / 900;
        uint256 pressure = moveCentiBps == 0 ? 0 : moveCentiBps * BPS / (moveCentiBps + uncertaintyCentiBps);
        bool ahead = position.isLong ? round.markPrice > round.openPrice : round.markPrice < round.openPrice;
        uint256 multiple = round.markPrice == round.openPrice
            ? DRAW_BPS
            : ahead
                ? DRAW_BPS + pressure * commitment / BPS
                : DRAW_BPS - DRAW_BPS * pressure * commitment / BPS / BPS;
        return uint256(position.margin) * multiple / BPS;
    }

    function reportClose(uint256 roundId, uint128 price, uint64 observedAt) external onlyOracle {
        Round storage round = rounds[roundId];
        if (round.openPrice == 0 || round.cancelled || round.closePrice != 0 || price == 0 ||
            observedAt < round.closesAt || observedAt > round.closesAt + 2 ||
            block.timestamp < round.closesAt || block.timestamp > round.closesAt + MAX_MARK_DELAY || observedAt > block.timestamp) revert InvalidPhase();
        round.closePrice = price;
        emit PriceMarked(roundId, price, observedAt, 2);
    }

    function cancelUnpricedRound(uint256 roundId) external {
        Round storage round = rounds[roundId];
        if (round.opensAt == 0 || round.cancelled || round.closePrice != 0 ||
            (round.openPrice == 0 ? block.timestamp <= round.opensAt + MAX_MARK_DELAY : block.timestamp <= round.closesAt + MAX_MARK_DELAY)) revert InvalidPhase();
        round.cancelled = true;
        emit RoundCancelled(roundId);
    }

    function claim(uint256 roundId) external {
        Round storage round = rounds[roundId];
        Position storage position = positions[roundId][msg.sender];
        if (position.margin == 0 || position.closed || (!round.cancelled && round.closePrice == 0)) revert InvalidPhase();
        uint256 payout = round.cancelled ? position.margin :
            round.closePrice == round.openPrice ? uint256(position.margin) * DRAW_BPS / BPS :
            (position.isLong == (round.closePrice > round.openPrice) ? uint256(position.margin) * WIN_BPS / BPS : 0);
        _exit(roundId, msg.sender, payout, false);
    }

    function _exit(uint256 roundId, address player, uint256 payout, bool early) private {
        Position storage position = positions[roundId][player];
        position.closed = true;
        if (early) {
            Round storage round = rounds[roundId];
            if (position.isLong) round.longMargin -= position.margin;
            else round.shortMargin -= position.margin;
        }
        reserved -= uint256(position.margin) * WIN_BPS / BPS;
        credits[player] += payout;
        totalCredits += payout;
        emit Exited(roundId, player, payout, early);
    }
}
