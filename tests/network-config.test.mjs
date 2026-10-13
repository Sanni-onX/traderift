import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveNetworkConfig,
  assertRpcChain,
  MONAD_USDC,
} from '../lib/network-config.mjs';
import { operatorMessage, requestDomain } from '../lib/round-request.mjs';

test('mainnet has native USDC, no faucet and no implicit testnet arena', () => {
  const config = resolveNetworkConfig({ network: 'mainnet', faucet: 'true' });
  assert.equal(config.chain.id, 143);
  assert.equal(config.chainHex, '0x8f');
  assert.equal(config.tokenAddress, MONAD_USDC);
  assert.equal(config.configured, false);
  assert.equal(config.faucetEnabled, false);
  assert.equal(config.arenaAddress, undefined);
});
test('mainnet rejects testnet collateral, testnet arena, zero addresses and typo networks', () => {
  assert.throws(() => resolveNetworkConfig({ network: 'mainent' }));
  assert.throws(() =>
    resolveNetworkConfig({
      network: 'mainnet',
      token: '0x07ac30bd6ab41f91e47f0fbadb63ade4ce7edb6c',
    }),
  );
  assert.throws(() =>
    resolveNetworkConfig({
      network: 'mainnet',
      arena: '0xfd2839de36d048f7adea65a6a4507b81b4f6a6f5',
    }),
  );
  assert.throws(() =>
    resolveNetworkConfig({
      network: 'mainnet',
      arena: '0x0000000000000000000000000000000000000000',
    }),
  );
});
test('default network preserves testnet deployment', () => {
  const config = resolveNetworkConfig();
  assert.equal(config.chain.id, 10143);
  assert.equal(config.configured, true);
  assert.equal(config.tokenSymbol, 'tUSD');
});
test('an RPC pointing at the wrong chain is rejected before writes', async () => {
  await assert.rejects(assertRpcChain({ getChainId: async () => 10143 }, 143));
  await assertRpcChain({ getChainId: async () => 143 }, 143);
});
test('mainnet operator and request signatures use a distinct chain domain', () => {
  const arena = '0x1111111111111111111111111111111111111111';
  assert.equal(requestDomain(arena, 143).chainId, 143);
  assert.notEqual(
    operatorMessage(arena, 'GET', 100, '', 143),
    operatorMessage(arena, 'GET', 100, '', 10143),
  );
});
