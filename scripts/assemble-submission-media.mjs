import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const folder = path.join(root, 'media/submission');
const manifest = JSON.parse(await readFile(path.join(folder, 'manifest.json'), 'utf8'));
for (const asset of manifest.assets) {
  if (!/^[a-z0-9-]+\.mp4$/.test(asset.name)) throw new Error('Invalid media filename');
  const pieces = [];
  for (const part of asset.parts) {
    if (!/^[a-z0-9.-]+$/.test(part.name)) throw new Error('Invalid media part filename');
    const bytes = await readFile(path.join(folder, part.name));
    if (createHash('sha256').update(bytes).digest('hex') !== part.sha256) throw new Error(`Corrupt media part: ${part.name}`);
    pieces.push(bytes);
  }
  const result = Buffer.concat(pieces);
  if (result.length !== asset.bytes || createHash('sha256').update(result).digest('hex') !== asset.sha256) throw new Error(`Media integrity check failed: ${asset.name}`);
  await mkdir(path.join(root, 'public/submission'), { recursive: true });
  await writeFile(path.join(root, 'public/submission', asset.name), result);
  console.log(`Verified and assembled ${asset.name} (${result.length} bytes)`);
}
