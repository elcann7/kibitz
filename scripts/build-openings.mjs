import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outPath = path.join(rootDir, 'src', 'data', 'openings.json');

const BASE_URL = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';
const VOLUMES = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];

function fenToEpd(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

async function fetchVolume(filename) {
  const url = `${BASE_URL}${filename}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  }
  return res.text();
}

async function main() {
  const entries = [];
  let skipped = 0;

  for (const vol of VOLUMES) {
    console.log(`Fetching ${vol}...`);
    const text = await fetchVolume(vol);
    const lines = text.split(/\r?\n/);

    // Skip TSV header (eco\tname\tpgn)
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i]?.trim();
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 3) {
        skipped += 1;
        continue;
      }
      const eco = parts[0].trim();
      const name = parts[1].trim();
      const pgn = parts[2].trim();
      if (!eco || !name || !pgn) {
        skipped += 1;
        continue;
      }

      const chess = new Chess();
      try {
        chess.loadPgn(pgn);
      } catch {
        skipped += 1;
        continue;
      }

      const epd = fenToEpd(chess.fen());
      entries.push({ eco, name, pgn, epd });
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(entries), 'utf8');
  console.log(
    `Wrote ${entries.length} openings (${skipped} skipped) to ${path.relative(rootDir, outPath)}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
