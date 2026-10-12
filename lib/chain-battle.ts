import type { Round, Side } from './arena.ts';
import type { Market } from './markets.ts';

export type ChainRound = {
  id: bigint;
  market: Market;
  opensAt: number;
  closesAt: number;
  openPrice: bigint;
  closePrice: bigint;
  markPrice: bigint;
  markAt: number;
  cancelled: boolean;
  longMargin: bigint;
  shortMargin: bigint;
};
export type HeldPosition = readonly [bigint, boolean, boolean];
export type Bias = { long: number; short: number };
export const neutralBias: Bias = { long: 50, short: 50 };

// Visual allocation only. A larger crew never changes payout or combat strength.
export function marketBias(prices: readonly number[]): Bias {
  const samples = prices.filter((p) => Number.isFinite(p) && p > 0);
  if (samples.length < 3) return neutralBias;
  const range = Math.max(...samples) - Math.min(...samples);
  const move = samples[samples.length - 1] - samples[0];
  const long =
    range > 0
      ? Math.round(50 + 20 * Math.max(-1, Math.min(1, move / range)))
      : 50;
  return { long, short: 100 - long };
}

export function selectRound(
  rounds: ChainRound[],
  market: Market,
  now: number,
  _pinned?: bigint,
) {
  const expired = (r: ChainRound) =>
    !r.cancelled &&
    !r.closePrice &&
    ((!r.openPrice && now > r.opensAt + 5) || now > r.closesAt + 5);
  const live = rounds
    .filter(
      (r) =>
        r.market === market && !r.cancelled && !r.closePrice && !expired(r),
    )
    .sort((a, b) => a.opensAt - b.opensAt)
    .find((r) => now <= r.closesAt + 5);
  return live;
}

export function ambientCycle(now: number, anchor = 0) {
  const start = anchor + Math.floor((now - anchor) / 40) * 40;
  return { start, opensAt: start + 10, closesAt: start + 40 };
}

export function projectAmbientBattle(
  market: Market,
  now: number,
  livePrice: number,
  openPrice: number,
  anchor = 0,
): Round {
  const cycle = ambientCycle(now, anchor);
  const lobby = now < cycle.opensAt;
  return {
    id: `ambient-${market}-${cycle.start}`,
    number: (Math.floor(cycle.start / 40) % 1000) + 1,
    market,
    mode: 'live',
    duration: 30,
    elapsed: lobby ? 0 : Math.min(30, now - cycle.opensAt),
    open: lobby ? 0 : openPrice,
    price: livePrice,
    entryDeadline: cycle.opensAt * 1000,
    settled: false,
    phase: lobby ? 'lobby' : 'battle',
    quoteAt: 0,
    momentum: 0,
    lastBeat: 0,
    positions: [],
    events: [],
  };
}

export function claimValue(round: ChainRound, held: HeldPosition): bigint {
  if (held[2] || held[0] === 0n) return 0n;
  if (round.cancelled) return held[0];
  if (!round.openPrice || !round.closePrice) return 0n;
  if (round.closePrice === round.openPrice) return (held[0] * 9700n) / 10000n;
  return round.closePrice > round.openPrice === held[1]
    ? (held[0] * 19700n) / 10000n
    : 0n;
}

export function projectBattle(
  round: ChainRound | undefined,
  market: Market,
  now: number,
  livePrice: number,
  held?: HeldPosition,
): Round {
  const elapsed = round ? Math.max(0, Math.min(30, now - round.opensAt)) : 0;
  const settled = !!round && (round.cancelled || round.closePrice > 0n);
  const open = round ? Number(round.openPrice) / 1e8 : 0;
  const price = round?.closePrice ? Number(round.closePrice) / 1e8 : livePrice;
  return {
    id: round ? `monad-${round.id}` : `waiting-${market}`,
    number: Number(round?.id ?? 0),
    market,
    mode: 'live',
    duration: 30,
    elapsed,
    open,
    price,
    entryDeadline: (round?.opensAt ?? 0) * 1000,
    settled,
    phase:
      !round || now < round.opensAt
        ? 'lobby'
        : settled
          ? 'settled'
          : elapsed >= 30
            ? 'resolving'
            : 'battle',
    quoteAt: 0,
    momentum: 0,
    lastBeat: 0,
    positions: held?.[0]
      ? [
          {
            id: 'you',
            name: 'Your wallet',
            side: held[1] ? 'long' : ('short' as Side),
            size: Number(held[0]) / 1e6,
            entry: open,
            closed: held[2],
          },
        ]
      : [],
    events: round
      ? [
          {
            id: String(round.id),
            at: 0,
            kind: 'battle',
            text: round.cancelled
              ? 'Round cancelled. Full stake refund available.'
              : settled
                ? 'Monad closing mark confirmed.'
                : `Monad round #${round.id} scheduled.`,
          },
        ]
      : [],
  };
}
