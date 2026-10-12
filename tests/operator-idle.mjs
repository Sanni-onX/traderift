import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
await fetch('http://127.0.0.1:18545/fixtures', { method: 'POST', body: '{}' });
const child = spawn(process.execPath, ['scripts/run-operator.mjs'], {
  env: {
    ...process.env,
    ORACLE_PRIVATE_KEY: `0x${'11'.repeat(32)}`,
    TRADERIFT_ARENA: '0x324282dd4e739c36d1c4c8440372de0fb7cf71a7',
    MONAD_RPC_URL: 'http://127.0.0.1:18545',
    TRADERIFT_OPERATOR_SITE_URL: 'http://127.0.0.1:18545',
    TRADERIFT_OPERATOR_MAX_SPEND_MON: '0.25',
  },
  windowsHide: true,
});
let log = '';
child.stdout.on('data', (b) => (log += b));
child.stderr.on('data', (b) => (log += b));
try {
  await new Promise((resolve) => setTimeout(resolve, 8000));
  const stats = await fetch('http://127.0.0.1:18545/stats').then((r) =>
    r.json(),
  );
  assert.equal(child.exitCode, null, log);
  assert.ok(stats.polls >= 2, `Operator must poll for demand: ${log}`);
  assert.equal(
    stats.writes,
    0,
    'an idle operator must submit zero chain transactions',
  );
  assert.ok(
    !log.includes('scheduled;'),
    'empty queue must never create rounds',
  );
  console.log(
    JSON.stringify({
      idleTransactions: 0,
      polls: stats.polls,
      remainsAlive: true,
    }),
  );
} finally {
  child.kill();
  if (child.exitCode === null) await once(child, 'exit');
}
