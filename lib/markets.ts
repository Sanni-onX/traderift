export const MARKETS = ['BTC', 'ETH', 'MON'] as const;
export type Market = (typeof MARKETS)[number];

export const PERPL_CHAIN_ID = 143;
export const COINBASE_PRODUCTS: Record<Market, string> = {
  BTC: 'BTC-USD',
  ETH: 'ETH-USD',
  MON: 'MON-USD',
};
export const PERPL_MARKETS: Record<
  Market,
  { id: number; priceDecimals: number }
> = {
  BTC: { id: 1, priceDecimals: 1 },
  ETH: { id: 20, priceDecimals: 2 },
  MON: { id: 10, priceDecimals: 6 },
};

export type Quote = {
  market: Market;
  price: number;
  observedAt: number;
  source: 'Perpl' | 'Coinbase';
  priceKind: 'mid' | 'microprice' | 'last';
  tradeAt: number;
  blockNumber: number;
};
export type Quotes = Partial<Record<Market, Quote>>;
export type PerplBook = {
  bids: Map<number, number>;
  asks: Map<number, number>;
};
export const FRESH_MS = 15000;

export function isMarket(value: unknown): value is Market {
  return MARKETS.includes(value as Market);
}

export function freshQuote(
  quote: Quote | undefined,
  now = Date.now(),
): quote is Quote {
  return (
    !!quote &&
    Number.isFinite(quote.price) &&
    quote.price > 0 &&
    Number.isFinite(quote.observedAt) &&
    Number.isInteger(quote.blockNumber) &&
    quote.blockNumber > 0 &&
    (quote.source !== 'Coinbase' ||
      (Number.isFinite(quote.tradeAt) &&
        now - quote.tradeAt >= -5000 &&
        now - quote.tradeAt < FRESH_MS)) &&
    now - quote.observedAt >= -5000 &&
    now - quote.observedAt < FRESH_MS
  );
}

function object(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object') throw new Error(message);
  return value as Record<string, unknown>;
}

export function parsePerplState(
  market: Market,
  value: unknown,
  observedAt: number,
  priceDecimals = PERPL_MARKETS[market].priceDecimals,
): Quote {
  const state = object(value, 'Invalid Perpl market state');
  const at = object(state.at, 'Invalid Perpl block timestamp');
  const scaledMid = Number(state.mid);
  const blockNumber = Number(at.b);
  const tradeAt = Number(at.t);
  const price = scaledMid / 10 ** priceDecimals;
  if (
    !Number.isInteger(priceDecimals) ||
    priceDecimals < 0 ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isInteger(blockNumber) ||
    blockNumber <= 0 ||
    !Number.isFinite(tradeAt) ||
    tradeAt <= 0
  )
    throw new Error('Invalid Perpl midpoint');
  return {
    market,
    price,
    observedAt,
    source: 'Perpl',
    priceKind: 'mid',
    tradeAt,
    blockNumber,
  };
}

export function parsePerplContext(value: unknown, observedAt: number): Quotes {
  const context = object(value, 'Invalid Perpl context');
  if (!Array.isArray(context.markets)) throw new Error('Missing Perpl markets');
  const quotes: Quotes = {};
  for (const market of MARKETS) {
    const expected = PERPL_MARKETS[market];
    const entry = context.markets.find((candidate) => {
      if (!candidate || typeof candidate !== 'object') return false;
      const row = candidate as Record<string, unknown>;
      return Number(row.id) === expected.id;
    }) as Record<string, unknown> | undefined;
    if (!entry) continue;
    const config = object(entry.config, 'Invalid Perpl market config');
    const decimals = Number(config.price_decimals);
    quotes[market] = parsePerplState(market, entry.state, observedAt, decimals);
  }
  return quotes;
}

export function parsePerplUpdate(value: unknown, observedAt: number): Quotes {
  const message = object(value, 'Invalid Perpl update');
  if (Number(message.mt) !== 9) return {};
  const states = object(message.d, 'Invalid Perpl market update');
  const quotes: Quotes = {};
  for (const market of MARKETS) {
    const state = states[String(PERPL_MARKETS[market].id)];
    if (state) quotes[market] = parsePerplState(market, state, observedAt);
  }
  return quotes;
}

export function parseCoinbaseTicker(
  market: Market,
  value: unknown,
  observedAt: number,
): Quote {
  const ticker = object(value, 'Invalid Coinbase ticker');
  const price = Number(ticker.price);
  const tradeId = Number(ticker.trade_id);
  const tradeAt = Date.parse(String(ticker.time));
  if (
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isSafeInteger(tradeId) ||
    tradeId <= 0 ||
    !Number.isFinite(tradeAt) ||
    tradeAt <= 0
  )
    throw new Error('Invalid Coinbase ticker');
  return {
    market,
    price,
    observedAt,
    source: 'Coinbase',
    priceKind: 'last',
    tradeAt,
    blockNumber: tradeId,
  };
}

export function parseCoinbaseStreamTicker(
  value: unknown,
  observedAt: number,
): Quote | undefined {
  const ticker = object(value, 'Invalid Coinbase stream message');
  if (ticker.type !== 'ticker') return undefined;
  const market = MARKETS.find(
    (candidate) => COINBASE_PRODUCTS[candidate] === ticker.product_id,
  );
  return market ? parseCoinbaseTicker(market, ticker, observedAt) : undefined;
}

export function createPerplBook(): PerplBook {
  return { bids: new Map(), asks: new Map() };
}

function applyLevels(levels: unknown, side: Map<number, number>): void {
  if (!Array.isArray(levels)) return;
  for (const value of levels) {
    const level = object(value, 'Invalid Perpl price level');
    const price = Number(level.p);
    const size = Number(level.s);
    const orders = Number(level.o);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(size))
      throw new Error('Invalid Perpl price level');
    if (orders === 0 || size <= 0) side.delete(price);
    else side.set(price, size);
  }
}

function bestLevel(
  levels: Map<number, number>,
  side: 'bid' | 'ask',
): [number, number] | undefined {
  let bestPrice = side === 'bid' ? -Infinity : Infinity;
  let bestSize = 0;
  for (const [price, size] of levels) {
    if (
      (side === 'bid' && price > bestPrice) ||
      (side === 'ask' && price < bestPrice)
    ) {
      bestPrice = price;
      bestSize = size;
    }
  }
  return Number.isFinite(bestPrice) ? [bestPrice, bestSize] : undefined;
}

export function parsePerplBookUpdate(
  market: Market,
  value: unknown,
  book: PerplBook,
  observedAt: number,
): Quote | undefined {
  const message = object(value, 'Invalid Perpl order-book update');
  const messageType = Number(message.mt);
  if (messageType !== 15 && messageType !== 16) return undefined;
  const at = object(message.at, 'Invalid Perpl block timestamp');
  const blockNumber = Number(at.b);
  const tradeAt = Number(at.t);
  if (messageType === 15) {
    book.bids.clear();
    book.asks.clear();
  }
  applyLevels(message.bid, book.bids);
  applyLevels(message.ask, book.asks);
  const bid = bestLevel(book.bids, 'bid');
  const ask = bestLevel(book.asks, 'ask');
  if (!bid || !ask || ask[0] < bid[0]) return undefined;
  const totalSize = bid[1] + ask[1];
  if (totalSize <= 0) return undefined;
  const scaledMicroprice = (ask[0] * bid[1] + bid[0] * ask[1]) / totalSize;
  const price = scaledMicroprice / 10 ** PERPL_MARKETS[market].priceDecimals;
  if (
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isInteger(blockNumber) ||
    blockNumber <= 0 ||
    !Number.isFinite(tradeAt) ||
    tradeAt <= 0
  )
    throw new Error('Invalid Perpl microprice');
  return {
    market,
    price,
    observedAt,
    source: 'Perpl',
    priceKind: 'microprice',
    tradeAt,
    blockNumber,
  };
}

export function formatPrice(value: number, market: Market) {
  const digits =
    market === 'MON'
      ? { minimumFractionDigits: 6, maximumFractionDigits: 7 }
      : market === 'ETH'
        ? { minimumFractionDigits: 2, maximumFractionDigits: 4 }
        : { minimumFractionDigits: 2, maximumFractionDigits: 3 };
  return value > 0
    ? '$' +
        value.toLocaleString('en-US', {
          ...digits,
        })
    : '--';
}
