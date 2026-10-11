'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Coins,
  Flag,
  LogOut,
  Shield,
  Wallet,
} from 'lucide-react';
import {
  createWalletClient,
  custom,
  formatUnits,
  hexToString,
  parseUnits,
  type Address,
  type EIP1193Provider,
  type Hash,
} from 'viem';
import {
  generatePrivateKey,
  privateKeyToAccount,
  type PrivateKeyAccount,
} from 'viem/accounts';
import { monadTestnet } from 'viem/chains';
import { formatPrice, isMarket } from '@/lib/markets';
import OnchainArena from './arena-visual';
import {
  arenaAbi,
  arenaAddress,
  onchainConfigured,
  publicClient,
  sessionDomain,
  sessionTypes,
  tokenAbi,
  tokenAddress,
} from '@/lib/onchain';

const faucetEnabled = process.env.NEXT_PUBLIC_TRADERIFT_FAUCET === 'true' ||
  process.env.NEXT_PUBLIC_TRADERIFT_FAUCET === undefined;

type ArenaRound = {
  id: bigint;
  market: string;
  opensAt: number;
  closesAt: number;
  openPrice: bigint;
  closePrice: bigint;
  markPrice: bigint;
  markAt: number;
  cancelled: boolean;
  longMargin: bigint;
  shortMargin: bigint;
};

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

export default function OnchainPage() {
  const [address, setAddress] = useState<Address>();
  const [rounds, setRounds] = useState<ArenaRound[]>([]);
  const [selected, setSelected] = useState<bigint>();
  const [credits, setCredits] = useState(0n);
  const [walletBalance, setWalletBalance] = useState(0n);
  const [position, setPosition] =
    useState<readonly [bigint, boolean, boolean]>();
  const [session, setSession] =
    useState<readonly [Address, bigint, bigint, bigint]>();
  const [nonce, setNonce] = useState(0n);
  const [decimals, setDecimals] = useState(6);
  const [symbol, setSymbol] = useState('USD');
  const [amount, setAmount] = useState('10');
  const [fundAmount, setFundAmount] = useState('25');
  const [side, setSide] = useState<'long' | 'short'>('long');
  const [preview, setPreview] = useState(0n);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const sessionKey = useRef<PrivateKeyAccount | null>(null);
  const current = rounds.find((r) => r.id === selected) ?? rounds[0];
  const size = (value: bigint) =>
    `${Number(formatUnits(value, decimals)).toFixed(2)} ${symbol}`;
  const mark = (value: bigint, market: string) =>
    value && isMarket(market) ? formatPrice(Number(value) / 1e8, market) : 'Pending';
  const phase = !current
    ? 'Waiting for round'
    : current.cancelled
      ? 'Cancelled'
      : current.closePrice
        ? 'Settled'
        : now < current.opensAt
          ? 'Deployment'
          : now < current.closesAt
            ? 'Battle'
            : 'Awaiting settlement';

  const refresh = useCallback(async () => {
    const arena = arenaAddress;
    const token = tokenAddress;
    if (!arena || !token) return;
    try {
      const count = await publicClient.readContract({
        address: arena,
        abi: arenaAbi,
        functionName: 'nextRoundId',
      });
      const first = count > 7n ? count - 7n : 1n;
      const ids = Array.from(
        { length: Number(count - first) },
        (_, i) => first + BigInt(i),
      ).reverse();
      const items = await Promise.all(
        ids.map(async (id) => {
          const data = await publicClient.readContract({
            address: arena,
            abi: arenaAbi,
            functionName: 'rounds',
            args: [id],
          });
          return {
            id,
            market: hexToString(data[0], { size: 32 }).replace(/\0/g, ''),
            opensAt: Number(data[1]),
            closesAt: Number(data[2]),
            openPrice: data[3],
            closePrice: data[4],
            markPrice: data[5],
            markAt: Number(data[6]),
            cancelled: data[7],
            longMargin: data[8],
            shortMargin: data[9],
          };
        }),
      );
      setRounds(items);
      if (address) {
        const [credit, balance, signer, nextNonce] = await Promise.all([
          publicClient.readContract({
            address: arena,
            abi: arenaAbi,
            functionName: 'credits',
            args: [address],
          }),
          publicClient.readContract({
            address: token,
            abi: tokenAbi,
            functionName: 'balanceOf',
            args: [address],
          }),
          publicClient.readContract({
            address: arena,
            abi: arenaAbi,
            functionName: 'sessions',
            args: [address],
          }),
          publicClient.readContract({
            address: arena,
            abi: arenaAbi,
            functionName: 'nonces',
            args: [address],
          }),
        ]);
        setCredits(credit);
        setWalletBalance(balance);
        setSession(signer);
        setNonce(nextNonce);
        const roundId = selected ?? items[0]?.id;
        if (roundId) {
          const [held, value] = await Promise.all([
            publicClient.readContract({
              address: arena,
              abi: arenaAbi,
              functionName: 'positions',
              args: [roundId, address],
            }),
            publicClient.readContract({
              address: arena,
              abi: arenaAbi,
              functionName: 'previewRetreat',
              args: [roundId, address],
            }),
          ]);
          setPosition(held);
          setPreview(value);
        }
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Monad RPC unavailable.',
      );
    }
  }, [address, selected]);

  useEffect(() => {
    if (!onchainConfigured) return;
    void Promise.all([
      publicClient.readContract({
        address: tokenAddress!,
        abi: tokenAbi,
        functionName: 'decimals',
      }),
      publicClient.readContract({
        address: tokenAddress!,
        abi: tokenAbi,
        functionName: 'symbol',
      }),
    ])
      .then(([d, s]) => {
        setDecimals(d);
        setSymbol(s);
      })
      .catch(() => {});
    void refresh();
    const timer = window.setInterval(() => {
      setNow(Math.floor(Date.now() / 1000));
      void refresh();
    }, 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function connect() {
    if (!window.ethereum) {
      setMessage('Install an EVM wallet to connect to Monad testnet.');
      return;
    }
    try {
      const accounts = (await window.ethereum.request({
        method: 'eth_requestAccounts',
      })) as Address[];
      await window.ethereum
        .request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: '0x279f' }],
        })
        .catch(async () => {
          await window.ethereum!.request({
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
        });
      setAddress(accounts[0]);
      setMessage('Monad testnet wallet connected.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Wallet connection failed.',
      );
    }
  }

  async function send(
    label: string,
    target: Address,
    abi: typeof arenaAbi | typeof tokenAbi,
    functionName: string,
    args: readonly unknown[],
  ) {
    if (!address || !window.ethereum)
      throw new Error('Connect a wallet first.');
    setBusy(label);
    setMessage('');
    try {
      const wallet = createWalletClient({
        account: address,
        chain: monadTestnet,
        transport: custom(window.ethereum),
      });
      const hash = await wallet.writeContract({
        address: target,
        abi,
        functionName,
        args,
      } as Parameters<typeof wallet.writeContract>[0]);
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        timeout: 25_000,
      });
      if (receipt.status !== 'success')
        throw new Error('Transaction reverted.');
      setMessage(`${label} confirmed: ${hash.slice(0, 12)}...`);
      await refresh();
      return hash;
    } finally {
      setBusy('');
    }
  }

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (error) {
      setBusy('');
      setMessage(
        error instanceof Error ? error.message : 'Transaction failed.',
      );
    }
  }

  async function fund() {
    if (!address || !arenaAddress || !tokenAddress) return;
    const value = parseUnits(fundAmount, decimals);
    if (value <= 0n) throw new Error('Enter an amount above zero.');
    const allowance = await publicClient.readContract({
      address: tokenAddress,
      abi: tokenAbi,
      functionName: 'allowance',
      args: [address, arenaAddress],
    });
    if (allowance < value)
      await send('Approval', tokenAddress, tokenAbi, 'approve', [
        arenaAddress,
        value,
      ]);
    await send('Deposit', arenaAddress, arenaAbi, 'deposit', [value]);
  }

  async function authorize() {
    if (!arenaAddress) return;
    const key = privateKeyToAccount(generatePrivateKey());
    const max = parseUnits(amount, decimals);
    if (max <= 0n) throw new Error('Enter a stake above zero.');
    const expires = BigInt(Math.floor(Date.now() / 1000) + 3600);
    await send(
      'Session authorization',
      arenaAddress,
      arenaAbi,
      'authorizeSession',
      [key.address, max, max * 10n, expires],
    );
    sessionKey.current = key;
  }

  async function relay(action: 'enter' | 'retreat') {
    if (!address || !arenaAddress || !current || !sessionKey.current)
      throw new Error('Authorize a new session first.');
    const signer = sessionKey.current;
    const amountUnits = parseUnits(amount, decimals);
    const message =
      action === 'enter'
        ? {
            player: address,
            roundId: current.id,
            isLong: side === 'long',
            amount: amountUnits,
            nonce,
          }
        : { player: address, roundId: current.id, nonce };
    const signature =
      action === 'enter'
        ? await signer.signTypedData({
            domain: sessionDomain(arenaAddress),
            types: { Entry: sessionTypes.Entry },
            primaryType: 'Entry',
            message: message as {
              player: Address;
              roundId: bigint;
              isLong: boolean;
              amount: bigint;
              nonce: bigint;
            },
          })
        : await signer.signTypedData({
            domain: sessionDomain(arenaAddress),
            types: { Retreat: sessionTypes.Retreat },
            primaryType: 'Retreat',
            message: message as {
              player: Address;
              roundId: bigint;
              nonce: bigint;
            },
          });
    setBusy(action);
    setMessage('Submitting to Monad...');
    try {
      const response = await fetch('/api/relay', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action,
          player: address,
          roundId: current.id.toString(),
          isLong: side === 'long',
          amount: amountUnits.toString(),
          nonce: nonce.toString(),
          signature,
        }),
      });
      const result = (await response.json()) as { hash?: Hash; error?: string };
      if (!response.ok || !result.hash)
        throw new Error(result.error || 'Relay failed.');
      setMessage(
        `${action === 'enter' ? 'Entry' : 'Retreat'} confirmed: ${result.hash.slice(0, 12)}...`,
      );
      await refresh();
    } finally {
      setBusy('');
    }
  }

  const hasPosition = !!position?.[0] && !position[2];
  const sessionReady =
    !!sessionKey.current &&
    !!session &&
    session[0].toLowerCase() === sessionKey.current.address.toLowerCase() &&
    session[3] > BigInt(now);

  return (
    <main className="chain-page">
      <header className="chain-header">
        <a href="/">
          <ArrowLeft size={16} /> Battlefield
        </a>
        <span>
          TRADE<span className="long">RIFT</span> / MONAD TESTNET
        </span>
        <button
          onClick={() =>
            address
              ? (setAddress(undefined), (sessionKey.current = null))
              : void connect()
          }
        >
          <Wallet size={16} />{' '}
          {address
            ? `${address.slice(0, 6)}...${address.slice(-4)}`
            : 'Connect wallet'}
        </button>
      </header>
      {onchainConfigured && current && (
        <OnchainArena key={String(current.id)} round={current} now={now} decimals={decimals} />
      )}
      <div className="chain-shell">
        <div className="chain-title">
          <div className="eyebrow">ONCHAIN ARENA</div>
          <h1>Command your stake</h1>
          <p>
            Fund once. Authorize a limited session. Enter each round with one
            tap.
          </p>
        </div>
        {!onchainConfigured ? (
          <div className="chain-alert">
            Monad contract addresses are not configured for this deployment. The
            battlefield is still available in paper mode.
          </div>
        ) : (
          <>
            <div className="chain-grid">
              <section className="chain-section">
                <div className="chain-section-head">
                  <Coins size={18} />
                  <h2>Vault</h2>
                </div>
                <div className="chain-metrics">
                  <div>
                    <small>AVAILABLE</small>
                    <strong>{size(credits)}</strong>
                  </div>
                  <div>
                    <small>WALLET</small>
                    <strong>{size(walletBalance)}</strong>
                  </div>
                </div>
                <label>
                  Amount{' '}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={fundAmount}
                    onChange={(e) => setFundAmount(e.target.value)}
                  />
                </label>
                <div className="chain-actions">
                  <button
                    disabled={!address || !!busy}
                    onClick={() => void run(fund)}
                  >
                    Approve & deposit
                  </button>
                  <button
                    disabled={!address || !!busy}
                    onClick={() =>
                      void run(async () => {
                        if (arenaAddress)
                          await send(
                            'Withdrawal',
                            arenaAddress,
                            arenaAbi,
                            'withdraw',
                            [parseUnits(fundAmount, decimals)],
                          );
                      })
                    }
                  >
                    Withdraw
                  </button>
                  {faucetEnabled && (
                    <button
                      disabled={!address || !!busy}
                      onClick={() =>
                        void run(async () => {
                          if (tokenAddress && address)
                            await send(
                              'Test token mint',
                              tokenAddress,
                              tokenAbi,
                              'mint',
                              [address, parseUnits('100', decimals)],
                            );
                        })
                      }
                    >
                      Get 100 tUSD
                    </button>
                  )}
                </div>
              </section>
              <section className="chain-section">
                <div className="chain-section-head">
                  <Shield size={18} />
                  <h2>Session</h2>
                </div>
                <p>
                  One wallet authorization allows up to 10 entries, capped at
                  the current stake. It expires after one hour. This browser tab
                  holds the session key.
                </p>
                <div className="chain-metrics">
                  <div>
                    <small>STATUS</small>
                    <strong>
                      {sessionReady ? 'Ready' : 'Needs authorization'}
                    </strong>
                  </div>
                  <div>
                    <small>REMAINING</small>
                    <strong>{size(session?.[2] ?? 0n)}</strong>
                  </div>
                </div>
                <div className="chain-actions">
                  <button
                    disabled={!address || !!busy}
                    onClick={() => void run(authorize)}
                  >
                    Authorize session
                  </button>
                  <button
                    disabled={!address || !!busy || !session?.[0]}
                    onClick={() =>
                      void run(async () => {
                        if (arenaAddress)
                          await send(
                            'Revocation',
                            arenaAddress,
                            arenaAbi,
                            'revokeSession',
                            [],
                          );
                        sessionKey.current = null;
                      })
                    }
                  >
                    <LogOut size={14} /> Revoke
                  </button>
                </div>
              </section>
            </div>
            <section className="chain-section chain-round">
              <div className="chain-section-head">
                <Flag size={18} />
                <h2>Rounds</h2>
                <span>{phase}</span>
              </div>
              <div className="chain-round-tabs">
                {rounds.map((r) => (
                  <button
                    key={String(r.id)}
                    className={current?.id === r.id ? 'active' : ''}
                    onClick={() => setSelected(r.id)}
                  >
                    {r.market} #{String(r.id)}
                  </button>
                ))}
              </div>
              {current ? (
                <>
                  <div className="chain-metrics">
                    <div>
                      <small>ENTRY CLOSES</small>
                      <strong>{Math.max(0, current.opensAt - now)}s</strong>
                    </div>
                    <div>
                      <small>BATTLE ENDS</small>
                      <strong>{Math.max(0, current.closesAt - now)}s</strong>
                    </div>
                    <div>
                      <small>OPEN MARK</small>
                      <strong>
                        {mark(current.openPrice, current.market)}
                      </strong>
                    </div>
                    <div>
                      <small>CURRENT MARK</small>
                      <strong>
                        {mark(current.markPrice, current.market)}
                      </strong>
                    </div>
                    <div>
                      <small>LONG / SHORT MARGIN</small>
                      <strong>{size(current.longMargin)} / {size(current.shortMargin)}</strong>
                    </div>
                  </div>
                  <div className="chain-trade">
                    <div className="side-selector">
                      <button
                        className={side === 'long' ? 'selected long' : ''}
                        onClick={() => setSide('long')}
                        disabled={hasPosition || phase !== 'Deployment'}
                      >
                        <ArrowUpRight size={20} /> LONG
                      </button>
                      <button
                        className={side === 'short' ? 'selected short' : ''}
                        onClick={() => setSide('short')}
                        disabled={hasPosition || phase !== 'Deployment'}
                      >
                        <ArrowDownRight size={20} /> SHORT
                      </button>
                    </div>
                    <label>
                      Stake ({symbol}){' '}
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={amount}
                        disabled={hasPosition}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </label>
                    <button
                      className="chain-primary"
                      disabled={
                        !address ||
                        !!busy ||
                        hasPosition ||
                        phase !== 'Deployment'
                      }
                      onClick={() =>
                        void run(async () =>
                          sessionReady
                            ? relay('enter')
                            : send('Entry', arenaAddress!, arenaAbi, 'enter', [
                                current.id,
                                side === 'long',
                                parseUnits(amount, decimals),
                              ]),
                        )
                      }
                    >
                      Enter round
                    </button>
                  </div>
                  {hasPosition && (
                    <div className="chain-position">
                      <span>
                        {position?.[1] ? 'LONG' : 'SHORT'} /{' '}
                        {size(position?.[0] ?? 0n)} staked
                      </span>
                      <span>Indicative retreat: {size(preview)}</span>
                      <button
                        disabled={
                          !!busy ||
                          phase !== 'Battle' ||
                          now - current.markAt > 2
                        }
                        onClick={() =>
                          void run(async () =>
                            sessionReady
                              ? relay('retreat')
                              : send(
                                  'Retreat',
                                  arenaAddress!,
                                  arenaAbi,
                                  'retreat',
                                  [current.id],
                                ),
                          )
                        }
                      >
                        Retreat
                      </button>
                    </div>
                  )}
                  {hasPosition &&
                    (phase === 'Settled' || phase === 'Cancelled') && (
                      <button
                        className="chain-primary"
                        disabled={!!busy}
                        onClick={() =>
                          void run(async () =>
                            send('Claim', arenaAddress!, arenaAbi, 'claim', [
                              current.id,
                            ]),
                          )
                        }
                      >
                        <Check size={16} /> Claim payout
                      </button>
                    )}
                </>
              ) : (
                <p>No rounds scheduled yet.</p>
              )}
            </section>
            <p className="chain-footnote">
              Testnet funds only. Coinbase prices on the battlefield are visual;
              the contract uses operator submitted marks for settlement. A
              missing open or close mark enables a full margin refund after the
              timeout.
            </p>
          </>
        )}
        {busy && <div className="chain-alert">{busy} in progress...</div>}
        {message && (
          <div className="chain-alert" role="status">
            {message}
          </div>
        )}
      </div>
    </main>
  );
}
