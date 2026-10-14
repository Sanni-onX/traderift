import { env } from 'cloudflare:workers';
import {
  createPublicClient,
  hashTypedData,
  hexToString,
  http,
  recoverTypedDataAddress,
  verifyMessage,
  type Address,
  type Hex,
} from 'viem';
import {
  arenaAbi,
  arenaAddress,
  arenaChain,
  networkConfig,
  onchainConfigured,
} from '@/lib/onchain';
import { assertRpcChain } from '@/lib/network-config.mjs';
import { getMainnetStatus } from '@/lib/mainnet-status';
import { isMarket } from '@/lib/markets';
import {
  operatorMessage,
  parseRoundRequest,
  requestDomain,
  requestTypes,
} from '@/lib/round-request.mjs';

const client = createPublicClient({
  chain: arenaChain,
  transport: http(
    process.env.MONAD_RPC_URL || arenaChain.rpcUrls.default.http[0],
    { timeout: 5000, retryCount: 0 },
  ),
});
const headers = { 'Cache-Control': 'no-store' };
type Demand = {
  id: string;
  player: string;
  market: string;
  amount: string;
  expires_at: number;
  created_at: number;
};
async function database() {
  if (!env.DB) throw new Error('Round request storage is unavailable.');
  return env.DB;
}
async function operatorAuth(request: Request, body = '') {
  if (!onchainConfigured) throw new Error('Arena not configured.');
  await assertRpcChain(client, arenaChain.id);
  const at = Number(request.headers.get('x-operator-time'));
  const signature = request.headers.get('x-operator-signature');
  if (
    !Number.isSafeInteger(at) ||
    Math.abs(Date.now() / 1000 - at) > 20 ||
    !signature ||
    !/^0x[0-9a-fA-F]{130}$/.test(signature)
  )
    throw new Error('Operator authentication required.');
  const oracle = await client.readContract({
    address: arenaAddress,
    abi: arenaAbi,
    functionName: 'oracle',
  });
  if (
    !(await verifyMessage({
      address: oracle,
      message: operatorMessage(
        arenaAddress,
        request.method,
        at,
        body,
        arenaChain.id,
      ),
      signature: signature as Hex,
    }))
  )
    throw new Error('Invalid operator signature.');
}
export async function GET(request: Request) {
  try {
    if (
      networkConfig.mainnet &&
      new URL(request.url).searchParams.has('status')
    ) {
      const status = await getMainnetStatus();
      if (!status.ready)
        return Response.json(
          { online: false, ready: false, reason: status.message },
          { headers },
        );
    }
    const db = await database();
    const now = Math.floor(Date.now() / 1000);
    if (new URL(request.url).searchParams.has('status')) {
      if (!onchainConfigured) throw new Error('Arena not configured.');
      await assertRpcChain(client, arenaChain.id);
      const paused = networkConfig.mainnet
        ? await client.readContract({
            address: arenaAddress,
            abi: arenaAbi,
            functionName: 'entriesPaused',
          })
        : false;
      const health = await db
        .prepare(
          'SELECT last_seen,ready,reason FROM arena_operator_health WHERE id = 1',
        )
        .first<{ last_seen: number; ready: number; reason: string }>();
      return Response.json(
        {
          online: !!health && now - health.last_seen < 15,
          ready: health?.ready === 1 && !paused,
          reason: paused
            ? 'New entries are paused. Existing positions can settle and withdraw.'
            : health?.reason || 'Operator offline.',
        },
        { headers },
      );
    }
    const state = request.headers.get('x-operator-state') || '';
    await operatorAuth(request, state);
    const health = JSON.parse(state);
    if (
      typeof health.ready !== 'boolean' ||
      typeof health.reason !== 'string' ||
      health.reason.length > 160
    )
      throw new Error('Invalid operator state.');
    await db
      .prepare(
        'INSERT INTO arena_operator_health (id,last_seen,ready,reason) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,ready=excluded.ready,reason=excluded.reason',
      )
      .bind(now, health.ready ? 1 : 0, health.reason)
      .run();
    const result = await db
      .prepare(
        "SELECT id,player,market,amount,expires_at,created_at FROM arena_requests WHERE status='waiting' AND expires_at>? ORDER BY created_at LIMIT 50",
      )
      .bind(now)
      .all<Demand>();
    return Response.json({ requests: result.results }, { headers });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : 'Operator unavailable.',
      },
      { status: 503, headers },
    );
  }
}
export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (raw.length > 4096) throw new Error('Request too large.');
    const data = JSON.parse(raw);
    if (
      networkConfig.mainnet &&
      data.action !== 'scheduled' &&
      data.action !== 'claim'
    ) {
      const status = await getMainnetStatus();
      if (!status.ready)
        return Response.json(
          { error: status.message, code: status.code },
          { status: 503, headers },
        );
    }
    const db = await database();
    if (data.action === 'scheduled' || data.action === 'claim') {
      await operatorAuth(request, raw);
      if (
        !isMarket(data.market) ||
        !Array.isArray(data.ids) ||
        data.ids.length > 50 ||
        data.ids.some(
          (id: unknown) =>
            typeof id !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(id),
        )
      )
        throw new Error('Invalid scheduling acknowledgement.');
      if (data.action === 'claim') {
        const now = Math.floor(Date.now() / 1000);
        const results = data.ids.length
          ? await db.batch(
              data.ids.map((id: string) =>
                db
                  .prepare(
                    "UPDATE arena_requests SET status='claimed' WHERE id=? AND market=? AND status='waiting' AND expires_at>?",
                  )
                  .bind(id, data.market, now),
              ),
            )
          : [];
        return Response.json(
          {
            ids: data.ids.filter(
              (_: string, i: number) => results[i].meta.changes === 1,
            ),
          },
          { headers },
        );
      }
      if (!/^\d{1,20}$/.test(data.roundId))
        throw new Error('Invalid round id.');
      const r = await client.readContract({
        address: arenaAddress,
        abi: arenaAbi,
        functionName: 'rounds',
        args: [BigInt(data.roundId)],
      });
      const expected = hexToString(r[0], { size: 32 }).replace(/\0/g, '');
      if (expected !== data.market || !r[1] || r[7])
        throw new Error('Round not confirmed.');
      if (data.ids.length)
        await db.batch(
          data.ids.map((id: string) =>
            db
              .prepare(
                "UPDATE arena_requests SET status='scheduled',round_id=? WHERE id=? AND market=? AND status IN ('waiting','claimed') AND created_at<=? AND expires_at>=?",
              )
              .bind(data.roundId, id, data.market, Number(r[1]), Number(r[1])),
          ),
        );
      return Response.json({ ok: true }, { headers });
    }
    const now = Math.floor(Date.now() / 1000);
    const message = parseRoundRequest(data, now);
    const signer = await recoverTypedDataAddress({
      domain: requestDomain(arenaAddress, arenaChain.id),
      types: requestTypes,
      primaryType: 'RoundRequest',
      message,
      signature: data.signature as Hex,
    });
    const [credits, session] = await Promise.all([
      client.readContract({
        address: arenaAddress,
        abi: arenaAbi,
        functionName: 'credits',
        args: [message.player as Address],
      }),
      client.readContract({
        address: arenaAddress,
        abi: arenaAbi,
        functionName: 'sessions',
        args: [message.player as Address],
      }),
    ]);
    if (credits < message.amount)
      throw new Error(
        `Deposit enough ${networkConfig.tokenSymbol} into your vault first.`,
      );
    if (
      signer.toLowerCase() !== message.player.toLowerCase() &&
      !(
        signer.toLowerCase() === session[0].toLowerCase() &&
        session[3] > message.expiresAt &&
        session[1] >= message.amount &&
        session[2] >= message.amount
      )
    )
      throw new Error('Invalid wallet or session signature.');
    const health = await db
      .prepare(
        'SELECT last_seen,ready,reason FROM arena_operator_health WHERE id=1',
      )
      .first<{ last_seen: number; ready: number; reason: string }>();
    if (!health || now - health.last_seen >= 15 || !health.ready)
      return Response.json(
        {
          error:
            health && now - health.last_seen < 15
              ? health.reason
              : 'Round operator is offline. Your vault funds have not moved.',
        },
        { status: 503, headers },
      );
    const id = hashTypedData({
      domain: requestDomain(arenaAddress, arenaChain.id),
      types: requestTypes,
      primaryType: 'RoundRequest',
      message,
    });
    const owner = `${message.player.toLowerCase()}:${message.market}`;
    const result = await db
      .prepare(`INSERT INTO arena_requests(owner_market,id,player,market,amount,expires_at,created_at,status)
      VALUES(?,?,?,?,?,?,?,'waiting') ON CONFLICT(owner_market) DO UPDATE SET
      id=excluded.id,amount=excluded.amount,expires_at=excluded.expires_at,created_at=excluded.created_at,status='waiting',round_id=NULL
      WHERE (arena_requests.status='scheduled' OR arena_requests.expires_at<?) AND arena_requests.created_at<=?`)
      .bind(
        owner,
        id,
        message.player,
        message.market,
        String(message.amount),
        Number(message.expiresAt),
        now,
        now,
        now - 40,
      )
      .run();
    if (!result.meta.changes)
      return Response.json(
        {
          error:
            'A recent round request already exists. Wait for it to finish or expire.',
        },
        { status: 409, headers },
      );
    return Response.json(
      { id, expiresAt: Number(message.expiresAt) },
      { status: 201, headers },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'Invalid request.' },
      { status: 400, headers },
    );
  }
}
