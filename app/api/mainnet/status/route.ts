import { getMainnetStatus } from '@/lib/mainnet-status';
import { networkConfig } from '@/lib/onchain';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  const status = await getMainnetStatus();
  if (!status.ready) return Response.json(status, { headers });
  if (networkConfig.mainnet)
    return Response.json({ ...status, url: '/' }, { headers });
  try {
    const url = new URL(process.env.TRADERIFT_MAINNET_URL || '');
    if (url.protocol !== 'https:' || url.origin === new URL(request.url).origin)
      throw new Error('Invalid mainnet URL.');
    return Response.json({ ...status, url: url.href }, { headers });
  } catch {
    return Response.json(
      {
        ready: false,
        code: 'deployment_pending',
        message:
          'Mainnet is not available yet. Its live deployment is being prepared. Please use Testnet or Practice.',
      },
      { headers },
    );
  }
}
