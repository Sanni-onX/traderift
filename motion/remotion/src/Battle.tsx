import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  useCurrentFrame,
} from 'remotion';
import * as THREE from 'three';
import { buildEnvironment } from './product/battle-environment';
import { createCorsairUnits } from './product/corsair-units';
import {
  createCombat,
  syncArmy,
  recordPrice,
  stepCombat,
  combatStats,
} from './product/combat';

export const samplePrice = (t: number) =>
  82644.43 +
  Math.max(0, t - 2) * 1.1 +
  Math.sin(t * 1.7) * 2.2 -
  Math.sin(t * 0.45) * 3;
const stats: ReturnType<typeof combatStats>[] = [];
export function statsAt(frame: number) {
  if (!stats.length) {
    const c = createCombat(82644.43);
    syncArmy(c, 'long', 75);
    syncArmy(c, 'short', 50);
    for (let f = 0; f < 1080; f++) {
      const t = f / 30,
        p = samplePrice(t);
      recordPrice(c, p);
      if (t > 2)
        stepCombat(
          c,
          1 / 30,
          (p / 82644.43 - 1) * 100,
          Math.min(1, (t - 2) / 30),
          t > 32 ? 'long' : null,
        );
      stats.push(combatStats(c));
    }
  }
  return stats[Math.max(0, Math.min(1079, Math.floor(frame)))];
}
// The app's actual combat simulation and character meshes, stepped at a fixed rate.
export const Battle = ({ lobby = false }: { lobby?: boolean }) => {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef<any>(null);
  const [handle] = useState(() =>
    delayRender('Load actual battlefield textures'),
  );
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const renderer = new THREE.WebGLRenderer({
      canvas: ref.current!,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(1600, 900);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#7c9598');
    scene.add(new THREE.HemisphereLight('#dcebf0', '#424536', 1.8));
    const sun = new THREE.DirectionalLight('#ffe0ae', 2.45);
    sun.position.set(-15, 28, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, {
      left: -24,
      right: 24,
      top: 24,
      bottom: -24,
      near: 0.1,
      far: 90,
    });
    sun.shadow.bias = -0.001;
    scene.add(sun);
    const rim = new THREE.DirectionalLight('#bbd3e8', 1.2);
    rim.position.set(12, 12, -18);
    scene.add(rim);
    const camera = new THREE.OrthographicCamera(
      -19,
      19,
      10.6875,
      -10.6875,
      0.1,
      160,
    );
    const oldOnLoad = THREE.DefaultLoadingManager.onLoad;
    THREE.DefaultLoadingManager.onLoad = () => {
      setReady(true);
      continueRender(handle);
    };
    const environment = buildEnvironment(scene),
      units = createCorsairUnits(scene);
    const combat = createCombat(82644.43);
    syncArmy(combat, 'long', lobby ? 50 : 75);
    syncArmy(combat, 'short', 50);
    state.current = {
      renderer,
      scene,
      camera,
      environment,
      units,
      combat,
      last: -1,
    };
    return () => {
      THREE.DefaultLoadingManager.onLoad = oldOnLoad;
      renderer.dispose();
      scene.traverse((o: any) => {
        o.geometry?.dispose();
      });
    };
  }, []);
  useLayoutEffect(() => {
    if (!ready || !state.current) return;
    const s = state.current;
    if (frame < s.last) {
      s.combat = createCombat(82644.43);
      syncArmy(s.combat, 'long', 75);
      syncArmy(s.combat, 'short', 50);
      s.last = -1;
    }
    for (let f = s.last + 1; f <= frame; f++) {
      const t = f / 30,
        price = samplePrice(t);
      recordPrice(s.combat, price);
      if (t > 2)
        stepCombat(
          s.combat,
          1 / 30,
          (price / 82644.43 - 1) * 100,
          Math.min(1, (t - 2) / 30),
          t > 32 ? 'long' : null,
        );
    }
    s.last = frame;
    const t = frame / 30;
    s.units.render(s.combat, t < 2, t);
    for (const flag of s.environment.flags) {
      const a = flag.mesh.geometry.attributes.position;
      for (let i = 0; i < a.count; i++)
        a.setZ(
          i,
          Math.sin(t * 3 + flag.rest[i * 3] * 4 + flag.phase) *
            0.13 *
            flag.rest[i * 3],
        );
      a.needsUpdate = true;
    }
    s.camera.position.set(9 + Math.sin(t * 0.11) * 1.5, 17.5, 24);
    s.camera.lookAt(0, 0.6, -0.8);
    s.camera.updateProjectionMatrix();
    s.renderer.render(s.scene, s.camera);
  }, [frame, ready]);
  return (
    <AbsoluteFill>
      <canvas ref={ref} width={1600} height={900} />
    </AbsoluteFill>
  );
};
