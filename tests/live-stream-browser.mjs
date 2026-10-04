import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const ticks = {};
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('websocket', (socket) => {
    if (!socket.url().startsWith('wss://ws-feed.exchange.coinbase.com')) return;
    socket.on('framereceived', (frame) => {
      try {
        const message = JSON.parse(frame.payload);
        if (message.type === 'ticker')
          ticks[message.product_id] = (ticks[message.product_id] ?? 0) + 1;
      } catch {
        // Ignore non-ticker frames.
      }
    });
  });
  await page.goto(process.env.TEST_ORIGIN ?? 'http://localhost:5173/', {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForTimeout(10000);
  const status = await page.locator('.feed-status').textContent();
  const price = await page
    .locator('.market-tabs button[aria-pressed="true"] .live-price')
    .textContent();
  console.log(JSON.stringify({ ticks, status, price, errors }));
  assert.ok((ticks['BTC-USD'] ?? 0) > 0, 'Coinbase BTC stream tick');
  assert.ok(status?.includes('COINBASE LIVE'), 'Fresh Coinbase price on UI');
  assert.ok(price?.startsWith('$') && price !== '$0.00');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
