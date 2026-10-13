import { bundle } from '@remotion/bundler';
import {
  selectComposition,
  renderMedia,
  renderStill,
} from '@remotion/renderer';
import path from 'node:path';
import fs from 'node:fs';
import { timelines, FPS } from '../src/timeline.mjs';
const mode = process.argv[2] || 'review',
  only = process.argv[3];
const browserExecutable =
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const serveUrl = await bundle({
  entryPoint: path.resolve('src/index.tsx'),
  publicDir: path.resolve('public'),
});
fs.mkdirSync('renders', { recursive: true });
const shared = {
  serveUrl,
  browserExecutable,
  chromiumOptions: { gl: 'angle', disableWebSecurity: false },
  timeoutInMilliseconds: 120000,
};
if (mode === 'lobby') {
  const composition = await selectComposition({ ...shared, id: 'LobbyAsset' });
  await renderStill({
    ...shared,
    composition,
    frame: 20,
    output: 'public/lobby.png',
  });
} else if (mode === 'battle') {
  const composition = await selectComposition({ ...shared, id: 'BattleAsset' });
  await renderStill({
    ...shared,
    composition,
    frame: 360,
    output: 'renders/battle-review.png',
  });
  await renderMedia({
    ...shared,
    composition,
    outputLocation: 'public/battle.mp4',
    codec: 'h264',
    crf: 17,
    concurrency: 2,
    onProgress: ({ progress }) => {
      if (Math.round(progress * 100) % 10 === 0)
        process.stdout.write(`battle ${Math.round(progress * 100)}%\r`);
    },
  });
} else
  for (const kind of ['pitch', 'technical'])
    for (const aspect of ['desktop', 'portrait']) {
      const id = `${kind}-${aspect}`;
      if (only && id !== only) continue;
      const composition = await selectComposition({ ...shared, id });
      if (mode === 'review') {
        for (const scene of timelines[kind]) {
          const frame = Math.round(
            (scene.start +
              (scene.id === 'cover' ? 0 : Math.min(scene.seconds - 1, 3.2))) *
              FPS,
          );
          await renderStill({
            ...shared,
            composition,
            frame,
            output: `renders/${id}-${scene.id}.png`,
          });
          console.log(`Reviewed frame: ${id} ${scene.id} ${frame}`);
        }
      } else {
        let last = -1;
        await renderMedia({
          ...shared,
          composition,
          outputLocation: `renders/${id}.mp4`,
          codec: 'h264',
          crf: 16,
          audioBitrate: '320k',
          pixelFormat: 'yuv420p',
          concurrency: 3,
          imageFormat: 'jpeg',
          jpegQuality: 95,
          onProgress: ({ progress }) => {
            const p = Math.floor(progress * 10);
            if (p !== last) {
              last = p;
              console.log(`${id}: ${p * 10}%`);
            }
          },
        });
        console.log(`Exported ${id}`);
      }
    }
