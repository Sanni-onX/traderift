'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createWalletClient,
  custom,
  hexToString,
  parseUnits,
  stringToHex,
  type Address,
  type EIP1193Provider,
} from 'viem';
import {
  generatePrivateKey,
  privateKeyToAccount,
  type PrivateKeyAccount,
} from 'viem/accounts';
import {
  arenaAbi,
  arenaAddress,
  publicClient,
  sessionDomain,
  sessionTypes,
  tokenAbi,
  tokenAddress,
  arenaChain,
  networkConfig,
  onchainConfigured,
} from './onchain';
import { isMarket, type Market } from './markets';
import { assertRpcChain } from './network-config.mjs';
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
  `traderift-session:${arenaChain.id}:${arenaAddress.toLowerCase()}:${player.toLowerCase()}`;
const claimStorageKey = (player: Address) =>
  `traderift-claims-${arenaChain.id}-${arenaAddress.toLowerCase()}-${player.toLowerCase()}`;

async function requireMainnetReady() {
  if (!networkConfig.mainnet) return;
  const response = await fetch('/api/mainnet/status', { cache: 'no-store' });
  const status = (await response.json()) as {
    ready?: boolean;
    message?: string;
  };
  if (!response.ok || status.ready !== true)
    throw new Error(
      status.message ||
        'Mainnet funding could not be verified. Bets and deposits remain unavailable.',
    );
}

export function useChainArena(enabled: boolean, market: Market) {
  enabled = enabled && onchainConfigured;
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
  const [now, setNow] = useState(() => Date.now() / 1000);
  const key = useRef<PrivateKeyAccount | null>(null);
  const lock = useRef(false);
  const generation = useRef(0);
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
          localStorage.getItem(claimStorageKey(address)) ??
            (!networkConfig.mainnet
              ? localStorage.getItem(
                  `traderift-claims-${address.toLowerCase()}`,
                )
              : null) ??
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
          claimStorageKey(address),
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
    const clock = setInterval(() => setNow(Date.now() / 1000), 100);
    if (!enabled) return () => clearInterval(clock);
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
      setMessage(`Wallet changed. Reconnect to ${arenaChain.name}.`);
    };
    provider.on?.('accountsChanged', changed);
    provider.on?.('chainChanged', changed);
    return () => {
      provider.removeListener?.('accountsChanged', changed);
      provider.removeListener?.('chainChanged', changed);
    };
  }, [enabled, disconnect]);

  async function connect() {
    if (!onchainConfigured)
      throw new Error('The arena is not deployed for this network yet.');
    await assertRpcChain(publicClient, arenaChain.id);
    if (!window.ethereum) throw new Error('Install an EVM wallet to connect.');
    const accounts = (await window.ethereum.request({
      method: 'eth_requestAccounts',
    })) as Address[];
    if (!accounts[0]) throw new Error('No wallet account selected.');
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: networkConfig.chainHex }],
      });
    } catch (failure) {
      if ((failure as { code?: number }).code !== 4902) throw failure;
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: networkConfig.chainHex,
            chainName: arenaChain.name,
            nativeCurrency: arenaChain.nativeCurrency,
            rpcUrls: arenaChain.rpcUrls.default.http,
            blockExplorerUrls: [arenaChain.blockExplorers.default.url],
          },
        ],
      });
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: networkConfig.chainHex }],
      });
    }
    if (
      (await window.ethereum.request({ method: 'eth_chainId' })) !==
      networkConfig.chainHex
    )
      throw new Error(`Switch to ${arenaChain.name} first.`);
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
    if (
      [
        'approve',
        'deposit',
        'authorizeSession',
        'enter',
        'enterWithSession',
        'enterMarketWithSession',
      ].includes(functionName)
    )
      await requireMainnetReady();
    await assertRpcChain(publicClient, arenaChain.id);
    if (
      (await window.ethereum.request({ method: 'eth_chainId' })) !==
      networkConfig.chainHex
    )
      throw new Error(`Switch to ${arenaChain.name}.`);
    const accounts = (await window.ethereum.request({
      method: 'eth_accounts',
    })) as Address[];
    if (accounts[0]?.toLowerCase() !== address.toLowerCase())
      throw new Error('Wallet account changed. Reconnect first.');
    const wallet = createWalletClient({
      account: address,
      chain: arenaChain,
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
    await requireMainnetReady();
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
    await requireMainnetReady();
    if (!relayReady)
      throw new Error(
        'The gas relayer is not configured on this deployment. Direct wallet play is available.',
      );
    const secret = generatePrivateKey();
    const signer = privateKeyToAccount(secret);
    const max = units(amount);
    let budget = max * 90n;
    if (networkConfig.mainnet) {
      const [available, limit] = await publicClient.multicall({
        allowFailure: false,
        contracts: [
          {
            address: arenaAddress,
            abi: arenaAbi,
            functionName: 'credits',
            args: [address!],
          },
          { address: arenaAddress, abi: arenaAbi, functionName: 'maxStake' },
        ],
      });
      if (max > limit)
        throw new Error('The session stake exceeds the arena limit.');
      if (available === 0n)
        throw new Error('Fund the vault before authorizing a session.');
      budget = available < budget ? available : budget;
    }
    const version = generation.current;
    await send(arenaAddress!, arenaAbi, 'authorizeSession', [
      signer.address,
      max,
      budget,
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
  async function trade(
    action: 'enter' | 'retreat',
    side: 'long' | 'short',
    amount: string,
    opensAt?: number,
  ) {
    if (action === 'enter') await requireMainnetReady();
    if (!address || (action === 'enter' && (stale || error)))
      throw new Error('Wait for fresh Monad state.');
    const time = Date.now() / 1000;
    const value = action === 'enter' ? units(amount) : 0n;
    if (
      action === 'enter' &&
      (!opensAt ||
        opensAt % 40 !== 10 ||
        time < opensAt - 10 ||
        time >= opensAt - 2 ||
        !operatorOnline ||
        value > credits ||
        position?.[0])
    )
      throw new Error(
        'This lobby is closed, the operator is offline, or vault funds are insufficient.',
      );
    if (
      action === 'retreat' &&
      (!current ||
        time < current.opensAt ||
        time >= current.closesAt ||
        !current.openPrice)
    )
      throw new Error('Retreat is only available during the live battle.');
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
            types: { MarketEntry: sessionTypes.MarketEntry },
            primaryType: 'MarketEntry',
            message: {
              player: address,
              market: stringToHex(market, { size: 32 }),
              opensAt: BigInt(opensAt!),
              isLong: side === 'long',
              amount: value,
              nonce,
            },
          })
        : await key.current!.signTypedData({
            domain: sessionDomain(arenaAddress!),
            types: { Retreat: sessionTypes.Retreat },
            primaryType: 'Retreat',
            message: { player: address, roundId: current!.id, nonce },
          });
    const response = await fetch('/api/relay', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: action === 'enter' ? 'enterMarket' : 'retreat',
        player: address,
        ...(action === 'enter'
          ? { market, opensAt }
          : { roundId: String(current!.id) }),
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
    mint: () => {
      if (!networkConfig.faucetEnabled)
        throw new Error('The token faucet is disabled on this network.');
      return send(tokenAddress!, tokenAbi, 'mint', [
        address,
        parseUnits('100', 6),
      ]);
    },
    withdraw: (amount: string) =>
      send(arenaAddress!, arenaAbi, 'withdraw', [units(amount)]),
    revoke: async () => {
      await send(arenaAddress!, arenaAbi, 'revokeSession', []);
      if (address) sessionStorage.removeItem(sessionStorageKey(address));
      key.current = null;
    },
  };
}
