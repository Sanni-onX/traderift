import { freshQuote, type Market, type Quote } from './markets.ts';
export const ROUND_SECONDS = 30;
export const BREAK_SECONDS = 10;
export type Side = 'long' | 'short';
export type Scenario = 'battle' | 'rally' | 'selloff' | 'flat';
export type Position = {
  id: string;
  name: string;
  side: Side;
  size: number;
  entry: number;
  closed: boolean;
  realized?: number;
  returned?: number;
};
export type BattleEvent = {
  id: string;
  at: number;
  text: string;
  kind: 'trade' | 'battle' | 'end';
  side?: Side;
};
export type Round = {
  phase: 'lobby' | 'battle' | 'resolving' | 'settled';
  entryDeadline: number;
  market: Market;
  mode: 'live' | 'simulation';
  settled: boolean;
  quoteAt: number;
  id: string;
  number: number;
  duration: number;
  elapsed: number;
  open: number;
  price: number;
  momentum: number;
  positions: Position[];
  events: BattleEvent[];
  lastBeat: number;
};
const names = [
  'Ironhand',
  'Nyx',
  '0xVanguard',
  'Riftwalker',
  'Noctis',
  'Blackthorn',
  'Kairo',
  'Redshift',
  'Ghost',
  'Vex',
  'Onyx',
  'Cipher',
  'Ash',
  'Sentinel',
];
export const WIN_RETURN_MULTIPLE = 1.97;
export const DRAW_RETURN_MULTIPLE = 0.97;
export function createRound(
  duration = ROUND_SECONDS,
  sequence = 1,
  market: Market = 'MON',
  mode: 'live' | 'simulation' = 'simulation',
  now = Date.now(),
): Round {
  const opening =
    mode === 'live'
      ? 0
      : market === 'BTC'
        ? 84000
        : market === 'ETH'
          ? 2700
          : 0.025;
  const positions: Position[] = names.map((name, i) => ({
    id: `bot-${i}`,
    name,
    side: i < 4 ? 'long' : 'short',
    size: i < 4 ? [30, 20, 20, 10][i] : 15,
    entry: opening,
    closed: false,
  }));
  return {
    phase: 'lobby',
    entryDeadline: now + BREAK_SECONDS * 1000,
    id: `${market}-${mode}-${sequence}`,
    market,
    mode,
    settled: false,
    quoteAt: 0,
    number: sequence,
    duration,
    elapsed: 0,
    open: 0,
    price: opening,
    momentum: 0,
    positions,
    lastBeat: 0,
    events: [
      {
        id: 'start',
        at: 0,
        text: 'Deployment opens. 80 longs face 150 shorts.',
        kind: 'battle',
      },
    ],
  };
}
export function retreatMultiple(
  p: Position,
  price: number,
  elapsed: number,
  duration: number,
) {
  if (p.entry <= 0 || price <= 0) return 1;
  const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, duration)));
  const side = p.side === 'long' ? 1 : -1;
  const moveBps = (price / p.entry - 1) * 10000 * side;
  const remaining = 30 * (1 - progress);
  const uncertaintyCentiBps = Math.ceil((300 * remaining * remaining) / 900);
  const moveCentiBps = Math.abs(moveBps) * 100;
  const pressure =
    moveCentiBps === 0
      ? 0
      : moveCentiBps / (moveCentiBps + uncertaintyCentiBps);
  const pricePressure = Math.sign(moveBps) * pressure;
  const commitment = 0.2 + 0.8 * progress;
  const payoutRange = pricePressure >= 0 ? 1 : DRAW_RETURN_MULTIPLE;
  return Math.max(
    0,
    Math.min(
      WIN_RETURN_MULTIPLE,
      DRAW_RETURN_MULTIPLE + pricePressure * commitment * payoutRange,
    ),
  );
}
export function cashoutValue(
  p: Position,
  price: number,
  elapsed: number,
  duration: number,
) {
  return p.closed
    ? (p.returned ?? p.size + (p.realized ?? 0))
    : p.size * retreatMultiple(p, price, elapsed, duration);
}
export function pnl(
  p: Position,
  price: number,
  elapsed = 0,
  duration = ROUND_SECONDS,
) {
  if (!Number.isFinite(price) || p.entry <= 0 || price <= 0)
    return p.realized ?? 0;
  return p.closed
    ? (p.realized ?? 0)
    : cashoutValue(p, price, elapsed, duration) - p.size;
}
export const positionReturn = (
  p: Position,
  price: number,
  elapsed = 0,
  duration = ROUND_SECONDS,
) => (p.size > 0 ? (pnl(p, price, elapsed, duration) / p.size) * 100 : 0);
export function totals(r: Round) {
  return r.positions
    .filter((p) => !p.closed)
    .reduce(
      (a, p) => {
        a[p.side] += p.size;
        return a;
      },
      { long: 0, short: 0 },
    );
}
export function standings(r: Round) {
  const map = new Map<string, Position & { pnl: number; value: number }>();
  for (const p of r.positions) {
    const old = map.get(p.id);
    map.set(p.id, {
      ...p,
      size: (old?.size ?? 0) + p.size,
      pnl: (old?.pnl ?? 0) + pnl(p, r.price, r.elapsed, r.duration),
      value:
        (old?.value ?? 0) + cashoutValue(p, r.price, r.elapsed, r.duration),
    });
  }
  return [...map.values()].sort(
    (a, b) => b.pnl - a.pnl || a.name.localeCompare(b.name),
  );
}
export function deploy(
  r: Round,
  side: Side,
  amount: number,
  now = Date.now(),
  bankroll = 250,
): Round {
  const used = r.positions
    .filter((p) => p.id === 'you' && !p.closed)
    .reduce((s, p) => s + p.size, 0);
  const cash = bankroll - used;
  if (
    r.phase !== 'lobby' ||
    now >= r.entryDeadline ||
    (side !== 'long' && side !== 'short') ||
    !Number.isInteger(amount) ||
    amount < 1 ||
    amount > cash ||
    used > 0
  )
    return r;
  return {
    ...r,
    positions: [
      ...r.positions,
      {
        id: 'you',
        name: 'You',
        side,
        size: amount,
        entry: 0,
        closed: false,
      },
    ],
    events: [
      ...r.events,
      {
        id: `deploy-${r.events.length}`,
        at: r.elapsed,
        text: `You deployed ${amount} Corsairs to the ${side} side.`,
        kind: 'trade',
        side,
      },
    ],
  };
}
export function closePosition(r: Round, id: string, now = Date.now()): Round {
  if (!r.positions.some((p) => p.id === id && !p.closed)) return r;
  if (r.phase === 'lobby')
    return now >= r.entryDeadline
      ? r
      : {
          ...r,
          positions: r.positions.filter((p) => p.id !== id),
          events: [
            ...r.events,
            {
              id: `cancel-${r.events.length}`,
              at: 0,
              kind: 'trade',
              text: 'Deployment cancelled. Reserved funds released.',
            },
          ],
        };
  return {
    ...r,
    positions: r.positions.map((p) =>
      p.id === id && !p.closed
        ? {
            ...p,
            returned: cashoutValue(p, r.price, r.elapsed, r.duration),
            realized: pnl(p, r.price, r.elapsed, r.duration),
            closed: true,
          }
        : p,
    ),
    events: [
      ...r.events,
      {
        id: `close-${r.positions.length}`,
        at: r.elapsed,
        text: 'You ordered a retreat and locked the live cash-out value.',
        kind: 'trade',
      },
    ],
  };
}
function settlePositions(positions: Position[], open: number, close: number) {
  return positions.map((p) => {
    if (p.closed) return p;
    const multiple =
      close === open
        ? DRAW_RETURN_MULTIPLE
        : (close > open && p.side === 'long') ||
            (close < open && p.side === 'short')
          ? WIN_RETURN_MULTIPLE
          : 0;
    const returned = p.size * multiple;
    return { ...p, closed: true, returned, realized: returned - p.size };
  });
}
export function advance(r: Round, dt: number, scenario: Scenario): Round {
  if (r.phase !== 'battle' || r.elapsed >= r.duration || dt <= 0) return r;
  const elapsed = Math.min(r.duration, r.elapsed + dt);
  const step = elapsed - r.elapsed;
  // Army size never participates in price formation or winner selection.
  const delta =
    scenario === 'flat'
      ? 0
      : scenario === 'rally'
        ? 0.000012 * step
        : scenario === 'selloff'
          ? -0.000012 * step
          : 0.00012 * (Math.sin(elapsed / 10) - Math.sin(r.elapsed / 10)) -
            0.0000135 * (Math.cos(elapsed / 2.7) - Math.cos(r.elapsed / 2.7)) +
            0.000002 * step;
  const price = Math.max(r.open * 0.01, r.price + delta * (r.open / 0.0425));
  const momentum = ((price - r.price) / r.open / Math.max(step, 0.001)) * 100;
  let events = r.events;
  const beat = Math.floor(elapsed / 12);
  if (beat > r.lastBeat)
    events = [
      ...events,
      {
        id: `beat-${beat}`,
        at: elapsed,
        text:
          Math.abs(price - r.open) < 0.000001
            ? 'Both crews hold their ground.'
            : price > r.open
              ? 'Long Corsairs break through the short defenses.'
              : 'Short Corsairs push the frontline west.',
        kind: 'battle',
        side: price >= r.open ? 'long' : 'short',
      },
    ];
  let positions = r.positions;
  if (elapsed >= r.duration) {
    events = [
      ...events,
      {
        id: 'price-lock',
        at: elapsed,
        text:
          price === r.open
            ? 'Price locks level. Both crews receive the 0.97x draw return.'
            : `${price > r.open ? 'Long' : 'Short'} Corsairs have the advantage. Elimination begins.`,
        kind: 'battle',
      },
    ];
    positions = settlePositions(positions, r.open, price);
  }
  return {
    ...r,
    elapsed,
    price,
    momentum,
    positions,
    events: events.slice(-30),
    lastBeat: beat,
    settled: false,
    phase: elapsed >= r.duration ? 'resolving' : 'battle',
  };
}

export function applyLiveQuote(
  r: Round,
  quote: Quote | undefined,
  now: number,
): Round {
  if (
    r.mode !== 'live' ||
    r.settled ||
    (r.phase !== 'lobby' && r.phase !== 'battle') ||
    !freshQuote(quote, now) ||
    quote.market !== r.market ||
    quote.observedAt < r.quoteAt
  )
    return r;
  if (r.phase === 'lobby')
    return {
      ...r,
      price: quote.price,
      quoteAt: quote.observedAt,
      // A feed outage must not consume the deployment window before a user sees
      // a real price. This is applied only to the round's first fresh quote.
      entryDeadline:
        r.quoteAt === 0
          ? quote.observedAt + BREAK_SECONDS * 1000
          : r.entryDeadline,
    };
  const momentum = (quote.price / r.price - 1) * 100;
  return {
    ...r,
    price: quote.price,
    quoteAt: quote.observedAt,
    momentum: quote.observedAt > r.quoteAt ? momentum : r.momentum,
  };
}
export function advanceLive(
  r: Round,
  dt: number,
  quote: Quote | undefined,
  now: number,
): Round {
  if (r.mode !== 'live' || r.phase !== 'battle' || r.settled || dt < 0)
    return r;
  const marked = applyLiveQuote(r, quote, now);
  if (marked.open === 0) return marked;
  const elapsed = r.open === 0 ? 0 : Math.min(r.duration, r.elapsed + dt);
  if (elapsed < r.duration) return { ...marked, elapsed };
  if (!freshQuote(quote, now) || quote.market !== r.market)
    return { ...marked, elapsed, momentum: 0 };
  return {
    ...marked,
    elapsed,
    settled: false,
    phase: 'resolving',
    positions: settlePositions(marked.positions, marked.open, marked.price),
    events: [
      ...marked.events,
      {
        id: 'price-lock',
        at: elapsed,
        text: `${marked.market} price locked. The losing crew must now be eliminated.`,
        kind: 'battle',
      },
    ],
  };
}

export function finishRound(r: Round): Round {
  if (r.phase !== 'resolving') return r;
  const winner: Side | null =
    r.price === r.open ? null : r.price > r.open ? 'long' : 'short';
  return {
    ...r,
    phase: 'settled',
    settled: true,
    events: [
      ...r.events,
      {
        id: 'end',
        at: r.elapsed,
        text: winner
          ? `${winner === 'long' ? 'Long' : 'Short'} Corsairs are the last crew standing.`
          : 'The round ends level. Both crews withdraw at 0.97x.',
        kind: 'end',
        side: winner ?? undefined,
      },
    ],
  };
}

export function startBattle(r: Round, now: number, quote?: Quote): Round {
  if (r.phase !== 'lobby' || now < r.entryDeadline) return r;
  // Let the first quote establish a full entry window before any live battle
  // can start. Without this, a cold feed can race the initial deadline.
  if (r.mode === 'live' && r.quoteAt === 0) return r;
  if (
    r.mode === 'live' &&
    (!freshQuote(quote, now) ||
      quote.market !== r.market ||
      (quote.source === 'Coinbase' ? quote.tradeAt : quote.observedAt) <
        r.entryDeadline)
  )
    return r;
  const price = r.mode === 'live' ? quote!.price : r.price;
  if (!Number.isFinite(price) || price <= 0) return r;
  return {
    ...r,
    phase: 'battle',
    open: price,
    price,
    quoteAt: r.mode === 'live' ? quote!.observedAt : r.quoteAt,
    positions: r.positions.map((p) => ({ ...p, entry: price })),
    events: [
      ...r.events,
      {
        id: 'battle-start',
        at: 0,
        kind: 'battle',
        text: 'Gates sealed. The battle begins.',
      },
    ],
  };
}
