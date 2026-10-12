import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverTypedDataAddress, verifyMessage } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  parseRoundRequest,
  requestDomain,
  requestTypes,
  operatorMessage,
} from '../lib/round-request.mjs';
const signer = privateKeyToAccount(`0x${'11'.repeat(32)}`);
const arena = '0x324282dd4e739c36d1c4c8440372de0fb7cf71a7';
const request = {
  player: signer.address,
  market: 'BTC',
  amount: '25000000',
  nonce: `0x${'22'.repeat(32)}`,
  expiresAt: 190,
  signature: `0x${'00'.repeat(65)}`,
};
test('round requests reject expired, oversized and fractional stakes', () => {
  assert.equal(parseRoundRequest(request, 100).amount, 25000000n);
  for (const bad of [
    { expiresAt: 104 },
    { expiresAt: 196 },
    { expiresAt: 159 },
    { amount: '1000001' },
    { amount: '0' },
    { market: 'SOL' },
    { nonce: '0x0' },
    { player: 'invalid' },
  ])
    assert.throws(() => parseRoundRequest({ ...request, ...bad }, 100));
});
test('player proof binds arena, chain, market, stake, deadline and nonce', async () => {
  const message = parseRoundRequest(request, 100);
  const typed = {
    domain: requestDomain(arena),
    types: requestTypes,
    primaryType: 'RoundRequest',
    message,
  };
  const signature = await signer.signTypedData(typed);
  assert.equal(
    await recoverTypedDataAddress({ ...typed, signature }),
    signer.address,
  );
  assert.notEqual(
    await recoverTypedDataAddress({
      ...typed,
      signature,
      message: { ...message, market: 'ETH' },
    }),
    signer.address,
  );
  assert.notEqual(
    await recoverTypedDataAddress({
      ...typed,
      signature,
      domain: { ...typed.domain, chainId: 143 },
    }),
    signer.address,
  );
});
test('a signed intent cannot be replayed after the next-round cooldown', () => {
  assert.throws(() => parseRoundRequest(request, 140));
});
test('operator authentication cannot be reused to acknowledge a different request body', async () => {
  const message = operatorMessage(arena, 'GET', 100, '{"ready":true}');
  const signature = await signer.signMessage({ message });
  assert.equal(
    await verifyMessage({ address: signer.address, message, signature }),
    true,
  );
  assert.equal(
    await verifyMessage({
      address: signer.address,
      message: operatorMessage(arena, 'POST', 100, '{"ids":[]}'),
      signature,
    }),
    false,
  );
});
