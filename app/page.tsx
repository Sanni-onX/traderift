'use client';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Crosshair,
  Flag,
  Maximize,
  Minus,
  Pause,
  Play,
  Plus,
  Shield,
  Wallet,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import Battlefield from './battlefield';
import { MARKETS, freshQuote, formatPrice, type Market } from '@/lib/markets';
import { useMarkets } from '@/lib/use-markets';
import { useDemo } from '@/lib/use-demo';
import { useChainArena } from '@/lib/use-chain-arena';
import {
  marketBias,
  neutralBias,
  projectBattle,
  type Bias,
} from '@/lib/chain-battle';
import { WalletPanel } from './wallet-panel';
import { EMPTY_STATS, type CombatStats } from '@/lib/combat';
import {
  advance,
  advanceLive,
  applyLiveQuote,
  createRound,
  deploy,
  closePosition,
  standings,
  totals,
  ROUND_SECONDS,
  BREAK_SECONDS,
  startBattle,
  finishRound,
  cashoutValue,
  positionReturn,
  DRAW_RETURN_MULTIPLE,
  WIN_RETURN_MULTIPLE,
  type Round,
  type Side,
  type Scenario,
} from '@/lib/arena';
const money = (n: number) => '$' + n.toFixed(2);
const signed = (n: number) =>
  (n >= 0 ? '+' : '-') + '$' + Math.abs(n).toFixed(2);
const time = (n: number) =>
  `${Math.floor(n / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(n % 60)
    .toString()
    .padStart(2, '0')}`;

function AnimatedPrice({ value, market }: { value: number; market: Market }) {
  const node = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const sample = () => {
      const element = node.current;
      if (element) {
        element.dataset.priceTick = String(Date.now());
        element.classList.remove('price-tick');
        void element.offsetWidth;
        element.classList.add('price-tick');
      }
    };
    sample();
    const ticker = window.setInterval(sample, 1000);
    return () => clearInterval(ticker);
  }, []);
  useEffect(() => {
    if (node.current) node.current.dataset.priceUpdate = String(Date.now());
  }, [value, market]);
  return (
    <span className="live-price" ref={node}>
      {formatPrice(value, market)}
    </span>
  );
}

export default function Home() {
  return <BattlefieldGame practice={false} />;
}

export function BattlefieldGame({ practice }: { practice: boolean }) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [paperRound, setRound] = useState<Round>(() =>
    createRound(ROUND_SECONDS, 1, 'BTC', 'live'),
  );
  const { quotes, now } = useMarkets();
  const [market, setMarket] = useState<Market>('BTC');
  const chain = useChainArena(!practice, market);
  const round = practice
    ? paperRound
    : projectBattle(
        chain.current,
        market,
        chain.now,
        quotes[market]?.price ?? 0,
        chain.position,
      );
  const [walletOpen, setWalletOpen] = useState(false);
  const tape = useRef<Partial<Record<Market, { at: number; price: number }[]>>>(
    {},
  );
  const biases = useRef(new Map<string, Bias>());
  useEffect(() => {
    for (const pair of MARKETS) {
      const quote = quotes[pair];
      if (!freshQuote(quote, Date.now())) continue;
      const samples = tape.current[pair] ?? [];
      if (samples[samples.length - 1]?.at !== quote.tradeAt)
        samples.push({ at: quote.tradeAt, price: quote.price });
      tape.current[pair] = samples
        .filter((s) => s.at >= Date.now() - 60000)
        .slice(-600);
    }
  }, [quotes]);
  let bias = biases.current.get(round.id) ?? neutralBias;
  if (!practice && (round.phase === 'lobby' || !biases.current.has(round.id))) {
    bias = marketBias(
      (tape.current[market] ?? [])
        .filter((s) => s.at < round.entryDeadline)
        .map((s) => s.price),
    );
    biases.current.set(round.id, bias);
  }
  const quoteRef = useRef(quotes);
  quoteRef.current = quotes;
  const [combat, setCombat] = useState<CombatStats>(EMPTY_STATS);
  const quote = quotes[round.market];
  const quoteFresh = freshQuote(quote, now);
  const live = round.mode === 'live';
  const lobby = round.phase === 'lobby';
  const entryOpen =
    lobby &&
    (now || Date.now()) < round.entryDeadline &&
    (practice ||
      (!!chain.current &&
        !chain.current.cancelled &&
        !chain.stale &&
        !chain.error));
  const tradeReady = !practice
    ? !!chain.current &&
      !chain.stale &&
      !chain.error &&
      (lobby
        ? entryOpen
        : round.open > 0 && chain.now - chain.current.markAt <= 2)
    : lobby
      ? entryOpen
      : !live || (quoteFresh && round.open > 0);
  const [side, setSide] = useState<Side>('long');
  const [amount, setAmount] = useState('25');
  const [bankroll, setBankroll] = useState(250);
  const [paused, setPaused] = useState(false);
  const [scenario, setScenario] = useState<Scenario>('battle');
  const [sound, setSound] = useState(false);
  const [camera, setCamera] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [modal, setModal] = useState<'history' | null>(null);
  const [history, setHistory] = useState<Round[]>([]);
  const [notice, setNotice] = useState('');
  const [boardTab, setBoardTab] = useState<'all' | Side>('all');
  const [boardView, setBoardView] = useState<'friends' | 'round'>(
    practice ? 'friends' : 'round',
  );
  const [name, setName] = useState('');
  const [signupError, setSignupError] = useState('');
  const [joining, setJoining] = useState(false);
  const [showSignup, setShowSignup] = useState(false);
  const demo = useDemo(round, practice);
  const audio = useRef<AudioContext | null>(null);
  const arenaRef = useRef<HTMLDivElement>(null);
  const lastFinished = useRef('');
  const roundRef = useRef(round);
  const bankrollRef = useRef(bankroll);
  roundRef.current = round;
  bankrollRef.current = bankroll;
  useEffect(() => {
    const context = (
      document as Document & {
        modelContext?: {
          registerTool(
            tool: unknown,
            options: { signal: AbortSignal },
          ): void | Promise<void>;
        };
      }
    ).modelContext;
    if (!context?.registerTool || !practice) return;
    const lifecycle = new AbortController();
    const tool = {
      name: 'get_battle_state',
      description:
        'Read the current simulated TradeRift round, army totals, player positions, and PnL leaderboard. No real trading or wallet connection.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, untrustedContentHint: false },
      execute(input: unknown) {
        if (
          !input ||
          typeof input !== 'object' ||
          Array.isArray(input) ||
          Object.keys(input).length
        )
          throw new Error('Expected an empty object');
        const r = roundRef.current;
        const active = r.positions.find((p) => p.id === 'you' && !p.closed);
        const player = standings(r).find((p) => p.id === 'you');
        return {
          round: r.number,
          elapsed: r.elapsed,
          duration: r.duration,
          price: r.price,
          open: r.open,
          armies: totals(r),
          leaderboard: standings(r),
          mode: r.mode,
          market: r.market,
          quoteAt: r.quoteAt,
          settled: r.settled,
          phase: r.phase,
          entryDeadline: r.entryDeadline,
          account: {
            balance: bankrollRef.current,
            available: Math.max(0, bankrollRef.current - (active?.size ?? 0)),
            equity: bankrollRef.current + (active ? (player?.pnl ?? 0) : 0),
          },
        };
      },
    };
    try {
      void Promise.resolve(
        context.registerTool(tool, { signal: lifecycle.signal }),
      ).catch(() => {});
    } catch {
      /* Optional browser API. The arena works without it. */
    }
    return () => lifecycle.abort();
  }, []);
  const counts = practice
    ? totals(round)
    : {
        long:
          bias.long + Math.floor(Number(chain.current?.longMargin ?? 0n) / 1e6),
        short:
          bias.short +
          Math.floor(Number(chain.current?.shortMargin ?? 0n) / 1e6),
      };
  const lastCounts = useRef(counts);
  const change = round.open > 0 ? (round.price / round.open - 1) * 100 : 0;
  const chainValue =
    Number(
      chain.current && !chain.current.openPrice && !round.settled
        ? (chain.position?.[0] ?? 0n)
        : round.settled
          ? chain.payout
          : chain.preview,
    ) / 1e6;
  const leaders = practice
    ? standings(round)
    : round.positions
        .map((p) => ({
          ...p,
          name: chain.address
            ? `${chain.address.slice(0, 6)}...${chain.address.slice(-4)}`
            : 'Your wallet',
          value: lobby ? p.size : chainValue,
          pnl: lobby ? 0 : chainValue - p.size,
        }))
        .filter((p) => !p.closed);
  const mine = leaders.find((p) => p.id === 'you');
  const position = round.positions.find((p) => p.id === 'you' && !p.closed);
  const finished = round.settled;
  const resolving = practice
    ? round.phase === 'resolving'
    : round.settled && !chain.current?.cancelled;
  const breakRemaining = Math.max(
    0,
    Math.min(
      practice ? BREAK_SECONDS : Number.POSITIVE_INFINITY,
      Math.ceil((round.entryDeadline - (now || Date.now())) / 1000),
    ),
  );
  const awaitingSettlement = !finished && round.elapsed >= round.duration;
  const waitingForRound = !practice && !chain.current;
  const canPrepare = !practice && waitingForRound && !chain.queued;
  if (round.phase === 'lobby' || round.phase === 'battle') {
    lastCounts.current = counts;
  }
  const visualCounts = resolving || finished ? lastCounts.current : counts;
  const winner: Side | null =
    change === 0 || (!practice && chain.current?.cancelled)
      ? null
      : change > 0
        ? 'long'
        : 'short';
  const cash = practice
    ? Math.max(0, bankroll - (position?.size ?? 0))
    : Number(chain.credits) / 1e6;
  const equity = practice
    ? bankroll + (position ? (mine?.pnl ?? 0) : 0)
    : cash + (position ? (lobby ? position.size : chainValue) : 0);
  const positionRoi = !practice
    ? position?.size
      ? (chainValue / position.size - 1) * 100
      : 0
    : position
      ? positionReturn(position, round.price, round.elapsed, round.duration)
      : 0;
  const liveCashout = !practice
    ? chainValue
    : position
      ? cashoutValue(position, round.price, round.elapsed, round.duration)
      : 0;
  const creditedPositions = useRef(new Set<string>());
  useEffect(() => {
    if (practice) return;
    if (chain.selected !== undefined && chain.current?.id !== chain.selected) {
      chain.setSelected(undefined);
      return;
    }
    if (!chain.current) return;
    if (chain.selected === undefined && !finished && !awaitingSettlement) {
      chain.setSelected(chain.current.id);
    } else if (
      chain.selected === chain.current.id &&
      finished &&
      !position &&
      (chain.current.cancelled ||
        !winner ||
        (winner === 'long' ? combat.shortAlive : combat.longAlive) === 0)
    ) {
      chain.setSelected(undefined);
    }
  }, [
    practice,
    chain.current?.id,
    chain.selected,
    finished,
    awaitingSettlement,
    !!position,
    winner,
    combat.longAlive,
    combat.shortAlive,
  ]);
  const validAmount =
    Number(amount) > 0 &&
    Number.isFinite(Number(amount)) &&
    Number(amount) <= (practice ? Math.min(250, cash) : cash) &&
    Number.isInteger(Number(amount));
  useEffect(() => {
    if (!practice || (!live && paused) || finished) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setRound((r) =>
        r.phase === 'lobby'
          ? startBattle(
              r.mode === 'live'
                ? applyLiveQuote(r, quoteRef.current[r.market], Date.now())
                : r,
              Date.now(),
              quoteRef.current[r.market],
            )
          : r.mode === 'live'
            ? advanceLive(r, dt, quoteRef.current[r.market], Date.now())
            : advance(r, dt, scenario),
      );
    }, 100);
    return () => clearInterval(id);
  }, [practice, paused, finished, scenario, live, round.id]);
  useEffect(() => {
    if (!practice || !live || !quote) return;
    setRound((r) => applyLiveQuote(r, quote, Date.now()));
  }, [practice, live, quote]);
  useEffect(() => {
    if (!practice || !resolving) return;
    if (!winner) {
      const timer = setTimeout(() => setRound((r) => finishRound(r)), 900);
      return () => clearTimeout(timer);
    }
    const loserAlive = winner === 'long' ? combat.shortAlive : combat.longAlive;
    if (loserAlive > 0) return;
    const timer = setTimeout(() => setRound((r) => finishRound(r)), 900);
    return () => clearTimeout(timer);
  }, [practice, resolving, winner, combat.longAlive, combat.shortAlive]);
  useEffect(() => {
    const closed = round.positions.find((p) => p.id === 'you' && p.closed);
    if (!practice) return;
    if (!closed || creditedPositions.current.has(round.id)) return;
    creditedPositions.current.add(round.id);
    setBankroll((value) => Math.max(0, value + (closed.realized ?? 0)));
  }, [round]);
  useEffect(() => {
    if (practice && finished && lastFinished.current !== round.id) {
      lastFinished.current = round.id;
      setHistory((h) => [round, ...h].slice(0, 10));
      setRound(
        createRound(ROUND_SECONDS, round.number + 1, round.market, round.mode),
      );
      setCombat(EMPTY_STATS);
      setPaused(false);
      setModal(null);
      setNotice(
        `${round.price > round.open ? 'Long Corsairs win' : round.price < round.open ? 'Short Corsairs win' : 'Draw'}. Next deployment is open.`,
      );
    }
  }, [finished, round]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!modal) return;
    const before = document.activeElement as HTMLElement;
    const node = document.querySelector<HTMLDialogElement>('dialog');
    node?.showModal();
    return () => {
      node?.close();
      before?.focus();
    };
  }, [modal]);
  function tone(freq = 180) {
    if (!sound) return;
    audio.current ??= new AudioContext();
    void audio.current.resume();
    const oscillator = audio.current.createOscillator();
    const gain = audio.current.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(freq, audio.current.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(
      freq / 2,
      audio.current.currentTime + 0.25,
    );
    gain.gain.setValueAtTime(0.08, audio.current.currentTime);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      audio.current.currentTime + 0.3,
    );
    oscillator.connect(gain);
    gain.connect(audio.current.destination);
    oscillator.start();
    oscillator.stop(audio.current.currentTime + 0.3);
  }
  function enter() {
    if (!practice) {
      if (!chain.address) {
        setWalletOpen(true);
        return;
      }
      void chain.run(waitingForRound ? 'Preparing round' : 'Deployment', () =>
        waitingForRound
          ? chain.requestRound(side, amount)
          : chain.trade('enter', side, amount),
      );
      return;
    }
    if (!demo.guest) {
      setShowSignup(true);
      return;
    }
    if (
      !validAmount ||
      !entryOpen ||
      position ||
      finished ||
      awaitingSettlement ||
      !tradeReady
    )
      return;
    setRound((r) => deploy(r, side, Number(amount), Date.now(), bankroll));
    tone(side === 'long' ? 340 : 220);
    setNotice(`${amount} Corsairs deployed to the ${side} side`);
  }
  function exitPosition() {
    if (!practice) {
      if (
        chain.current &&
        (finished || chain.pending.some((r) => r.id === chain.current?.id))
      )
        void chain.run('Payout claim', () => chain.claim(chain.current!));
      else
        void chain.run('Retreat', () => chain.trade('retreat', side, amount));
      return;
    }
    if (!tradeReady || awaitingSettlement) return;
    setRound((r) => {
      if (
        r.phase !== 'lobby' &&
        r.mode === 'live' &&
        !freshQuote(quoteRef.current[r.market])
      )
        return r;
      return closePosition(
        r.mode === 'live'
          ? applyLiveQuote(r, quoteRef.current[r.market], Date.now())
          : r,
        'you',
      );
    });
    tone(440);
    setNotice(
      lobby
        ? 'Deployment cancelled.'
        : `Retreat accepted. ${money(liveCashout)} returned.`,
    );
  }
  function restart(
    market: Market = round.market,
    mode: Round['mode'] = round.mode,
  ) {
    if (!practice) {
      if (chain.queued || chain.busy) {
        setNotice('Wait for your deployment before changing arenas.');
        return;
      }
      if (position && !finished) return;
      setMarket(market);
      chain.setSelected(undefined);
      setCombat(EMPTY_STATS);
      return;
    }
    if (!entryOpen || position) return;
    setRound({
      ...createRound(ROUND_SECONDS, round.number, market, mode),
      entryDeadline: round.entryDeadline,
    });
    setCombat(EMPTY_STATS);
    setPaused(false);
    setModal(null);
    setNotice('Arena selected');
  }
  return (
    <main data-game-ready={hydrated} data-round-id={round.id}>
      {practice && demo.ready && (showSignup || !demo.guest) && (
        <div className="guest-overlay">
          <form
            className="guest-panel"
            onSubmit={async (event) => {
              event.preventDefault();
              setJoining(true);
              setSignupError('');
              try {
                await demo.signup(name);
                setShowSignup(false);
                setRound(
                  createRound(ROUND_SECONDS, 1, round.market, round.mode),
                );
              } catch (error) {
                setSignupError(
                  error instanceof Error ? error.message : 'Could not join.',
                );
              } finally {
                setJoining(false);
              }
            }}
          >
            <Swords size={25} />
            <h2>Enter the battleground</h2>
            <p>
              Pick a username to appear on the live friends leaderboard. No
              wallet or password needed for this paper-trading demo.
            </p>
            <label htmlFor="guest-name">Username</label>
            <input
              id="guest-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="nickname"
              maxLength={18}
              pattern="[A-Za-z0-9_]{3,18}"
              placeholder="Your commander name"
              required
              autoFocus
            />
            {signupError && (
              <span className="guest-error" role="alert">
                {signupError}
              </span>
            )}
            <button className="guest-join" disabled={joining}>
              {joining ? 'Joining...' : 'Join battle'}
            </button>
            <small>
              Scores are shared demo results reported by each browser, not
              verified trades.
            </small>
          </form>
        </div>
      )}
      <header className="topbar">
        <a href="/" className="wordmark">
          <span className="brand-mark">
            <Swords size={24} />
          </span>
          TRADE<span>RIFT</span>
        </a>
        <nav aria-label="Main navigation">
          <button
            className="nav-active"
            onClick={() =>
              arenaRef.current?.scrollIntoView({ behavior: 'smooth' })
            }
          >
            <Swords size={15} /> Battlefield
          </button>
          <button
            onClick={() =>
              document
                .getElementById('leaderboard')
                ?.scrollIntoView({ behavior: 'smooth' })
            }
          >
            <Trophy size={15} /> Leaderboard
          </button>
          <button onClick={() => setModal('history')}>Battle history</button>
          <a className="chain-nav" href={practice ? '/' : '/practice'}>
            <Wallet size={15} /> {practice ? 'Monad game' : 'Practice'}
          </a>
        </nav>
        <div className="account">
          <span className="demo-tag">
            <span /> {practice ? 'PAPER TRADING' : 'MONAD TESTNET'}
          </span>
          <span className="balance">
            {money(equity)} <small>equity</small>
          </span>
          <button
            className="mobile-history"
            title="Battle history"
            aria-label="Battle history"
            onClick={() => setModal('history')}
          >
            <Trophy size={16} />
          </button>
          {practice ? (
            <button
              className="avatar guest-avatar"
              title={
                demo.guest ? `Playing as ${demo.guest.username}` : 'Join demo'
              }
              onClick={() => setShowSignup(true)}
            >
              {demo.guest?.username.slice(0, 1).toUpperCase() ?? 'Y'}
            </button>
          ) : (
            <button
              className="battle-wallet"
              disabled={!hydrated}
              onClick={() => setWalletOpen(true)}
            >
              <Wallet size={15} />
              {chain.address
                ? `${chain.address.slice(0, 6)}...${chain.address.slice(-4)}`
                : 'Connect wallet'}
            </button>
          )}
        </div>
      </header>
      <section className="arena-title">
        <div>
          <div className="eyebrow">THUNDERSTEPPE / SEASON 01</div>
          <h1>
            {round.market} Battleground <span>01</span>
          </h1>
        </div>
        <div className="match-info">
          <div className="battle-mode" role="group" aria-label="Game mode">
            <a href="/" aria-current={!practice ? 'page' : undefined}>
              <Swords size={13} /> Monad
            </a>
            <a href="/practice" aria-current={practice ? 'page' : undefined}>
              <Flag size={13} /> Practice
            </a>
          </div>
          <span>
            <Users size={14} /> {new Set(round.positions.map((p) => p.id)).size}{' '}
            {practice ? 'commanders' : 'connected commander'}
          </span>
          <span className="status-dot">
            {awaitingSettlement
              ? resolving
                ? winner
                  ? 'LAST ARMY STANDING'
                  : 'STALEMATE'
                : 'AWAITING LIVE CLOSE'
              : !practice && !chain.current
                ? chain.queued
                  ? 'PREPARING ROUND'
                  : chain.operatorOnline
                    ? 'AWAITING DEPLOYMENT'
                    : 'OPERATOR UNAVAILABLE'
                : lobby
                  ? entryOpen
                    ? 'DEPLOYMENT OPEN'
                    : 'WAITING FOR OPENING MARK'
                  : !tradeReady
                    ? practice
                      ? 'CONNECTING PRICE FEED'
                      : chain.stale
                        ? 'MONAD RECONNECTING'
                        : 'WAITING FOR OPERATOR MARK'
                    : finished
                      ? 'BATTLE ENDED'
                      : paused
                        ? 'PAUSED'
                        : 'BATTLE IN PROGRESS'}
          </span>
        </div>
      </section>
      <section className="market-bar" aria-label="Live markets">
        <div
          className="market-tabs"
          role="group"
          aria-label="Select trading pair"
        >
          {MARKETS.map((m) => (
            <button
              key={m}
              aria-pressed={round.market === m}
              disabled={
                practice ? !!position || !entryOpen : !!position && !finished
              }
              onClick={() => restart(m)}
              className={round.market === m ? 'active' : ''}
            >
              <strong>
                {m}
                <span> / USD</span>
              </strong>
              <b>
                <AnimatedPrice value={quotes[m]?.price ?? 0} market={m} />
              </b>
              <i className={freshQuote(quotes[m], now) ? 'connected' : ''} />
            </button>
          ))}
        </div>
        <div
          className={`feed-status ${quoteFresh ? 'connected' : ''}`}
          title={
            quote
              ? `Coinbase ${quote.priceKind === 'last' ? 'last trade' : 'price'} #${quote.blockNumber.toLocaleString()}. ${practice ? 'Simulated funds.' : 'Monad operator marks determine payouts.'}`
              : 'Connecting to Coinbase.'
          }
        >
          <i />
          {quoteFresh
            ? 'COINBASE LIVE'
            : quote
              ? 'FEED STALE / RECONNECTING'
              : 'CONNECTING TO COINBASE'}
          <span>
            {quote
              ? `${Math.max(0, Math.floor((now - quote.tradeAt) / 1000))}s ago`
              : ''}
          </span>
        </div>
      </section>
      <div className="arena-layout" ref={arenaRef}>
        <section
          className="battle-stage"
          aria-label="Animated long versus short battlefield"
        >
          <Battlefield
            key={round.id}
            staging={lobby || (!practice && !round.open)}
            price={round.price}
            progress={round.elapsed / round.duration}
            onCombatUpdate={setCombat}
            longs={visualCounts.long}
            shorts={visualCounts.short}
            change={change}
            momentum={round.momentum}
            paused={
              (!live && paused) || (!lobby && live && !quoteFresh && !finished)
            }
            resolving={resolving}
            winner={winner}
            cameraMode={camera}
            zoom={zoom}
          />
          <div className="battle-vignette" />
          <div className="battle-hud">
            <div className="army-hud long">
              <span className="crest">
                <Shield />
              </span>
              <div>
                <small>LONG CORSAIRS</small>
                <strong>
                  {combat.longAlive}
                  <span> standing</span>
                </strong>
                <span>
                  {visualCounts.long} deployed /{' '}
                  <b className="casualty-count">{combat.longDead} fallen</b>
                </span>
              </div>
            </div>
            <div className="round-clock">
              <small>
                {waitingForRound
                  ? chain.queued
                    ? 'PREPARING ROUND'
                    : chain.operatorOnline
                      ? 'AWAITING DEPLOYMENT'
                      : 'OPERATOR UNAVAILABLE'
                  : awaitingSettlement && !resolving
                    ? 'CONFIRMING CLOSE'
                    : lobby
                      ? 'DEPLOYMENT CLOSES IN'
                      : resolving
                        ? winner
                          ? 'FINAL ELIMINATION'
                          : 'DRAW SETTLEMENT'
                        : `ROUND ${round.number.toString().padStart(3, '0')}`}
              </small>
              <strong
                className={
                  !lobby &&
                  !resolving &&
                  !finished &&
                  round.duration - round.elapsed < 20
                    ? 'urgent'
                    : ''
                }
              >
                {waitingForRound || (awaitingSettlement && !resolving)
                  ? '--:--'
                  : resolving
                    ? winner
                      ? `${winner === 'long' ? combat.shortAlive : combat.longAlive} LEFT`
                      : '0.97x'
                    : time(
                        lobby
                          ? breakRemaining
                          : Math.max(0, round.duration - round.elapsed),
                      )}
              </strong>
              <div className="clock-progress">
                <i
                  style={{
                    width: `${100 * (waitingForRound ? 0 : lobby ? Math.min(1, breakRemaining / BREAK_SECONDS) : resolving ? (winner ? (winner === 'long' ? combat.shortAlive / Math.max(1, visualCounts.short) : combat.longAlive / Math.max(1, visualCounts.long)) : 0) : 1 - round.elapsed / round.duration)}%`,
                  }}
                />
              </div>
            </div>
            <div className="army-hud short">
              <div>
                <small>SHORT CORSAIRS</small>
                <strong>
                  {combat.shortAlive}
                  <span> standing</span>
                </strong>
                <span>
                  {visualCounts.short} deployed /{' '}
                  <b className="casualty-count">{combat.shortDead} fallen</b>
                </span>
              </div>
              <span className="crest">
                <Shield />
              </span>
            </div>
          </div>
          <div className="battle-location">
            <Crosshair size={12} /> THE ASHEN CROSSING{' '}
            <span>{combat.kills} CASUALTIES</span>
          </div>
          {combat.lastKill && (
            <div
              className={`kill-callout ${combat.lastKill}`}
              key={combat.lastKill}
            >
              <Swords size={15} />
              {combat.lastKill === 'long' ? 'LONG STRIKE' : 'SHORT STRIKE'}
              <span>
                {combat.lastKill === 'long'
                  ? 'Short soldier down'
                  : 'Long soldier down'}
              </span>
            </div>
          )}
          <div className="frontline-label">
            <span className={change >= 0 ? 'long' : 'short'}>
              {lobby
                ? 'MUSTER YOUR CORSAIRS'
                : resolving
                  ? winner
                    ? `${winner.toUpperCase()}S: ELIMINATE EVERY ${winner === 'long' ? 'SHORT' : 'LONG'}`
                    : 'STALEMATE: BOTH CREWS WITHDRAW'
                  : finished
                    ? winner
                      ? `${winner.toUpperCase()} CORSAIRS VICTORIOUS`
                      : 'STALEMATE'
                    : Math.abs(change) < 0.015
                      ? 'THE ARMIES COLLIDE'
                      : change > 0
                        ? 'LONGS ARE GAINING GROUND'
                        : 'SHORTS ARE GAINING GROUND'}
            </span>
          </div>
          <div className="camera-tools">
            <Button
              variant="ghost"
              size="icon"
              title={sound ? 'Mute sound' : 'Enable action sounds'}
              aria-label={sound ? 'Mute sound' : 'Enable action sounds'}
              onClick={() => setSound(!sound)}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </Button>
            <span />
            <Button
              variant="ghost"
              size="icon"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => setZoom((v) => Math.min(1.45, v + 0.15))}
            >
              <Plus />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => setZoom((v) => Math.max(0.7, v - 0.15))}
            >
              <Minus />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Change camera angle"
              aria-label="Change camera angle"
              onClick={() => setCamera((v) => (v + 1) % 3)}
            >
              <Crosshair />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Fullscreen battlefield"
              aria-label="Fullscreen battlefield"
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else
                  void arenaRef.current
                    ?.requestFullscreen()
                    .catch(() =>
                      setNotice('Fullscreen is unavailable in this browser'),
                    );
              }}
            >
              <Maximize />
            </Button>
          </div>
          <div className="price-strip">
            <div>
              <span className="market-symbol">{round.market.slice(0, 1)}</span>
              <strong>{round.market} / USD</strong>
              <span className="market-price">
                <AnimatedPrice value={round.price} market={round.market} />
              </span>
              <span className={change >= 0 ? 'long' : 'short'}>
                {change >= 0 ? '+' : ''}
                {change.toFixed(3)}%
              </span>
            </div>
            <span className="opening">
              Round open{' '}
              <b>
                {round.open > 0
                  ? formatPrice(round.open, round.market)
                  : 'Pending'}
              </b>
            </span>
          </div>
        </section>
        <aside className="command-panel">
          <div className="panel-heading">
            <span>
              <Flag size={16} /> YOUR COMMAND
            </span>
            <span className="panel-number">01</span>
          </div>
          <div className="command-body">
            {!practice && (
              <div className="chain-battle-status" role="status">
                <span>
                  <Shield size={14} />{' '}
                  {chain.sessionReady ? 'ONE-TAP SESSION' : 'WALLET SIGNING'}
                </span>
                <strong>{money(cash)} tUSD available</strong>
                <button onClick={() => setWalletOpen(true)}>
                  Manage funds & session
                </button>
                <small>
                  {chain.error ||
                    chain.busy ||
                    chain.message ||
                    (waitingForRound
                      ? chain.queued
                        ? 'Preparing your Monad lobby. No stake has been taken yet.'
                        : chain.operatorOnline
                          ? 'Ready for a player-triggered Monad round.'
                          : chain.operatorReason
                      : undefined) ||
                    chain.busy ||
                    chain.message ||
                    (!chain.current
                      ? 'Waiting for scheduled Monad rounds'
                      : `Round #${chain.current.id} / baseline ${bias.long} long : ${bias.short} short`)}
                </small>
              </div>
            )}
            <div className="eyebrow">
              {position
                ? lobby
                  ? 'DEPLOYMENT RESERVED'
                  : 'ACTIVE DEPLOYMENT'
                : entryOpen
                  ? 'CHOOSE YOUR ALLEGIANCE'
                  : waitingForRound
                    ? 'PREPARE DEPLOYMENT'
                    : 'SPECTATING THIS ROUND'}
            </div>
            <div
              className="side-selector"
              role="group"
              aria-label="Choose side"
            >
              <button
                className={side === 'long' ? 'selected long' : ''}
                aria-pressed={side === 'long'}
                disabled={
                  !!position || chain.queued || (!entryOpen && !canPrepare)
                }
                onClick={() => setSide('long')}
              >
                <ArrowUpRight size={22} />
                <span>LONG</span>
              </button>
              <button
                className={side === 'short' ? 'selected short' : ''}
                aria-pressed={side === 'short'}
                disabled={
                  !!position || chain.queued || (!entryOpen && !canPrepare)
                }
                onClick={() => setSide('short')}
              >
                <ArrowDownRight size={22} />
                <span>SHORT</span>
              </button>
            </div>
            <label className="field-label" htmlFor="amount">
              Deployment <span>1 {practice ? 'USD' : 'tUSD'} = 1 soldier</span>
            </label>
            <div className="amount-field">
              <span>$</span>
              <input
                id="amount"
                aria-label={
                  practice ? 'Deployment amount in demo USD' : 'Stake in tUSD'
                }
                type="number"
                min="1"
                max={Math.floor(practice ? Math.min(250, cash) : cash)}
                step="1"
                value={amount}
                disabled={
                  !!position || chain.queued || (!entryOpen && !canPrepare)
                }
                onChange={(e) => setAmount(e.target.value)}
              />
              <span>{practice ? 'USD' : 'tUSD'}</span>
            </div>
            <div className="presets">
              {[10, 25, 50, 100].map((n) => (
                <button
                  key={n}
                  disabled={
                    !!position || chain.queued || (!entryOpen && !canPrepare)
                  }
                  className={amount === String(n) ? 'active' : ''}
                  onClick={() => setAmount(String(n))}
                >
                  ${n}
                </button>
              ))}
            </div>
            <div className="payout-terms">
              <span>
                WIN <b>{WIN_RETURN_MULTIPLE.toFixed(2)}x</b>
              </span>
              <span>
                DRAW <b>{DRAW_RETURN_MULTIPLE.toFixed(2)}x</b>
              </span>
            </div>
            <div className="deployment-summary">
              <span>
                <Users size={14} /> Your reinforcements
              </span>
              <strong>
                {Number(amount) > 0 && Number.isFinite(Number(amount))
                  ? Math.floor(Number(amount))
                  : 0}{' '}
                soldiers
              </strong>
              <small>
                {money(
                  Math.max(
                    0,
                    Number.isFinite(Number(amount)) ? Number(amount) : 0,
                  ) * WIN_RETURN_MULTIPLE,
                )}{' '}
                maximum return
              </small>
            </div>
            <Button
              className={`deploy-button ${position ? 'withdraw' : side}`}
              disabled={
                practice
                  ? finished ||
                    awaitingSettlement ||
                    !tradeReady ||
                    (!position && (!validAmount || !entryOpen))
                  : !!chain.busy ||
                    chain.queued ||
                    (!!chain.address &&
                      (position
                        ? !(
                            finished ||
                            chain.pending.some(
                              (r) => r.id === chain.current?.id,
                            )
                          ) &&
                          (lobby || awaitingSettlement || !tradeReady)
                        : !validAmount ||
                          (!entryOpen &&
                            !(
                              waitingForRound &&
                              chain.operatorOnline &&
                              !chain.stale &&
                              !chain.error
                            ))))
              }
              onClick={position ? exitPosition : enter}
            >
              {position ? <Flag size={18} /> : <Swords size={18} />}{' '}
              {!practice && !chain.address
                ? 'CONNECT WALLET'
                : !practice && chain.busy
                  ? chain.busy.toUpperCase()
                  : !practice && chain.queued
                    ? 'PREPARING ROUND'
                    : !practice && waitingForRound
                      ? 'START ROUND & DEPLOY'
                      : !practice &&
                          position &&
                          (finished ||
                            chain.pending.some(
                              (r) => r.id === chain.current?.id,
                            ))
                        ? 'CLAIM PAYOUT / REFUND'
                        : position
                          ? lobby
                            ? practice
                              ? 'CANCEL DEPLOYMENT'
                              : 'DEPLOYMENT CONFIRMED'
                            : 'RETREAT & CASH OUT'
                          : entryOpen
                            ? 'DEPLOY YOUR CORSAIRS'
                            : 'ENTRY LOCKED'}{' '}
              {!position && entryOpen && <ArrowUpRight size={18} />}
            </Button>
            {!position && !validAmount && (
              <p className="validation" role="alert">
                Enter a whole dollar amount from $1 to $
                {Math.floor(practice ? Math.min(250, cash) : cash)}.
              </p>
            )}
            <p className="demo-note">
              {live ? 'Live Coinbase prices' : 'Practice prices'} <span />
              {practice ? 'Simulated orders' : 'Monad testnet settlement'}
            </p>
          </div>
          <div className="position-section">
            <div className="eyebrow">
              YOUR POSITION {position && <span className="live-pip" />}
            </div>
            <div className="pnl-value">
              <strong className={(mine?.pnl ?? 0) >= 0 ? 'long' : 'short'}>
                {signed(mine?.pnl ?? 0)}
              </strong>
              <span>
                {position && lobby
                  ? 'Reserved for opening mark'
                  : position
                    ? `${practice ? 'Live PnL' : finished ? 'Claimable PnL' : 'Operator mark PnL'} - ${positionRoi >= 0 ? '+' : ''}${positionRoi.toFixed(2)}% return`
                    : mine
                      ? 'Realized PnL'
                      : 'Waiting for deployment'}
              </span>
            </div>
            <div className="position-details">
              <span>
                Side{' '}
                <b className={position?.side}>
                  {position?.side.toUpperCase() ?? '--'}
                </b>
              </span>
              <span>
                Entry{' '}
                <b>
                  {position ? formatPrice(position.entry, round.market) : '--'}
                </b>
              </span>
              <span>
                {!practice ? 'Visual mark' : 'Mark'}{' '}
                <b>
                  {position ? (
                    <AnimatedPrice value={round.price} market={round.market} />
                  ) : (
                    '--'
                  )}
                </b>
              </span>
              {!practice && (
                <span>
                  Operator mark{' '}
                  <b>
                    {chain.current?.markPrice
                      ? formatPrice(
                          Number(chain.current.markPrice) / 1e8,
                          round.market,
                        )
                      : '--'}
                  </b>
                </span>
              )}
              <span>
                Margin <b>{position ? money(position.size) : '--'}</b>
              </span>
              <span>
                {finished && !practice ? 'Claimable' : 'Cash out'}{' '}
                <b>{position ? money(liveCashout) : '--'}</b>
              </span>
              <span>
                Live multiple{' '}
                <b>
                  {position
                    ? `${(liveCashout / position.size).toFixed(2)}x`
                    : '--'}
                </b>
              </span>
              <span>
                Max return{' '}
                <b>
                  {position ? money(position.size * WIN_RETURN_MULTIPLE) : '--'}
                </b>
              </span>
              <span>
                Rank{' '}
                <b>
                  {mine
                    ? '#' + (leaders.findIndex((p) => p.id === 'you') + 1)
                    : '--'}
                </b>
              </span>
            </div>
          </div>
          <div className="arena-controls">
            {!practice ? (
              <>
                <div className="eyebrow">
                  MONAD ROUNDS <span>30 SECONDS</span>
                </div>
                <div className="duration-label">
                  <span>Ambient crew</span>
                  <b>
                    {bias.long} L / {bias.short} S
                  </b>
                </div>
                <div className="duration-label">
                  <span>Operator mark</span>
                  <b>
                    {chain.current?.markAt
                      ? `${Math.max(0, Math.floor(chain.now - chain.current.markAt))}s ago`
                      : 'Pending'}
                  </b>
                </div>
                <button
                  className="battle-wallet"
                  disabled={!!position && !finished && !chain.pending.length}
                  onClick={() => chain.setSelected(undefined)}
                >
                  Watch latest round
                </button>
                {chain.pending.map((r) => (
                  <button
                    className="battle-wallet"
                    key={String(r.id)}
                    disabled={!!chain.busy}
                    onClick={() =>
                      void chain.run('Payout claim', () => chain.claim(r))
                    }
                  >
                    <Flag size={14} /> Claim {r.market} #{String(r.id)}
                  </button>
                ))}
              </>
            ) : (
              <>
                <div className="eyebrow">
                  MATCH CONTROL <span>{live ? 'LIVE MARKET' : 'PRACTICE'}</span>
                </div>
                <select
                  className="mode-select"
                  aria-label="Price mode"
                  value={round.mode}
                  disabled={!!position || !entryOpen}
                  onChange={(e) =>
                    restart(round.market, e.target.value as Round['mode'])
                  }
                >
                  <option value="live">Live Coinbase prices</option>
                  <option value="simulation">Practice scenarios</option>
                </select>
                <div className="sim-row">
                  {!live && (
                    <select
                      aria-label="Market scenario"
                      value={scenario}
                      onChange={(e) => setScenario(e.target.value as Scenario)}
                      disabled={finished}
                    >
                      <option value="battle">Volatile market</option>
                      <option value="rally">Long rally</option>
                      <option value="selloff">Short takeover</option>
                      <option value="flat">Flat market</option>
                    </select>
                  )}
                  {live && (
                    <span className="live-mark-label">
                      {quoteFresh
                        ? `Coinbase trade #${quote.blockNumber.toLocaleString()}`
                        : 'Waiting for fresh Coinbase price'}
                    </span>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={finished || live || lobby}
                    title={paused ? 'Resume round' : 'Pause round'}
                    aria-label={paused ? 'Resume round' : 'Pause round'}
                    onClick={() => setPaused(!paused)}
                  >
                    {paused ? <Play /> : <Pause />}
                  </Button>
                </div>
                <div className="duration-label">
                  <span>Round duration</span>
                  <b>30 seconds</b>
                </div>
                <div className="duration-label">
                  <span>{lobby ? 'Entry window' : 'Between rounds'}</span>
                  <b>{lobby ? time(breakRemaining) : '10 seconds'}</b>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
      <div className="momentum-band">
        <span className="long">
          <ArrowUpRight size={15} /> LONG STRENGTH{' '}
          {Math.round(combat.longStrength)}
        </span>
        <div className="territory-track">
          <i style={{ width: `${combat.longStrength}%` }} />
          <span />
        </div>
        <span className="short">
          {Math.round(combat.shortStrength)} SHORT STRENGTH{' '}
          <ArrowDownRight size={15} />
        </span>
        <b className={change >= 0 ? 'long' : 'short'}>
          {Math.abs(change).toFixed(3)}% {change >= 0 ? 'ABOVE' : 'BELOW'} OPEN
        </b>
      </div>
      <section className="intel-grid">
        <div className="leaderboard" id="leaderboard">
          <div className="section-heading">
            <h2>
              <Trophy size={17} />{' '}
              {boardView === 'friends'
                ? 'Live commanders'
                : 'Round leaderboard'}
            </h2>
            {practice && (
              <div
                className="board-tabs"
                role="group"
                aria-label="Leaderboard view"
              >
                <button
                  aria-pressed={boardView === 'friends'}
                  className={boardView === 'friends' ? 'active' : ''}
                  onClick={() => setBoardView('friends')}
                >
                  Friends
                </button>
                <button
                  aria-pressed={boardView === 'round'}
                  className={boardView === 'round' ? 'active' : ''}
                  onClick={() => setBoardView('round')}
                >
                  Round
                </button>
              </div>
            )}
          </div>
          {boardView === 'friends' ? (
            <>
              <div className="table-wrap">
                <table className="friends-table">
                  <thead>
                    <tr>
                      <th>RANK</th>
                      <th>COMMANDER</th>
                      <th>STATUS</th>
                      <th>ROUNDS</th>
                      <th>WINS</th>
                      <th>LIVE PNL</th>
                      <th>TOTAL PNL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {demo.board.map((friend, index) => (
                      <tr
                        key={friend.username}
                        className={
                          friend.username === demo.guest?.username
                            ? 'your-row'
                            : ''
                        }
                      >
                        <td>
                          <span className={index === 0 ? 'rank first' : 'rank'}>
                            {String(index + 1).padStart(2, '0')}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`commander-avatar ${friend.side ?? 'long'}`}
                          >
                            {friend.username.slice(0, 1).toUpperCase()}
                          </span>
                          <b>{friend.username}</b>
                          {friend.username === demo.guest?.username && (
                            <small className="you-tag">YOU</small>
                          )}
                        </td>
                        <td>
                          <span className={friend.side ?? ''}>
                            {friend.online ? (
                              <span className="live-pip" />
                            ) : null}
                            {friend.status === 'battle'
                              ? `${friend.market} ${friend.side?.toUpperCase()}`
                              : friend.status === 'queued'
                                ? `${friend.market} QUEUED`
                                : friend.status.toUpperCase()}
                          </span>
                        </td>
                        <td>{friend.rounds}</td>
                        <td>{friend.wins}</td>
                        <td className={friend.livePnl >= 0 ? 'long' : 'short'}>
                          {signed(friend.livePnl)}
                        </td>
                        <td
                          className={
                            friend.realizedPnl + friend.livePnl >= 0
                              ? 'long'
                              : 'short'
                          }
                        >
                          {signed(friend.realizedPnl + friend.livePnl)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!demo.board.length && (
                  <div className="board-empty">
                    {demo.error ||
                      'No commanders yet. Share this page and invite a friend.'}
                  </div>
                )}
              </div>
              <div className="table-footer">
                SHARED PAPER-TRADING SCORES{' '}
                <span>
                  {demo.board.filter((friend) => friend.online).length} online{' '}
                  <span className="live-pip" />
                </span>
              </div>
            </>
          ) : (
            <>
              <div
                className="board-tabs"
                role="group"
                aria-label="Filter leaderboard"
              >
                {(['all', 'long', 'short'] as const).map((t) => (
                  <button
                    key={t}
                    aria-pressed={boardTab === t}
                    className={boardTab === t ? 'active' : ''}
                    onClick={() => setBoardTab(t)}
                  >
                    {t === 'all' ? 'All' : t === 'long' ? 'Longs' : 'Shorts'}
                  </button>
                ))}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>RANK</th>
                      <th>COMMANDER</th>
                      <th>CREW</th>
                      <th>MARGIN</th>
                      <th>VALUE</th>
                      <th>NET PNL</th>
                      <th>RETURN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaders
                      .filter((p) => boardTab === 'all' || p.side === boardTab)
                      .map((p) => (
                        <tr
                          key={p.id}
                          className={p.id === 'you' ? 'your-row' : ''}
                        >
                          <td>
                            <span
                              className={
                                leaders.indexOf(p) === 0 ? 'rank first' : 'rank'
                              }
                            >
                              {leaders.indexOf(p) === 0 ? (
                                <Trophy size={13} />
                              ) : (
                                String(leaders.indexOf(p) + 1).padStart(2, '0')
                              )}
                            </span>
                          </td>
                          <td>
                            <span className={`commander-avatar ${p.side}`}>
                              {p.name.slice(0, 1)}
                            </span>
                            <b>{p.name}</b>
                            {p.id === 'you' && (
                              <small className="you-tag">YOU</small>
                            )}
                          </td>
                          <td>
                            <span className={`legion-label ${p.side}`}>
                              {p.side === 'long' ? (
                                <ArrowUpRight size={12} />
                              ) : (
                                <ArrowDownRight size={12} />
                              )}{' '}
                              {p.side.toUpperCase()}
                            </span>
                          </td>
                          <td>{money(p.size)}</td>
                          <td>{money(p.value)}</td>
                          <td className={p.pnl >= 0 ? 'long' : 'short'}>
                            {signed(p.pnl)}
                          </td>
                          <td className={p.pnl >= 0 ? 'long' : 'short'}>
                            {p.pnl >= 0 ? '+' : ''}
                            {(practice
                              ? positionReturn(
                                  p,
                                  round.price,
                                  round.elapsed,
                                  round.duration,
                                )
                              : p.size
                                ? (p.pnl / p.size) * 100
                                : 0
                            ).toFixed(2)}
                            %
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">
                {practice
                  ? 'ROUND PNL RANKINGS'
                  : 'YOUR CONTRACT-VERIFIED POSITION'}{' '}
                <span>
                  {leaders.length} commanders <span className="live-pip" />
                </span>
              </div>
            </>
          )}
        </div>
        <div className="battle-feed">
          <div className="section-heading">
            <h2>
              <Zap size={17} /> Battle feed
            </h2>
            <span className="feed-live">
              {practice ? 'SIMULATED' : 'MONAD'}
            </span>
          </div>
          <div className="feed-items">
            {round.events
              .slice(-5)
              .reverse()
              .map((event, i) => (
                <div className="feed-item" key={event.id}>
                  <span className={`feed-icon ${event.side ?? ''}`}>
                    {event.kind === 'trade' ? (
                      <Users size={14} />
                    ) : event.kind === 'end' ? (
                      <Flag size={14} />
                    ) : (
                      <Swords size={14} />
                    )}
                  </span>
                  <div>
                    <p>{event.text}</p>
                    <small>{time(event.at)} elapsed</small>
                  </div>
                  {i === 0 && <span className="new-event" />}
                </div>
              ))}
          </div>
        </div>
      </section>
      <footer>
        <span>
          <Swords size={13} /> TRADE<span className="long">RIFT</span>
          <i /> PRICE DECIDES THE VICTOR.
        </span>
        <span>
          PROTOTYPE <i /> MONAD METROPOLIS 2026
        </span>
      </footer>
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
      {modal && (
        <dialog onCancel={() => setModal(null)} className="result-dialog">
          <button
            className="modal-close"
            aria-label="Close dialog"
            onClick={() => setModal(null)}
          >
            <X size={20} />
          </button>
          <>
            <div className="eyebrow">YOUR CAMPAIGN</div>
            <h2>Battle history</h2>
            {(practice
              ? history
              : chain.rounds
                  .filter((r) => r.closePrice || r.cancelled)
                  .map((r) => projectBattle(r, r.market, chain.now, 0))
            ).length ? (
              (practice
                ? history
                : chain.rounds
                    .filter((r) => r.closePrice || r.cancelled)
                    .map((r) => projectBattle(r, r.market, chain.now, 0))
              ).map((r) => (
                <div className="history-row" key={r.id}>
                  <span>
                    {r.market} / USD - Round {r.number}
                    <small>{time(r.duration)} arena</small>
                  </span>
                  <b className={r.price >= r.open ? 'long' : 'short'}>
                    {r.price === r.open
                      ? 'DRAW'
                      : r.price > r.open
                        ? 'LONG VICTORY'
                        : 'SHORT VICTORY'}
                  </b>
                </div>
              ))
            ) : (
              <p>
                No completed battles yet. Your finished rounds will appear here
                during this session.
              </p>
            )}
          </>
        </dialog>
      )}
      {!practice && walletOpen && (
        <WalletPanel
          chain={{
            address: chain.address,
            connect: chain.connect,
            disconnect: chain.disconnect,
            busy: chain.busy,
            message: chain.message,
            error: chain.error,
            run: chain.run,
            fund: chain.fund,
            withdraw: chain.withdraw,
            mint: chain.mint,
            authorize: chain.authorize,
            revoke: chain.revoke,
            relayReady: chain.relayReady,
            sessionReady: chain.sessionReady,
            credits: Number(chain.credits) / 1e6,
            balance: Number(chain.balance) / 1e6,
            sessionBudget: Number(chain.session?.[2] ?? 0n) / 1e6,
            sessionCap: Number(chain.session?.[1] ?? 0n) / 1e6,
            hasSession:
              !!chain.session &&
              chain.session[3] > BigInt(Math.floor(chain.now)),
          }}
          stake={amount}
          onClose={() => setWalletOpen(false)}
        />
      )}
    </main>
  );
}
