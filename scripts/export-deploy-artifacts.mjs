import { readFile, writeFile } from 'node:fs/promises';

const names = ['MockUSD', 'TradeRiftArena'];
const output = {};
for (const name of names) {
  const path = new URL(`../artifacts/contracts/${name}.sol/${name}.json`, import.meta.url);
  const artifact = JSON.parse(await readFile(path, 'utf8'));
  if (!artifact.bytecode || artifact.bytecode === '0x') throw new Error(`Missing ${name} bytecode. Compile first.`);
  output[name] = { abi: artifact.abi, bytecode: artifact.bytecode };
}
await writeFile(new URL('../lib/deployment-artifacts.json', import.meta.url), `${JSON.stringify(output)}\n`);
