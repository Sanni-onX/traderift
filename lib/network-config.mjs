import { isAddress, zeroAddress } from 'viem';
import { monad, monadTestnet } from 'viem/chains';

export const MONAD_USDC = '0x754704Bc059F8C67012fEd69BC8A327a5aafb603';
const TEST_ARENA = '0xfd2839de36d048f7adea65a6a4507b81b4f6a6f5';
const LEGACY_ARENA = '0x324282dd4e739c36d1c4c8440372de0fb7cf71a7';
const TEST_TOKEN = '0x07ac30bd6ab41f91e47f0fbadb63ade4ce7edb6c';

/** @param {{network?: string, arena?: string, token?: string, faucet?: string}} options */
export function resolveNetworkConfig({
  network = 'testnet',
  arena,
  token,
  faucet,
} = {}) {
  if (!['testnet', 'mainnet'].includes(network))
    throw new Error('TradeRift network must be testnet or mainnet.');
  const mainnet = network === 'mainnet';
  const chain = mainnet ? monad : monadTestnet;
  const arenaAddress = arena || (mainnet ? undefined : TEST_ARENA);
  const tokenAddress = token || (mainnet ? MONAD_USDC : TEST_TOKEN);
  if (
    arenaAddress &&
    (!isAddress(arenaAddress) || arenaAddress === zeroAddress)
  )
    throw new Error('Invalid TradeRift arena address.');
  if (!isAddress(tokenAddress) || tokenAddress === zeroAddress)
    throw new Error('Invalid TradeRift token address.');
  if (mainnet && tokenAddress.toLowerCase() !== MONAD_USDC.toLowerCase())
    throw new Error('Mainnet collateral must be Circle native USDC on Monad.');
  if (
    mainnet &&
    [TEST_ARENA, LEGACY_ARENA].some(
      (a) => a.toLowerCase() === arenaAddress?.toLowerCase(),
    )
  )
    throw new Error('A testnet arena cannot be used for mainnet.');
  return {
    chain,
    mainnet,
    arenaAddress,
    tokenAddress,
    configured: Boolean(arenaAddress),
    chainHex: `0x${chain.id.toString(16)}`,
    label: mainnet ? 'MONAD MAINNET' : 'MONAD TESTNET',
    tokenSymbol: mainnet ? 'USDC' : 'tUSD',
    faucetEnabled: !mainnet && faucet !== 'false',
  };
}

export async function assertRpcChain(client, expectedChainId) {
  if ((await client.getChainId()) !== expectedChainId)
    throw new Error(`RPC network mismatch. Expected chain ${expectedChainId}.`);
}
