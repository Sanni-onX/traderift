import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import {
  decodeFunctionData,
  encodeFunctionResult,
  multicall3Abi,
  stringToHex,
  verifyTypedData,
} from 'viem';
import {
  arenaAbi,
  tokenAbi,
  arenaAddress,
  sessionDomain,
  sessionTypes,
} from '../lib/onchain.ts';

await mkdir('outputs', { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
const player = '0x1111111111111111111111111111111111111111';
const zero = '0x0000000000000000000000000000000000000000';
const hash = `0x${'ab'.repeat(32)}`;
try {
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 390, height: 844 },
  ].filter(
    (item) =>
      !process.env.TRADERIFT_VIEWPORT ||
      item.width === Number(process.env.TRADERIFT_VIEWPORT),
  )) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let opens = 0;
    let nextOpens = 0;
    let firstEntered = false;
    let secondEntered = false;
    let nextOpen = 0n;
    let nextHeld = [0n, false, false],
      nextLongMargin = 0n,
      relayEntries = 0;
    let credit = 0n,
      balance = 100_000000n,
      held = [0n, false, false];
    let session = [zero, 0n, 0n, 0n],
      nonce = 0n;
    let txCounter = 1;
    let open = 0n,
      close = 0n,
      longMargin = 0n,
      markAt = 0;
    const preview = 32_000000n;
    const execute = (data, target = arenaAddress) => {
      const abi =
        target.toLowerCase() === arenaAddress.toLowerCase()
          ? arenaAbi
          : tokenAbi;
      const call = decodeFunctionData({ abi, data });
      const args = call.args ?? [];
      const value = {
        nextRoundId: secondEntered ? 3n : firstEntered ? 2n : 1n,
        credits: credit,
        balanceOf: balance,
        sessions: session,
        nonces: nonce,
        rounds:
          args[0] === 2n
            ? [
                stringToHex('BTC', { size: 32 }),
                BigInt(nextOpens),
                BigInt(nextOpens + 30),
                nextOpen,
                0n,
                nextOpen,
                BigInt(nextOpen ? Math.floor(Date.now() / 1000) : 0),
                false,
                nextLongMargin,
                0n,
              ]
            : [
                stringToHex('BTC', { size: 32 }),
                BigInt(opens),
                BigInt(opens + 30),
                open,
                close,
                open ? 84001_00000000n : 0n,
                BigInt(markAt),
                false,
                longMargin,
                0n,
              ],
        positions: args[0] === 2n ? nextHeld : held,
        previewRetreat:
          args[0] === 2n ? 0n : held[0] && !held[2] && open ? preview : 0n,
        allowance: 0n,
      }[call.functionName];
      if (value === undefined)
        throw new Error(`Unexpected read ${call.functionName}`);
      return encodeFunctionResult({
        abi,
        functionName: call.functionName,
        result: value,
      });
    };
    await page.route('**/*', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST' || !request.url().includes('monad'))
        return route.fallback();
      const payload = request.postDataJSON();
      const respond = (rpc) => {
        let result;
        if (rpc.method === 'eth_blockNumber') result = '0x100000';
        else if (rpc.method === 'eth_getTransactionReceipt')
          result = {
            transactionHash: rpc.params[0],
            transactionIndex: '0x0',
            blockHash: hash,
            blockNumber: '0x100000',
            from: player,
            to: arenaAddress,
            cumulativeGasUsed: '0x100',
            gasUsed: '0x100',
            contractAddress: null,
            logs: [],
            logsBloom: `0x${'00'.repeat(256)}`,
            status: '0x1',
            effectiveGasPrice: '0x1',
            type: '0x2',
          };
        else if (rpc.method === 'eth_call') {
          const tx = rpc.params[0];
          try {
            const decoded = decodeFunctionData({
              abi: multicall3Abi,
              data: tx.data,
            });
            result = encodeFunctionResult({
              abi: multicall3Abi,
              functionName: 'aggregate3',
              result: decoded.args[0].map((call) => ({
                success: true,
                returnData: execute(call.callData, call.target),
              })),
            });
          } catch (failure) {
            if (
              tx.to.toLowerCase() !== arenaAddress.toLowerCase() &&
              tx.to.toLowerCase() !==
                '0x07ac30bd6ab41f91e47f0fbadb63ade4ce7edb6c'
            )
              throw failure;
            result = execute(tx.data, tx.to);
          }
        } else throw new Error(`Unexpected RPC ${rpc.method}`);
        return { jsonrpc: '2.0', id: rpc.id, result };
      };
      await route.fulfill({
        json: Array.isArray(payload) ? payload.map(respond) : respond(payload),
      });
    });
    await page.exposeFunction('walletAction', (tx) => {
      const abi =
        tx.to.toLowerCase() === arenaAddress.toLowerCase()
          ? arenaAbi
          : tokenAbi;
      const { functionName, args } = decodeFunctionData({ abi, data: tx.data });
      if (functionName === 'deposit') {
        credit += args[0];
        balance -= args[0];
      } else if (functionName === 'authorizeSession') session = args;
      else if (functionName === 'claim') {
        held[2] = true;
        credit += (held[0] * 197n) / 100n;
      } else if (functionName !== 'approve')
        throw new Error(`Unexpected wallet action ${functionName}`);
      return `0x${(txCounter++).toString(16).padStart(64, '0')}`;
    });
    await page.addInitScript(
      ({ player }) => {
        window.ethereum = {
          async request({ method, params }) {
            if (method === 'eth_requestAccounts' || method === 'eth_accounts')
              return [player];
            if (method === 'eth_chainId') return '0x279f';
            if (method === 'wallet_switchEthereumChain') return null;
            if (method === 'eth_sendTransaction')
              return window.walletAction(params[0]);
            throw new Error(`Unexpected wallet method ${method}`);
          },
        };
      },
      { player },
    );
    await page.route('**/api/relay', async (route) => {
      if (route.request().method() === 'GET')
        return route.fulfill({ json: { ready: true } });
      const body = route.request().postDataJSON();
      if (body.action === 'retreat')
        return route.fulfill({
          status: 503,
          json: { error: 'No fresh operator mark arrived. Retreat was not sent; try again during this battle.' },
        });
      assert.equal(body.action, 'enterMarket');
      assert.equal(
        await verifyTypedData({
          address: session[0],
          domain: sessionDomain(arenaAddress),
          types: { MarketEntry: sessionTypes.MarketEntry },
          primaryType: 'MarketEntry',
          message: {
            player,
            market: stringToHex(body.market, { size: 32 }),
            opensAt: BigInt(body.opensAt),
            isLong: body.isLong,
            amount: BigInt(body.amount),
            nonce: BigInt(body.nonce),
          },
          signature: body.signature,
        }),
        true,
      );
      const stake = BigInt(body.amount);
      relayEntries++;
      if (firstEntered) {
        secondEntered = true;
        nextOpens = body.opensAt;
        nextHeld = [stake, body.isLong, false];
        nextLongMargin += stake;
      } else {
        firstEntered = true;
        opens = body.opensAt;
        held = [stake, body.isLong, false];
        longMargin += stake;
      }
      credit -= stake;
      session[2] -= stake;
      nonce++;
      await route.fulfill({ json: { hash } });
    });
    await page.route('**/api/arena/request**', async (route) => {
      if (route.request().method() === 'GET')
        return route.fulfill({ json: { online: true, ready: true } });
      throw new Error(
        'Live entry must not request a separately scheduled round',
      );
    });
    await page.route('**/api/markets', (route) =>
      route.fulfill({
        json: {
          quotes: Object.fromEntries(
            Object.entries({ BTC: 84000, ETH: 2700, MON: 0.025 }).map(
              ([market, price]) => [
                market,
                {
                  market,
                  price,
                  source: 'Coinbase',
                  priceKind: 'last',
                  observedAt: Date.now(),
                  tradeAt: Date.now(),
                  blockNumber: 1,
                },
              ],
            ),
          ),
        },
      }),
    );
    let stream;
    await page.routeWebSocket('wss://ws-feed.exchange.coinbase.com', (ws) => {
      stream = ws;
      ws.onMessage(() =>
        ws.send(JSON.stringify({ type: 'subscriptions', channels: [] })),
      );
    });
    await page.goto('http://localhost:5173/', {
      waitUntil: 'domcontentloaded',
    });
    await page.locator('.market-tabs button.active').waitFor();
    assert.equal(await page.locator('.arena-title').count(), 0);
    await page.waitForFunction(
      () => document.querySelector('main')?.dataset.gameReady === 'true',
    );
    assert.equal(
      await page.locator('.guest-overlay').count(),
      0,
      'Monad play must not require paper signup',
    );
    await page
      .getByRole('button', { name: 'Connect wallet', exact: true })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('button', { name: 'Connect wallet', exact: true })
      .click();
    await dialog
      .getByRole('button', { name: 'Approve, deposit & enable one-tap' })
      .click();
    await dialog
      .getByText('Vault & one-tap setup confirmed on Monad.', { exact: true })
      .waitFor()
      .catch(async (error) => {
        console.log(await dialog.innerText());
        console.log(errors);
        throw error;
      });
    assert.equal(
      await dialog.locator('.wallet-balances').first().innerText(),
      'Vault\n100.00 tUSD\nWallet\n0.00 tUSD',
    );
    await dialog.getByText('Ready', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Return to battlefield' }).click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page
      .getByRole('button', { name: 'Connect wallet', exact: true })
      .first()
      .click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Connect wallet', exact: true })
      .click();
    await page
      .getByRole('dialog')
      .getByText('Ready', { exact: true })
      .waitFor();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Return to battlefield' })
      .click();
    const walletTransactionsAfterSetup = txCounter;
    await page
      .getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' })
      .waitFor({ timeout: 45000 });
    const currentVisualRound = await page
      .locator('main')
      .getAttribute('data-round-id');
    await page.getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' }).click();
    await page.getByRole('button', { name: 'DEPLOYMENT CONFIRMED' }).waitFor();
    assert.equal(
      await page.locator('main').getAttribute('data-round-id'),
      currentVisualRound,
      'entry must not replace the current battlefield',
    );
    assert.equal(
      await page
        .getByRole('button', { name: 'DEPLOYMENT CONFIRMED' })
        .isDisabled(),
      true,
    );
    assert.equal(credit, 75_000000n);
    assert.equal(
      txCounter,
      walletTransactionsAfterSetup,
      'round entry must use the relayer',
    );
    await page.waitForFunction(
      () => Number(document.querySelector('canvas')?.dataset.longAlive) === 75,
    );
    const fit = await page.locator('.battle-stage').evaluate((stage) => ({
      bottom: stage.getBoundingClientRect().bottom,
      height: innerHeight,
    }));
    if (viewport.width > 700)
      assert.ok(
        fit.bottom <= fit.height + 1,
        'Battlefield fits on desktop loading',
      );
    while (Date.now() / 1000 < opens)
      await new Promise((resolve) => setTimeout(resolve, 100));
    open = 84000_00000000n;
    markAt = Math.floor(Date.now() / 1000);
    stream.send(
      JSON.stringify({
        type: 'ticker',
        product_id: 'BTC-USD',
        price: '84020.5',
        trade_id: 2,
        time: new Date().toISOString(),
      }),
    );
    await page.getByRole('button', { name: 'RETREAT & CASH OUT' }).waitFor();
    await page
      .waitForFunction(() =>
        document
          .querySelector('.price-strip .live-price')
          ?.textContent.includes('84,020.50'),
      )
      .catch(async (error) => {
        console.log({
          viewport,
          price: await page.locator('.price-strip').innerText(),
          errors,
        });
        throw error;
      });
    await page.getByText('Coinbase estimate', { exact: false }).waitFor();
    const firstPnl = await page.locator('.pnl-value strong').innerText();
    stream.send(
      JSON.stringify({
        type: 'ticker',
        product_id: 'BTC-USD',
        price: '84050.5',
        trade_id: 3,
        time: new Date().toISOString(),
      }),
    );
    await page.waitForFunction(
      (previous) =>
        document.querySelector('.pnl-value strong')?.textContent !== previous,
      firstPnl,
    );
    const commandOverflow = await page.locator('.command-panel').evaluate(
      (element) => getComputedStyle(element).overflowY,
    );
    assert.notEqual(commandOverflow, 'auto', 'command panel does not scroll internally');
    await page.waitForFunction(
      () => Number(document.querySelector('canvas')?.dataset.frame) > 30,
    );
    const colors = await page.locator('canvas').evaluate((canvas) => {
      const gl = canvas.getContext('webgl2'),
        pixels = new Uint8Array(
          gl.drawingBufferWidth * gl.drawingBufferHeight * 4,
        );
      gl.readPixels(
        0,
        0,
        gl.drawingBufferWidth,
        gl.drawingBufferHeight,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      const colors = new Set();
      for (let i = 0; i < pixels.length; i += 400)
        colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
      return colors.size;
    });
    assert.ok(colors > 100, 'Real Monad view renders full 3D battlefield');
    await page.screenshot({
      path: `outputs/monad-${viewport.width}.png`,
      fullPage: true,
    });
    markAt = 0;
    await page.waitForFunction(
      () => document.querySelector('.deploy-button')?.disabled === false,
    );
    await page.getByRole('button', { name: 'RETREAT & CASH OUT' }).click();
    await page.waitForFunction(() =>
      document.querySelector('.trade-feedback')?.textContent.includes('No fresh operator mark arrived.'),
    );
    close = 84010_00000000n;
    await page.waitForFunction(
      (old) => document.querySelector('main')?.dataset.roundId !== old,
      currentVisualRound,
      { timeout: 45000 },
    );
    assert.equal(held[2], false, 'battle rotates before the player claims');
    await page.getByRole('button', { name: 'Claim BTC #1' }).click();
    await page.waitForFunction(() =>
      document
        .querySelector('.chain-battle-status strong')
        ?.textContent.includes('124.25'),
    );
    assert.equal(credit, 124_250000n, 'Full winning return is 1.97x');
    // An empty arena still cycles visually; claiming has no control over it.
    await page.waitForFunction(() =>
      document
        .querySelector('main')
        ?.dataset.roundId?.startsWith('ambient-BTC-'),
    );
    const ambientRound = await page
      .locator('main')
      .getAttribute('data-round-id');
    await page.waitForFunction(
      (old) => document.querySelector('main')?.dataset.roundId !== old,
      ambientRound,
      { timeout: 45000 },
    );
    assert.match(
      await page.locator('main').getAttribute('data-round-id'),
      /^ambient-BTC-/,
    );
    await page.waitForFunction(
      () =>
        Number(document.querySelector('canvas')?.dataset.longAlive) +
          Number(document.querySelector('canvas')?.dataset.shortAlive) ===
        100,
    );
    await page.screenshot({
      path: `outputs/operator-waiting-${viewport.width}.png`,
    });
    await page
      .getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' })
      .waitFor({ timeout: 45000 });
    const secondVisualRound = await page
      .locator('main')
      .getAttribute('data-round-id');
    await page.getByRole('button', { name: 'DEPLOY YOUR CORSAIRS' }).click();
    await page
      .getByText('Deployment confirmed on Monad.', { exact: true })
      .waitFor();
    assert.equal(
      await page.locator('main').getAttribute('data-round-id'),
      secondVisualRound,
      'first onchain entry must keep the current visual round',
    );
    assert.equal(relayEntries, 2, 'each entry is one relayed transaction');
    assert.equal(
      nextHeld[0],
      25_000000n,
      'second entry joins its current lobby',
    );
    const countdown = await page.locator('.round-clock strong').innerText();
    await page.waitForFunction(
      (previous) =>
        document.querySelector('.round-clock strong')?.textContent !== previous,
      countdown,
    );
    await page.getByRole('button', { name: 'DEPLOYMENT CONFIRMED' }).waitFor();
    while (Math.floor(Date.now() / 1000) < nextOpens)
      await new Promise((resolve) => setTimeout(resolve, 100));
    nextOpen = 84000_00000000n;
    await page.waitForFunction(() =>
      document
        .querySelector('.round-clock small')
        ?.textContent?.startsWith('ROUND '),
    );
    assert.notEqual(
      await page.locator('.round-clock strong').innerText(),
      '00:00',
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      JSON.stringify({
        viewport,
        deposit: true,
        sessionSignatureVerified: true,
        stakesAddTroops: true,
        coinbaseStream: true,
        staleRetreatFeedback: true,
        claim: true,
        rotationWithoutClaim: true,
        continuousEmptyRounds: true,
        firstEntryCreatesCurrentRound: true,
        canvasColors: colors,
      }),
    );
  }
} finally {
  await browser.close();
}
