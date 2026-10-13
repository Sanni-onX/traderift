'use client';

import { useState } from 'react';
import Battlefield from '@/app/battlefield';
import { EMPTY_STATS } from '@/lib/combat';
import { formatPrice, isMarket } from '@/lib/markets';
import { networkConfig } from '@/lib/onchain';

type ArenaVisualRound = {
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

export default function OnchainArena({ round, now, decimals }: {
  round: ArenaVisualRound;
  now: number;
  decimals: number;
}) {
  const [combat, setCombat] = useState(EMPTY_STATS);
  const open = Number(round.openPrice) / 1e8;
  const close = Number(round.closePrice) / 1e8;
  const price = round.closePrice ? close : Number(round.markPrice) / 1e8;
  const stale = !round.closePrice && now > round.opensAt && now - round.markAt > 2;
  const change = open > 0 && !stale ? (price / open - 1) * 100 : 0;
  const winner = !round.closePrice || close === open ? null : close > open ? 'long' : 'short';
  const staging = now < round.opensAt || !round.openPrice || round.cancelled;
  const progress = Math.max(0, Math.min(1, (now - round.opensAt) / 30));
  const unit = 10 ** decimals;
  const longs = Math.round(Number(round.longMargin) / unit);
  const shorts = Math.round(Number(round.shortMargin) / unit);

  return (
    <section className="chain-arena" aria-label="Monad battlefield">
      <div className="battle-stage">
        <Battlefield
          staging={staging}
          price={price || open}
          progress={progress}
          onCombatUpdate={setCombat}
          longs={longs}
          shorts={shorts}
          change={change}
          momentum={0}
          paused={false}
          resolving={!!round.closePrice}
          winner={winner}
          cameraMode={0}
          zoom={1}
        />
        <div className="chain-arena-hud">
          <span><b className="long">{combat.longAlive}</b> LONG</span>
          <span className="chain-arena-center">
            <strong>{round.market} / {networkConfig.label}</strong>
            <small>{round.cancelled ? 'ROUND CANCELLED' : stale ? 'PRICE MARK STALE' :
              !round.openPrice ? 'AWAITING OPEN MARK' : round.closePrice ? 'SETTLED ONCHAIN' :
              now < round.opensAt ? `DEPLOYMENT ${Math.max(0, round.opensAt - now)}s` :
              `BATTLE ${Math.max(0, round.closesAt - now)}s`}</small>
            <small>{price && isMarket(round.market) ? formatPrice(price, round.market) : 'Price pending'}</small>
          </span>
          <span><b className="short">{combat.shortAlive}</b> SHORT</span>
        </div>
      </div>
    </section>
  );
}
