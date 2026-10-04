import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPerplBook,
  parsePerplBookUpdate,
  parsePerplContext,
  parsePerplState,
  parsePerplUpdate,
  parseCoinbaseTicker,
  parseCoinbaseStreamTicker,
  freshQuote,
  type Quote,
} from '../lib/markets.ts';
import {
  createRound,
  applyLiveQuote,
  advanceLive,
  deploy,
  standings,
  startBattle,
  finishRound,
} from '../lib/arena.ts';
const q = (
  price: number,
  at = 1000,
  market: Quote['market'] = 'BTC',
): Quote => ({
  price,
  market,
  observedAt: at,
  source: 'Perpl',
  priceKind: 'mid',
  tradeAt: at,
  blockNumber: 42,
});
test('quotes parse Perpl midpoints with Monad block provenance and expire', () => {
  assert.equal(
    parsePerplState('ETH', { mid: 200125, at: { b: 123, t: 900 } }, 1000).price,
    2001.25,
  );
  for (const v of [
    { mid: 0, at: { b: 1, t: 1 } },
    { mid: 3, at: { b: 0, t: 1 } },
    { mid: 'NaN', at: { b: 1, t: 1 } },
    null,
  ])
    assert.throws(() => parsePerplState('MON', v, 1000));
  assert.equal(freshQuote(q(100), 17000), false);
  assert.equal(freshQuote(q(100), 1001), true);
});
test('Coinbase tickers map supported arena pairs to fresh last-trade quotes', () => {
  const quote = parseCoinbaseTicker(
    'MON',
    { price: '0.026873', trade_id: 10926709, time: '2026-09-26T22:17:32Z' },
    1000,
  );
  assert.equal(quote.source, 'Coinbase');
  assert.equal(quote.priceKind, 'last');
  assert.equal(quote.price, 0.026873);
  assert.equal(quote.blockNumber, 10926709);
  assert.throws(() => parseCoinbaseTicker('BTC', { price: 0 }, 1000));
});
test('Coinbase stream ticks use trade IDs and stale trades are rejected', () => {
  const quote = parseCoinbaseStreamTicker(
    {
      type: 'ticker',
      product_id: 'BTC-USD',
      price: '84001.25',
      trade_id: 123,
      time: '2026-10-04T12:00:00Z',
    },
    Date.parse('2026-10-04T12:00:01Z'),
  );
  assert.equal(quote?.price, 84001.25);
  assert.equal(quote?.source, 'Coinbase');
  assert.equal(quote?.blockNumber, 123);
  assert.equal(freshQuote(quote, Date.parse('2026-10-04T12:00:14Z')), true);
  assert.equal(freshQuote(quote, Date.parse('2026-10-04T12:00:16Z')), false);
  assert.equal(freshQuote(quote, Date.parse('2026-10-04T11:59:54Z')), false);
  assert.equal(
    parseCoinbaseStreamTicker({ type: 'heartbeat' }, 1000),
    undefined,
  );
  assert.equal(
    parseCoinbaseStreamTicker({ type: 'ticker', product_id: 'X-USD' }, 1000),
    undefined,
  );
});
test('Perpl context and market-state updates map all arena markets', () => {
  const state = (mid: number, b: number) => ({
    mid,
    at: { b, t: 900 },
  });
  const context = parsePerplContext(
    {
      markets: [
        { id: 1, config: { price_decimals: 1 }, state: state(840001, 10) },
        { id: 10, config: { price_decimals: 6 }, state: state(25874, 11) },
        { id: 20, config: { price_decimals: 2 }, state: state(269230, 12) },
      ],
    },
    1000,
  );
  assert.equal(context.BTC?.price, 84000.1);
  assert.equal(context.MON?.price, 0.025874);
  assert.equal(context.ETH?.price, 2692.3);
  const update = parsePerplUpdate(
    { mt: 9, d: { 1: state(850000, 13), 10: state(26000, 13) } },
    1100,
  );
  assert.equal(update.BTC?.price, 85000);
  assert.equal(update.MON?.blockNumber, 13);
  assert.deepEqual(parsePerplUpdate({ mt: 100, h: 13 }, 1100), {});
});
test('Perpl L2 updates produce a size-weighted top-of-book microprice', () => {
  const book = createPerplBook();
  const snapshot = parsePerplBookUpdate(
    'BTC',
    {
      mt: 15,
      at: { b: 50, t: 900 },
      bid: [{ p: 1000, s: 3, o: 2 }],
      ask: [{ p: 1010, s: 1, o: 1 }],
    },
    book,
    1000,
  );
  assert.equal(snapshot?.price, 100.75);
  assert.equal(snapshot?.priceKind, 'microprice');
  const update = parsePerplBookUpdate(
    'BTC',
    {
      mt: 16,
      at: { b: 51, t: 1100 },
      bid: [{ p: 1000, s: 1, o: 1 }],
      ask: [],
    },
    book,
    1200,
  );
  assert.equal(update?.price, 100.5);
  assert.equal(update?.blockNumber, 51);
});
test('live rounds wait for prices and reject wrong-pair or old quotes', () => {
  const r = createRound(60, 1, 'BTC', 'live', 0);
  assert.equal(r.open, 0);
  assert.equal(deploy(r, 'long', 25, 1000).positions.at(-1)?.entry, 0);
  assert.equal(applyLiveQuote(r, q(2, 1000, 'ETH'), 1000), r);
  const marked = applyLiveQuote(r, q(80000), 1000);
  assert.equal(marked.open, 0);
  assert.equal(marked.price, 80000);
  assert.ok(marked.positions.every((p) => p.entry === 0));
  assert.equal(applyLiveQuote(marked, q(1, 900), 1000), marked);
});
test('live lobby moves indicatively but opens only on a post-deadline midpoint', () => {
  let r = createRound(30, 1, 'BTC', 'live', 0);
  r = applyLiveQuote(r, q(80000, 3000), 3000);
  assert.equal(r.price, 80000);
  assert.equal(r.entryDeadline, 13000);
  r = applyLiveQuote(r, q(80100, 8000), 8000);
  assert.equal(r.price, 80100);
  const beforeDeadlineQuote = q(80200, 12999);
  assert.equal(startBattle(r, 13000, beforeDeadlineQuote), r);
  const replayedTrade = {
    ...q(80200, 13001),
    source: 'Coinbase' as const,
    priceKind: 'last' as const,
    tradeAt: 12999,
  };
  assert.equal(startBattle(r, 13001, replayedTrade), r);
  const afterDeadlineQuote = q(80300, 13001);
  const started = startBattle(r, 13001, afterDeadlineQuote);
  assert.equal(started.phase, 'battle');
  assert.equal(started.open, 80300);
  assert.equal(started.price, 80300);
});
test('live PnL follows the selected quote, and stale midpoints cannot settle', () => {
  let r = applyLiveQuote(createRound(60, 1, 'BTC', 'live', 0), q(79000), 1000);
  r = deploy(r, 'long', 100, 1000);
  r = startBattle(r, 30000, q(80000, 30000));
  assert.equal(r.positions.at(-1)?.entry, 80000);
  r = advanceLive(r, 30, q(80800, 60000), 60000);
  const livePosition = standings(r).find((p) => p.id === 'you')!;
  assert.ok(livePosition.pnl > -3);
  assert.ok(livePosition.value > 97 && livePosition.value < 197);
  r = advanceLive(r, 30, q(80800, 60000), 90000);
  assert.equal(r.elapsed, 60);
  assert.equal(r.settled, false);
  assert.ok(r.positions.some((p) => !p.closed));
  r = advanceLive(r, 1, q(81600, 91000), 91000);
  assert.equal(r.phase, 'resolving');
  assert.equal(r.settled, false);
  assert.ok(r.positions.every((p) => p.closed));
  assert.equal(r.positions.at(-1)?.returned, 197);
  assert.equal(r.positions.at(-1)?.realized, 97);
  r = finishRound(r);
  assert.equal(r.settled, true);
  const frozen = advanceLive(r, 1, q(70000, 92000), 92000);
  assert.equal(frozen, r);
});
