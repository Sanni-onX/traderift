import {
  COINBASE_PRODUCTS,
  MARKETS,
  parseCoinbaseTicker,
  type Quotes,
} from '@/lib/markets';

export const dynamic = 'force-dynamic';
const COINBASE_TICKER_URL = 'https://api.exchange.coinbase.com/products';
let cached: { quotes: Quotes; fetchedAt: number } | undefined;
let pending: Promise<{ quotes: Quotes; fetchedAt: number }> | undefined;

async function fetchMarkets() {
  const fetchedAt = Date.now();
  const results = await Promise.allSettled(
    MARKETS.map(async (market) => {
      const response = await fetch(
        `${COINBASE_TICKER_URL}/${COINBASE_PRODUCTS[market]}/ticker`,
        {
          headers: {
            Accept: 'application/json',
            'Cache-Control': 'no-cache',
          },
          cache: 'no-store',
          signal: AbortSignal.timeout(2500),
        },
      );
      if (!response.ok)
        throw new Error(
          `Coinbase ${COINBASE_PRODUCTS[market]} ${response.status}`,
        );
      return parseCoinbaseTicker(market, await response.json(), fetchedAt);
    }),
  );
  const quotes: Quotes = { ...cached?.quotes };
  for (const result of results)
    if (result.status === 'fulfilled')
      quotes[result.value.market] = result.value;
  if (!Object.keys(quotes).length)
    throw new Error('Coinbase tickers unavailable');
  cached = { quotes, fetchedAt };
  return cached;
}

export async function GET() {
  try {
    if (!cached || Date.now() - cached.fetchedAt > 400) {
      pending ??= fetchMarkets().finally(() => {
        pending = undefined;
      });
      await pending;
    }
    return Response.json(cached, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.warn('Coinbase tickers unavailable:', String(error));
    return Response.json(
      { error: 'Coinbase market feed unavailable. Retrying.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
