import { createPublicClient, http, parseAbi, type Address } from 'viem';
import { monadTestnet } from 'viem/chains';

export const arenaAddress = (process.env.NEXT_PUBLIC_TRADERIFT_ARENA ||
  '0xfd2839de36d048f7adea65a6a4507b81b4f6a6f5') as Address;
export const legacyArenaAddress =
  '0x324282dd4e739c36d1c4c8440372de0fb7cf71a7' as Address;
export const tokenAddress = (process.env.NEXT_PUBLIC_TRADERIFT_TOKEN ||
  '0x07ac30bd6ab41f91e47f0fbadb63ade4ce7edb6c') as Address;
export const onchainConfigured = Boolean(arenaAddress && tokenAddress);
export const publicClient = createPublicClient({
  chain: monadTestnet,
  transport: http(
    process.env.NEXT_PUBLIC_MONAD_RPC_URL ||
      monadTestnet.rpcUrls.default.http[0],
  ),
});

export const arenaAbi = parseAbi([
  'function oracle() view returns (address)',
  'function token() view returns (address)',
  'function nextRoundId() view returns (uint256)',
  'function credits(address) view returns (uint256)',
  'function nonces(address) view returns (uint256)',
  'function sessions(address) view returns (address key,uint128 maxPerRound,uint128 remaining,uint64 expiresAt)',
  'function rounds(uint256) view returns (bytes32 market,uint64 opensAt,uint64 closesAt,uint128 openPrice,uint128 closePrice,uint128 markPrice,uint64 markAt,bool cancelled,uint128 longMargin,uint128 shortMargin)',
  'function roundAt(bytes32,uint64) view returns (uint256)',
  'function positions(uint256,address) view returns (uint128 margin,bool isLong,bool closed)',
  'function previewRetreat(uint256,address) view returns (uint256)',
  'function deposit(uint256)',
  'function withdraw(uint256)',
  'function authorizeSession(address,uint128,uint128,uint64)',
  'function revokeSession()',
  'function enter(uint256,bool,uint256)',
  'function retreat(uint256)',
  'function claim(uint256)',
  'function cancelUnpricedRound(uint256)',
  'function enterWithSession(address,uint256,bool,uint256,uint256,bytes)',
  'function enterMarketWithSession(address,bytes32,uint64,bool,uint256,uint256,bytes)',
  'function retreatWithSession(address,uint256,uint256,bytes)',
]);

export const tokenAbi = parseAbi([
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function mint(address,uint256)',
]);

export const sessionTypes = {
  MarketEntry: [
    { name: 'player', type: 'address' },
    { name: 'market', type: 'bytes32' },
    { name: 'opensAt', type: 'uint64' },
    { name: 'isLong', type: 'bool' },
    { name: 'amount', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
  Entry: [
    { name: 'player', type: 'address' },
    { name: 'roundId', type: 'uint256' },
    { name: 'isLong', type: 'bool' },
    { name: 'amount', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
  Retreat: [
    { name: 'player', type: 'address' },
    { name: 'roundId', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
} as const;

export const sessionDomain = (verifyingContract: Address) =>
  ({
    name: 'TradeRiftArena',
    version: '1',
    chainId: monadTestnet.id,
    verifyingContract,
  }) as const;
