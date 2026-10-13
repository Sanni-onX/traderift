import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { ArrowUpRight, Check, Swords, Shield } from 'lucide-react';
import { timelines, FPS } from './timeline.mjs';
import { Logo, Product, stateFor, money } from './Product';
import './style.css';
import './refinements.css';

const ease = (v: number) => {
  const x = Math.max(0, Math.min(1, v));
  return x * x * (3 - 2 * x);
};
function Cover({
  close,
  kind,
  portrait,
}: {
  close: boolean;
  kind: string;
  portrait: boolean;
}) {
  const frame = useCurrentFrame(),
    t = frame / FPS;
  return (
    <AbsoluteFill className={`cover ${portrait ? 'vertical' : ''}`}>
      <div
        className="cover-art"
        style={{ transform: `scale(${1 + t * 0.005}) translateX(${-t * 2}px)` }}
      >
        <Img src={staticFile('corsair-duel.png')} />
      </div>
      <div className="cover-shade" />
      <div className="cover-top">
        <Logo size={portrait ? 65 : 48} />
        <span>MONAD TESTNET</span>
      </div>
      <div className="cover-title">
        <div className="eyebrow">
          {close
            ? 'TAKE YOUR SIDE'
            : kind === 'pitch'
              ? 'THE PRODUCT PITCH'
              : 'PRODUCT WALKTHROUGH'}
        </div>
        <h1>
          {close ? (
            <>
              Trading
              <br />
              becomes
              <br />
              <span>battle.</span>
            </>
          ) : (
            <>
              TRADE<span>RIFT</span>
            </>
          )}
        </h1>
        <p>
          {close ? 'PRICE DECIDES THE VICTOR.' : 'PRICE DECIDES THE VICTOR.'}
        </p>
        {!close && (
          <div className="cover-sub">
            Longs and shorts collide.
            <br />
            Command your legion.
          </div>
        )}
        {close && (
          <div className="cta">
            <span>
              Enter the battleground <ArrowUpRight size={30} />
            </span>
            <strong>traderift.up.railway.app</strong>
          </div>
        )}
      </div>
      <div className="cover-bottom">
        <span>
          {close ? (
            <>
              Built by Fuad Sanni
              {kind === 'pitch' && (
                <small
                  style={{
                    display: 'block',
                    marginTop: 10,
                    fontSize: portrait ? 22 : 18,
                    color: '#b4c0b7',
                  }}
                >
                  To make trading feel like play.
                </small>
              )}
            </>
          ) : (
            'BTC / ETH / MON'
          )}
        </span>
        <span>{close ? 'Testnet funds only' : '30-second battles'}</span>
      </div>
      <div className="cover-rule" style={{ width: `${80 + t * 10}px` }} />
    </AbsoluteFill>
  );
}
function Scene({
  scene,
  kind,
  portrait,
}: {
  scene: any;
  kind: string;
  portrait: boolean;
}) {
  const frame = useCurrentFrame(),
    t = frame / FPS;
  if (scene.id === 'cover' || scene.id === 'close')
    return (
      <Cover close={scene.id === 'close'} kind={kind} portrait={portrait} />
    );
  const entrance = ease(t / 0.65),
    exit = ease((t - scene.seconds + 0.3) / 0.3);
  const active = scene.id === 'battle',
    outcome = scene.id === 'payout';
  const state = stateFor(scene, t, kind);
  const badge =
    scene.id === 'session'
      ? 'ONE-HOUR SESSION'
      : scene.id === 'deploy'
        ? '10-SECOND LOBBY'
        : active
          ? '30-SECOND BATTLE'
          : outcome
            ? '1.97x TOTAL RETURN'
            : scene.id === 'retreat'
              ? 'SESSION-SIGNED EXIT'
              : 'MONAD TESTNET';
  return (
    <AbsoluteFill className={`scene ${portrait ? 'vertical' : ''}`}>
      <div className="scene-grid" />
      <div className="film-brand">
        <Logo size={portrait ? 43 : 33} />
        <span>{kind === 'pitch' ? 'PRODUCT PITCH' : 'TECHNICAL DEMO'}</span>
      </div>
      <div
        className="caption"
        style={{
          opacity: entrance * (1 - exit),
          transform: `translateY(${(1 - entrance) * 25}px)`,
        }}
      >
        <div className="step">
          <b>{scene.number}</b>
          <span>{scene.label}</span>
        </div>
        <h2>
          {scene.headline.split('\n').map((s: string, i: number) => (
            <React.Fragment key={i}>
              {i > 0 && <br />}
              <span className={i === 1 ? 'accent' : ''}>{s}</span>
            </React.Fragment>
          ))}
        </h2>
        <p>{scene.support}</p>
        <div className="feature-rule" />
        <div className="feature-badge">
          {active ? (
            <Swords size={23} />
          ) : outcome ? (
            <Check size={23} />
          ) : (
            <Shield size={23} />
          )}
          <span>{badge}</span>
        </div>
        {(active || outcome) && !portrait && (
          <div className="editorial-values">
            <div>
              <small>{active ? 'VISUAL MARK' : 'EXAMPLE STAKE'}</small>
              <strong>
                {active ? money(state.price) : '25.00'}
                <em>{active ? 'USD' : 'tUSD'}</em>
              </strong>
            </div>
            <div>
              <small>{active ? 'EST. RETURN' : 'WINNING RETURN'}</small>
              <strong className="green">
                {active ? money(25 * state.multiple) : '49.25'}
                <em>tUSD</em>
              </strong>
            </div>
          </div>
        )}
        {active && (
          <div className="architecture">
            <span>COINBASE</span>
            <i />
            <span>DISPLAY</span>
            <br />
            <span>OPERATOR</span>
            <i />
            <span>MONAD</span>
          </div>
        )}
      </div>
      <div
        className="device-stage"
        style={{
          opacity: Math.min(1, entrance + 0.2) * (1 - exit * 0.3),
          transform: `translateY(${(1 - entrance) * 35}px) rotate(${portrait ? 0 : -0.6 + ease(t / scene.seconds) * 0.6}deg)`,
        }}
      >
        <Product scene={scene} t={t} kind={kind} portrait={portrait} />
      </div>
      <div className="scene-foot">
        <span>ILLUSTRATIVE UI WALKTHROUGH / EXAMPLE VALUES</span>
        <span>TESTNET FUNDS ONLY</span>
      </div>
    </AbsoluteFill>
  );
}
export function Film({
  kind,
  portrait,
}: {
  kind: 'pitch' | 'technical';
  portrait: boolean;
}) {
  const frame = useCurrentFrame(),
    { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: '#0d110f' }}>
      <Audio src={staticFile(`${kind}-score.wav`)} />
      {timelines[kind].map((scene) => (
        <Sequence
          key={scene.id}
          from={scene.start * FPS}
          durationInFrames={scene.seconds * FPS}
        >
          <Scene scene={scene} kind={kind} portrait={portrait} />
        </Sequence>
      ))}
      <div className="progress-track">
        <div style={{ width: `${(frame / durationInFrames) * 100}%` }} />
      </div>
    </AbsoluteFill>
  );
}
