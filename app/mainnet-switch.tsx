'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Flag, LockKeyhole, ShieldAlert, X } from 'lucide-react';
import { networkConfig } from '@/lib/onchain';

type Status = {
  ready?: boolean;
  code?: string;
  message?: string;
  url?: string;
};
const testnetUrl = networkConfig.mainnet
  ? process.env.NEXT_PUBLIC_TRADERIFT_TESTNET_URL ||
    'https://traderift.up.railway.app/'
  : '/';

function MainnetNotice({
  status,
  onClose,
}: {
  status: Status;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const focus = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => {
      dialog.current?.close();
      focus?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="result-dialog mainnet-notice"
      aria-labelledby="mainnet-notice-title"
      aria-describedby="mainnet-notice-message"
      onCancel={onClose}
    >
      <button
        className="modal-close"
        title="Close"
        aria-label="Close mainnet notice"
        onClick={onClose}
      >
        <X size={20} />
      </button>
      <ShieldAlert size={30} className="mainnet-notice-icon" />
      <div className="eyebrow">MONAD MAINNET</div>
      <h2 id="mainnet-notice-title">
        {status.code === 'unfunded'
          ? "Mainnet isn't funded yet"
          : 'Mainnet is unavailable'}
      </h2>
      <p id="mainnet-notice-message">
        {status.message ||
          'Mainnet is temporarily unavailable. Please use Testnet or Practice.'}
      </p>
      <div className="mainnet-notice-actions">
        <a className="battle-wallet" href={testnetUrl}>
          <ArrowLeft size={15} /> Continue on Testnet
        </a>
        <a className="battle-wallet" href="/practice">
          <Flag size={15} /> Play Practice
        </a>
      </div>
      <button className="mainnet-notice-dismiss" onClick={onClose}>
        Stay here
      </button>
    </dialog>
  );
}

export function MainnetSwitch({ practice }: { practice: boolean }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Status | null>(null);
  async function selectMainnet() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/mainnet/status', {
        cache: 'no-store',
      });
      const status = (await response.json()) as Status;
      if (!response.ok || !status.ready || !status.url) setNotice(status);
      else if (!networkConfig.mainnet || practice)
        window.location.assign(status.url);
    } catch {
      setNotice({
        message:
          'Mainnet funding could not be verified. Please continue on Testnet or in Practice.',
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={() => void selectMainnet()}
        aria-current={!practice && networkConfig.mainnet ? 'page' : undefined}
        aria-haspopup="dialog"
        aria-busy={busy}
        disabled={busy}
        title="Mainnet availability"
      >
        <LockKeyhole size={13} /> {busy ? 'Checking...' : 'Mainnet'}
      </button>
      {notice &&
        createPortal(
          <MainnetNotice status={notice} onClose={() => setNotice(null)} />,
          document.body,
        )}
    </>
  );
}

export { testnetUrl };
