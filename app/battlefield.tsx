'use client';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buildEnvironment, noise } from './battle-environment';
import { createCorsairUnits } from './corsair-units';
import {
  createCombat,
  syncArmy,
  recordPrice,
  stepCombat,
  combatStats,
  BATTLE_LANES,
  type CombatStats,
} from '@/lib/combat';
type Props = {
  staging: boolean;
  price: number;
  progress: number;
  onCombatUpdate: (stats: CombatStats) => void;
  longs: number;
  shorts: number;
  change: number;
  momentum: number;
  paused: boolean;
  resolving: boolean;
  winner: 'long' | 'short' | null;
  cameraMode: number;
  zoom: number;
};
const MAX = 500;
export default function Battlefield(props: Props) {
  const container = useRef<HTMLDivElement>(null),
    current = useRef(props);
  current.current = props;
  const [error, setError] = useState(false);
  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setError(true);
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.setAttribute(
      'aria-label',
      'Animated 3D Thundersteppe battlefield with Storm Corsairs',
    );
    renderer.domElement.setAttribute('role', 'img');
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#8796a0');
    scene.fog = new THREE.Fog('#8796a0', 65, 155);
    const camera = new THREE.OrthographicCamera(-15, 15, 11, -11, 0.1, 160);
    camera.position.set(10, 19, 25);
    scene.add(new THREE.HemisphereLight('#dcebf0', '#424536', 1.8));
    const sun = new THREE.DirectionalLight('#ffe0ae', 2.45);
    sun.position.set(-15, 28, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, {
      left: -27,
      right: 27,
      top: 23,
      bottom: -23,
      near: 1,
      far: 75,
    });
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.0002;
    scene.add(sun);
    const rim = new THREE.DirectionalLight('#bbd3e8', 1.2);
    rim.position.set(12, 12, -18);
    scene.add(rim);
    const stormFlash = new THREE.DirectionalLight('#d6e7ff', 0);
    stormFlash.position.set(16, 28, -20);
    scene.add(stormFlash);
    const longBattleLight = new THREE.PointLight('#21e6b1', 0, 24, 1.6);
    longBattleLight.position.set(-8, 4, 0);
    scene.add(longBattleLight);
    const shortBattleLight = new THREE.PointLight('#ff526d', 0, 24, 1.6);
    shortBattleLight.position.set(8, 4, 0);
    scene.add(shortBattleLight);
    const environment = buildEnvironment(scene);
    const territoryGeometry = new THREE.PlaneGeometry(1, 20);
    const longTerritory = new THREE.Mesh(
      territoryGeometry,
      new THREE.MeshBasicMaterial({
        color: '#21c8a1',
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
      }),
    );
    const shortTerritory = new THREE.Mesh(
      territoryGeometry,
      new THREE.MeshBasicMaterial({
        color: '#ed4e66',
        transparent: true,
        opacity: 0.065,
        depthWrite: false,
      }),
    );
    const frontLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.025, 20),
      new THREE.MeshStandardMaterial({
        color: '#eee2b9',
        emissive: '#d6a63d',
        emissiveIntensity: 0.35,
      }),
    );
    for (const zone of [longTerritory, shortTerritory]) {
      zone.rotation.x = -Math.PI / 2;
      zone.position.y = 0.095;
      zone.renderOrder = 1;
      scene.add(zone);
    }
    frontLine.position.y = 0.14;
    scene.add(frontLine);
    const corsairs = createCorsairUnits(scene);
    const slash = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.75, 0.045, 4, 18, Math.PI * 0.8),
      new THREE.MeshBasicMaterial({
        color: '#fff5ca',
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
      32,
    );
    scene.add(slash);
    const sparks = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.095),
      new THREE.MeshBasicMaterial({ color: '#ffe99c' }),
      256,
    );
    scene.add(sparks);
    const smoke = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.24, 1),
      new THREE.MeshBasicMaterial({
        color: '#ece2c8',
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
      96,
    );
    scene.add(smoke);
    const rings = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.75, 0.85, 24),
      new THREE.MeshBasicMaterial({
        color: '#fff1b8',
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
      16,
    );
    scene.add(rings);
    const arrows = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.035, 0.65, 4),
      new THREE.MeshStandardMaterial({
        color: '#c7ccbd',
        metalness: 0.75,
        roughness: 0.35,
      }),
      32,
    );
    scene.add(arrows);
    function labelTexture(text: string, color: string) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 80;
      const ctx = c.getContext('2d')!;
      ctx.font = 'bold 34px Arial';
      ctx.textAlign = 'center';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#1d3037';
      ctx.strokeText(text, 128, 50);
      ctx.fillStyle = color;
      ctx.fillText(text, 128, 50);
      return new THREE.CanvasTexture(c);
    }
    const labels = {
      long: labelTexture('-1 SHORT', '#ffacb7'),
      short: labelTexture('-1 LONG', '#8bf9d1'),
    };
    const deaths = Array.from({ length: 12 }, () => {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: labels.long,
          transparent: true,
          depthTest: false,
        }),
      );
      s.scale.set(1.5, 0.47, 1);
      s.renderOrder = 5;
      scene.add(s);
      return s;
    });
    const combat = createCombat();
    const temp = new THREE.Object3D();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0,
      last = performance.now(),
      elapsed = 0,
      reportAt = 0,
      yaw = 0,
      pointer: number | null = null,
      px = 0;
    function down(e: PointerEvent) {
      pointer = e.pointerId;
      px = e.clientX;
      host!.setPointerCapture(e.pointerId);
    }
    function move(e: PointerEvent) {
      if (pointer !== e.pointerId) return;
      yaw = THREE.MathUtils.clamp(yaw + (e.clientX - px) * 0.004, -0.7, 0.7);
      px = e.clientX;
    }
    function up() {
      pointer = null;
    }
    host.addEventListener('pointerdown', down);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
    function resize() {
      const w = host!.clientWidth,
        h = host!.clientHeight;
      renderer.setSize(w, h);
      const aspect = w / h,
        width = Math.max(33, aspect * 18.5);
      camera.left = -width / 2;
      camera.right = width / 2;
      camera.top = width / aspect / 2;
      camera.bottom = -width / aspect / 2;
      camera.updateProjectionMatrix();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    function animate(now: number) {
      frame = requestAnimationFrame(animate);
      const state = current.current,
        dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!state.paused) elapsed += dt;
      const t = reduced ? 0 : elapsed;
      const flashPhase = t % 19;
      stormFlash.intensity = reduced
        ? 0
        : flashPhase > 12.8 && flashPhase < 13.35
          ? Math.sin((flashPhase - 12.8) * 23) ** 8 * 1.4
          : 0;
      syncArmy(combat, 'long', Math.min(MAX, Math.round(state.longs)));
      syncArmy(combat, 'short', Math.min(MAX, Math.round(state.shorts)));
      if (!state.paused && !state.staging) {
        recordPrice(combat, state.price);
        stepCombat(
          combat,
          dt,
          state.change,
          state.progress,
          state.resolving ? state.winner : null,
        );
      }
      if (state.staging) {
        combat.lastPrice = state.price;
        for (const side of ['long', 'short'] as const) {
          const sign = side === 'long' ? -1 : 1;
          for (const u of combat.units[side]) {
            const rank = Math.floor(u.id / BATTLE_LANES);
            u.x =
              sign *
                (3.5 + Math.min(rank, 8) * 0.92 + Math.max(0, rank - 8) * 0.5) +
              (noise(u.id + 15) - 0.5) * 0.55;
            u.z =
              (u.lane - (BATTLE_LANES - 1) / 2) * 0.75 +
              (noise(u.id + 18) - 0.5) * 0.38;
            u.vx = 0;
            u.vz = 0;
          }
        }
      }
      const views = [
          [8, 10, 30],
          [0, 21, 29],
          [-15, 9.5, 29],
        ],
        v = views[state.cameraMode];
      const x = v[0] * Math.cos(yaw) + v[2] * Math.sin(yaw),
        z = v[2] * Math.cos(yaw) - v[0] * Math.sin(yaw);
      camera.position.lerp(new THREE.Vector3(x, v[1], z), 0.06);
      const latestImpact = combat.impacts.at(-1),
        impactAge = latestImpact ? combat.time - latestImpact.at : 1,
        cameraShock =
          latestImpact?.lethal && impactAge < 0.28 && !reduced
            ? (1 - impactAge / 0.28) * 0.16
            : 0;
      camera.position.x += Math.sin(t * 83) * cameraShock;
      camera.position.y += Math.cos(t * 71) * cameraShock * 0.55;
      camera.zoom = THREE.MathUtils.lerp(camera.zoom, state.zoom, 0.07);
      camera.lookAt(combat.front * 0.22, 0.5, 0);
      camera.updateProjectionMatrix();
      const visibleFront = THREE.MathUtils.clamp(combat.front, -18.5, 18.5),
        longWidth = visibleFront + 18.5,
        shortWidth = 18.5 - visibleFront;
      longTerritory.position.x = -18.5 + longWidth / 2;
      longTerritory.scale.x = longWidth;
      shortTerritory.position.x = visibleFront + shortWidth / 2;
      shortTerritory.scale.x = shortWidth;
      frontLine.position.x = visibleFront;
      frontLine.scale.y = 1 + Math.sin(t * 5) * 0.2;
      const strengthGap = Math.abs(combat.strength.long - 50) / 50;
      (frontLine.material as THREE.MeshStandardMaterial).emissiveIntensity =
        0.25 + strengthGap * 0.75;
      longBattleLight.intensity = Math.max(
        0,
        (combat.strength.long - 50) * 0.085,
      );
      shortBattleLight.intensity = Math.max(
        0,
        (combat.strength.short - 50) * 0.085,
      );
      corsairs.render(combat, state.staging, t);
      const hits = combat.impacts.filter((h) => combat.time - h.at < 0.85),
        strikes = combat.strikes.filter(
          (s) =>
            s.attacker.deadAt === null &&
            combat.time - s.at > -0.23 &&
            combat.time - s.at < 0.18,
        );
      for (let i = 0; i < 32; i++) {
        const s = strikes[i];
        temp.scale.setScalar(s && !reduced ? 1 : 0);
        if (s) {
          temp.position.set((s.attacker.x + s.victim.x) / 2, 1.1, s.victim.z);
          temp.rotation.set(
            0.4,
            s.attacker.side === 'long' ? Math.PI / 2 : -Math.PI / 2,
            (combat.time - s.at) * 9,
          );
        }
        temp.updateMatrix();
        slash.setMatrixAt(i, temp.matrix);
      }
      slash.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 256; i++) {
        const h = hits[Math.floor(i / 16)],
          age = h ? combat.time - h.at : 2,
          a = noise(i) * Math.PI * 2;
        temp.position.set(
          (h?.x ?? 0) + Math.cos(a) * age * 2.5,
          0.9 + age * 3 - age * age * 5,
          (h?.z ?? 0) + Math.sin(a) * age * 2.5,
        );
        temp.rotation.set(i, t, 0);
        temp.scale.setScalar(
          h && !reduced
            ? Math.max(0, 1 - age / 0.85) * (0.5 + noise(i + 11))
            : 0,
        );
        temp.updateMatrix();
        sparks.setMatrixAt(i, temp.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 96; i++) {
        const h = hits[Math.floor(i / 6)],
          age = h ? combat.time - h.at : 2;
        temp.position.set(
          (h?.x ?? 0) + (noise(i) - 0.5) * age * 3,
          0.3 + age * 0.7,
          (h?.z ?? 0) + (noise(i + 13) - 0.5) * age * 3,
        );
        temp.rotation.set(i, t, 0);
        temp.scale.setScalar(
          h && !reduced
            ? Math.sin((age / 0.85) * Math.PI) * (0.4 + noise(i + 3))
            : 0,
        );
        temp.updateMatrix();
        smoke.setMatrixAt(i, temp.matrix);
      }
      smoke.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 16; i++) {
        const h = hits[i],
          age = h ? combat.time - h.at : 2;
        temp.position.set(h?.x ?? 0, 0.115, h?.z ?? 0);
        temp.rotation.set(-Math.PI / 2, 0, 0);
        temp.scale.setScalar(h && !reduced ? age * 1.8 : 0);
        temp.updateMatrix();
        rings.setMatrixAt(i, temp.matrix);
      }
      rings.instanceMatrix.needsUpdate = true;
      const recent = combat.impacts
        .filter((h) => h.lethal && combat.time - h.at < 1.4)
        .slice(-12);
      deaths.forEach((s, i) => {
        const h = recent[i];
        s.visible = !!h && !reduced;
        if (!h) return;
        const age = combat.time - h.at;
        s.position.set(h.x, 1.8 + age, h.z);
        s.material.map = labels[h.side];
        s.material.opacity = 1 - age / 1.4;
      });
      for (let i = 0; i < 32; i++) {
        const age = (t * 0.48 + noise(i)) % 1,
          dir = i / 32 < combat.strength.long / 100 ? 1 : -1;
        temp.position.set(
          combat.front + dir * (age * 10 - 5),
          1.3 + Math.sin(age * Math.PI) * 4,
          (noise(i + 300) - 0.5) * 10,
        );
        temp.rotation.set(
          0,
          0,
          (-dir * Math.PI) / 2 + Math.cos(age * Math.PI) * 0.8,
        );
        temp.scale.setScalar(
          state.staging || state.resolving || reduced ? 0 : 1,
        );
        temp.updateMatrix();
        arrows.setMatrixAt(i, temp.matrix);
      }
      arrows.instanceMatrix.needsUpdate = true;
      for (const f of environment.flags) {
        const a = f.mesh.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) {
          const x = f.rest[i * 3];
          a.setZ(i, Math.sin(x * 4 + t * 3 + f.phase) * x * 0.14);
        }
        a.needsUpdate = true;
        f.mesh.geometry.computeVertexNormals();
      }
      renderer.render(scene, camera);
      const stats = combatStats(combat);
      Object.assign(renderer.domElement.dataset, {
        units: String(state.longs + state.shorts),
        frame: String(Math.round(t * 60)),
        longAlive: String(stats.longAlive),
        shortAlive: String(stats.shortAlive),
        longDead: String(stats.longDead),
        shortDead: String(stats.shortDead),
        impacts: String(combat.serial),
        phase: state.staging
          ? 'lobby'
          : state.resolving
            ? 'resolving'
            : 'battle',
        frontline: combat.front.toFixed(3),
        longStrength: combat.strength.long.toFixed(1),
        shortStrength: combat.strength.short.toFixed(1),
      });
      if (now - reportAt > 150) {
        state.onCombatUpdate(stats);
        reportAt = now;
      }
    }
    frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      host.removeEventListener('pointerdown', down);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerup', up);
      host.removeEventListener('pointercancel', up);
      const gs = new Set<THREE.BufferGeometry>(),
        ms = new Set<THREE.Material>();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          gs.add(o.geometry);
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) =>
            ms.add(m),
          );
        }
        if (o instanceof THREE.Sprite) ms.add(o.material);
      });
      gs.forEach((g) => g.dispose());
      ms.forEach((m) => m.dispose());
      environment.texture.dispose();
      environment.skyTexture.dispose();
      environment.bannerTextures.forEach((texture) => texture.dispose());
      labels.long.dispose();
      labels.short.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);
  return (
    <div className="battlefield" ref={container}>
      {error && (
        <div className="scene-error">
          3D graphics are unavailable. Enable hardware acceleration to view the
          battle.
        </div>
      )}
    </div>
  );
}
