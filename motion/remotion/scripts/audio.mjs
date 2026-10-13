import fs from 'node:fs';
import { timelines, allEvents, duration, BPM } from '../src/timeline.mjs';
const rate = 48000,
  beat = 60 / BPM;
for (const kind of Object.keys(timelines)) {
  const seconds = duration(kind),
    n = rate * seconds,
    left = new Float32Array(n),
    right = new Float32Array(n);
  let seed = 83;
  const noise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  function add(at, len, fn, amp = 0.1, pan = 0) {
    const start = Math.round(at * rate),
      count = Math.round(len * rate);
    for (let j = 0; j < count && start + j < n; j++) {
      if (start + j < 0) continue;
      const v = fn(j / rate, j / count) * amp;
      left[start + j] += v * (1 - pan * 0.55);
      right[start + j] += v * (1 + pan * 0.55);
    }
  }
  const note = (m) => 440 * 2 ** ((m - 69) / 12);
  const roots = [38, 34, 41, 36];
  for (let b = 0; b < seconds / beat; b++) {
    const at = b * beat,
      bar = Math.floor(b / 4),
      root = roots[Math.floor(bar / 4) % 4];
    add(
      at,
      0.28,
      (t) =>
        Math.sin(2 * Math.PI * (47 * t + 15 * (1 - Math.exp(-t * 36)))) *
        Math.exp(-t * 18),
      0.32,
    );
    if (b % 2 === 1) {
      add(at, 0.17, (t) => noise() * Math.exp(-t * 29), 0.13);
      add(
        at,
        0.17,
        (t) => Math.sin(2 * Math.PI * 180 * t) * Math.exp(-t * 26),
        0.065,
      );
    }
    for (let h = 0; h < 2; h++)
      add(
        at + h * 0.25,
        0.07,
        (t) => noise() * Math.exp(-t * 65),
        h ? 0.04 : 0.026,
        h ? 0.5 : -0.5,
      );
    add(
      at,
      0.38,
      (t, u) =>
        (Math.sin(2 * Math.PI * note(root) * t) +
          0.18 * Math.sin(2 * Math.PI * note(root) * 2 * t)) *
        Math.sin(Math.PI * u) ** 0.45,
      0.15,
    );
    const arp = [0, 7, 12, 15, 12, 7, 10, 7];
    for (let k = 0; k < 2; k++) {
      const freq = note(root + 24 + arp[(b * 2 + k) % 8]);
      for (let echo = 0; echo < 3; echo++)
        add(
          at + k * 0.25 + echo * 0.375,
          0.52,
          (t) =>
            Math.sin(2 * Math.PI * freq * t) *
            Math.exp(-t * 9) *
            Math.min(1, t * 100),
          0.06 * 0.32 ** echo,
          k ? -0.6 : 0.6,
        );
    }
    if (b % 8 === 0)
      for (const interval of [0, 7, 15])
        add(
          at,
          3.8,
          (t, u) =>
            Math.sin(2 * Math.PI * note(root + 12 + interval) * t) *
            Math.sin(Math.PI * u),
          0.033,
          interval === 7 ? -0.7 : 0.7,
        );
  }
  for (const scene of timelines[kind]) {
    if (scene.start)
      add(scene.start - 0.32, 0.34, (t, u) => noise() * u * u, 0.06);
    add(
      scene.start,
      0.5,
      (t) => Math.sin(2 * Math.PI * 58 * t) * Math.exp(-t * 8),
      0.16,
    );
  }
  for (const e of allEvents(kind)) {
    if (e.type === 'tap')
      add(
        e.at,
        0.085,
        (t) =>
          (Math.sin(2 * Math.PI * 1350 * t) + noise() * 0.2) *
          Math.exp(-t * 70),
        0.11,
      );
    if (e.type === 'typing')
      for (let i = 0; i < 3; i++)
        add(
          e.at + i * 0.13,
          0.055,
          (t) => noise() * Math.exp(-t * 85),
          0.085,
          (i - 1) * 0.3,
        );
    if (['notify', 'send', 'win'].includes(e.type)) {
      const tones = e.type === 'win' ? [74, 78, 81, 86] : [81, 86];
      tones.forEach((m, i) =>
        add(
          e.at + i * 0.095,
          0.65,
          (t) =>
            Math.sin(2 * Math.PI * note(m) * t) *
            Math.exp(-t * 6) *
            Math.min(1, t * 150),
          0.1,
          i % 2 ? 0.4 : -0.4,
        ),
      );
    }
    if (e.type === 'impact')
      add(
        e.at,
        0.2,
        (t) =>
          (noise() * 0.7 + Math.sin(2 * Math.PI * 240 * t)) * Math.exp(-t * 26),
        0.075,
      );
  }
  let peak = 0;
  for (let i = 0; i < n; i++)
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const out = Buffer.alloc(44 + n * 4);
  out.write('RIFF');
  out.writeUInt32LE(out.length - 8, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(2, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 4, 28);
  out.writeUInt16LE(4, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate,
      fade = Math.min(1, t / 0.025, (seconds - t) / 0.8),
      g = (0.85 / Math.max(1, peak)) * fade;
    out.writeInt16LE(
      Math.round(Math.max(-1, Math.min(1, left[i] * g)) * 32767),
      44 + i * 4,
    );
    out.writeInt16LE(
      Math.round(Math.max(-1, Math.min(1, right[i] * g)) * 32767),
      46 + i * 4,
    );
  }
  fs.mkdirSync('public', { recursive: true });
  fs.writeFileSync(`public/${kind}-score.wav`, out);
  console.log(
    `${kind}: ${seconds}s stereo original score, ${allEvents(kind).length} synchronized UI effects, peak ${peak.toFixed(3)}`,
  );
}
