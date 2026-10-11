import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimValue,
  marketBias,
  projectBattle,
  selectRound,
  type ChainRound,
} from '../lib/chain-battle.ts';
const round: ChainRound = {
  id: 7n,
  market: 'BTC',
  opensAt: 100,
  closesAt: 130,
  openPrice: 84000_00000000n,
  closePrice: 0n,
  markPrice: 84010_00000000n,
  markAt: 102,
  cancelled: false,
  longMargin: 30_000000n,
  shortMargin: 0n,
};
test('baseline conserves 100 troops, caps bias, and ignores invalid samples', () => {
  for (const sample of [
    [],
    [1, 2],
    [1, 2, 3],
    [3, 2, 1],
    [2, 2, 2],
    [NaN, -1, 0],
  ]) {
    const bias = marketBias(sample);
    assert.equal(bias.long + bias.short, 100);
    assert.ok(bias.long >= 30 && bias.long <= 70);
  }
  assert.equal(marketBias([1, 2, 3]).long, 70);
  assert.equal(marketBias([3, 2, 1]).long, 30);
});
test('Coinbase changes visuals but never the authoritative midpoint or payout', () => {
  const held = [30_000000n, true, false] as const;
  const view = projectBattle(round, 'BTC', 102, 84100, held);
  assert.equal(view.open, 84000);
  assert.equal(view.price, 84100);
  assert.equal(view.positions[0].size, 30);
  assert.equal(view.elapsed, 2);
  assert.equal(claimValue(round, held), 0n);
  const settled = { ...round, closePrice: 84001_00000000n };
  assert.equal(projectBattle(settled, 'BTC', 131, 83000, held).price, 84001);
  assert.equal(claimValue(settled, held), 59_100000n);
  assert.equal(
    claimValue({ ...settled, closePrice: settled.openPrice }, held),
    29_100000n,
  );
  assert.equal(
    claimValue({ ...settled, closePrice: 83999_00000000n }, held),
    0n,
  );
  assert.equal(claimValue({ ...round, cancelled: true }, held), 30_000000n);
});
test('lobby has no frozen fake opening price and entries use chain deadlines', () => {
  const lobby = { ...round, openPrice: 0n };
  assert.equal(projectBattle(lobby, 'BTC', 95, 84500).open, 0);
  assert.equal(projectBattle(lobby, 'BTC', 95, 84500).price, 84500);
  assert.equal(projectBattle(lobby, 'BTC', 100, 84500).phase, 'battle');
  assert.equal(projectBattle(lobby, 'BTC', 100, 84500).entryDeadline, 100000);
});
test('pinned position survives rotation; no completed round reopens for bids', () => {
  const next = { ...round, id: 8n, opensAt: 140, closesAt: 170, openPrice: 0n };
  assert.equal(
    selectRound(
      [next, { ...round, closePrice: 84001_00000000n }],
      'BTC',
      141,
      7n,
    )?.id,
    7n,
  );
  assert.equal(selectRound([next, round], 'BTC', 141)?.id, 8n);
  assert.equal(projectBattle(round, 'BTC', 140, 84001).phase, 'resolving');
  assert.equal(projectBattle(undefined, 'MON', 140, 0.02).entryDeadline, 0);
});
test('abandoned rounds cannot freeze automatic selection or a pinned battle', () => {
  const next = { ...round, id: 8n, opensAt: 140, closesAt: 170, openPrice: 0n };
  assert.equal(selectRound([round], 'BTC', 132)?.id, 7n);
  assert.equal(selectRound([round], 'BTC', 136), undefined);
  assert.equal(selectRound([round], 'BTC', 136, 7n), undefined);
  assert.equal(selectRound([next, round], 'BTC', 136, 7n)?.id, 8n);
  assert.equal(
    selectRound([{ ...round, openPrice: 0n }], 'BTC', 106),
    undefined,
  );
  assert.equal(
    selectRound([{ ...round, cancelled: true }], 'BTC', 110),
    undefined,
  );
  assert.equal(
    selectRound([{ ...round, closePrice: 84001_00000000n }], 'BTC', 136),
    undefined,
  );
});
test('automatic selection prefers an active round over a future lobby', () => {
  const next = { ...round, id: 8n, opensAt: 140, closesAt: 170, openPrice: 0n };
  assert.equal(selectRound([next, round], 'BTC', 120)?.id, 7n);
});
