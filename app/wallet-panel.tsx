'use client';
import { useEffect, useRef, useState } from 'react';
import { Coins, Shield, Wallet, X } from 'lucide-react';
import type { useChainArena } from '@/lib/use-chain-arena';
import { LegacyVault } from './legacy-vault';
import { networkConfig } from '@/lib/onchain';
import { MAINNET_UNFUNDED_MESSAGE } from '@/lib/mainnet-readiness.mjs';

type WalletView = Pick<
  ReturnType<typeof useChainArena>,
  | 'address'
  | 'connect'
  | 'disconnect'
  | 'busy'
  | 'message'
  | 'error'
  | 'run'
  | 'fund'
  | 'fundAndAuthorize'
  | 'withdraw'
  | 'mint'
  | 'authorize'
  | 'revoke'
  | 'relayReady'
  | 'sessionReady'
> & {
  credits: number;
  balance: number;
  sessionBudget: number;
  sessionCap: number;
  hasSession: boolean;
};

export function WalletPanel({
  chain,
  stake,
  onClose,
}: {
  chain: WalletView;
  stake: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState('100');
  const [mainnetStatus, setMainnetStatus] = useState({
    ready: !networkConfig.mainnet,
    message: MAINNET_UNFUNDED_MESSAGE,
  });
  useEffect(() => {
    if (!networkConfig.mainnet) return;
    const controller = new AbortController();
    void fetch('/api/mainnet/status', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const status = (await response.json()) as {
          ready?: boolean;
          message?: string;
        };
        if (!controller.signal.aborted)
          setMainnetStatus({
            ready: response.ok && status.ready === true,
            message: status.message || MAINNET_UNFUNDED_MESSAGE,
          });
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const focus = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => {
      dialog.current?.close();
      focus?.focus();
    };
  }, []);
  const blocked = !chain.address || !!chain.busy;
  return (
    <dialog
      ref={dialog}
      className="result-dialog battle-wallet-dialog"
      onCancel={onClose}
      aria-labelledby="wallet-title"
    >
      <button
        className="modal-close"
        title="Close wallet"
        aria-label="Close wallet"
        onClick={onClose}
      >
        <X size={20} />
      </button>
      <div className="eyebrow">{networkConfig.label}</div>
      <h2 id="wallet-title">Your war chest</h2>
      {networkConfig.mainnet && !mainnetStatus.ready && (
        <p role="status" className="validation">
          {mainnetStatus.message}
        </p>
      )}
      <div className="wallet-address">
        <Wallet size={17} />
        <span>{chain.address ?? 'Wallet not connected'}</span>
      </div>
      <button
        className="battle-wallet"
        disabled={!!chain.busy}
        onClick={() =>
          chain.address
            ? chain.disconnect()
            : void chain.run('Connection', chain.connect)
        }
      >
        {chain.address ? 'Disconnect' : 'Connect wallet'}
      </button>
      <section className="wallet-funding">
        <h3>
          <Coins size={17} /> Funds
        </h3>
        <div className="wallet-balances">
          <span>
            Vault{' '}
            <b>
              {chain.credits.toFixed(2)} {networkConfig.tokenSymbol}
            </b>
          </span>
          <span>
            Wallet{' '}
            <b>
              {chain.balance.toFixed(2)} {networkConfig.tokenSymbol}
            </b>
          </span>
        </div>
        <label className="field-label" htmlFor="fund-amount">
          Amount ({networkConfig.tokenSymbol})
        </label>
        <input
          id="fund-amount"
          type="number"
          min="0.000001"
          step="1"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <div className="wallet-actions">
          <button
            disabled={blocked || !mainnetStatus.ready}
            onClick={() =>
              void chain.run('Vault & one-tap setup', () =>
                chain.fundAndAuthorize(amount, stake),
              )
            }
          >
            Approve, deposit & enable one-tap
          </button>
          <button
            disabled={blocked}
            onClick={() =>
              void chain.run('Withdrawal', () => chain.withdraw(amount))
            }
          >
            Withdraw
          </button>
          {networkConfig.faucetEnabled && (
            <button
              disabled={blocked}
              onClick={() => void chain.run('Test token mint', chain.mint)}
            >
              Get 100 tUSD
            </button>
          )}
        </div>
      </section>
      <section className="wallet-funding">
        <h3>
          <Shield size={17} /> Session{' '}
          <span>{chain.sessionReady ? 'Ready' : 'Wallet signing'}</span>
        </h3>
        <div className="wallet-balances">
          <span>
            Per-round cap{' '}
            <b>
              {chain.sessionReady ? chain.sessionCap.toFixed(2) : stake}{' '}
              {networkConfig.tokenSymbol}
            </b>
          </span>
          <span>
            Budget{' '}
            <b>
              {chain.sessionReady
                ? chain.sessionBudget.toFixed(2)
                : (networkConfig.mainnet
                    ? Math.min(chain.credits, Number(stake) * 90)
                    : Number(stake) * 90
                  ).toFixed(2)}{' '}
              {networkConfig.tokenSymbol}
            </b>
          </span>
        </div>
        <small className="wallet-warning">
          One-hour authorization. Session key survives reloads in this tab.
          {networkConfig.mainnet
            ? 'This session can spend real USDC up to its remaining budget.'
            : 'Testnet funds only.'}
        </small>
        {!chain.relayReady && (
          <p className="validation">
            One-tap relayer is unavailable. Entries are paused until it
            recovers.
          </p>
        )}
        <div className="wallet-actions">
          <button
            disabled={blocked || !chain.relayReady || !mainnetStatus.ready}
            onClick={() =>
              void chain.run('Session authorization', () =>
                chain.authorize(stake),
              )
            }
          >
            Authorize session
          </button>
          <button
            disabled={blocked || !chain.hasSession}
            onClick={() => void chain.run('Session revocation', chain.revoke)}
          >
            Revoke
          </button>
        </div>
      </section>
      {!networkConfig.mainnet && <LegacyVault address={chain.address} />}
      <p role="status" className="wallet-warning">
        {chain.message ||
          chain.error ||
          (chain.busy ? `${chain.busy} pending...` : '')}
      </p>
      <button className="battle-wallet wallet-return" onClick={onClose}>
        Return to battlefield
      </button>
    </dialog>
  );
}
