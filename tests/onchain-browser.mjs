import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('http://localhost:5174/onchain', { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Command your stake' }).waitFor();
    await page.getByText('Monad contract addresses are not configured').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    await page.getByRole('link', { name: 'Battlefield' }).click();
    await page.getByRole('heading', { name: /Battleground/ }).waitFor();
    await page.goto('http://localhost:5174/setup', { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Deploy the arena' }).waitFor();
    await page.getByRole('button', { name: 'Connect Monad testnet' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
