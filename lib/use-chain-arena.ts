'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createWalletClient,
  custom,
  hexToString,
  toHex,
  parseUnits,
  type Address,
  type EIP1193Provider,
} from 'viem';
import {
  generatePrivateKey,
  privateKeyToAccount,
  type PrivateKeyAccount,
} from 'viem/accounts';
import { monadTestnet } from 'viem/chains';
import {
  arenaAbi,
  arenaAddress,
  publicClient,
  sessionDomain,
  sessionTypes,
  tokenAbi,
  tokenAddress,
} from './onchain';
import { isMarket, type Market } from './markets';
import { requestDomain, requestTypes } from './round-request.mjs';
import {
  claimValue,
  selectRound,
  type ChainRound,
  type HeldPosition,
} from './chain-battle';

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}
type Session = readonly [Address, bigint, bigint, bigint];
type Provider = EIP1193Provider & {
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    handler: (...args: unknown[]) => void,
  ) => void;
};
const sessionStorageKey = (player: Address) =>
  `traderift-session:${arenaAddress?.toLowerCase()}:${player.toLowerCase()}`;

export function useChainArena(enabled: boolean, market: Market) {
  const [address, setAddress] = useState<Address>();
  const [rounds, setRounds] = useState<ChainRound[]>([]);
  const [selected, setSelected] = useState<bigint>();
  const [credits, setCredits] = useState(0n);
  const [balance, setBalance] = useState(0n);
  const [positions, setPositions] = useState<Record<string, HeldPosition>>({});
  const [previews, setPreviews] = useState<Record<string, bigint>>({});
  const [session, setSession] = useState<Session>();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState(0);
  const [relayReady, setRelayReady] = useState(false);
  const [operatorOnline, setOperatorOnline] = useState(false);
  const [operatorReason, setOperatorReason] = useState(
    'Connecting to round operator...',
  );
  const [queued, setQueued] = useState<{
    market: Market;
    side: 'long' | 'short';
    amount: string;
    expiresAt: number;
    player: Address;
  }>();
  const [now, setNow] = useState(() => Date.now() / 1000);
  const key = useRef<PrivateKeyAccount | null>(null);
  const lock = useRef(false);
  const generation = useRef(0);
  const requestContext = useRef({ address, market });
  requestContext.current = { address, market };
  const current = selectRound(rounds, market, now, selected);
  const position = current ? positions[String(current.id)] : undefined;
  const stale = !syncedAt || Date.now() - syncedAt > 6000;
  const sessionReady =
    !!key.current &&
    !!session &&
    session[0].toLowerCase() === key.current.address.toLowerCase() &&
    Number(session[3]) > now &&
    session[2] > 0n &&
    relayReady;
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const check = async () => {
      try {
        const response = await fetch('/api/arena/request?status=1', {
          cache: 'no-store',
        });
        const status = (await response.json()) as {
          online?: boolean;
          ready?: boolean;
          reason?: string;
        };
        if (alive) {
          setOperatorOnline(
            response.ok && status.online === true && status.ready === true,
          );
          setOperatorReason(
            response.ok && status.online
              ? status.reason || 'Operator unavailable.'
              : 'Round operator is offline. Vault funds are unchanged.',
          );
        }
      } catch {
        if (alive) setOperatorOnline(false);
      }
    };
    void check();
    const timer = setInterval(check, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [enabled]);

  useEffect(() => {
    if (!queued) return;
    if (
      queued.player !== address ||
      queued.market !== market ||
      now >= queued.expiresAt
    ) {
      setQueued(undefined);
      setMessage(
        'Round request expired or cancelled locally. No automatic entry will be sent.',
      );
      return;
    }
    if (
      current &&
      current.opensAt > now &&
      !stale &&
      !error &&
      !busy &&
      !lock.current
    ) {
      setQueued(undefined);
      void run('Deployment', () => trade('enter', queued.side, queued.amount));
    }
  }, [
    queued,
    address,
    market,
    now,
    current?.id,
    current?.opensAt,
    stale,
    error,
    busy,
  ]);

  const refresh = useCallback(async () => {
    const version = generation.current;
    const count = await publicClient.readContract({
      address: arenaAddress!,
      abi: arenaAbi,
      functionName: 'nextRoundId',
    });
    const first = count > 30n ? count - 30n : 1n;
    const ids = Array.from(
      { length: Number(count - first) },
      (_, i) => first + BigInt(i),
    ).reverse();
    if (selected && !ids.includes(selected)) ids.push(selected);
    if (address) {
      try {
        const saved = JSON.parse(
          localStorage.getItem(`traderift-claims-${address.toLowerCase()}`) ??
            '[]',
        ) as unknown;
        if (Array.isArray(saved))
          for (const value of saved.slice(0, 200)) {
            if (typeof value !== 'string' || !/^\d+$/.test(value)) continue;
            const id = BigInt(value);
            if (id > 0n && id < count && !ids.includes(id)) ids.push(id);
          }
      } catch {
        /* Public position cache is optional. No session keys are stored. */
      }
    }
    // Read every component at one block so totals and positions agree.
    const blockNumber = await publicClient.getBlockNumber();
    const rows = await publicClient.multicall({
      allowFailure: false,
      blockNumber,
      contracts: ids.map((id) => ({
        address: arenaAddress!,
        abi: arenaAbi,
        functionName: 'rounds' as const,
        args: [id] as const,
      })),
    });
    const next: ChainRound[] = [];
    rows.forEach((data, i) => {
      const pair = hexToString(data[0], { size: 32 }).replace(/\0/g, '');
      if (isMarket(pair))
        next.push({
          id: ids[i],
          market: pair,
          opensAt: Number(data[1]),
          closesAt: Number(data[2]),
          openPrice: data[3],
          closePrice: data[4],
          markPrice: data[5],
          markAt: Number(data[6]),
          cancelled: data[7],
          longMargin: data[8],
          shortMargin: data[9],
        });
    });
    let walletData;
    let held: HeldPosition[] = [];
    let values: bigint[] = [];
    if (address) {
      walletData = await publicClient.multicall({
        allowFailure: false,
        blockNumber,
        contracts: [
          {
            address: arenaAddress!,
            abi: arenaAbi,
            functionName: 'credits',
            args: [address],
          },
          {
            address: tokenAddress!,
            abi: tokenAbi,
            functionName: 'balanceOf',
            args: [address],
          },
          {
            address: arenaAddress!,
            abi: arenaAbi,
            functionName: 'sessions',
            args: [address],
          },
        ],
      });
      held = await publicClient.multicall({
        allowFailure: false,
        blockNumber,
        contracts: next.map((r) => ({
          address: arenaAddress!,
          abi: arenaAbi,
          functionName: 'positions' as const,
          args: [r.id, address] as const,
        })),
      });
      values = await publicClient.multicall({
        allowFailure: false,
        blockNumber,
        contracts: next.map((r) => ({
          address: arenaAddress!,
          abi: arenaAbi,
          functionName: 'previewRetreat' as const,
          args: [r.id, address] as const,
        })),
      });
    }
    if (version !== generation.current) return;
    setRounds(next);
    if (walletData) {
      setCredits(walletData[0]);
      setBalance(walletData[1]);
      setSession(walletData[2]);
    }
    setPositions(
      Object.fromEntries(next.map((r, i) => [String(r.id), held[i]])),
    );
    if (address) {
      try {
        localStorage.setItem(
          `traderift-claims-${address.toLowerCase()}`,
          JSON.stringify(
            next
              .filter((_, i) => held[i]?.[0] && !held[i][2])
              .map((r) => String(r.id)),
          ),
        );
      } catch {
        /* Wallet balances still come directly from the contract. */
      }
    }
    setPreviews(
      Object.fromEntries(next.map((r, i) => [String(r.id), values[i] ?? 0n])),
    );
    setSyncedAt(Date.now());
    setError('');
  }, [address, selected]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    generation.current++;
    const poll = async () => {
      try {
        await refresh();
      } catch {
        if (!disposed)
          setError(
            'Monad connection interrupted. Trading is paused until state refreshes.',
          );
      }
      if (!disposed) timer = setTimeout(poll, 1000);
    };
    void poll();
    const clock = setInterval(() => setNow(Date.now() / 1000), 100);
    void fetch('/api/relay', { cache: 'no-store' })
      .then((r) => r.json() as Promise<{ ready?: boolean }>)
      .then((r) => {
        if (!disposed) setRelayReady(r.ready === true);
      })
      .catch(() => {});
    return () => {
      disposed = true;
      generation.current++;
      clearTimeout(timer);
      clearInterval(clock);
    };
  }, [enabled, refresh]);

  const disconnect = useCallback(() => {
    generation.current++;
    if (address) sessionStorage.removeItem(sessionStorageKey(address));
    key.current = null;
    setAddress(undefined);
    setSession(undefined);
    setCredits(0n);
    setBalance(0n);
    setPositions({});
    setPreviews({});
    setSelected(undefined);
  }, [address]);
  useEffect(() => {
    if (!enabled || !window.ethereum) return;
    const provider = window.ethereum as Provider;
    // Invalidate browser-scoped authority on any account or network change.
    const changed = () => {
      disconnect();
      setMessage('Wallet changed. Reconnect to Monad testnet.');
    };
    provider.on?.('accountsChanged', changed);
    provider.on?.('chainChanged', changed);
    return () => {
      provider.removeListener?.('accountsChanged', changed);
      provider.removeListener?.('chainChanged', changed);
    };
  }, [enabled, disconnect]);

  async function connect() {
    if (!window.ethereum) throw new Error('Install an EVM wallet to connect.');
    const accounts = (await window.ethereum.request({
      method: 'eth_requestAccounts',
    })) as Address[];
    if (!accounts[0]) throw new Error('No wallet account selected.');
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x279f' }],
      });
    } catch (failure) {
      if ((failure as { code?: number }).code !== 4902) throw failure;
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: '0x279f',
            chainName: monadTestnet.name,
            nativeCurrency: monadTestnet.nativeCurrency,
            rpcUrls: monadTestnet.rpcUrls.default.http,
            blockExplorerUrls: [monadTestnet.blockExplorers.default.url],
          },
        ],
      });
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x279f' }],
      });
    }
    if ((await window.ethereum.request({ method: 'eth_chainId' })) !== '0x279f')
      throw new Error('Switch to Monad testnet first.');
    const stored = sessionStorage.getItem(sessionStorageKey(accounts[0]));
    key.current =
      stored && /^0x[0-9a-fA-F]{64}$/.test(stored)
        ? privateKeyToAccount(stored as `0x${string}`)
        : null;
    setAddress(accounts[0]);
    setMessage('Monad wallet connected.');
  }
  async function send(
    target: Address,
    abi: typeof arenaAbi | typeof tokenAbi,
    functionName: string,
    args: readonly unknown[],
  ) {
    if (!address || !window.ethereum)
      throw new Error('Connect your wallet first.');
    if ((await window.ethereum.request({ method: 'eth_chainId' })) !== '0x279f')
      throw new Error('Switch to Monad testnet.');
    const accounts = (await window.ethereum.request({
      method: 'eth_accounts',
    })) as Address[];
    if (accounts[0]?.toLowerCase() !== address.toLowerCase())
      throw new Error('Wallet account changed. Reconnect first.');
    const wallet = createWalletClient({
      account: address,
      chain: monadTestnet,
      transport: custom(window.ethereum),
    });
    setMessage('Confirm the transaction in your wallet.');
    const hash = await wallet.writeContract({
      address: target,
      abi,
      functionName,
      args,
    } as Parameters<typeof wallet.writeContract>[0]);
    setMessage(`Waiting for Monad confirmation: ${hash.slice(0, 12)}...`);
    const receipt = await publicClient.waitForTransactionReceipt({
      hash,
      timeout: 60_000,
    });
    if (receipt.status !== 'success') throw new Error('Transaction reverted.');
    setMessage('Transaction confirmed. Refreshing vault...');
    return hash;
  }
  async function run(label: string, action: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setMessage('');
    const version = generation.current;
    try {
      await action();
      if (version === generation.current) await refresh();
      setMessage(
        label === 'Preparing round'
          ? 'Round request accepted. No stake has moved yet.'
          : `${label} confirmed on Monad.`,
      );
    } catch (failure) {
      setMessage(
        failure instanceof Error ? failure.message : 'Transaction failed.',
      );
    } finally {
      lock.current = false;
      setBusy('');
    }
  }
  const units = (amount: string) => {
    if (!/^\d+(\.\d{1,6})?$/.test(amount))
      throw new Error('Enter a positive amount with at most 6 decimals.');
    const value = parseUnits(amount, 6);
    if (value <= 0n) throw new Error('Amount must be above zero.');
    return value;
  };
  async function fund(amount: string) {
    const value = units(amount);
    if (!address) throw new Error('Connect first.');
    const allowance = await publicClient.readContract({
      address: tokenAddress!,
      abi: tokenAbi,
      functionName: 'allowance',
      args: [address, arenaAddress!],
    });
    if (allowance < value)
      await send(tokenAddress!, tokenAbi, 'approve', [arenaAddress!, value]);
    await send(arenaAddress!, arenaAbi, 'deposit', [value]);
  }
  async function authorize(amount: string) {
    if (!relayReady)
      throw new Error(
        'The gas relayer is not configured on this deployment. Direct wallet play is available.',
      );
    const secret = generatePrivateKey();
    const signer = privateKeyToAccount(secret);
    const max = units(amount);
    const version = generation.current;
    await send(arenaAddress!, arenaAbi, 'authorizeSession', [
      signer.address,
      max,
      max * 90n,
      BigInt(Math.floor(Date.now() / 1000) + 3600),
    ]);
    if (version === generation.current) {
      key.current = signer;
      sessionStorage.setItem(sessionStorageKey(address!), secret);
    }
  }
  async function fundAndAuthorize(amount: string, stake: string) {
    if (!relayReady)
      throw new Error('One-tap relayer is unavailable. Try again shortly.');
    await fund(amount);
    if (!sessionReady) {
      try {
        await authorize(stake);
      } catch (failure) {
        throw new Error(
          `Vault funded, but one-tap setup needs another authorization: ${failure instanceof Error ? failure.message : 'transaction failed'}`,
        );
      }
    }
  }
  async function requestRound(side: 'long' | 'short', amount: string) {
    if (!address || stale || error || queued)
      throw new Error('Connect and wait for fresh Monad state first.');
    const value = units(amount);
    if (value > credits)
      throw new Error('Deposit enough tUSD into your vault first.');
    if (!sessionReady || session![1] < value || session![2] < value)
      throw new Error('Enable or renew your one-tap session for this stake.');
    const health = (await fetch('/api/arena/request?status=1', {
      cache: 'no-store',
    }).then((r) => r.json())) as {
      online?: boolean;
      ready?: boolean;
      reason?: string;
    };
    if (!health.online)
      throw new Error(
        'Round operator is offline. Your vault funds have not moved.',
      );
    if (!health.ready)
      throw new Error(
        health.reason || 'Operator unavailable. Vault funds are unchanged.',
      );
    const expiresAt = Math.floor(Date.now() / 1000) + 90;
    const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const typed = {
      domain: requestDomain(arenaAddress),
      types: requestTypes,
      primaryType: 'RoundRequest' as const,
      message: {
        player: address,
        market,
        amount: value,
        nonce,
        expiresAt: BigInt(expiresAt),
      },
    };
    const signature = await key.current!.signTypedData(typed);
    if (
      requestContext.current.address !== address ||
      requestContext.current.market !== market
    )
      throw new Error('Wallet or arena changed. Request cancelled.');
    const response = await fetch('/api/arena/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        player: address,
        market,
        amount: String(value),
        nonce,
        expiresAt,
        signature,
      }),
    });
    const result = (await response.json()) as { error?: string };
    if (!response.ok)
      throw new Error(
        result.error || 'Round request failed. No entry was sent.',
      );
    if (
      requestContext.current.address === address &&
      requestContext.current.market === market
    ) {
      setQueued({ player: address, market, side, amount, expiresAt });
      setMessage(
        'Preparing your Monad round. Deployment will follow when its lobby is confirmed.',
      );
    }
  }
  async function trade(
    action: 'enter' | 'retreat',
    side: 'long' | 'short',
    amount: string,
  ) {
    if (!current || !address || stale || error)
      throw new Error('Wait for fresh Monad round state.');
    const time = Date.now() / 1000;
    const value = units(amount);
    if (
      action === 'enter' &&
      (time >= current.opensAt ||
        current.cancelled ||
        value > credits ||
        position?.[0])
    )
      throw new Error(
        'Entry closed, already entered, or insufficient vault balance.',
      );
    if (
      action === 'retreat' &&
      (time < current.opensAt ||
        time >= current.closesAt ||
        time - current.markAt > 2 ||
        !current.openPrice)
    )
      throw new Error('Retreat needs a fresh operator mark during battle.');
    if (
      !sessionReady ||
      (action === 'enter' && (session![1] < value || session![2] < value))
    )
      throw new Error('Enable or renew your one-tap session for this stake.');
    const nonce = await publicClient.readContract({
      address: arenaAddress!,
      abi: arenaAbi,
      functionName: 'nonces',
      args: [address],
    });
    const signature =
      action === 'enter'
        ? await key.current!.signTypedData({
            domain: sessionDomain(arenaAddress!),
            types: { Entry: sessionTypes.Entry },
            primaryType: 'Entry',
            message: {
              player: address,
              roundId: current.id,
              isLong: side === 'long',
              amount: value,
              nonce,
            },
          })
        : await key.current!.signTypedData({
            domain: sessionDomain(arenaAddress!),
            types: { Retreat: sessionTypes.Retreat },
            primaryType: 'Retreat',
            message: { player: address, roundId: current.id, nonce },
          });
    const response = await fetch('/api/relay', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action,
        player: address,
        roundId: String(current.id),
        isLong: side === 'long',
        amount: String(value),
        nonce: String(nonce),
        signature,
      }),
    });
    const result = (await response.json()) as {
      hash?: string;
      error?: string;
    };
    if (!response.ok || !result.hash)
      throw new Error(
        result.error || 'Relay failed. Check the transaction before retrying.',
      );
  }
  async function claim(round: ChainRound) {
    if (!round.cancelled && !round.closePrice) {
      if (
        !(round.openPrice ? now > round.closesAt + 5 : now > round.opensAt + 5)
      )
        throw new Error('Refund timeout not reached.');
      await send(arenaAddress!, arenaAbi, 'cancelUnpricedRound', [round.id]);
    }
    await send(arenaAddress!, arenaAbi, 'claim', [round.id]);
  }
  const pending = rounds.filter((r) => {
    const p = positions[String(r.id)];
    return (
      p?.[0] &&
      !p[2] &&
      (r.cancelled ||
        !!r.closePrice ||
        (r.openPrice ? now > r.closesAt + 5 : now > r.opensAt + 5))
    );
  });
  return {
    address,
    connect,
    disconnect,
    current,
    rounds,
    position,
    credits,
    balance,
    session,
    sessionReady,
    relayReady,
    operatorOnline,
    operatorReason,
    queued: !!queued,
    requestRound,
    now,
    busy,
    message,
    error,
    stale,
    run,
    fund,
    fundAndAuthorize,
    authorize,
    trade,
    claim,
    pending,
    positions,
    setSelected,
    selected,
    preview: current ? (previews[String(current.id)] ?? 0n) : 0n,
    payout: current && position ? claimValue(current, position) : 0n,
    mint: () =>
      send(tokenAddress!, tokenAbi, 'mint', [address, parseUnits('100', 6)]),
    withdraw: (amount: string) =>
      send(arenaAddress!, arenaAbi, 'withdraw', [units(amount)]),
    revoke: async () => {
      await send(arenaAddress!, arenaAbi, 'revokeSession', []);
      if (address) sessionStorage.removeItem(sessionStorageKey(address));
      key.current = null;
    },
  };
}
