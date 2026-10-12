import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advance,
  closePosition,
  createRound,
  deploy,
  pnl,
  standings,
  totals,
  startBattle,
  finishRound,
  cashoutValue,
  positionReturn,
  DRAW_RETURN_MULTIPLE,
  WIN_RETURN_MULTIPLE,
} from '../lib/arena.ts';

test('80 longs defeat 150 shorts in a rally independently of army size', () => {
  const lobby = createRound(60);
  const start = startBattle(lobby, lobby.entryDeadline);
  assert.deepEqual(totals(start), { long: 80, short: 150 });
  let r = start;
  for (let i = 0; i < 60; i++) r = advance(r, 1, 'rally');
  assert.ok(r.price > r.open);
  assert.equal(standings(r)[0].side, 'long');
  const changed = {
    ...start,
    positions: start.positions.map((p) => ({
      ...p,
      size: p.side === 'short' ? 1000 : 1,
    })),
  };
  assert.equal(
    advance(start, 1, 'rally').price,
    advance(changed, 1, 'rally').price,
  );
  assert.equal(r.phase, 'resolving');
  assert.equal(r.settled, false);
  assert.ok(r.positions.every((p) => p.closed));
  assert.equal(advance(r, 10, 'selloff'), r);
  r = finishRound(r);
  assert.equal(r.phase, 'settled');
  assert.equal(r.settled, true);
});
test('selloff rewards shorts and flat feed is a draw', () => {
  let r = deploy(createRound(60), 'short', 25);
  r = startBattle(r, r.entryDeadline);
  r = advance(r, 10, 'selloff');
  assert.ok(pnl(r.positions.at(-1)!, r.price) > 0);
  const lobby = createRound(60);
  const flat = advance(startBattle(lobby, lobby.entryDeadline), 60, 'flat');
  assert.equal(flat.price, flat.open);
  assert.ok(
    standings(flat).every(
      (p) => Math.abs(p.value - p.size * DRAW_RETURN_MULTIPLE) < 1e-10,
    ),
  );
});
test('market result is independent of timer cadence', () => {
  const lobby = createRound(180);
  const start = startBattle(lobby, lobby.entryDeadline);
  let fast = start;
  for (let i = 0; i < 100; i++) fast = advance(fast, 0.1, 'battle');
  const slow = advance(start, 10, 'battle');
  assert.ok(Math.abs(fast.price - slow.price) < 1e-12);
});
test('repeated paused deployments retain unique feed keys', () => {
  let r = createRound();
  for (let i = 0; i < 3; i++) {
    r = deploy(r, 'long', 10);
    r = closePosition(r, 'you');
  }
  assert.equal(new Set(r.events.map((e) => e.id)).size, r.events.length);
});
test('deployment validates balance, amount, active position, and finished state', () => {
  const r = createRound();
  for (const amount of [0, -1, NaN, Infinity, 251, 1.5])
    assert.equal(deploy(r, 'long', amount), r);
  const entered = deploy(r, 'long', 25);
  assert.equal(totals(entered).long, 105);
  assert.equal(deploy(entered, 'short', 5), entered);
  assert.equal(deploy(r, 'long', 50, Date.now(), 40), r);
  const ended = advance(startBattle(r, r.entryDeadline), 180, 'rally');
  assert.equal(deploy(ended, 'long', 10), ended);
});
test('binary positions offer live retreat values and settle at fixed multiples', () => {
  const lobby = deploy(createRound(), 'long', 100, Date.now(), 250);
  const started = startBattle(lobby, lobby.entryDeadline);
  const position = started.positions.at(-1)!;
  assert.equal(cashoutValue(position, position.entry, 0, 60), 97);
  const leading = cashoutValue(position, position.entry * 1.001, 30, 60);
  const losing = cashoutValue(position, position.entry * 0.999, 30, 60);
  assert.ok(leading > 97 && leading < 197);
  assert.ok(losing > 0 && losing < 97);
  assert.ok(positionReturn(position, position.entry * 1.001, 30, 60) > -3);

  const lateWinner = cashoutValue(position, position.entry * 1.0001, 59, 60);
  const lateLoser = cashoutValue(position, position.entry * 0.9999, 59, 60);
  assert.ok(lateWinner > 190, `Late winning value was ${lateWinner}`);
  assert.ok(lateLoser < 7, `Late losing value was ${lateLoser}`);
  const weakLead = cashoutValue(position, position.entry * 1.00001, 50, 60);
  const clearLead = cashoutValue(position, position.entry * 1.0002, 50, 60);
  assert.ok(
    clearLead > weakLead + 20,
    'A larger price lead must increase live profit',
  );
  assert.ok(clearLead > 170, `Clear late lead returned ${clearLead}`);
  assert.ok(
    100 * WIN_RETURN_MULTIPLE - lateWinner < 7,
    'Settlement must confirm the live value rather than create a payout cliff',
  );

  const won = advance(started, 60, 'rally').positions.at(-1)!;
  assert.equal(won.returned, 100 * WIN_RETURN_MULTIPLE);
  assert.equal(won.realized, 100 * (WIN_RETURN_MULTIPLE - 1));

  const losingLobby = deploy(createRound(), 'long', 100);
  const lost = advance(
    startBattle(losingLobby, losingLobby.entryDeadline),
    60,
    'selloff',
  ).positions.at(-1)!;
  assert.equal(lost.returned, 0);
  assert.equal(lost.realized, -100);
});
test('closing preserves realized PnL through reversal but cannot reenter a battle', () => {
  let r = deploy(createRound(), 'long', 80);
  r = startBattle(r, r.entryDeadline);
  r = advance(r, 10, 'rally');
  r = closePosition(r, 'you');
  const realized = standings(r).find((p) => p.id === 'you')!.pnl;
  assert.ok(realized > 0);
  assert.equal(totals(r).long, 80);
  r = advance(r, 10, 'selloff');
  assert.equal(standings(r).find((p) => p.id === 'you')!.pnl, realized);
  assert.equal(deploy(r, 'short', 30), r);
  assert.equal(totals(r).short, 150);
  assert.equal(standings(r).filter((p) => p.id === 'you').length, 1);
});

test('entry closes exactly at the deadline, even if the live opening mark is delayed', () => {
  const r = createRound(60, 1, 'BTC', 'live', 1000);
  assert.equal(r.entryDeadline, 11000);
  const queued = deploy(r, 'long', 25, 10999);
  assert.equal(totals(queued).long, 105);
  assert.equal(deploy(r, 'long', 25, 11000), r);
  assert.equal(startBattle(queued, 11000), queued);
  assert.equal(closePosition(queued, 'you', 11000), queued);
  assert.equal(advance(r, 10, 'rally'), r);
});
