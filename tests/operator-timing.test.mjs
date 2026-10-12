import test from 'node:test';
import assert from 'node:assert/strict';
import {
  captureBoundaries,
  nextFundedOpen,
  operatorAction,
  OPERATOR_GAS,
  ROUND_GAS_BUDGET,
} from '../lib/operator-timing.mjs';
const make = () => ({
  opensAt: 100,
  closesAt: 130,
  openPrice: 0n,
  closePrice: 0n,
});
test('funded rounds align to a future fixed battlefield cycle', () => {
  for (const now of [0, 2, 10, 25, 34, 39, 40, 77]) {
    const open = nextFundedOpen(now);
    assert.equal(open % 40, 10);
    assert.ok(open - now >= 16);
    assert.ok(open - now < 56);
  }
});
test('scheduling budgets cover a full round, not just its opening transactions', () => {
  assert.equal(
    ROUND_GAS_BUDGET,
    OPERATOR_GAS.createRound +
      OPERATOR_GAS.reportOpen +
      27n * OPERATOR_GAS.reportMark +
      OPERATOR_GAS.reportClose +
      OPERATOR_GAS.cancelUnpricedRound,
  );
  assert.ok(ROUND_GAS_BUDGET > 250000n * 6n);
  assert.ok(OPERATOR_GAS.reportMark < 250000n);
});
test('boundary snapshots preserve the first timely observation, never a later price', () => {
  const r = make();
  captureBoundaries(r, { value: 1n, observedAt: 99 });
  captureBoundaries(r, { value: 1n, observedAt: 100, sampledAt: 99 });
  assert.equal(r.opening, undefined);
  captureBoundaries(r, { value: 2n, observedAt: 100 });
  captureBoundaries(r, { value: 3n, observedAt: 101 });
  assert.equal(r.opening.value, 2n);
  r.openPrice = 2n;
  captureBoundaries(r, { value: 4n, observedAt: 130 });
  captureBoundaries(r, { value: 5n, observedAt: 135 });
  assert.equal(r.closing.value, 4n);
  assert.equal(operatorAction(r, 133), 'close');
  assert.equal(operatorAction(r, 136), 'cancel');
});
test('late prices cannot substitute for missing opening or closing observations', () => {
  const r = make();
  captureBoundaries(r, { value: 1n, observedAt: 103 });
  assert.equal(operatorAction(r, 104), 'wait');
  assert.equal(operatorAction(r, 106), 'cancel');
  r.openPrice = 1n;
  captureBoundaries(r, { value: 2n, observedAt: 133 });
  assert.equal(operatorAction(r, 134), 'wait');
  assert.equal(operatorAction(r, 136), 'cancel');
});
test('marks stop before closing; confirmed outcomes are never resubmitted', () => {
  const r = { ...make(), openPrice: 1n };
  assert.equal(operatorAction(r, 126), 'mark');
  assert.equal(operatorAction(r, 127), 'wait');
  assert.equal(operatorAction({ ...r, closePrice: 2n }, 130), 'done');
  assert.equal(operatorAction({ ...r, cancelled: true }, 105), 'done');
});
