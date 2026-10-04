import { readFile } from 'node:fs/promises';
import { createPublicClient, createWalletClient, http, parseUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { monadTestnet } from 'viem/chains';

const key = process.env.DEPLOYER_PRIVATE_KEY;
if (!key) throw new Error('Set DEPLOYER_PRIVATE_KEY. Never commit it.');
const account = privateKeyToAccount(key);
const transport = http(process.env.MONAD_RPC_URL || monadTestnet.rpcUrls.default.http[0]);
const wallet = createWalletClient({ account, chain: monadTestnet, transport });
const publicClient = createPublicClient({ chain: monadTestnet, transport });
const artifact = async (name) => JSON.parse(await readFile(new URL(`../artifacts/contracts/${name}.sol/${name}.json`, import.meta.url), 'utf8'));

async function deploy(name, args = []) {
  const { abi, bytecode } = await artifact(name);
  const hash = await wallet.deployContract({ abi, bytecode, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress || receipt.status !== 'success') throw new Error(`${name} deployment failed: ${hash}`);
  return { address: receipt.contractAddress, abi };
}

const token = await deploy('MockUSD');
const arena = await deploy('TradeRiftArena', [token.address, account.address]);
const reserve = parseUnits('1000', 6);
await publicClient.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: token.address, abi: token.abi, functionName: 'mint', args: [account.address, reserve] }) });
await publicClient.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: token.address, abi: token.abi, functionName: 'transfer', args: [arena.address, reserve] }) });
console.log(JSON.stringify({ chainId: monadTestnet.id, token: token.address, arena: arena.address, reserve: '1000 tUSD', oracle: account.address }, null, 2));
