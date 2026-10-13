import * as THREE from 'three';
import { staticFile } from 'remotion';

export const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function buildEnvironment(scene: THREE.Scene) {
  const terrain = new THREE.Group();
  scene.add(terrain);
  const texture = new THREE.TextureLoader().load(
    staticFile('thundersteppe-ground.png'),
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(9, 4);
  texture.anisotropy = 8;
  const groundGeometry = new THREE.PlaneGeometry(180, 75, 90, 38);
  const positions = groundGeometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = 26.5 - positions.getY(i);
    const edge = Math.max(0, Math.abs(x) - 28) / 18 + Math.max(0, z - 18) / 20;
    const rise =
      Math.min(2.8, edge * edge * 0.75) * (0.65 + noise(i + 15) * 0.55);
    positions.setZ(
      i,
      rise + Math.sin(x * 0.22) * 0.09 + Math.sin(z * 0.33) * 0.07,
    );
  }
  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(
    groundGeometry,
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = 26.5;
  ground.receiveShadow = true;
  terrain.add(ground);

  const skyTexture = new THREE.TextureLoader().load(
    staticFile('thundersteppe-horizon.png'),
  );
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(88, 32),
    new THREE.MeshBasicMaterial({
      map: skyTexture,
      depthWrite: false,
      fog: false,
    }),
  );
  sky.position.set(0, 6.5, -13.5);
  sky.renderOrder = -1;
  scene.add(sky);

  const temp = new THREE.Object3D();
  const grass = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.065, 0.46, 3),
    new THREE.MeshStandardMaterial({
      color: '#9d9d67',
      side: THREE.DoubleSide,
      roughness: 1,
    }),
    3600,
  );
  grass.frustumCulled = false;
  terrain.add(grass);
  for (let i = 0; i < grass.count; i++) {
    const x = (noise(i + 37) - 0.5) * 88;
    const z = -10 + noise(i + 917) * 57;
    const inCombat = Math.abs(x) < 19 && Math.abs(z) < 7.5;
    temp.position.set(x, inCombat ? 0.18 : 0.22, z);
    temp.rotation.set(0, noise(i + 412) * Math.PI * 2, 0.15);
    temp.scale.setScalar(inCombat ? 0.35 : 0.7 + noise(i + 823) * 1.25);
    temp.updateMatrix();
    grass.setMatrixAt(i, temp.matrix);
    grass.setColorAt(
      i,
      new THREE.Color().setHSL(
        0.15 + noise(i + 501) * 0.13,
        0.24 + noise(i + 19) * 0.13,
        0.32 + noise(i + 921) * 0.22,
      ),
    );
  }
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;

  const pebbles = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({ color: '#77786b', roughness: 1 }),
    190,
  );
  pebbles.castShadow = true;
  pebbles.receiveShadow = true;
  terrain.add(pebbles);
  for (let i = 0; i < pebbles.count; i++) {
    const x = (noise(i + 125) - 0.5) * 82;
    const z = -10 + noise(i + 811) * 47;
    temp.position.set(x, 0.05, z);
    temp.rotation.set(noise(i) * 2, noise(i + 5) * 6, noise(i + 8));
    const s =
      Math.abs(x) < 19 && Math.abs(z) < 8 ? 0.12 : 0.25 + noise(i + 711) * 1.1;
    temp.scale.set(s * 1.6, s * 0.45, s);
    temp.updateMatrix();
    pebbles.setMatrixAt(i, temp.matrix);
  }
  pebbles.instanceMatrix.needsUpdate = true;

  const puddleMaterial = new THREE.MeshPhysicalMaterial({
    color: '#80989a',
    metalness: 0.35,
    roughness: 0.16,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  for (let i = 0; i < 30; i++) {
    const x = (noise(i + 601) - 0.5) * 78;
    const z = -10 + noise(i + 220) * 37;
    if (Math.abs(x) < 17 && Math.abs(z) < 7.8) continue;
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24),
      puddleMaterial,
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(x, 0.045, z);
    puddle.scale.set(
      0.6 + noise(i + 310) * 1.8,
      0.2 + noise(i + 530) * 0.55,
      1,
    );
    terrain.add(puddle);
  }

  const flags: { mesh: THREE.Mesh; rest: Float32Array; phase: number }[] = [];
  const bannerTextures: THREE.CanvasTexture[] = [];
  const poleMaterial = new THREE.MeshStandardMaterial({
    color: '#806544',
    metalness: 0.2,
    roughness: 0.72,
  });
  for (const side of [-1, 1]) {
    const cloth = document.createElement('canvas');
    cloth.width = cloth.height = 128;
    const painter = cloth.getContext('2d')!;
    painter.fillStyle = side < 0 ? '#176e72' : '#a0343c';
    painter.fillRect(0, 0, 128, 128);
    painter.strokeStyle = '#d2b275';
    painter.lineWidth = 6;
    painter.lineCap = 'round';
    painter.beginPath();
    painter.arc(64, 32, 7, 0, Math.PI * 2);
    painter.moveTo(64, 39);
    painter.lineTo(64, 93);
    painter.moveTo(42, 66);
    painter.lineTo(86, 66);
    painter.moveTo(39, 82);
    painter.quadraticCurveTo(64, 110, 89, 82);
    painter.moveTo(39, 82);
    painter.lineTo(43, 91);
    painter.moveTo(89, 82);
    painter.lineTo(85, 91);
    painter.stroke();
    const bannerTexture = new THREE.CanvasTexture(cloth);
    bannerTexture.colorSpace = THREE.SRGBColorSpace;
    bannerTextures.push(bannerTexture);
    const bannerMaterial = new THREE.MeshStandardMaterial({
      map: bannerTexture,
      side: THREE.DoubleSide,
      roughness: 0.87,
    });
    for (const z of [-8.5, 8.5]) {
      const x = side * 16.8;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.075, 3.6, 8),
        poleMaterial,
      );
      pole.position.set(x, 1.8, z);
      pole.castShadow = true;
      terrain.add(pole);
      const g = new THREE.PlaneGeometry(1.35, 1.25, 8, 8);
      g.translate(0.68, -0.63, 0);
      const flag = new THREE.Mesh(g, bannerMaterial);
      flag.position.set(x, 3.35, z);
      flag.castShadow = true;
      terrain.add(flag);
      flags.push({
        mesh: flag,
        rest: new Float32Array(g.attributes.position.array),
        phase: z + x,
      });
    }
  }
  return { flags, texture, skyTexture, bannerTextures };
}
