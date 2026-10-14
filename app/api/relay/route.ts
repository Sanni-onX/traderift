import { NextRequest, NextResponse } from 'next/server';
import {
  createWalletClient,
  http,
  isAddress,
  stringToHex,
  type Address,
  type Hex,
} from 'viem';
import { nonceManager, privateKeyToAccount } from 'viem/accounts';
import {
  arenaAbi,
  arenaAddress,
  publicClient,
  arenaChain,
  onchainConfigured,
  networkConfig,
} from '@/lib/onchain';
import { getMainnetStatus } from '@/lib/mainnet-status';
import { assertRpcChain } from '@/lib/network-config.mjs';
import { isMarket } from '@/lib/markets';

export async function GET() {
  if (networkConfig.mainnet) {
    const status = await getMainnetStatus();
    if (!status.ready)
      return NextResponse.json(
        {
          ready: Boolean(
            process.env.TRADERIFT_RELAYER_KEY && onchainConfigured,
          ),
          entriesReady: false,
          reason: status.message,
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
  }
  return NextResponse.json(
    { ready: Boolean(process.env.TRADERIFT_RELAYER_KEY && onchainConfigured) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: NextRequest) {
  const data = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  if (
    networkConfig.mainnet &&
    (data.action === 'enter' || data.action === 'enterMarket')
  ) {
    const status = await getMainnetStatus();
    if (!status.ready)
      return NextResponse.json(
        { error: status.message, code: status.code },
        { status: 503 },
      );
  }
  const key = process.env.TRADERIFT_RELAYER_KEY as Hex | undefined;
  if (!key || !onchainConfigured)
    return NextResponse.json(
      { error: 'Relayer is not configured.' },
      { status: 503 },
    );
  try {
    if (
      !isAddress(data.player as string) ||
      typeof data.signature !== 'string' ||
      !/^0x[\da-fA-F]{130}$/.test(data.signature)
    ) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }
    const player = data.player as Address;
    const signature = data.signature as Hex;
    const nonce = BigInt(data.nonce as string);
    const account = privateKeyToAccount(key, { nonceManager });
    const wallet = createWalletClient({
      account,
      chain: arenaChain,
      transport: http(
        process.env.MONAD_RPC_URL || arenaChain.rpcUrls.default.http[0],
      ),
    });
    await assertRpcChain(wallet, arenaChain.id);
    await assertRpcChain(publicClient, arenaChain.id);
    let hash: Hex;
    if (data.action === 'enterMarket') {
      const opensAt = Number(data.opensAt);
      if (
        !isMarket(data.market) ||
        !Number.isSafeInteger(opensAt) ||
        opensAt % 40 !== 10 ||
        Date.now() / 1000 >= opensAt
      )
        return NextResponse.json(
          { error: 'This deployment lobby has closed.' },
          { status: 400 },
        );
      const args = [
        player,
        stringToHex(data.market, { size: 32 }),
        BigInt(opensAt),
        data.isLong === true,
        BigInt(data.amount as string),
        nonce,
        signature,
      ] as const;
      const { request: tx } = await publicClient.simulateContract({
        address: arenaAddress,
        abi: arenaAbi,
        functionName: 'enterMarketWithSession',
        args,
        account,
      });
      hash = await wallet.writeContract(tx);
    } else if (data.action === 'enter') {
      const args = [
        player,
        BigInt(data.roundId as string),
        data.isLong === true,
        BigInt(data.amount as string),
        nonce,
        signature,
      ] as const;
      const { request: tx } = await publicClient.simulateContract({
        address: arenaAddress,
        abi: arenaAbi,
        functionName: 'enterWithSession',
        args,
        account,
      });
      hash = await wallet.writeContract(tx);
    } else if (data.action === 'retreat') {
      const roundId = BigInt(data.roundId as string);
      const args = [player, roundId, nonce, signature] as const;
      const deadline = Date.now() + 6_000;
      for (;;) {
        const round = await publicClient.readContract({
          address: arenaAddress,
          abi: arenaAbi,
          functionName: 'rounds',
          args: [roundId],
        });
        const now = Math.floor(Date.now() / 1000);
        if (!round[3] || round[4] || round[7] || now >= Number(round[2]) - 1)
          return NextResponse.json(
            {
              error:
                'The battle ended before retreat could be confirmed. Claim the final payout instead.',
            },
            { status: 409 },
          );
        if (Number(round[6]) >= now - 1) break;
        if (Date.now() >= deadline)
          return NextResponse.json(
            {
              error:
                'No fresh operator mark arrived. Retreat was not sent; try again during this battle.',
            },
            { status: 503 },
          );
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      hash = await wallet.writeContract({
        address: arenaAddress,
        abi: arenaAbi,
        functionName: 'retreatWithSession',
        args,
        account,
        gas: 180_000n,
      });
    } else
      return NextResponse.json(
        { error: 'Unsupported action.' },
        { status: 400 },
      );
    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      timeout: 15_000,
    });
    if (receipt.status !== 'success') throw new Error('Transaction reverted.');
    return NextResponse.json({ hash });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Transaction failed.' },
      { status: 400 },
    );
  }
}
