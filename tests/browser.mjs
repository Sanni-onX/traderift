import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
await mkdir('outputs', { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({
      viewport: { width: 1366, height: 768 },
    }),
    errors = [];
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
  let online = true;
  let username;
  await page.route('**/api/demo/**', async (route) => {
    if (route.request().url().endsWith('/signup')) {
      username = route.request().postDataJSON().username;
      return route.fulfill({ json: { username, token: 'browser-test-token' } });
    }
    if (route.request().url().endsWith('/board'))
      return route.fulfill({
        json: {
          board: username
            ? [
                {
                  username,
                  online: true,
                  status: 'spectating',
                  market: 'BTC',
                  side: null,
                  rounds: 0,
                  wins: 0,
                  livePnl: 0,
                  realizedPnl: 0,
                },
              ]
            : [],
        },
      });
    return route.fulfill({ json: { ok: true } });
  });
  let coinbaseStream;
  await page.routeWebSocket('wss://ws-feed.exchange.coinbase.com', (stream) => {
    coinbaseStream = stream;
    stream.onMessage((message) => {
      if (JSON.parse(String(message)).type === 'subscribe')
        stream.send(JSON.stringify({ type: 'subscriptions', channels: [] }));
    });
  });
  await page.route('**/api/markets', async (route) => {
    const now = await page.evaluate(() => Date.now());
    await route.fulfill({
      json: {
        quotes: online
          ? Object.fromEntries(
              Object.entries({ BTC: 84000, ETH: 2700, MON: 0.025 }).map(
                ([market, price]) => [
                  market,
                  {
                    market,
                    price,
                    source: 'Coinbase',
                    priceKind: 'last',
                    observedAt: now,
                    tradeAt: now,
                    blockNumber: 107922825,
                  },
                ],
              ),
            )
          : {},
      },
    });
  });
  await page.clock.install();
  await page.goto('http://localhost:5173/practice', {
    waitUntil: 'domcontentloaded',
  });
  await page
    .getByLabel('Username')
    .fill(`Player${Math.random().toString(36).slice(2, 8)}`);
  await page.getByRole('button', { name: 'Join battle' }).click();
  await page.waitForFunction(
    () => document.querySelectorAll('#leaderboard tbody tr').length > 0,
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => !!window.battleTools?.get_battle_state);
  await page.waitForFunction(() =>
    document
      .querySelector('.feed-status')
      ?.textContent.includes('COINBASE LIVE'),
  );
  assert.ok(coinbaseStream, 'Coinbase WebSocket must connect');
  const streamTime = await page.evaluate(() => Date.now());
  coinbaseStream.send(
    JSON.stringify({
      type: 'ticker',
      product_id: 'BTC-USD',
      price: '84001.25',
      trade_id: 107922826,
      time: new Date(streamTime).toISOString(),
    }),
  );
  await page.waitForFunction(() =>
    document
      .querySelector('.market-tabs button[aria-pressed="true"] .live-price')
      ?.textContent?.includes('84,001.25'),
  );
  const state = () =>
    page.evaluate(() => window.battleTools.get_battle_state.execute({}));
  assert.equal((await state()).phase, 'lobby');
  await page.getByLabel('Price mode').selectOption('simulation');
  await page.getByLabel('Market scenario').selectOption('rally');
  await page.getByLabel('Deployment amount in demo USD').fill('251');
  assert.equal(
    await page
      .getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' })
      .isDisabled(),
    true,
  );
  await page.getByLabel('Deployment amount in demo USD').fill('25');
  await page.getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' }).click();
  await page.getByRole('button', { name: 'CANCEL DEPLOYMENT' }).click();
  await page.getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' }).click();
  assert.equal((await state()).armies.long, 105);
  assert.equal(
    await page.getByText('1.97x', { exact: true }).isVisible(),
    true,
  );
  assert.equal((await state()).account.available, 225);
  await page.waitForFunction(
    () => Number(document.querySelector('canvas')?.dataset.frame) > 60,
  );
  const initialFit = await page.locator('.battle-stage').evaluate((stage) => {
    const rect = stage.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, viewport: innerHeight };
  });
  assert.ok(
    initialFit.top >= 0 && initialFit.bottom <= initialFit.viewport + 1,
    `Battleground must fit the initial viewport: ${JSON.stringify(initialFit)}`,
  );
  await page.screenshot({ path: 'outputs/new-lobby.png', fullPage: true });
  await page.clock.fastForward(11000);
  await page.waitForFunction(
    () => window.battleTools.get_battle_state.execute({}).phase === 'battle',
  );
  assert.equal((await state()).duration, 30);
  assert.equal(await page.getByLabel('Price mode').isDisabled(), true);
  await page.waitForFunction(
    () => Number(document.querySelector('canvas')?.dataset.shortDead) >= 5,
  );
  await page.screenshot({ path: 'outputs/new-combat.png', fullPage: true });
  const pixels = await page.locator('canvas').evaluate((c) => {
    const gl = c.getContext('webgl2'),
      data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(
      0,
      0,
      gl.drawingBufferWidth,
      gl.drawingBufferHeight,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      data,
    );
    const colors = new Set();
    let bright = 0;
    for (let i = 0; i < data.length; i += 400) {
      colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      if (data[i] + data[i + 1] + data[i + 2] > 260) bright++;
    }
    return { colors: colors.size, bright };
  });
  assert.ok(pixels.colors > 100 && pixels.bright > 500);
  const before = await page.locator('canvas').screenshot();
  await page.waitForTimeout(350);
  assert.equal(before.equals(await page.locator('canvas').screenshot()), false);
  await page.getByLabel('Market scenario').selectOption('selloff');
  const shortDead = Number(
    await page.locator('canvas').getAttribute('data-short-dead'),
  );
  await page.waitForFunction(
    () => Number(document.querySelector('canvas')?.dataset.longDead) >= 5,
  );
  assert.ok(
    Number(await page.locator('canvas').getAttribute('data-short-dead')) >=
      shortDead,
  );
  await page.getByRole('button', { name: 'RETREAT & CASH OUT' }).click();
  await page.waitForFunction(
    () =>
      window.battleTools.get_battle_state.execute({}).account.balance !== 250,
  );
  const realizedBalance = (await state()).account.balance;
  assert.equal(
    await page.getByRole('button', { name: 'ENTRY LOCKED' }).isDisabled(),
    true,
  );
  await page.getByLabel('Change camera angle', { exact: true }).click();
  await page.getByLabel('Zoom in', { exact: true }).click();
  await page.screenshot({ path: 'outputs/new-reversal.png', fullPage: true });
  for (const [name, width, height] of [
    ['mobile', 390, 844],
    ['wide', 1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `outputs/new-${name}.png`, fullPage: true });
    const sceneColors = await page.locator('canvas').evaluate((canvas) => {
      const gl = canvas.getContext('webgl2');
      const data = new Uint8Array(
        gl.drawingBufferWidth * gl.drawingBufferHeight * 4,
      );
      gl.readPixels(
        0,
        0,
        gl.drawingBufferWidth,
        gl.drawingBufferHeight,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      );
      const colors = new Set();
      for (let i = 0; i < data.length; i += 400) {
        colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      }
      return colors.size;
    });
    assert.ok(
      sceneColors > 100,
      `${name} battlefield canvas must render nonblank scenery`,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  }
  const active = await state();
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    window.eliminationAudit = [];
    window.eliminationObserver = new MutationObserver(() => {
      window.eliminationAudit.push({
        phase: canvas?.dataset.phase,
        longAlive: Number(canvas?.dataset.longAlive),
        shortAlive: Number(canvas?.dataset.shortAlive),
      });
    });
    window.eliminationObserver.observe(canvas, {
      attributes: true,
      attributeFilter: ['data-phase', 'data-long-alive', 'data-short-alive'],
    });
  });
  await page.clock.fastForward(31000);
  await page.waitForFunction(
    (n) => window.battleTools.get_battle_state.execute({}).round > n,
    active.round,
  );
  const eliminationAudit = await page.evaluate(() => {
    window.eliminationObserver.disconnect();
    return window.eliminationAudit;
  });
  assert.equal(
    eliminationAudit.some(
      ({ phase, longAlive, shortAlive }) =>
        phase === 'resolving' && (longAlive === 0 || shortAlive === 0),
    ),
    true,
    'The next lobby must wait until every soldier on the losing side is dead',
  );
  assert.equal((await state()).phase, 'lobby');
  assert.equal((await state()).account.balance, realizedBalance);
  assert.equal(
    await page
      .getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' })
      .isEnabled(),
    true,
  );
  const deadline = (await state()).entryDeadline;
  await page.getByRole('button', { name: /ETH \/ USD/ }).click();
  assert.equal(
    (await state()).entryDeadline,
    deadline,
    'Changing markets cannot extend the entry window',
  );
  await page.getByLabel('Price mode').selectOption('live');
  await page.getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' }).click();
  const remaining = await page.evaluate((d) => d - Date.now(), deadline);
  await page.clock.fastForward(Math.max(0, remaining - 1500));
  assert.equal((await state()).phase, 'lobby');
  await page.clock.fastForward(1600);
  await page.waitForFunction(
    () => window.battleTools.get_battle_state.execute({}).phase === 'battle',
  );
  assert.equal((await state()).open, 2700);
  online = false;
  await page.clock.fastForward(17000);
  assert.equal(
    await page.getByRole('button', { name: 'RETREAT & CASH OUT' }).isDisabled(),
    true,
    'Stale prices cannot execute closes',
  );
  online = true;
  await page.clock.fastForward(5100);
  await page.waitForFunction(() =>
    document
      .querySelector('.feed-status')
      ?.textContent.includes('COINBASE LIVE'),
  );
  await page.getByRole('button', { name: 'RETREAT & CASH OUT' }).click();
  assert.equal(
    await page.getByRole('button', { name: 'ENTRY LOCKED' }).isDisabled(),
    true,
  );
  await page
    .getByRole('button', { name: 'Battle history', exact: true })
    .click();
  assert.match(await page.getByRole('dialog').innerText(), /VICTORY|DRAW/);
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      pixels,
      errors,
      entryWindow: 10,
      battleSeconds: 30,
      lateEntryBlocked: true,
      noReentry: true,
      automaticCycle: true,
      totalElimination: true,
      binaryCashout: true,
      persistentBankroll: true,
      staleGuard: true,
      reversal: true,
      desktop: true,
      mobile: true,
      wide: true,
      initialViewportFit: true,
    }),
  );
} finally {
  await browser.close();
}
