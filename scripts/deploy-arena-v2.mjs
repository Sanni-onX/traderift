import { readFile } from 'node:fs/promises';
import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  parseUnits,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { monadTestnet } from 'viem/chains';

const oracleKey = process.env.ORACLE_PRIVATE_KEY;
const deployerKey =
  process.env.DEPLOYER_PRIVATE_KEY ||
  (process.env.TRADERIFT_ALLOW_ORACLE_DEPLOY === 'true'
    ? oracleKey
    : undefined);
const token = process.env.NEXT_PUBLIC_TRADERIFT_TOKEN;
if (!deployerKey || !oracleKey || !isAddress(token || ''))
  throw new Error(
    'Set DEPLOYER_PRIVATE_KEY, ORACLE_PRIVATE_KEY, and NEXT_PUBLIC_TRADERIFT_TOKEN.',
  );

const deployer = privateKeyToAccount(deployerKey);
const oracle = privateKeyToAccount(oracleKey).address;
const transport = http(
  process.env.MONAD_RPC_URL || monadTestnet.rpcUrls.default.http[0],
);
const client = createPublicClient({ chain: monadTestnet, transport });
const wallet = createWalletClient({
  account: deployer,
  chain: monadTestnet,
  transport,
});
const arenaArtifact = JSON.parse(
  await readFile(
    new URL(
      '../artifacts/contracts/TradeRiftArena.sol/TradeRiftArena.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
const tokenArtifact = JSON.parse(
  await readFile(
    new URL('../artifacts/contracts/MockUSD.sol/MockUSD.json', import.meta.url),
    'utf8',
  ),
);
const hash = await wallet.deployContract({
  abi: arenaArtifact.abi,
  bytecode: arenaArtifact.bytecode,
  args: [token, oracle],
});
const receipt = await client.waitForTransactionReceipt({
  hash,
  timeout: 120_000,
});
if (receipt.status !== 'success' || !receipt.contractAddress)
  throw new Error(`Arena deployment failed: ${hash}`);

const reserve = parseUnits('1000', 6);
for (const [functionName, args] of [
  ['mint', [deployer.address, reserve]],
  ['transfer', [receipt.contractAddress, reserve]],
]) {
  const tx = await wallet.writeContract({
    address: token,
    abi: tokenArtifact.abi,
    functionName,
    args,
  });
  const result = await client.waitForTransactionReceipt({
    hash: tx,
    timeout: 120_000,
  });
  if (result.status !== 'success')
    throw new Error(`${functionName} failed: ${tx}`);
}
console.log(
  JSON.stringify({
    arena: receipt.contractAddress,
    token,
    oracle,
    reserve: '1000 tUSD',
    deploymentHash: hash,
  }),
);
