import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const root = path.resolve('C:/Users/Micro/Desktop/TradeRift');
assertRepo();
function assertRepo() {
  if (!fs.existsSync(path.join(root, '.git')))
    throw new Error('Expected standalone TradeRift git repository.');
}
const source = path.join(root, 'motion/remotion'),
  dest = path.join(root, 'public/submission');
fs.mkdirSync(source, { recursive: true });
fs.mkdirSync(dest, { recursive: true });
for (const file of [
  'package.json',
  'package-lock.json',
  'README.md',
  '.gitignore',
  'motion-review.html',
])
  fs.copyFileSync(file, path.join(source, file));
for (const folder of ['src', 'scripts'])
  fs.cpSync(folder, path.join(source, folder), { recursive: true });
fs.mkdirSync(path.join(source, 'public'), { recursive: true });
for (const file of [
  'icon.svg',
  'thundersteppe-ground.png',
  'thundersteppe-horizon.png',
  'corsair-duel.png',
  'corsair-long.webp',
  'corsair-short.webp',
])
  fs.copyFileSync(path.join('public', file), path.join(source, 'public', file));
for (const kind of ['pitch', 'technical']) {
  for (const aspect of ['desktop', 'portrait'])
    fs.copyFileSync(
      `renders/final/${kind}-${aspect}.mp4`,
      path.join(dest, `${kind}-motion-v3-${aspect}.mp4`),
    );
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    `renders/${kind}-desktop-cover.png`,
    '-frames:v',
    '1',
    '-q:v',
    '2',
    '-update',
    '1',
    '-y',
    path.join(dest, `${kind}-motion-v3-cover.jpg`),
  ]);
}
fs.copyFileSync('motion-review.html', path.join(dest, 'motion.html'));
fs.copyFileSync('renders/qa-report.json', path.join(source, 'qa-report.json'));
console.log(
  'Copied source and reviewed exports only. Existing submission videos, application code and environment files were left untouched.',
);
