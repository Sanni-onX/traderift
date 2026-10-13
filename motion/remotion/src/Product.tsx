import React from 'react';
import { Freeze, Img, OffthreadVideo, staticFile, interpolate } from 'remotion';
import {
  Swords,
  Wallet,
  Shield,
  Coins,
  Flag,
  ArrowUpRight,
  ArrowDownRight,
  Users,
  X,
  Check,
  Crosshair,
  Plus,
  Minus,
  Maximize,
  VolumeX,
} from 'lucide-react';
import { EXAMPLE } from './timeline.mjs';
import { samplePrice, statsAt } from './Battle';

export const money = (n: number) =>
  n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const Logo = ({
  size = 32,
  word = true,
}: {
  size?: number;
  word?: boolean;
}) => (
  <div className="logo">
    <Img src={staticFile('icon.svg')} style={{ width: size, height: size }} />
    {word && (
      <strong style={{ fontSize: size * 0.65 }}>
        TRADE<span>RIFT</span>
      </strong>
    )}
  </div>
);
const lerp = (x: number, a: number, b: number) =>
  interpolate(x, [0, 1], [a, b], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
export function stateFor(scene: any, t: number, kind: string) {
  const id = scene.id,
    confirmed = id === 'deploy' && t > (kind === 'pitch' ? 4.2 : 5);
  const active = ['battle', 'retreat'].includes(id),
    finished = id === 'payout';
  const elapsed =
    id === 'battle'
      ? Math.min(28, t * (kind === 'pitch' ? 3.2 : 1.6) + 1)
      : id === 'retreat'
        ? Math.min(28, 23 + t * 0.5)
        : finished
          ? 30
          : 0;
  const price = active || finished ? samplePrice(elapsed + 2) : EXAMPLE.open;
  const retreated = id === 'retreat' && t >= 5.4;
  const valuationElapsed = retreated ? 25.7 : elapsed;
  const valuationPrice = retreated ? samplePrice(27.7) : price;
  const bps = (valuationPrice / EXAMPLE.open - 1) * 10000,
    uncertainty = Math.ceil(300 * (1 - valuationElapsed / 30) ** 2);
  const multiple = finished
    ? 1.97
    : 0.97 +
      ((Math.abs(bps) * 100) / (Math.abs(bps) * 100 + uncertainty || 1)) *
        (0.2 + (0.8 * valuationElapsed) / 30) *
        Math.sign(bps);
  return {
    id,
    confirmed,
    active,
    finished,
    elapsed,
    price,
    multiple,
    retreated,
    kind,
    ready:
      !['connect', 'fund'].includes(id) ||
      (id === 'fund' && t > (kind === 'pitch' ? 4.2 : 6)),
    connected: id !== 'connect' || t > (kind === 'pitch' ? 2.3 : 3),
    entered: confirmed || active || finished,
    tapAt:
      scene.events.find(
        (e: any) =>
          e.type === 'tap' &&
          ['deploy', 'retreat', 'claim', 'fund'].includes(e.target),
      )?.at ?? 99,
  };
}
export function Touch({
  x,
  y,
  t,
  at,
}: {
  x: number | string;
  y: number | string;
  t: number;
  at: number;
}) {
  const age = t - at,
    appear = interpolate(age, [-0.65, -0.15, 0, 0.8], [0, 1, 1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  if (age < -0.7 || age > 0.8) return null;
  return (
    <div
      className="touch"
      style={{
        left: x,
        top: y,
        opacity: appear,
        transform: `translate(-50%,-50%) scale(${age < 0 ? 1 + Math.max(0, -age) * 0.5 : 1})`,
      }}
    >
      <div className="touch-dot" />
      <div
        className="touch-ring"
        style={{
          transform: `scale(${1 + Math.max(0, age) * 3})`,
          opacity: 1 - Math.max(0, age),
        }}
      />
    </div>
  );
}
function WalletDialog({
  s,
  t,
  kind,
  scene,
}: {
  s: any;
  t: number;
  kind: string;
  scene: any;
}) {
  const funding = s.id === 'fund',
    typed = t < 1 ? '' : t < 1.13 ? '1' : t < 1.26 ? '10' : '100';
  const funded = s.ready,
    waiting = funding && t > s.tapAt && !funded;
  return (
    <div className="wallet-scrim">
      <div
        className="wallet-modal"
        style={{
          transform: `translateY(${lerp(t / 0.5, 18, 0)}px)`,
          opacity: Math.min(1, t * 4),
        }}
      >
        <X className="modal-x" size={22} />
        <div className="eyebrow">MONAD TESTNET</div>
        <h2>Your war chest</h2>
        <div className="address">
          <Wallet size={18} />
          <span>0x1111111111111111111111111111111111111111</span>
        </div>
        <button className="secondary">Disconnect</button>
        <section>
          <h3>
            <Coins size={19} />
            Funds
          </h3>
          <div className="balance-row">
            <div>
              Vault<b>{funded ? '100.00' : '0.00'} tUSD</b>
            </div>
            <div>
              Wallet<b>{funded ? '0.00' : '100.00'} tUSD</b>
            </div>
          </div>
          <label>Amount (tUSD)</label>
          <div className="input">
            {funding ? typed : '100'}
            {funding && t < 2.5 && <i className="caret" />}
          </div>
          <div className="wallet-buttons">
            <button className={waiting ? 'secondary' : 'primary'}>
              Approve, deposit & enable one-tap
              <Touch x="50%" y="50%" t={t} at={s.tapAt} />
            </button>
            <button className="secondary">Withdraw</button>
            <button className="secondary">Get 100 tUSD</button>
          </div>
        </section>
        <section className={s.id === 'session' ? 'session-focus' : ''}>
          <h3>
            <Shield size={19} />
            Session{' '}
            <span className={funded ? 'green' : ''}>
              {funded ? 'Ready' : 'Wallet signing'}
            </span>
          </h3>
          <div className="balance-row">
            <div>
              Per-round cap<b>25.00 tUSD</b>
            </div>
            <div>
              Budget<b>2250.00 tUSD</b>
            </div>
          </div>
          <p className="muted">
            One-hour authorization. Session key survives reloads in this tab.
            Testnet funds only.
          </p>
          <div className="wallet-buttons">
            <button className="secondary">Authorize session</button>
            <button className="secondary">Revoke</button>
          </div>
        </section>
        <p
          className="feedback"
          style={{
            transform: `translateX(${funded && funding ? Math.max(0, 1 - (t - (kind === 'pitch' ? 4.2 : 6)) / 0.4) * 15 : 0}px)`,
          }}
        >
          {funded
            ? 'Vault & one-tap setup confirmed on Monad.'
            : waiting
              ? 'Confirm the transaction in your wallet.'
              : 'Monad wallet connected.'}
        </p>
        <button className="secondary return">
          Return to battlefield
          {s.id === 'session' && <Touch x="50%" y="50%" t={t} at={4} />}
        </button>
      </div>
    </div>
  );
}
function Arena({ s, t }: { s: any; t: number }) {
  const time = s.finished
    ? 0
    : s.active
      ? Math.max(0, 30 - Math.floor(s.elapsed))
      : Math.max(2, 10 - Math.floor(t));
  const stats = statsAt(s.finished ? 1040 : (s.elapsed + 2) * 30);
  const long = s.active || s.finished ? stats.longAlive : s.entered ? 75 : 50,
    short = s.active || s.finished ? stats.shortAlive : 50;
  return (
    <div className="arena">
      <div className="arena-film">
        {s.active ? (
          <OffthreadVideo
            src={staticFile('battle.mp4')}
            muted
            trimBefore={s.id === 'retreat' ? 750 : 90}
            playbackRate={
              s.id === 'retreat' ? 0.5 : s.kind === 'pitch' ? 3.2 : 1.6
            }
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : s.entered ? (
          <Freeze frame={s.finished ? 1040 : 20}>
            <OffthreadVideo
              src={staticFile('battle.mp4')}
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </Freeze>
        ) : (
          <Img
            src={staticFile('lobby.png')}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        )}
      </div>
      <div className="battle-hud">
        <div className="army green">
          <Shield size={25} />
          <div>
            <small>LONG CORSAIRS</small>
            <strong>
              {long}
              <em>standing</em>
            </strong>
          </div>
        </div>
        <div className="clock">
          <small>
            {s.finished
              ? 'FINAL ELIMINATION'
              : s.active
                ? 'ROUND 001'
                : 'DEPLOYMENT CLOSES IN'}
          </small>
          <b>
            {s.finished ? 'VICTORY' : `00:${String(time).padStart(2, '0')}`}
          </b>
        </div>
        <div className="army red">
          <div>
            <small>SHORT CORSAIRS</small>
            <strong>
              {short}
              <em>standing</em>
            </strong>
          </div>
          <Shield size={25} />
        </div>
      </div>
      <div className="location">
        THE ASHEN CROSSING <span>{50 - short} CASUALTIES</span>
      </div>
      {s.active && (
        <div className="strike">
          <Swords size={17} />
          <div>
            LONG STRIKE<small>Short soldier down</small>
          </div>
        </div>
      )}
      <div className="battle-callout">
        {s.finished
          ? 'LONG CORSAIRS VICTORIOUS'
          : s.active
            ? 'LONGS ARE GAINING GROUND'
            : 'MUSTER YOUR CORSAIRS'}
      </div>
      <div className="camera-tools">
        {[VolumeX, Plus, Minus, Crosshair, Maximize].map((Icon, i) => (
          <span key={i}>
            <Icon size={15} />
          </span>
        ))}
      </div>
      <div className="price-strip">
        <b>BTC / USD</b>
        <strong>${money(s.price)}</strong>
        <span className="green">
          +{((s.price / EXAMPLE.open - 1) * 100).toFixed(3)}%
        </span>
        <small>
          Round open <b>${money(EXAMPLE.open)}</b>
        </small>
      </div>
    </div>
  );
}
function Command({
  s,
  t,
  scene,
  kind,
}: {
  s: any;
  t: number;
  scene: any;
  kind: string;
}) {
  const pnl = s.finished ? 24.25 : s.active ? 25 * s.multiple - 25 : 0;
  const amountAt = scene.events.find((e: any) => e.target === 'stake')?.at ?? 0;
  const amount =
    s.id === 'deploy' && t < amountAt + 0.25
      ? t < amountAt
        ? '10'
        : t < amountAt + 0.13
          ? '2'
          : '25'
      : '25';
  const action = !s.connected
    ? 'CONNECT WALLET'
    : !s.ready
      ? 'ENABLE ONE-TAP SESSION'
      : s.retreated
        ? 'ENTRY LOCKED'
        : s.finished
          ? 'CLAIM PAYOUT / REFUND'
          : s.active
            ? 'RETREAT & CASH OUT'
            : s.confirmed
              ? 'DEPLOYMENT CONFIRMED'
              : 'DEPLOY YOUR CORSAIRS';
  return (
    <aside className="command">
      <div className="panel-title">
        <Flag size={17} />
        YOUR COMMAND
      </div>
      <section className="position">
        <div className="eyebrow">YOUR POSITION</div>
        <strong className={`pnl ${pnl < 0 ? 'red' : 'green'}`}>
          {pnl >= 0 ? '+' : '-'}${money(Math.abs(pnl))}
        </strong>
        <p className="pnl-note">
          {s.retreated
            ? 'Realized PnL'
            : s.finished
              ? 'Claimable PnL - 97.00% return'
              : s.active
                ? `Coinbase estimate - ${((pnl / 25) * 100).toFixed(2)}% return`
                : s.confirmed
                  ? 'Reserved for opening mark'
                  : 'Waiting for deployment'}
        </p>
        <div className="position-grid">
          <span>
            Side<b>{s.entered ? 'LONG' : '--'}</b>
          </span>
          <span>
            Entry<b>{s.active || s.finished ? money(EXAMPLE.open) : '--'}</b>
          </span>
          <span>
            Visual mark<b>{s.active || s.finished ? money(s.price) : '--'}</b>
          </span>
          <span>
            Margin<b>{s.entered ? '25.00' : '--'}</b>
          </span>
          <span>
            {s.finished ? 'Claimable' : 'Est. return'}
            <b>{s.entered ? money(25 + pnl) : '--'}</b>
          </span>
          <span>
            Live multiple<b>{s.active ? s.multiple.toFixed(3) + 'x' : '--'}</b>
          </span>
          <span>
            Max return<b>49.25</b>
          </span>
          <span>
            Operator mark
            <b>{s.active || s.finished ? money(s.price - 0.32) : '--'}</b>
          </span>
        </div>
      </section>
      <section className="command-body">
        <div className="session-line">
          <span className="green">
            {s.ready ? 'ONE-TAP SESSION' : 'SESSION REQUIRED'}
          </span>
          <b>{s.entered ? '75.00' : '100.00'} tUSD available</b>
        </div>
        <div className="manage">Manage funds & session</div>
        <small className="round-note">
          {s.entered
            ? 'Round #1 / baseline 50 long : 50 short'
            : 'Empty rounds continue with live Coinbase prices.'}
        </small>
        <div className="eyebrow allegiance">
          {s.active
            ? 'ACTIVE DEPLOYMENT'
            : s.confirmed
              ? 'DEPLOYMENT RESERVED'
              : 'CHOOSE YOUR ALLEGIANCE'}
        </div>
        <div className="side-buttons">
          <button className="long">
            <ArrowUpRight size={20} />
            LONG{s.id === 'deploy' && <Touch x="50%" y="50%" t={t} at={1} />}
          </button>
          <button className="short">
            <ArrowDownRight size={20} />
            SHORT
          </button>
        </div>
        <div className="field-label">
          <b>Deployment</b>
          <small>1 tUSD = 1 soldier</small>
        </div>
        <div className="stake">
          <span>$</span>
          <b>{amount}</b>
          <small>tUSD</small>
        </div>
        <div className="presets">
          {[10, 25, 50, 100].map((v) => (
            <span key={v} className={v === 25 ? 'selected' : ''}>
              ${v}
            </span>
          ))}
        </div>
        <div className="terms">
          <span>
            WIN <b>1.97x</b>
          </span>
          <span>
            DRAW <b>0.97x</b>
          </span>
        </div>
        <div className="reinforcements">
          <Users size={15} />
          <span>Your reinforcements</span>
          <b>25 soldiers</b>
        </div>
        <button className={`deploy ${s.active ? 'retreat' : ''}`}>
          <Swords size={18} />
          {action}
          {['deploy', 'retreat', 'payout'].includes(s.id) && (
            <Touch x="50%" y="50%" t={t} at={s.tapAt} />
          )}
        </button>
        <p className="feedback">
          {s.retreated
            ? 'Retreat confirmed on Monad.'
            : s.finished && t > s.tapAt
              ? 'Confirm the transaction in your wallet.'
              : s.confirmed
                ? 'Deployment confirmed on Monad.'
                : ''}
        </p>
      </section>
    </aside>
  );
}
export function Product({
  scene,
  t,
  kind,
  portrait,
}: {
  scene: any;
  t: number;
  kind: string;
  portrait: boolean;
}) {
  const s = stateFor(scene, t, kind),
    wallet = ['fund', 'session'].includes(s.id);
  const focus = scene.focus;
  const u = Math.min(1, t / 1.4),
    e = u * u * (3 - 2 * u);
  const zoom = portrait
    ? 1
    : focus === 'command' || focus === 'position'
      ? 1.14
      : 1;
  const shift = portrait
    ? focus === 'command' || focus === 'position'
      ? -325
      : 0
    : 0;
  const style = portrait
    ? { transform: `translateY(${shift * e}px)` }
    : {
        transform: `scale(${1 + (zoom - 1) * e})`,
        transformOrigin: '100% 100%',
      };
  return (
    <div className={`device ${portrait ? 'phone' : 'browser'}`}>
      <div className="device-bar">
        {portrait ? (
          <>
            <span>9:41</span>
            <i />
            <span>100%</span>
          </>
        ) : (
          <>
            <div className="traffic">
              <i />
              <i />
              <i />
            </div>
            <span className="url">traderift.up.railway.app</span>
            <Maximize size={13} />
          </>
        )}
      </div>
      <div className="device-screen">
        <div
          className={`product ${portrait ? 'mobile' : ''}`}
          style={wallet ? {} : style}
        >
          <header className="product-header">
            <Logo size={28} />
            <div className="modes">
              <span className="chosen">Monad</span>
              <span>Practice</span>
            </div>
            <nav>
              <span>Battlefield</span>
              <span>Leaderboard</span>
              <span>Battle history</span>
            </nav>
            <div className="account">
              <small className="green">
                {s.active
                  ? 'BATTLE LIVE'
                  : s.finished
                    ? 'SETTLING'
                    : 'ENTRY OPEN'}
              </small>
              <button>
                <Wallet size={14} />
                {s.connected ? '0x1111...1111' : 'Connect wallet'}
                {s.id === 'connect' && (
                  <Touch
                    x="50%"
                    y="50%"
                    t={t}
                    at={kind === 'pitch' ? 2.3 : 1.8}
                  />
                )}
              </button>
            </div>
          </header>
          <div className="markets">
            <div className="market selected">
              <b>
                BTC <small>/ USD</small>
              </b>
              <span>${money(s.price)}</span>
            </div>
            <div className="market">
              <b>
                ETH <small>/ USD</small>
              </b>
              <span>$2,515.17</span>
            </div>
            <div className="market">
              <b>
                MON <small>/ USD</small>
              </b>
              <span>$0.024913</span>
            </div>
            <small className="feed">
              <i />
              COINBASE LIVE <span>0s ago</span>
            </small>
          </div>
          <div className="arena-layout">
            <Arena s={s} t={t} />
            <Command s={s} t={t} scene={scene} kind={kind} />
          </div>
        </div>
        {wallet && <WalletDialog s={s} t={t} kind={kind} scene={scene} />}
      </div>
    </div>
  );
}
