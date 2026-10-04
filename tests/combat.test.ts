import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createCombat,
  syncArmy,
  stepCombat,
  recordPrice,
  combatStats,
} from '../lib/combat.ts';
test('rising marks produce actual persistent short deaths against a smaller long army', () => {
  const c = createCombat(100);
  syncArmy(c, 'long', 80);
  syncArmy(c, 'short', 150);
  for (let i = 0; i < 240; i++) {
    if (i % 8 === 0) recordPrice(c, 100 + i * 0.001);
    stepCombat(c, 0.05, 0.1, i / 1000);
  }
  const stats = combatStats(c);
  assert.ok(stats.shortDead >= 5, JSON.stringify(stats));
  assert.equal(stats.longDead, 0);
  assert.equal(stats.shortAlive + stats.shortDead, 150);
  const ids = c.units.short.filter((u) => u.deadAt !== null).map((u) => u.id);
  for (let i = 0; i < 100; i++) stepCombat(c, 0.05, 0.1, 0.4);
  assert.ok(ids.every((id) => c.units.short[id].deadAt !== null));
  for (let i = 0; i < 240; i++) {
    if (i % 8 === 0) recordPrice(c, 100 - i * 0.001);
    stepCombat(c, 0.05, -0.1, 0.7);
  }
  assert.ok(combatStats(c).longDead >= 5);
  assert.ok(ids.every((id) => c.units.short[id].deadAt !== null));
});
test('flat prices produce visible strikes without inventing price-driven casualties', () => {
  const c = createCombat(100);
  syncArmy(c, 'long', 80);
  syncArmy(c, 'short', 150);
  for (let i = 0; i < 200; i++) {
    recordPrice(c, 100);
    stepCombat(c, 0.05, 0, 0.5);
  }
  assert.ok(c.serial > 10);
  assert.equal(combatStats(c).kills, 0);
});
test('duels strike nearby opponents and impacts impart recoil', () => {
  const c = createCombat(100);
  syncArmy(c, 'long', 48);
  syncArmy(c, 'short', 48);
  let strike;
  for (let i = 0; i < 200 && !strike; i++) {
    stepCombat(c, 0.05, 0.04, 0.5);
    strike = c.strikes.find((s) => !s.resolved);
  }
  assert.ok(strike, 'Expected a visible close-range duel');
  assert.ok(
    Math.hypot(
      strike.attacker.x - strike.victim.x,
      strike.attacker.z - strike.victim.z,
    ) < 2.5,
  );
  for (let i = 0; i < 8 && !strike.resolved; i++)
    stepCombat(c, 0.05, 0.04, 0.5);
  assert.equal(strike.resolved, true);
  assert.ok(strike.victim.hitAt > 0);
  assert.ok(Math.hypot(strike.victim.vx, strike.victim.vz) > 0.1);
});
test('withdrawal and reinforcements preserve exact deployed totals', () => {
  const c = createCombat(100);
  syncArmy(c, 'long', 105);
  syncArmy(c, 'short', 150);
  assert.equal(combatStats(c).longAlive, 105);
  syncArmy(c, 'long', 80);
  assert.equal(combatStats(c).longAlive, 80);
  syncArmy(c, 'long', 130);
  assert.equal(combatStats(c).longAlive, 130);
});

test('a round cannot finish visually until every losing soldier is dead', () => {
  const c = createCombat(100);
  syncArmy(c, 'long', 80);
  syncArmy(c, 'short', 150);
  stepCombat(c, 0.05, 0.2, 1, 'long');
  assert.ok(
    combatStats(c).shortAlive > 0,
    'The losing army must not collapse in one frame',
  );
  for (let i = 0; i < 500 && combatStats(c).shortAlive; i++)
    stepCombat(c, 0.05, 0.2, 1, 'long');
  const stats = combatStats(c);
  assert.equal(stats.shortAlive, 0);
  assert.equal(stats.shortDead, 150);
  assert.equal(stats.longAlive, 80);
  assert.equal(stats.longDead, 0);
});

test('sustained price pressure causes casualties throughout the live round', () => {
  const c = createCombat(100);
  syncArmy(c, 'long', 80);
  syncArmy(c, 'short', 150);
  for (let i = 0; i < 400; i++) {
    recordPrice(c, 100 + i * 0.0005);
    stepCombat(c, 0.05, 0.04, i / 1200);
  }
  const early = combatStats(c).shortDead;
  assert.ok(early >= 10, `Expected real-time casualties, received ${early}`);
  assert.ok(early < 150, 'The battle must still be active before price lock');
});

test('a sustained winner visibly thins the losing army before price lock', () => {
  const c = createCombat(100);
  syncArmy(c, 'long', 80);
  syncArmy(c, 'short', 150);
  const losses = [];
  for (let i = 1; i <= 600; i++) {
    stepCombat(c, 0.05, 0.05, i / 600);
    if (i % 200 === 0) losses.push(combatStats(c).shortDead);
  }
  assert.ok(losses[0] >= 35, `Ten-second losses: ${losses}`);
  assert.ok(losses[1] >= 85, `Twenty-second losses: ${losses}`);
  assert.ok(losses[2] >= 135, `Price-lock losses: ${losses}`);
  assert.equal(combatStats(c).longDead, 0);
});

test('army size changes spectacle but not proportional endurance', () => {
  const small = createCombat(100);
  const large = createCombat(100);
  syncArmy(small, 'long', 80);
  syncArmy(small, 'short', 80);
  syncArmy(large, 'long', 80);
  syncArmy(large, 'short', 160);
  for (let i = 0; i < 400; i++) {
    stepCombat(small, 0.05, 0.04, 0.55);
    stepCombat(large, 0.05, 0.04, 0.55);
  }
  const smallLoss = combatStats(small).shortDead / 80;
  const largeLoss = combatStats(large).shortDead / 160;
  assert.ok(
    smallLoss > 0.1,
    `Expected sustained losses, received ${smallLoss}`,
  );
  assert.ok(
    Math.abs(smallLoss - largeLoss) <= 0.08,
    `Headcount changed endurance: ${smallLoss} vs ${largeLoss}`,
  );
  assert.equal(combatStats(small).longDead, 0);
  assert.equal(combatStats(large).longDead, 0);
});
