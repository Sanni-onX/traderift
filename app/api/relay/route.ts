import { NextRequest, NextResponse } from 'next/server';
import {
  createWalletClient,
  http,
  isAddress,
  type Address,
  type Hex,
} from 'viem';
import { nonceManager, privateKeyToAccount } from 'viem/accounts';
import { monadTestnet } from 'viem/chains';
import { arenaAbi, arenaAddress, publicClient } from '@/lib/onchain';

export async function GET() {
  return NextResponse.json(
    { ready: Boolean(process.env.TRADERIFT_RELAYER_KEY && arenaAddress) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: NextRequest) {
  const key = process.env.TRADERIFT_RELAYER_KEY as Hex | undefined;
  if (!key || !arenaAddress)
    return NextResponse.json(
      { error: 'Relayer is not configured.' },
      { status: 503 },
    );
  try {
    const data = (await request.json()) as Record<string, unknown>;
    if (
      !isAddress(data.player as string) ||
      typeof data.signature !== 'string' ||
      !/^0x[\da-fA-F]{130}$/.test(data.signature)
    ) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }
    const player = data.player as Address;
    const signature = data.signature as Hex;
    const roundId = BigInt(data.roundId as string);
    const nonce = BigInt(data.nonce as string);
    const account = privateKeyToAccount(key, { nonceManager });
    const wallet = createWalletClient({
      account,
      chain: monadTestnet,
      transport: http(
        process.env.MONAD_RPC_URL || monadTestnet.rpcUrls.default.http[0],
      ),
    });
    let hash: Hex;
    if (data.action === 'enter') {
      const args = [
        player,
        roundId,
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
      const args = [player, roundId, nonce, signature] as const;
      const { request: tx } = await publicClient.simulateContract({
        address: arenaAddress,
        abi: arenaAbi,
        functionName: 'retreatWithSession',
        args,
        account,
      });
      hash = await wallet.writeContract(tx);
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
