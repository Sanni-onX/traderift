'use client';
import { useEffect, useState } from 'react';
import {
  COINBASE_PRODUCTS,
  MARKETS,
  freshQuote,
  parseCoinbaseStreamTicker,
  type Quotes,
} from './markets';

const COINBASE_STREAM = 'wss://ws-feed.exchange.coinbase.com';

export function useMarkets() {
  const [quotes, setQuotes] = useState<Quotes>({});
  const [now, setNow] = useState(0);
  useEffect(() => {
    let stopped = false;
    const controller = new AbortController();
    let socket: WebSocket | undefined;
    let socketReady = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnectDelay = 1000;
    let lastHeartbeat = 0;
    function merge(incoming: Quotes) {
      if (stopped) return;
      setQuotes((previous) => {
        const next = { ...previous };
        for (const market of MARKETS) {
          const quote = incoming[market];
          const current = next[market];
          if (
            freshQuote(quote) &&
            quote.source === 'Coinbase' &&
            quote.market === market &&
            (!current ||
              quote.blockNumber > current.blockNumber ||
              (quote.blockNumber === current.blockNumber &&
                quote.observedAt > current.observedAt))
          )
            next[market] = quote;
        }
        return next;
      });
    }
    async function poll() {
      const started = Date.now();
      try {
        const response = await fetch('/api/markets', {
          cache: 'no-store',
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(3500),
          ]),
        });
        if (response.ok) {
          const data = (await response.json()) as { quotes?: Quotes };
          if (data?.quotes) merge(data.quotes);
        }
      } catch {
        /* Existing quotes expire visibly; never substitute generated prices. */
      }
      if (!stopped)
        pollTimer = setTimeout(
          poll,
          Math.max(0, (socketReady ? 4000 : 1000) - (Date.now() - started)),
        );
    }
    function connect() {
      if (stopped) return;
      const connection = new WebSocket(COINBASE_STREAM);
      socket = connection;
      connection.onopen = () => {
        socketReady = true;
        reconnectDelay = 1000;
        lastHeartbeat = Date.now();
        connection.send(
          JSON.stringify({
            type: 'subscribe',
            product_ids: MARKETS.map((market) => COINBASE_PRODUCTS[market]),
            channels: ['ticker', 'heartbeat'],
          }),
        );
      };
      connection.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data));
          if (message.type === 'heartbeat') lastHeartbeat = Date.now();
          const quote = parseCoinbaseStreamTicker(message, Date.now());
          if (quote) merge({ [quote.market]: quote });
        } catch {
          /* Ignore unsupported or malformed feed messages. */
        }
      };
      connection.onerror = () => connection.close();
      connection.onclose = () => {
        socketReady = false;
        if (!stopped) {
          reconnectTimer = setTimeout(connect, reconnectDelay);
          reconnectDelay = Math.min(8000, reconnectDelay * 2);
        }
      };
    }
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    void poll();
    connect();
    setNow(Date.now());
    const clock = setInterval(() => {
      setNow(Date.now());
      if (socketReady && Date.now() - lastHeartbeat > 6000) socket?.close();
    }, 500);
    return () => {
      stopped = true;
      controller.abort();
      socket?.close();
      clearInterval(clock);
      clearTimeout(pollTimer);
      clearTimeout(reconnectTimer);
    };
  }, []);
  return { quotes, now };
}
