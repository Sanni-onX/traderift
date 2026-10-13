import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  createPublicClient,
  encodeDeployData,
  formatEther,
  http,
  isAddress,
  parseAbi,
  parseUnits,
  zeroAddress,
} from 'viem';
import { monad } from 'viem/chains';
import { MONAD_USDC, assertRpcChain } from '../lib/network-config.mjs';

const { values } = parseArgs({
  options: {
    rpc: { type: 'string', default: monad.rpcUrls.default.http[0] },
    owner: { type: 'string' },
    oracle: { type: 'string' },
    deployer: { type: 'string' },
    'max-stake': { type: 'string' },
    'max-reserved': { type: 'string' },
  },
});
for (const name of ['owner', 'oracle', 'deployer'])
  if (
    values[name] &&
    (!isAddress(values[name]) || values[name].toLowerCase() === zeroAddress)
  )
    throw new Error(`Invalid ${name} public address.`);
const supplied = ['owner', 'oracle', 'deployer']
  .map((k) => values[k]?.toLowerCase())
  .filter(Boolean);
if (new Set(supplied).size !== supplied.length)
  throw new Error('Owner, oracle and deployer must be separate wallets.');
const client = createPublicClient({
  chain: monad,
  transport: http(values.rpc, { timeout: 15000, retryCount: 1 }),
});
await assertRpcChain(client, monad.id);
const abi = parseAbi([
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
]);
if (!(await client.getCode({ address: MONAD_USDC })))
  throw new Error('Native USDC code is missing.');
const [decimals, symbol, block, gasPrice] = await Promise.all([
  client.readContract({ address: MONAD_USDC, abi, functionName: 'decimals' }),
  client.readContract({ address: MONAD_USDC, abi, functionName: 'symbol' }),
  client.getBlock(),
  client.getGasPrice(),
]);
if (decimals !== 6 || symbol !== 'USDC')
  throw new Error('Unexpected USDC metadata.');
if (Math.abs(Date.now() / 1000 - Number(block.timestamp)) > 30)
  throw new Error('RPC block is stale or the system clock is wrong.');
const missing = [
  'owner',
  'oracle',
  'deployer',
  'max-stake',
  'max-reserved',
].filter((k) => !values[k]);
const plan = {
  mode: 'read-only preparation: no signing, no broadcasting, no token transfers',
  chainId: monad.id,
  rpc: values.rpc,
  collateral: MONAD_USDC,
  symbol,
  decimals,
  checkedBlock: String(block.number),
  checkedAt: new Date().toISOString(),
  mainnetArena: null,
  startsPaused: true,
  missing,
  releaseReviewRequired: [
    'Independent contract review',
    'Price oracle and retreat timing review',
    'Reserve funding and loss limits',
    'Relayer gas controls and persistent operator spending limits',
  ],
};
if (!missing.length) {
  const maxStake = parseUnits(values['max-stake'], 6);
  const maxReserved = parseUnits(values['max-reserved'], 6);
  if (
    maxStake <= 0n ||
    maxStake > 2n ** 128n - 1n ||
    maxReserved < (maxStake * 19700n) / 10000n ||
    maxReserved > 2n ** 256n - 1n
  )
    throw new Error('Invalid stake or reserved-payout limits.');
  const artifact = JSON.parse(
    await readFile(
      new URL(
        '../artifacts/contracts/TradeRiftMainnetArena.sol/TradeRiftMainnetArena.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  const args = [MONAD_USDC, values.oracle, values.owner, maxStake, maxReserved];
  const data = encodeDeployData({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args,
  });
  const gas = await client.estimateGas({ account: values.deployer, data });
  Object.assign(plan, {
    owner: values.owner,
    oracle: values.oracle,
    deployer: values.deployer,
    maxStakeUSDC: values['max-stake'],
    maxReservedUSDC: values['max-reserved'],
    estimatedGas: String(gas),
    estimatedFeeMON: formatEther(gas * gasPrice),
    unsignedDeployment: {
      chainId: monad.id,
      from: values.deployer,
      data,
      value: '0x0',
    },
    constructorArguments: args.map((v) =>
      typeof v === 'bigint' ? String(v) : v,
    ),
  });
}
console.log(JSON.stringify(plan, null, 2));
