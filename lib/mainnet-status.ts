import { arenaAddress, networkConfig } from './onchain';
import { readMainnetReadiness } from './mainnet-readiness.mjs';

// Server-only inputs: the browser cannot enable mainnet with a public flag.
export async function getMainnetStatus() {
  if (
    networkConfig.mainnet &&
    process.env.TRADERIFT_MAINNET_ARENA &&
    process.env.TRADERIFT_MAINNET_ARENA.toLowerCase() !==
      arenaAddress.toLowerCase()
  )
    return {
      ready: false,
      code: 'invalid_config',
      message:
        'Mainnet is unavailable while its arena settings are checked. Please use Testnet or Practice.',
    };
  return readMainnetReadiness({
    enabled: process.env.TRADERIFT_MAINNET_ENABLED === 'true',
    arena:
      process.env.TRADERIFT_MAINNET_ARENA ||
      (networkConfig.mainnet ? arenaAddress : undefined),
    rpc: process.env.TRADERIFT_MAINNET_RPC_URL,
    minimumReserve: process.env.TRADERIFT_MAINNET_MIN_RESERVE_USDC || '0',
  });
}
