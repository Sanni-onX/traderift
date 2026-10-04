import * as THREE from 'three';
import type { Combat } from '@/lib/combat';
import { noise } from './battle-environment';

const MAX = 500;
type Part = {
  mesh: THREE.InstancedMesh;
  joint: THREE.Object3D;
  kind?: 'leg' | 'arm' | 'weapon' | 'shield' | 'coat';
  side?: number;
};

export function createCorsairUnits(scene: THREE.Scene) {
  const geometry = {
    body: new THREE.CylinderGeometry(0.25, 0.34, 0.72, 8),
    coat: new THREE.CylinderGeometry(0.31, 0.46, 0.58, 9, 1, true),
    head: new THREE.SphereGeometry(0.2, 10, 8),
    helm: new THREE.SphereGeometry(
      0.24,
      10,
      8,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.63,
    ),
    brim: new THREE.CylinderGeometry(0.3, 0.3, 0.055, 12),
    plume: new THREE.ConeGeometry(0.11, 0.36, 7),
    limb: new THREE.CylinderGeometry(0.1, 0.13, 0.58, 7),
    boot: new THREE.BoxGeometry(0.25, 0.22, 0.19),
    shoulder: new THREE.SphereGeometry(0.19, 8, 6),
    shield: new THREE.CylinderGeometry(0.36, 0.41, 0.1, 9),
    boss: new THREE.SphereGeometry(0.12, 8, 6),
    shaft: new THREE.CylinderGeometry(0.032, 0.038, 1.8, 6),
    blade: new THREE.ConeGeometry(0.09, 0.46, 6),
    strap: new THREE.BoxGeometry(0.065, 0.85, 0.05),
    buckle: new THREE.BoxGeometry(0.15, 0.12, 0.08),
  };
  const material = (color: string, metalness = 0.12) =>
    new THREE.MeshStandardMaterial({
      color,
      metalness,
      roughness: metalness > 0.5 ? 0.3 : 0.83,
      flatShading: true,
      side: THREE.DoubleSide,
    });
  const armies = (['long', 'short'] as const).map((side) => {
    const teal = side === 'long';
    const palette = {
      coat: material(teal ? '#126e68' : '#832c34'),
      trim: material(teal ? '#d3ab5c' : '#bd8171', 0.65),
      armor: material(teal ? '#546e70' : '#4b4d53', 0.62),
      dark: material(teal ? '#203337' : '#35272c'),
      leather: material(teal ? '#664a37' : '#41352f'),
      skin: material(teal ? '#b28263' : '#b78369'),
      steel: material('#c4c7bf', 0.82),
      plume: material(teal ? '#21b9a2' : '#d94850'),
    };
    const root = new THREE.Object3D();
    const parts: Part[] = [];
    const add = (
      shape: THREE.BufferGeometry,
      finish: THREE.Material,
      x: number,
      y: number,
      z: number,
      rotation: [number, number, number] = [0, 0, 0],
      scale: [number, number, number] = [1, 1, 1],
      kind?: Part['kind'],
      limbSide?: number,
    ) => {
      const joint = new THREE.Object3D();
      joint.position.set(x, y, z);
      joint.rotation.set(...rotation);
      joint.scale.set(...scale);
      root.add(joint);
      const mesh = new THREE.InstancedMesh(shape, finish, MAX);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      scene.add(mesh);
      parts.push({ mesh, joint, kind, side: limbSide });
      return joint;
    };
    add(geometry.body, palette.coat, 0, 1.07, 0);
    add(
      geometry.coat,
      palette.coat,
      -0.07,
      0.64,
      0,
      [0, 0, -0.1],
      [1, 1, 1],
      'coat',
    );
    add(geometry.strap, palette.leather, 0.19, 1.13, 0.25, [0, 0, 0.65]);
    add(geometry.buckle, palette.trim, 0.23, 0.91, 0.3);
    add(geometry.head, palette.skin, 0.04, 1.67, 0);
    add(geometry.helm, palette.armor, 0.02, 1.79, 0);
    add(geometry.brim, palette.trim, 0.04, 1.77, 0);
    add(geometry.plume, palette.plume, -0.13, 2.05, 0, [0, 0, -0.35]);
    for (const limbSide of [-1, 1]) {
      add(geometry.shoulder, palette.armor, 0, 1.37, limbSide * 0.29);
      add(
        geometry.limb,
        palette.coat,
        0.01,
        1.12,
        limbSide * 0.35,
        [0, 0, 0.1],
        [0.82, 0.8, 0.82],
        'arm',
        limbSide,
      );
      add(
        geometry.limb,
        palette.dark,
        -0.04,
        0.43,
        limbSide * 0.17,
        [0, 0, 0.05],
        [0.82, 0.9, 0.82],
        'leg',
        limbSide,
      );
      add(
        geometry.boot,
        palette.leather,
        0.06,
        0.16,
        limbSide * 0.17,
        [0, 0, 0],
        [1, 1, 1],
        'leg',
        limbSide,
      );
    }
    add(
      geometry.shield,
      palette.armor,
      0.35,
      1.06,
      0.42,
      [0, 0, Math.PI / 2],
      [1, 1, 1],
      'shield',
    );
    add(
      geometry.boss,
      palette.trim,
      0.43,
      1.06,
      0.42,
      [0, 0, Math.PI / 2],
      [0.7, 1, 1],
      'shield',
    );
    add(
      geometry.shaft,
      palette.leather,
      0.62,
      1.29,
      -0.42,
      [0, 0, -Math.PI / 2],
      [1, 1, 1],
      'weapon',
    );
    add(
      geometry.blade,
      palette.steel,
      1.68,
      1.29,
      -0.42,
      [0, 0, -Math.PI / 2],
      [1, 1, 1],
      'weapon',
    );
    const shadows = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.43, 18),
      new THREE.MeshBasicMaterial({
        color: '#101b18',
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
      MAX,
    );
    shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    shadows.frustumCulled = false;
    scene.add(shadows);
    return { side, root, parts, shadows };
  });
  const shadow = new THREE.Object3D();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  function render(combat: Combat, staging: boolean, t: number) {
    for (const army of armies) {
      const units = combat.units[army.side];
      for (const part of army.parts) part.mesh.count = units.length;
      army.shadows.count = units.length;
      for (let i = 0; i < units.length; i++) {
        const unit = units[i];
        if (!unit.active) {
          for (const part of army.parts) part.mesh.setMatrixAt(i, hidden);
          army.shadows.setMatrixAt(i, hidden);
          continue;
        }
        const seed = noise(i + (army.side === 'long' ? 73 : 181));
        const fall =
          unit.deadAt === null
            ? 0
            : THREE.MathUtils.smoothstep(combat.time - unit.deadAt, 0, 0.7);
        const attackAge = combat.time - unit.attackAt;
        const swing =
          !staging && !fall && attackAge >= 0 && attackAge < 0.48
            ? Math.sin((attackAge / 0.48) * Math.PI)
            : 0;
        const hitAge = combat.time - unit.hitAt;
        const stagger =
          !fall && hitAge >= 0 && hitAge < 0.35
            ? Math.sin((hitAge / 0.35) * Math.PI)
            : 0;
        const motion = staging
          ? 0
          : Math.min(1, Math.hypot(unit.vx, unit.vz) / 2.5);
        const gait = Math.sin(t * (8 + motion * 4) + seed * 18) * motion;
        const root = army.root;
        root.position.set(unit.x, fall * 0.2, unit.z);
        root.rotation.set(
          fall * (seed > 0.5 ? 0.6 : -0.6),
          army.side === 'long' ? 0 : Math.PI,
          -fall * 1.38 - stagger * 0.15,
        );
        root.scale.setScalar(
          (i % 13 === 0 ? 1.12 : 0.92 + seed * 0.12) * (1 - fall * 0.13),
        );
        for (const part of army.parts) {
          if (part.kind === 'leg')
            part.joint.rotation.z = gait * (part.side ?? 1) * 0.32;
          if (part.kind === 'arm')
            part.joint.rotation.z =
              (part.side === -1 ? -1 : 1) * (gait * 0.16 + swing * 0.62);
          if (part.kind === 'weapon')
            part.joint.rotation.z = -Math.PI / 2 - swing * 0.55;
          if (part.kind === 'shield')
            part.joint.position.x =
              0.35 +
              stagger * 0.18 -
              swing * 0.06 +
              (part.joint.position.y > 1.1 ? 0.08 : 0);
          if (part.kind === 'coat') part.joint.rotation.z = -0.1 - gait * 0.07;
        }
        root.updateMatrixWorld(true);
        for (const part of army.parts)
          part.mesh.setMatrixAt(i, part.joint.matrixWorld);
        shadow.position.set(unit.x, 0.065, unit.z);
        shadow.rotation.set(-Math.PI / 2, 0, 0);
        shadow.scale.set(1 + fall * 0.3, 0.85, 1);
        shadow.updateMatrix();
        army.shadows.setMatrixAt(i, shadow.matrix);
      }
      for (const part of army.parts)
        part.mesh.instanceMatrix.needsUpdate = true;
      army.shadows.instanceMatrix.needsUpdate = true;
    }
  }

  return { render };
}
