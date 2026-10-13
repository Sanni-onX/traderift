import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
fs.mkdirSync('renders/final', { recursive: true });
for (const kind of ['pitch', 'technical'])
  for (const aspect of ['desktop', 'portrait']) {
    const id = `${kind}-${aspect}`;
    // Normalize Chrome JPEG's full-range BT.601 output for social and mobile players.
    execFileSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        `renders/${id}.mp4`,
        '-vf',
        'scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=full:out_range=limited,format=yuv420p',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '17',
        '-color_range',
        'tv',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        '-y',
        `renders/final/${id}.mp4`,
      ],
      { timeout: 600000 },
    );
    console.log(`Finalized ${id}: Rec.709, H.264, fast-start MP4`);
  }
