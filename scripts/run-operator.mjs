import { readFile } from 'node:fs/promises';
import { createPublicClient, createWalletClient, hexToString, http, stringToHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { monadTestnet } from 'viem/chains';
const arenaAbi = JSON.parse(await readFile(new URL('../artifacts/contracts/TradeRiftArena.sol/TradeRiftArena.json', import.meta.url), 'utf8')).abi;

const key = process.env.ORACLE_PRIVATE_KEY;
const arena = process.env.TRADERIFT_ARENA;
if (!key || !arena) throw new Error('Set ORACLE_PRIVATE_KEY and TRADERIFT_ARENA.');
const account = privateKeyToAccount(key);
const transport = http(process.env.MONAD_RPC_URL || monadTestnet.rpcUrls.default.http[0]);
const wallet = createWalletClient({ account, chain: monadTestnet, transport });
const publicClient = createPublicClient({ chain: monadTestnet, transport });
const products = { BTC: 'BTC-USD', ETH: 'ETH-USD', MON: 'MON-USD' };
const active = new Map();

async function send(functionName, args) {
  const hash = await wallet.writeContract({ address: arena, abi: arenaAbi, functionName, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 10_000 });
  if (receipt.status !== 'success') throw new Error(`${functionName} reverted: ${hash}`);
  return hash;
}

async function price(market) {
  const response = await fetch(`https://api.exchange.coinbase.com/products/${products[market]}/ticker`, { headers: { 'User-Agent': 'TradeRift testnet operator' }, signal: AbortSignal.timeout(2500) });
  if (!response.ok) throw new Error(`${market} ticker HTTP ${response.status}`);
  const quote = await response.json();
  const observedAt = Math.floor(Date.now() / 1000);
  const tradeAt = Math.floor(Date.parse(quote.time) / 1000);
  if (!Number.isFinite(tradeAt) || observedAt - tradeAt > 2 || observedAt < tradeAt) throw new Error(`${market} ticker stale`);
  const value = BigInt(Math.round(Number(quote.price) * 1e8));
  if (value <= 0n) throw new Error(`${market} invalid ticker`);
  return { value, observedAt };
}

async function tick(market) {
  let state = active.get(market);
  const now = Number((await publicClient.getBlock()).timestamp);
  if (!state) {
    const count = await publicClient.readContract({ address: arena, abi: arenaAbi, functionName: 'nextRoundId' });
    // Stagger opening windows so one oracle wallet can post three markets without
    // one slow ticker request consuming another market's two-second mark window.
    const opensAt = now + 20 + Object.keys(products).indexOf(market) * 5;
    await send('createRound', [stringToHex(market, { size: 32 }), BigInt(opensAt)]);
    state = { id: count, opensAt, closesAt: opensAt + 30, opened: false, closed: false };
    active.set(market, state);
    console.log(`${market} round ${count} lobby until ${opensAt}`);
    return;
  }
  if (now < state.opensAt) return;
  if (!state.opened) {
    if (now > state.opensAt + 5) {
      await send('cancelUnpricedRound', [state.id]);
      active.delete(market);
      return;
    }
    if (now > state.opensAt + 2) return;
    const mark = await price(market);
    if (mark.observedAt < state.opensAt) return;
    await send('reportOpen', [state.id, mark.value, BigInt(mark.observedAt)]);
    state.opened = true;
    return;
  }
  if (now >= state.closesAt) {
    if (now > state.closesAt + 5) {
      await send('cancelUnpricedRound', [state.id]);
      active.delete(market);
      return;
    }
    const mark = await price(market);
    if (mark.observedAt < state.closesAt) return;
    await send('reportClose', [state.id, mark.value, BigInt(mark.observedAt)]);
    console.log(`${market} round ${state.id} settled at ${mark.value}`);
    active.delete(market);
    return;
  }
  const mark = await price(market);
  await send('reportMark', [state.id, mark.value, BigInt(mark.observedAt)]);
}

const count = await publicClient.readContract({ address: arena, abi: arenaAbi, functionName: 'nextRoundId' });
for (let id = count > 20n ? count - 20n : 1n; id < count; id++) {
  const round = await publicClient.readContract({ address: arena, abi: arenaAbi, functionName: 'rounds', args: [id] });
  const market = hexToString(round[0], { size: 32 }).replace(/\0/g, '');
  if (market in products && !round[4] && !round[7]) {
    active.set(market, { id, opensAt: Number(round[1]), closesAt: Number(round[2]), opened: !!round[3], closed: false });
  }
}
console.log(`TradeRift operator on Monad testnet: ${account.address}; resumed ${active.size} rounds`);
for (;;) {
  for (const market of Object.keys(products)) {
    try { await tick(market); } catch (error) { console.error(`${market}: ${error.message}`); }
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
