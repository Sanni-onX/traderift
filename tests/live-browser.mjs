import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
const origin = process.env.TEST_ORIGIN || 'http://localhost:5173';
let actual;
for (let attempt = 0; attempt < 5; attempt++) {
  const response = await fetch(`${origin}/api/markets`);
  if (response.ok) actual = await response.json();
  if (['BTC', 'ETH', 'MON'].every((m) => actual?.quotes?.[m]?.price > 0)) break;
  await new Promise((resolve) => setTimeout(resolve, 2500));
}
for (const market of ['BTC', 'ETH', 'MON']) {
  assert.ok(actual?.quotes?.[market]?.price > 0, `${market} real quote`);
  assert.equal(actual.quotes[market].source, 'Coinbase');
  assert.equal(actual.quotes[market].priceKind, 'last');
  assert.ok(actual.quotes[market].blockNumber > 0, `${market} Coinbase trade`);
}
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({
      viewport: { width: 1440, height: 1100 },
    }),
    errors = [],
    pageStartedAt = Date.now();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.battleTools = {};
    Object.defineProperty(document, 'modelContext', {
      value: {
        registerTool(tool, { signal }) {
          window.battleTools[tool.name] = tool;
          signal.addEventListener(
            'abort',
            () => delete window.battleTools[tool.name],
          );
        },
      },
    });
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.battleTools?.get_battle_state);
  await page.waitForFunction(
    () => Number(document.querySelector('canvas')?.dataset.frame) > 30,
  );
  await page.waitForFunction(
    () =>
      document
        .querySelector('.live-mark-label')
        ?.textContent.includes('Coinbase trade'),
    undefined,
    { timeout: 20000 },
  );
  const coinbaseConnectMs = Date.now() - pageStartedAt;
  for (const market of ['BTC', 'ETH', 'MON']) {
    await page
      .getByRole('button', { name: new RegExp(`${market} / USD`) })
      .click();
    await page.waitForFunction(() =>
      document
        .querySelector('.feed-status')
        ?.textContent.includes('COINBASE LIVE'),
    );
  }
  await page.getByRole('button', { name: /BTC \/ USD/ }).click();
  await page.getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' }).click();
  assert.equal(await page.getByLabel('Price mode').isDisabled(), true);
  await page.getByRole('button', { name: 'CANCEL DEPLOYMENT' }).click();
  await page.getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' }).click();
  await page
    .getByRole('button', { name: 'RETREAT & CASH OUT' })
    .waitFor({ timeout: 45000 });
  const activeTicker = page.locator(
    '.market-tabs button[aria-pressed="true"] .live-price',
  );
  const firstUiTick = Number(
    await activeTicker.getAttribute('data-price-tick'),
  );
  await page.waitForFunction(
    (previous) =>
      Number(
        document
          .querySelector('.market-tabs button[aria-pressed="true"] .live-price')
          ?.getAttribute('data-price-tick'),
      ) > previous,
    firstUiTick,
  );
  const secondUiTick = Number(
    await activeTicker.getAttribute('data-price-tick'),
  );
  assert.ok(
    secondUiTick - firstUiTick >= 800 && secondUiTick - firstUiTick <= 1300,
    `UI price cadence drifted: ${secondUiTick - firstUiTick}ms`,
  );
  const visiblePrices = new Set();
  const battlePrices = new Set();
  const battleQuoteTimes = new Set();
  for (let sample = 0; sample < 32; sample++) {
    visiblePrices.add(
      await page
        .locator('.market-tabs button[aria-pressed="true"] b')
        .textContent(),
    );
    const state = await page.evaluate(() =>
      window.battleTools.get_battle_state.execute({}),
    );
    battlePrices.add(state.price);
    battleQuoteTimes.add(state.quoteAt);
    await page.waitForTimeout(250);
  }
  assert.ok(
    battleQuoteTimes.size >= 2,
    'Active battle consumes Coinbase quotes',
  );
  const continuingPrices = new Set();
  for (let sample = 0; sample < 32; sample++) {
    continuingPrices.add(
      await page
        .locator('.market-tabs button[aria-pressed="true"] b')
        .textContent(),
    );
    await page.waitForTimeout(250);
  }
  await page.getByRole('button', { name: 'RETREAT & CASH OUT' }).click();
  assert.equal(
    await page.getByRole('button', { name: 'ENTRY LOCKED' }).isDisabled(),
    true,
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      realCoinbasePrices: Object.fromEntries(
        Object.entries(actual.quotes).map(([m, q]) => [m, q.price]),
      ),
      allPairsReserved: true,
      liveStart: true,
      coinbaseConnectMs,
      visibleCoinbasePrices: visiblePrices.size,
      activeBattlePrices: battlePrices.size,
      activeBattleQuoteUpdates: battleQuoteTimes.size,
      uiPriceCadenceMs: secondUiTick - firstUiTick,
      continuingCoinbasePrices: continuingPrices.size,
      lateEntryBlocked: true,
      errors,
    }),
  );
} finally {
  await browser.close();
}
