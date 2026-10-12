'use client';

import { useState } from 'react';
import { createWalletClient, custom, formatUnits, type Address } from 'viem';
import { monadTestnet } from 'viem/chains';
import { arenaAbi, legacyArenaAddress, publicClient } from '@/lib/onchain';

export function LegacyVault({ address }: { address?: Address }) {
  const [balance, setBalance] = useState<bigint>();
  const [pending, setPending] = useState<bigint[]>([]);
  const [olderRound, setOlderRound] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    if (!address) return;
    setBusy(true);
    setMessage('Checking previous arena...');
    try {
      const [credits, count] = await Promise.all([
        publicClient.readContract({
          address: legacyArenaAddress,
          abi: arenaAbi,
          functionName: 'credits',
          args: [address],
        }),
        publicClient.readContract({
          address: legacyArenaAddress,
          abi: arenaAbi,
          functionName: 'nextRoundId',
        }),
      ]);
      const first = count > 150n ? count - 150n : 1n;
      const ids = Array.from(
        { length: Number(count - first) },
        (_, i) => first + BigInt(i),
      );
      const positions = ids.length
        ? await publicClient.multicall({
            allowFailure: false,
            contracts: ids.map((id) => ({
              address: legacyArenaAddress,
              abi: arenaAbi,
              functionName: 'positions' as const,
              args: [id, address] as const,
            })),
          })
        : [];
      setBalance(credits);
      setPending(ids.filter((_, i) => positions[i]?.[0] && !positions[i][2]));
      setMessage('Previous arena checked.');
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not read previous arena.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function send(
    functionName: 'withdraw' | 'claim' | 'cancelUnpricedRound',
    args: readonly bigint[],
  ) {
    if (!address || !window.ethereum)
      throw new Error('Connect your Monad wallet first.');
    const accounts = (await window.ethereum.request({
      method: 'eth_accounts',
    })) as Address[];
    if (accounts[0]?.toLowerCase() !== address.toLowerCase())
      throw new Error('Wallet account changed. Reconnect first.');
    if ((await window.ethereum.request({ method: 'eth_chainId' })) !== '0x279f')
      throw new Error('Switch to Monad testnet.');
    const wallet = createWalletClient({
      account: address,
      chain: monadTestnet,
      transport: custom(window.ethereum),
    });
    const hash = await wallet.writeContract({
      address: legacyArenaAddress,
      abi: arenaAbi,
      functionName,
      args,
    } as Parameters<typeof wallet.writeContract>[0]);
    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      timeout: 60_000,
    });
    if (receipt.status !== 'success') throw new Error('Transaction reverted.');
  }

  async function act(task: () => Promise<void>) {
    setBusy(true);
    setMessage('Confirm in your wallet...');
    try {
      await task();
      setMessage('Confirmed on Monad.');
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Transaction failed.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function claim(id: bigint) {
    if (!address) throw new Error('Connect your Monad wallet first.');
    const position = await publicClient.readContract({
      address: legacyArenaAddress,
      abi: arenaAbi,
      functionName: 'positions',
      args: [id, address],
    });
    if (!position[0] || position[2])
      throw new Error('No unclaimed position for this wallet in that round.');
    const round = await publicClient.readContract({
      address: legacyArenaAddress,
      abi: arenaAbi,
      functionName: 'rounds',
      args: [id],
    });
    if (!round[4] && !round[7]) await send('cancelUnpricedRound', [id]);
    await send('claim', [id]);
  }

  return (
    <section className="wallet-funding">
      <h3>Previous arena</h3>
      <small className="wallet-warning">
        Balances from the first arena stay there. Withdraw tUSD to your wallet
        before depositing it into this arena.
      </small>
      {balance !== undefined && (
        <div className="wallet-balances">
          <span>
            Old vault <b>{formatUnits(balance, 6)} tUSD</b>
          </span>
        </div>
      )}
      <div className="wallet-actions">
        <button disabled={!address || busy} onClick={() => void load()}>
          Check old vault
        </button>
        {balance !== undefined && balance > 0n && (
          <button
            disabled={busy}
            onClick={() => void act(() => send('withdraw', [balance]))}
          >
            Withdraw {formatUnits(balance, 6)} tUSD
          </button>
        )}
      </div>
      {pending.map((id) => (
        <div className="wallet-actions" key={String(id)}>
          <button disabled={busy} onClick={() => void act(() => claim(id))}>
            Claim old round #{String(id)}
          </button>
        </div>
      ))}
      <label className="field-label" htmlFor="older-round">
        Older round ID
      </label>
      <div className="wallet-actions">
        <input
          id="older-round"
          inputMode="numeric"
          value={olderRound}
          onChange={(event) => setOlderRound(event.target.value)}
        />
        <button
          disabled={busy || !/^\d+$/.test(olderRound)}
          onClick={() => void act(() => claim(BigInt(olderRound)))}
        >
          Claim
        </button>
      </div>
      <small role="status" className="wallet-warning">
        {message}
      </small>
    </section>
  );
}
