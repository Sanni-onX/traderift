import test from 'node:test';
import assert from 'node:assert/strict';
import { MONAD_USDC } from '../lib/network-config.mjs';
import {
  readMainnetReadiness,
  MAINNET_UNFUNDED_MESSAGE,
} from '../lib/mainnet-readiness.mjs';

const arena = '0x1111111111111111111111111111111111111111';
const now = 1000;
function client(values = {}, chainId = 143, timestamp = 1000n) {
  const fields = {
    token: MONAD_USDC,
    entriesPaused: false,
    maxStake: 25000000n,
    maxReserved: 100000000n,
    availableReserve: 100000000n,
    ...values,
  };
  return {
    getChainId: async () => chainId,
    getBlock: async () => ({ number: 50n, timestamp }),
    readContract: async ({ functionName, blockNumber }) => {
      assert.equal(blockNumber, 50n);
      return fields[functionName];
    },
  };
}
const check = (options = {}) =>
  readMainnetReadiness({
    enabled: true,
    arena,
    now,
    client: client(),
    ...options,
  });

test('mainnet stays locked by default even when a funded contract is available', async () => {
  let touchedRpc = false;
  const result = await check({
    enabled: false,
    client: {
      getChainId: () => {
        touchedRpc = true;
        throw new Error('Must not connect.');
      },
    },
  });
  assert.equal(result.ready, false);
  assert.equal(result.message, MAINNET_UNFUNDED_MESSAGE);
  assert.equal(touchedRpc, false);
});
test('missing or invalid mainnet arena cannot be activated', async () => {
  for (const address of [
    undefined,
    '',
    'garbage',
    '0x0000000000000000000000000000000000000000',
  ]) {
    assert.equal((await check({ arena: address })).ready, false);
  }
});
test('an enabled but unfunded or underfunded arena remains locked', async () => {
  for (const availableReserve of [0n, 1n, 24249999n]) {
    const status = await check({ client: client({ availableReserve }) });
    assert.equal(status.ready, false);
    assert.equal(status.code, 'unfunded');
  }
});
test('funding alone cannot override paused entries', async () => {
  const status = await check({ client: client({ entriesPaused: true }) });
  assert.equal(status.ready, false);
  assert.equal(status.code, 'paused');
});
test('a funded, explicitly enabled, unpaused USDC arena can become ready without code edits', async () => {
  const status = await check({
    client: client({ availableReserve: 24250000n }),
  });
  assert.equal(status.ready, true);
  assert.equal(status.requiredReserve, '24250000');
});
test('a configured reserve floor is enforced and invalid settings fail closed', async () => {
  assert.equal((await check({ minimumReserve: '101' })).ready, false);
  assert.equal((await check({ minimumReserve: '100' })).ready, true);
  for (const minimumReserve of ['-1', 'no', '1.0000001', '1e6'])
    assert.equal((await check({ minimumReserve })).ready, false);
});
test('wrong network, wrong collateral, stale blocks and invalid caps remain locked', async () => {
  for (const candidate of [
    client({}, 10143),
    client({ token: arena }),
    client({}, 143, 900n),
    client({ maxStake: 0n }),
    client({ maxReserved: 1n }),
  ])
    assert.equal((await check({ client: candidate })).ready, false);
});
test('RPC outages fail closed instead of allowing bets', async () => {
  assert.equal(
    (
      await check({
        client: {
          getChainId: async () => {
            throw new Error('Offline');
          },
        },
      })
    ).ready,
    false,
  );
});
