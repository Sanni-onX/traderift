import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { timelines } from '../src/timeline.mjs';
for (const kind of ['pitch', 'technical'])
  for (const aspect of ['desktop', 'portrait']) {
    const id = `${kind}-${aspect}`,
      files = timelines[kind].map((s) => `renders/${id}-${s.id}.png`);
    if (!files.every((f) => fs.existsSync(f))) continue;
    const w = aspect === 'desktop' ? 640 : 270,
      h = aspect === 'desktop' ? 360 : 480,
      cols = aspect === 'desktop' ? 2 : 4;
    const inputs = files.flatMap((f) => ['-i', f]);
    const filters = files.map((_, i) => `[${i}:v]scale=${w}:${h}[s${i}]`);
    const layout = files
      .map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`)
      .join('|');
    filters.push(
      `${files.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${files.length}:layout=${layout}:fill=0x0d110f[out]`,
    );
    execFileSync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      ...inputs,
      '-filter_complex',
      filters.join(';'),
      '-map',
      '[out]',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      '-update',
      '1',
      '-y',
      `renders/${id}-contact.jpg`,
    ]);
    console.log(`Contact sheet: ${id}`);
  }
