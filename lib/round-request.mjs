import { isAddress, keccak256, toHex } from 'viem';

export const requestTypes = {
  RoundRequest: [
    { name: 'player', type: 'address' },
    { name: 'market', type: 'string' },
    { name: 'amount', type: 'uint256' },
    { name: 'nonce', type: 'bytes32' },
    { name: 'expiresAt', type: 'uint64' },
  ],
};
export const requestDomain = (arena, chainId = 10143) => ({
  name: 'TradeRift Round Requests',
  version: '1',
  chainId,
  verifyingContract: arena,
});
export function parseRoundRequest(data, now = Math.floor(Date.now() / 1000)) {
  if (
    !data ||
    !isAddress(data.player ?? '') ||
    !['BTC', 'ETH', 'MON'].includes(data.market) ||
    !/^\d{1,18}$/.test(data.amount ?? '') ||
    !/^0x[0-9a-fA-F]{64}$/.test(data.nonce ?? '') ||
    !/^0x[0-9a-fA-F]{130}$/.test(data.signature ?? '') ||
    !Number.isSafeInteger(data.expiresAt) ||
    // Acceptance lasts at most 35 seconds, less than the 40-second cooldown.
    // Therefore an old signature cannot be reused for a later round.
    data.expiresAt < now + 60 ||
    data.expiresAt > now + 95
  )
    throw new Error('Invalid or expired round request.');
  const amount = BigInt(data.amount);
  if (amount < 1000000n || amount % 1000000n)
    throw new Error('Use a whole token stake of at least 1.');
  return {
    player: data.player,
    market: data.market,
    amount,
    nonce: data.nonce,
    expiresAt: BigInt(data.expiresAt),
  };
}
export function operatorMessage(arena, method, at, body = '', chainId = 10143) {
  return `TradeRift operator requests\n${chainId}\n${arena.toLowerCase()}\n${method}\n${at}\n${keccak256(toHex(body))}`;
}
