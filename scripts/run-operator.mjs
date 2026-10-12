import { readFile } from 'node:fs/promises';
import {
  createPublicClient,
  createWalletClient,
  hexToString,
  http,
  isAddress,
  parseEther,
  parseEventLogs,
  stringToHex,
} from 'viem';
import { nonceManager, privateKeyToAccount } from 'viem/accounts';
import { monadTestnet } from 'viem/chains';
import {
  captureBoundaries,
  nextFundedOpen,
  operatorAction,
  OPERATOR_GAS,
  ROUND_GAS_BUDGET,
} from '../lib/operator-timing.mjs';
import { operatorMessage } from '../lib/round-request.mjs';
import { connectTicker } from '../lib/ticker-connection.mjs';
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
const quotes = new Map();
const requestUrl = new URL(
  '/api/arena/request',
  process.env.TRADERIFT_OPERATOR_SITE_URL ||
    'https://traderift-battleground.sanni-onx.chatgpt.site',
);
const maxSpend = parseEther(
  process.env.TRADERIFT_OPERATOR_MAX_SPEND_MON || '2',
);
if (maxSpend <= 0n) throw new Error('Set a positive operator spending cap.');
let spent = 0n,
  demands = [];
const handled = new Map(),
  acknowledgements = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let gasAllowed = false,
  gasPrice = 0n,
  gasBalance = 0n,
  inFlightFees = 0n,
  checkedGasAt = 0,
  checkingGas;
async function gasAvailable() {
  if (Date.now() - checkedGasAt < 10000) return gasAllowed;
  checkingGas ??= (async () => {
    const balance = await client.getBalance({ address: account.address });
    const price = await client.getGasPrice();
    gasPrice = price;
    gasBalance = balance > inFlightFees ? balance - inFlightFees : 0n;
    const allowed = gasBalance >= price * ROUND_GAS_BUDGET;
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
  const gas = OPERATOR_GAS[functionName];
  const fee = gas * gasPrice;
  if (gasBalance < fee)
    throw new Error('Oracle gas insufficient; waiting for funding.');
  gasBalance -= fee;
  if (spent + fee > maxSpend) throw new Error('Operator spending cap reached.');
  spent += fee;
  inFlightFees += fee;
  try {
    const hash = await wallet.writeContract({
      address: arena,
      abi: arenaAbi,
      functionName,
      args,
      gas,
      gasPrice,
    });
    const receipt = await client.waitForTransactionReceipt({
      hash,
      timeout: 30000,
    });
    if (receipt.status !== 'success')
      throw new Error(`${functionName} reverted: ${hash}`);
    return receipt;
  } finally {
    inFlightFees -= fee;
  }
}
function observe(market, value, observedAt, sampledAt = observedAt) {
  const quote = { value, observedAt, sampledAt };
  quotes.set(market, quote);
  const round = active.get(market);
  if (round) captureBoundaries(round, quote);
}
async function price(market) {
  const sampledAt = Math.floor(Date.now() / 1000);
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
  observe(market, value, observedAt, sampledAt);
}
// Quote collection must continue while a nonce or receipt request is waiting.
for (const market of Object.keys(products)) {
  void (async () => {
    for (;;) {
      try {
        await price(market);
      } catch {
        /* A missing fresh quote never becomes a fabricated mark. */
      }
      await sleep(300);
    }
  })();
}
connectTicker({
  createSocket: () => new WebSocket('wss://ws-feed.exchange.coinbase.com'),
  onOpen: (ws) =>
    ws.send(
      JSON.stringify({
        type: 'subscribe',
        product_ids: Object.values(products),
        channels: ['ticker'],
      }),
    ),
  onMessage: (event) => {
    try {
      const message = JSON.parse(event.data);
      const market = Object.keys(products).find(
        (m) => products[m] === message.product_id,
      );
      const value = Number(message.price);
      const age = Date.now() - Date.parse(message.time);
      if (
        market &&
        message.type === 'ticker' &&
        Number.isFinite(value) &&
        value > 0 &&
        age >= -2000 &&
        age <= 2000
      )
        observe(
          market,
          BigInt(Math.round(value * 1e8)),
          Math.floor(Date.now() / 1000),
        );
    } catch {
      /* Ignore malformed feed messages. REST remains independent. */
    }
  },
});

async function requestApi(method, data) {
  const at = Math.floor(Date.now() / 1000);
  const body = JSON.stringify(data);
  const signature = await account.signMessage({
    message: operatorMessage(arena, method, at, body),
  });
  const response = await fetch(requestUrl, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-operator-time': String(at),
      'x-operator-signature': signature,
      ...(method === 'GET' ? { 'x-operator-state': body } : {}),
    },
    ...(method === 'POST' ? { body } : {}),
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || `Request queue HTTP ${response.status}`);
  return result;
}
function readyState() {
  if (spent + gasPrice * ROUND_GAS_BUDGET > maxSpend)
    return {
      ready: false,
      reason: 'Operator spending cap reached. Vault funds are unchanged.',
    };
  if (!gasAllowed)
    return {
      ready: false,
      reason: 'Operator needs gas. Vault funds are unchanged.',
    };
  return { ready: true, reason: 'Ready for player-triggered rounds.' };
}
function acknowledge(round, requests, market) {
  if (!requests.length) return;
  for (const r of requests) handled.set(r.id, r.expires_at);
  acknowledgements.push({
    action: 'scheduled',
    roundId: String(round.id),
    market,
    ids: requests.map((r) => r.id),
  });
}
async function tick(market) {
  const round = active.get(market);
  const now = Math.floor(Date.now() / 1000);
  if (!round) {
    const requests = demands.filter(
      (r) =>
        r.market === market && !handled.has(r.id) && r.expires_at > now + 15,
    );
    if (
      !requests.length ||
      !readyState().ready ||
      gasBalance < gasPrice * ROUND_GAS_BUDGET * BigInt(active.size + 1)
    )
      return;
    const funded = [];
    for (const r of requests) {
      const credit = await client.readContract({
        address: arena,
        abi: arenaAbi,
        functionName: 'credits',
        args: [r.player],
      });
      if (credit >= BigInt(r.amount)) funded.push(r);
    }
    if (!funded.length) return;
    const claim = await requestApi('POST', {
      action: 'claim',
      market,
      ids: funded.map((r) => r.id),
    });
    const reserved = funded.filter((r) => claim.ids.includes(r.id));
    if (!reserved.length) return;
    // Durable claims prevent a crash from spending again on the same request.
    for (const r of reserved) handled.set(r.id, r.expires_at);
    // Paid rounds share the same public 10/30 battlefield clock. Entry can
    // confirm ahead of the visible lobby without restarting the current fight.
    const opensAt = nextFundedOpen(Math.floor(Date.now() / 1000));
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
    active.set(market, {
      id: event.args.roundId,
      opensAt,
      closesAt: opensAt + 30,
      openPrice: 0n,
      closePrice: 0n,
    });
    acknowledge(active.get(market), reserved, market);
    console.log(
      `${market} round ${event.args.roundId} scheduled; opens ${opensAt}`,
    );
    return;
  }
  const id = round.id;
  const waiting = demands.filter(
    (r) => r.market === market && !handled.has(r.id) && r.expires_at > now,
  );
  if (now < round.opensAt) acknowledge(round, waiting, market);
  if (
    round.refresh ||
    (now >= round.opensAt &&
      (!round.participantsKnown || now - (round.readAt ?? 0) >= 2))
  ) {
    const r = await client.readContract({
      address: arena,
      abi: arenaAbi,
      functionName: 'rounds',
      args: [id],
    });
    round.openPrice = r[3];
    round.closePrice = r[4];
    round.markAt = Number(r[6]);
    round.cancelled = r[7];
    round.hasParticipants = r[8] + r[9] > 0n;
    round.participantsKnown = true;
    round.readAt = Math.floor(Date.now() / 1000);
    round.refresh = false;
  }
  const action = operatorAction(round, Math.floor(Date.now() / 1000));
  if (
    round.participantsKnown &&
    !round.hasParticipants &&
    !round.openPrice &&
    now >= round.opensAt
  ) {
    if (now > round.opensAt + 5) {
      active.delete(market);
      console.log(
        `${market} round ${id} had no entries; no price transactions sent.`,
      );
    }
    return;
  }
  const required =
    // Empty rounds never receive paid intermediate updates.
    action === 'open'
      ? OPERATOR_GAS.reportOpen
      : action === 'mark'
        ? OPERATOR_GAS.reportMark +
          BigInt(active.size) * OPERATOR_GAS.reportClose
        : action === 'close'
          ? OPERATOR_GAS.reportClose
          : OPERATOR_GAS.cancelUnpricedRound;
  if (action === 'mark' && !round.hasParticipants) return;
  if (action !== 'done' && gasBalance < required * gasPrice) return;
  if (action === 'mark' && spent + required * gasPrice > maxSpend) return;
  if (action === 'done') {
    active.delete(market);
    return;
  }
  if (action === 'cancel') {
    await send('cancelUnpricedRound', [id]);
    active.delete(market);
    console.log(
      `${market} round ${id} cancelled: missing timely mark; full refunds available`,
    );
    return;
  }
  if (action === 'wait') return;
  const mark =
    action === 'open'
      ? round.opening
      : action === 'close'
        ? round.closing
        : quotes.get(market);
  if (
    !mark ||
    (action === 'mark' &&
      (now - mark.observedAt > 1 || mark.observedAt <= (round.markAt ?? 0)))
  )
    return;
  if (action === 'open') {
    await send('reportOpen', [id, mark.value, BigInt(mark.observedAt)]);
    round.openPrice = mark.value;
    round.markAt = mark.observedAt;
    console.log(`${market} round ${id} opened at ${mark.value}`);
  } else if (action === 'close') {
    await send('reportClose', [id, mark.value, BigInt(mark.observedAt)]);
    console.log(`${market} round ${id} settled at ${mark.value}`);
    active.delete(market);
  } else {
    await send('reportMark', [id, mark.value, BigInt(mark.observedAt)]);
    round.markAt = mark.observedAt;
  }
}

const count = await client.readContract({
  address: arena,
  abi: arenaAbi,
  functionName: 'nextRoundId',
});
const first = count > 30n ? count - 30n : 1n;
const ids = Array.from(
  { length: Number(count - first) },
  (_, i) => first + BigInt(i),
);
const recent = ids.length
  ? await client.multicall({
      contracts: ids.map((id) => ({
        address: arena,
        abi: arenaAbi,
        functionName: 'rounds',
        args: [id],
      })),
      allowFailure: false,
    })
  : [];
for (let i = 0; i < ids.length; i++) {
  const id = ids[i],
    r = recent[i];
  const market = hexToString(r[0], { size: 32 }).replace(/\0/g, '');
  if (market in products && !r[4] && !r[7])
    active.set(market, {
      id,
      opensAt: Number(r[1]),
      closesAt: Number(r[2]),
      openPrice: r[3],
      closePrice: r[4],
      markAt: Number(r[6]),
      hasParticipants: r[8] + r[9] > 0n,
      participantsKnown: true,
    });
}
console.log(
  `TradeRift operator: ${account.address}; resumed ${active.size} markets`,
);
// Independent market loops share nonce allocation, not quote/receipt waits.
await gasAvailable();
const block = await client.getBlock();
if (Math.abs(Math.floor(Date.now() / 1000) - Number(block.timestamp)) > 2)
  throw new Error(
    'Operator clock differs from Monad by more than two seconds. Synchronize the system clock.',
  );
console.log(
  `Player-triggered scheduler; process gas cap ${process.env.TRADERIFT_OPERATOR_MAX_SPEND_MON || '2'} MON; queue ${requestUrl.origin}.`,
);
void (async () => {
  for (;;) {
    try {
      const result = await requestApi('GET', readyState());
      demands = (result.requests || []).filter(
        (r) =>
          ['BTC', 'ETH', 'MON'].includes(r.market) &&
          isAddress(r.player || '') &&
          /^0x[0-9a-fA-F]{64}$/.test(r.id || '') &&
          /^\d{1,18}$/.test(r.amount || '') &&
          Number.isSafeInteger(r.expires_at) &&
          r.expires_at > Date.now() / 1000,
      );
      while (acknowledgements.length) {
        await requestApi('POST', acknowledgements[0]);
        acknowledgements.shift();
      }
      for (const [id, expires] of handled)
        if (expires < Date.now() / 1000) handled.delete(id);
    } catch (error) {
      demands = [];
      console.error(`Request queue: ${error.message}`);
    }
    await sleep(2000);
  }
})();
void (async () => {
  for (;;) {
    await sleep(5000);
    await gasAvailable().catch((error) =>
      console.error(`Gas check: ${error.message}`),
    );
  }
})();
await Promise.all(
  Object.keys(products).map(async (market) => {
    for (;;) {
      try {
        await tick(market);
      } catch (error) {
        const round = active.get(market);
        if (round) round.refresh = true;
        console.error(`${market}: ${error.message}`);
      }
      await sleep(350);
    }
  }),
);
