import {
  createPublicClient,
  http,
  isAddress,
  parseAbi,
  parseUnits,
  zeroAddress,
} from 'viem';
import { monad } from 'viem/chains';
import { MONAD_USDC, assertRpcChain } from './network-config.mjs';

export const MAINNET_UNFUNDED_MESSAGE =
  'Mainnet is not funded yet. USDC bets and deposits are unavailable because there is no funded payout reserve. Please use Testnet or Practice for now.';
const abi = parseAbi([
  'function token() view returns (address)',
  'function entriesPaused() view returns (bool)',
  'function maxStake() view returns (uint128)',
  'function maxReserved() view returns (uint256)',
  'function availableReserve() view returns (uint256)',
]);
const locked = (code, message = MAINNET_UNFUNDED_MESSAGE) => ({
  ready: false,
  code,
  message,
});

/**
 * @param {{enabled?: boolean, arena?: string, rpc?: string, minimumReserve?: string, client?: any, now?: number}} options
 */
export async function readMainnetReadiness({
  enabled = false,
  arena,
  rpc,
  minimumReserve = '0',
  client,
  now = Date.now() / 1000,
} = {}) {
  // Publishing code or funding a wallet never enables real-money play by itself.
  if (enabled !== true) return locked('unfunded');
  if (!arena || !isAddress(arena) || arena.toLowerCase() === zeroAddress)
    return locked(
      'not_configured',
      'Mainnet is not available yet. The USDC arena has not been configured. Please use Testnet or Practice.',
    );
  if (!/^\d+(\.\d{1,6})?$/.test(minimumReserve))
    return locked(
      'invalid_config',
      'Mainnet is unavailable while its funding settings are checked. Please use Testnet or Practice.',
    );
  try {
    client ??= createPublicClient({
      chain: monad,
      transport: http(rpc || monad.rpcUrls.default.http[0], {
        timeout: 5000,
        retryCount: 0,
      }),
    });
    await assertRpcChain(client, monad.id);
    const block = await client.getBlock();
    if (Math.abs(now - Number(block.timestamp)) > 30)
      throw new Error('Stale mainnet RPC.');
    const [token, paused, maxStake, maxReserved, reserve] = await Promise.all(
      [
        'token',
        'entriesPaused',
        'maxStake',
        'maxReserved',
        'availableReserve',
      ].map((functionName) =>
        client.readContract({
          address: arena,
          abi,
          functionName,
          blockNumber: block.number,
        }),
      ),
    );
    if (
      token.toLowerCase() !== MONAD_USDC.toLowerCase() ||
      maxStake <= 0n ||
      maxReserved < (maxStake * 19700n) / 10000n
    )
      throw new Error('Unexpected mainnet arena configuration.');
    const stakeBacking = (maxStake * 9700n) / 10000n;
    const floor = parseUnits(minimumReserve, 6);
    const required = floor > stakeBacking ? floor : stakeBacking;
    if (reserve <= 0n || reserve < required) return locked('unfunded');
    if (paused)
      return locked(
        'paused',
        'Mainnet entries are paused. Please use Testnet or Practice. Existing funds can still be withdrawn.',
      );
    return {
      ready: true,
      code: 'ready',
      message: 'Mainnet is available.',
      reserve: String(reserve),
      requiredReserve: String(required),
    };
  } catch {
    return locked(
      'unavailable',
      'Mainnet funding could not be verified. Bets and deposits remain unavailable. Please use Testnet or Practice.',
    );
  }
}
