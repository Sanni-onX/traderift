import { createServer } from 'node:http';
import { decodeFunctionData, encodeFunctionResult, stringToHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { arenaAbi } from '../lib/onchain.ts';
const oracle = privateKeyToAccount(`0x${'11'.repeat(32)}`).address;
let fixtures = {};
let stats = { writes: 0, polls: 0 };
const zero = '0x0000000000000000000000000000000000000000';
createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/fixtures') {
    fixtures = JSON.parse(body);
    stats = { writes: 0, polls: 0 };
    response.end('{"ok":true}');
    return;
  }
  if (request.url === '/stats') {
    response.end(JSON.stringify(stats));
    return;
  }
  if (request.url === '/api/arena/request') {
    stats.polls++;
    response.end('{"requests":[]}');
    return;
  }
  try {
    const rpc = JSON.parse(body);
    let result;
    if (rpc.method === 'eth_getBalance') result = '0x4563918244f40000';
    else if (rpc.method === 'eth_gasPrice') result = '0x17bfac7c00';
    else if (rpc.method === 'eth_getBlockByNumber')
      result = {
        number: '0x100000',
        timestamp: `0x${Math.floor(Date.now() / 1000).toString(16)}`,
        hash: `0x${'ab'.repeat(32)}`,
        parentHash: `0x${'ac'.repeat(32)}`,
        transactions: [],
        gasLimit: '0x8f0d180',
        gasUsed: '0x0',
        baseFeePerGas: '0x174876e800',
      };
    else if (rpc.method === 'eth_sendRawTransaction') {
      stats.writes++;
      throw new Error('Broadcast is forbidden in the mock RPC');
    }
    if (result !== undefined) {
      response.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result }));
      return;
    }
    if (rpc.method !== 'eth_call')
      throw new Error(`Unexpected mock method ${rpc.method}`);
    const call = decodeFunctionData({
      abi: arenaAbi,
      data: rpc.params[0].data,
    });
    console.log(`Mock read: ${call.functionName}`);
    const fixture = fixtures[String(call.args?.[0]).toLowerCase()] || {};
    const now = BigInt(Math.floor(Date.now() / 1000));
    const value = {
      oracle,
      nextRoundId: 1n,
      credits: BigInt(fixture.credits ?? '100000000'),
      sessions: [fixture.session || zero, 25000000n, 250000000n, now + 600n],
      rounds: [
        stringToHex('BTC', { size: 32 }),
        now + 12n,
        now + 42n,
        0n,
        0n,
        0n,
        0n,
        false,
        0n,
        0n,
      ],
    }[call.functionName];
    if (value === undefined)
      throw new Error(`Unexpected mock read ${call.functionName}`);
    response.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: rpc.id,
        result: encodeFunctionResult({
          abi: arenaAbi,
          functionName: call.functionName,
          result: value,
        }),
      }),
    );
  } catch (error) {
    response.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        error: { code: -32000, message: error.message },
      }),
    );
  }
}).listen(18545, '127.0.0.1', () =>
  console.log('Read-only request API fixture RPC: http://127.0.0.1:18545'),
);
