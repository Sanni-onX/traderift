import './assemble-submission-media.mjs';
import { spawnSync } from 'node:child_process';

const result = spawnSync(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'build'],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      TRADERIFT_PLATFORM: 'railway',
      NITRO_PRESET: 'node',
    },
  },
);
process.exit(result.status ?? 1);
