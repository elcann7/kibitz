import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'node_modules', 'stockfish', 'bin');
const outDir = path.join(rootDir, 'public', 'stockfish');

const FILES = [
  'stockfish-19-lite.js',
  'stockfish-19-lite.wasm',
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
  // Full Stockfish 19 JS loaders (~61 KB total). The ~99 MB .wasm binaries are
  // downloaded on demand by users who opt into Deep analysis and cached locally.
  'stockfish-19.js',
  'stockfish-19-single.js',
];

fs.mkdirSync(outDir, { recursive: true });

for (const file of FILES) {
  const src = path.join(srcDir, file);
  const dest = path.join(outDir, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing stockfish asset: ${src}. Run npm install first.`);
  }
  const srcStat = fs.statSync(src);
  const needsCopy =
    !fs.existsSync(dest) ||
    fs.statSync(dest).size !== srcStat.size ||
    fs.statSync(dest).mtimeMs < srcStat.mtimeMs;
  if (needsCopy) {
    fs.copyFileSync(src, dest);
  }
}

console.log(`Copied Stockfish 19 lite engine files to ${path.relative(rootDir, outDir)}`);
