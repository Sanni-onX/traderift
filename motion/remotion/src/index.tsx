import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { Film } from './Film';
import { Battle } from './Battle';
import { duration, FPS } from './timeline.mjs';
const Root = () => (
  <>
    <Composition
      id="BattleAsset"
      component={Battle}
      width={1600}
      height={900}
      fps={FPS}
      durationInFrames={1080}
    />
    <Composition
      id="LobbyAsset"
      component={Battle}
      defaultProps={{ lobby: true }}
      width={1600}
      height={900}
      fps={FPS}
      durationInFrames={1080}
    />
    {(['pitch', 'technical'] as const).flatMap((kind) =>
      [false, true].map((portrait) => (
        <Composition
          key={`${kind}-${portrait}`}
          id={`${kind}-${portrait ? 'portrait' : 'desktop'}`}
          component={Film}
          defaultProps={{ kind, portrait }}
          width={portrait ? 1080 : 1920}
          height={portrait ? 1920 : 1080}
          fps={FPS}
          durationInFrames={duration(kind) * FPS}
        />
      )),
    )}
  </>
);
registerRoot(Root);
