import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { toHex } from 'viem';
import {
  operatorMessage,
  requestDomain,
  requestTypes,
} from '../lib/round-request.mjs';
const arena = '0x324282dd4e739c36d1c4c8440372de0fb7cf71a7';
const url = 'http://localhost:5173/api/arena/request';
const oracle = privateKeyToAccount(`0x${'11'.repeat(32)}`);
const wallet = privateKeyToAccount(generatePrivateKey()),
  owner = privateKeyToAccount(generatePrivateKey()),
  session = privateKeyToAccount(generatePrivateKey()),
  unfunded = privateKeyToAccount(generatePrivateKey());
await fetch('http://127.0.0.1:18545/fixtures', {
  method: 'POST',
  body: JSON.stringify({
    [owner.address.toLowerCase()]: { session: session.address },
    [unfunded.address.toLowerCase()]: { credits: '0' },
  }),
});
async function operator(method, data, overrideSignature) {
  const at = Math.floor(Date.now() / 1000),
    body = JSON.stringify(data);
  const signature =
    overrideSignature ||
    (await oracle.signMessage({
      message: operatorMessage(arena, method, at, body),
    }));
  return fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-operator-time': String(at),
      'x-operator-signature': signature,
      ...(method === 'GET' ? { 'x-operator-state': body } : {}),
    },
    ...(method === 'POST' ? { body } : {}),
  });
}
async function demand(player, signer = player, amount = '25000000') {
  const body = {
    player: player.address,
    market: 'BTC',
    amount,
    nonce: toHex(crypto.getRandomValues(new Uint8Array(32))),
    expiresAt: Math.floor(Date.now() / 1000) + 90,
  };
  body.signature = await signer.signTypedData({
    domain: requestDomain(arena),
    types: requestTypes,
    primaryType: 'RoundRequest',
    message: {
      ...body,
      amount: BigInt(amount),
      expiresAt: BigInt(body.expiresAt),
    },
  });
  return body;
}
const post = (body) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
assert.equal(
  (await fetch(url)).status,
  503,
  'queue must require operator proof',
);
assert.equal(
  (await operator('GET', { ready: true, reason: 'Test ready.' })).status,
  200,
);
const health = await fetch(`${url}?status=1`).then((r) => r.json());
assert.equal(health.online && health.ready, true);
const first = await demand(wallet),
  accepted = await post(first),
  result = await accepted.json();
assert.equal(accepted.status, 201, JSON.stringify(result));
assert.equal(
  (await post(first)).status,
  409,
  'replay cannot schedule another round',
);
assert.equal(
  (await post(await demand(wallet))).status,
  409,
  'new nonce does not bypass cooldown',
);
assert.equal(
  (await post({ ...first, market: 'ETH' })).status,
  400,
  'signature cannot move to another market',
);
assert.equal(
  (await post(await demand(unfunded))).status,
  400,
  'unfunded wallets cannot wake operator',
);
assert.equal(
  (await post(await demand(owner, session))).status,
  201,
  'authorized session can request without wallet popup',
);
assert.equal(
  (await post(await demand(owner, session, '50000000'))).status,
  400,
  'session cap is checked before queueing',
);
const queue = await operator('GET', {
  ready: true,
  reason: 'Test ready.',
}).then((r) => r.json());
assert.ok(queue.requests.some((r) => r.id === result.id));
const claim = { action: 'claim', market: 'BTC', ids: [result.id] };
assert.deepEqual(await operator('POST', claim).then((r) => r.json()), {
  ids: [result.id],
});
assert.deepEqual(
  await operator('POST', claim).then((r) => r.json()),
  { ids: [] },
  'a restart cannot claim the same request twice',
);
const ack = {
  action: 'scheduled',
  market: 'BTC',
  roundId: '1',
  ids: [result.id],
};
assert.equal((await operator('POST', ack)).status, 200);
const after = await operator('GET', {
  ready: true,
  reason: 'Test ready.',
}).then((r) => r.json());
assert.ok(
  !after.requests.some((r) => r.id === result.id),
  'acknowledged requests are not polled again',
);
if (process.argv.includes('--cycles')) {
  for (let i = 0; i < 5; i++) {
    await new Promise(resolve => setTimeout(resolve, 8500));
    await operator('GET', { ready: true, reason: 'Test ready.' });
  }
  assert.equal((await post(first)).status, 400, 'old signatures cannot wake a later round');
  assert.equal((await post(await demand(wallet))).status, 201, 'a new signed request can start the next round after cooldown');
}
await operator('GET', {
  ready: false,
  reason: 'Operator spending cap reached.',
});
assert.equal(
  (await post(await demand(privateKeyToAccount(generatePrivateKey())))).status,
  503,
  'operator cap blocks new demand',
);
console.log(
  JSON.stringify({
    api: true,
    walletProof: true,
    sessionProof: true,
    replayBlocked: true,
    insufficientFundsBlocked: true,
    sessionCap: true,
    operatorAuth: true,
    queueAck: true,
    spendingCap: true,
  }),
);
