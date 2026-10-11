import { readFile } from 'node:fs/promises';
import {
  createPublicClient,
  createWalletClient,
  hexToString,
  http,
  parseEventLogs,
  stringToHex,
} from 'viem';
import { nonceManager, privateKeyToAccount } from 'viem/accounts';
import { monadTestnet } from 'viem/chains';
const arenaAbi = JSON.parse(
  await readFile(
    new URL(
      '../artifacts/contracts/TradeRiftArena.sol/TradeRiftArena.json',
      import.meta.url,
    ),
    'utf8',
  ),
).abi;
const arena =
  process.env.TRADERIFT_ARENA || process.env.NEXT_PUBLIC_TRADERIFT_ARENA;
if (!process.env.ORACLE_PRIVATE_KEY || !arena)
  throw new Error('Set ORACLE_PRIVATE_KEY and TRADERIFT_ARENA.');
const account = privateKeyToAccount(process.env.ORACLE_PRIVATE_KEY, {
  nonceManager,
});
const transport = http(
  process.env.MONAD_RPC_URL || monadTestnet.rpcUrls.default.http[0],
  { timeout: 5000, retryCount: 1 },
);
const wallet = createWalletClient({ account, chain: monadTestnet, transport });
const client = createPublicClient({
  chain: monadTestnet,
  transport,
  pollingInterval: 200,
});
const products = { BTC: 'BTC-USD', ETH: 'ETH-USD', MON: 'MON-USD' };
const active = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let gasAllowed = true,
  checkedGasAt = 0,
  checkingGas;
async function gasAvailable() {
  if (Date.now() - checkedGasAt < 10000) return gasAllowed;
  checkingGas ??= (async () => {
    const balance = await client.getBalance({ address: account.address });
    const price = await client.getGasPrice();
    const allowed = balance >= price * 250000n * 6n;
    if (allowed !== gasAllowed || !checkedGasAt)
      console.log(
        allowed
          ? 'Oracle gas ready.'
          : `Oracle gas low. Scheduling paused; fund ${account.address}.`,
      );
    gasAllowed = allowed;
    checkedGasAt = Date.now();
    return allowed;
  })().finally(() => {
    checkingGas = undefined;
  });
  return checkingGas;
}

async function send(functionName, args) {
  // Explicit gas avoids estimating an observed timestamp against an older RPC
  // block. The deployed contract still checks every timestamp on inclusion.
  const hash = await wallet.writeContract({
    address: arena,
    abi: arenaAbi,
    functionName,
    args,
    gas: 250000n,
  });
  const receipt = await client.waitForTransactionReceipt({
    hash,
    timeout: 30000,
  });
  if (receipt.status !== 'success')
    throw new Error(`${functionName} reverted: ${hash}`);
  return receipt;
}
async function price(market) {
  const response = await fetch(
    `https://api.exchange.coinbase.com/products/${products[market]}/ticker`,
    {
      cache: 'no-store',
      headers: { 'User-Agent': 'TradeRift testnet operator' },
      signal: AbortSignal.timeout(1500),
    },
  );
  if (!response.ok) throw new Error(`${market} ticker HTTP ${response.status}`);
  const quote = await response.json();
  const observedAt = Math.floor(Date.now() / 1000);
  const tradedAt = Math.floor(Date.parse(quote.time) / 1000);
  const value = BigInt(Math.round(Number(quote.price) * 1e8));
  // This is the last-trade price freshly retrieved from Coinbase, not a new
  // trade every second. Quiet markets may legitimately return the same price.
  if (!Number.isFinite(tradedAt) || tradedAt > observedAt + 2 || value <= 0n)
    throw new Error(`${market} invalid ticker`);
  return { value, observedAt };
}
async function tick(market) {
  const id = active.get(market);
  const now = Number((await client.getBlock()).timestamp);
  if (!id) {
    // Two seconds of inclusion allowance; approximately ten seconds remain
    // after the scheduling transaction confirms. Never extend an open round.
    const opensAt = now + 12;
    const receipt = await send('createRound', [
      stringToHex(market, { size: 32 }),
      BigInt(opensAt),
    ]);
    const event = parseEventLogs({
      abi: arenaAbi,
      logs: receipt.logs,
      eventName: 'RoundCreated',
    })[0];
    if (!event) throw new Error('Missing RoundCreated event');
    active.set(market, event.args.roundId);
    console.log(
      `${market} round ${event.args.roundId} scheduled; opens ${opensAt}`,
    );
    return;
  }
  const r = await client.readContract({
    address: arena,
    abi: arenaAbi,
    functionName: 'rounds',
    args: [id],
  });
  const opens = Number(r[1]),
    closes = Number(r[2]);
  if (r[7] || r[4]) {
    active.delete(market);
    return;
  }
  if ((!r[3] && now > opens + 5) || (r[3] && now > closes + 5)) {
    await send('cancelUnpricedRound', [id]);
    active.delete(market);
    console.log(
      `${market} round ${id} cancelled: missing timely mark; full refunds available`,
    );
    return;
  }
  if (now < opens) return;
  if ((!r[3] && now > opens + 2) || (now >= closes && now > closes + 2)) return;
  const mark = await price(market);
  if (!r[3]) {
    if (mark.observedAt < opens || mark.observedAt > opens + 2) return;
    await send('reportOpen', [id, mark.value, BigInt(mark.observedAt)]);
    console.log(`${market} round ${id} opened at ${mark.value}`);
  } else if (now >= closes) {
    if (mark.observedAt < closes || mark.observedAt > closes + 2) return;
    await send('reportClose', [id, mark.value, BigInt(mark.observedAt)]);
    console.log(`${market} round ${id} settled at ${mark.value}`);
    active.delete(market);
  } else if (mark.observedAt < closes)
    await send('reportMark', [id, mark.value, BigInt(mark.observedAt)]);
}

const count = await client.readContract({
  address: arena,
  abi: arenaAbi,
  functionName: 'nextRoundId',
});
for (let id = count > 30n ? count - 30n : 1n; id < count; id++) {
  const r = await client.readContract({
    address: arena,
    abi: arenaAbi,
    functionName: 'rounds',
    args: [id],
  });
  const market = hexToString(r[0], { size: 32 }).replace(/\0/g, '');
  if (market in products && !r[4] && !r[7]) active.set(market, id);
}
console.log(
  `TradeRift operator: ${account.address}; resumed ${active.size} markets`,
);
// Independent market loops share nonce allocation, not quote/receipt waits.
await Promise.all(
  Object.keys(products).map(async (market) => {
    for (;;) {
      if (!(await gasAvailable().catch(() => false))) {
        await sleep(10000);
        continue;
      }
      try {
        await tick(market);
      } catch (error) {
        console.error(`${market}: ${error.message}`);
      }
      await sleep(350);
    }
  }),
);
