#!/usr/bin/env node
/**
 * Validates every opening course in src/data/courses/*.json:
 *  1. schema basics and unique ids,
 *  2. every SAN move is legal (chess.js),
 *  3. Stockfish (depth 14 by default): none of OUR moves loses more than
 *     MAX_LOSS win% versus the engine's best move (gambit lines get GAMBIT_LOSS),
 *     unless the line is a trap line and the move belongs to the opponent,
 *  4. the final position is acceptable for our side (≥ -0.6, gambits ≥ -1.2),
 *  5. `dubious` trap lines: our moves may lose up to 30 win% but the line must end
 *     with our side at least +2.0 (the trap worked).
 *
 * Usage: node scripts/validate-courses.mjs [--depth 14] [--no-engine] [file...]
 * Exit code 1 when any line fails (used by `npm run validate:courses`).
 */
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'src', 'data', 'courses');
const args = process.argv.slice(2);
const depthIdx = args.indexOf('--depth');
const DEPTH = depthIdx >= 0 ? Number(args[depthIdx + 1]) : 14;
const NO_ENGINE = args.includes('--no-engine');
const files = args.filter((a, i) => a.endsWith('.json') && args[i - 1] !== '--depth');

const MAX_LOSS = 8; // win% points a repertoire move may lose vs best
const GAMBIT_LOSS = 14;
const FINAL_MIN = -60; // centipawns, our POV
const FINAL_MIN_GAMBIT = -120;
const DUBIOUS_LOSS = 30; // a deliberately risky trap move may lose this much win%
const FINAL_MIN_DUBIOUS = 200; // ...but the trap must have worked by the end of the line

const winFromCp = (cp) => {
  const c = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
};

// ---------- engine ----------
let engine = null;
function startEngine() {
  const require = createRequire(import.meta.url);
  const pkg = dirname(require.resolve('stockfish/package.json'));
  const proc = spawn(process.execPath, [join(pkg, 'bin', 'stockfish-19-lite-single.js')]);
  let buf = '';
  let waiter = null;
  let lines = [];
  proc.stdout.on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      lines.push(line);
      if ((line.startsWith('bestmove') || line === 'readyok') && waiter) {
        const w = waiter;
        waiter = null;
        const out = lines;
        lines = [];
        w(out);
      }
    }
  });
  const send = (s) => proc.stdin.write(s + '\n');
  const wait = () => new Promise((r) => (waiter = r));
  return { proc, send, wait };
}

/** Score in centipawns from the side-to-move POV (mate → ±10000). */
async function evalFen(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return -10000;
  if (c.isDraw() || c.isStalemate()) return 0;
  engine.send(`position fen ${fen}`);
  engine.send(`go depth ${DEPTH}`);
  const out = await engine.wait();
  let score = 0;
  for (const l of out) {
    const m = l.match(/ depth (\d+) .*score (cp|mate) (-?\d+)/);
    if (!m || Number(m[1]) !== DEPTH) continue;
    score = m[2] === 'cp' ? Number(m[3]) : Number(m[3]) > 0 ? 10000 : -10000;
  }
  return score;
}

// ---------- validation ----------
const problems = [];
const fail = (where, msg) => problems.push(`${where}: ${msg}`);

const isText = (t) => t && typeof t.az === 'string' && typeof t.en === 'string' && t.az && t.en;

async function validateCourse(path) {
  const course = JSON.parse(readFileSync(path, 'utf-8'));
  const where = course.id ?? path;
  if (!course.id || !isText(course.title) || !isText(course.description)) fail(where, 'missing id/title/description');
  if (course.side !== 'w' && course.side !== 'b') fail(where, 'side must be "w" or "b"');
  const ids = new Set();
  let nLines = 0;
  for (const ch of course.chapters ?? []) {
    if (!isText(ch.title)) fail(`${where}/${ch.id}`, 'chapter title missing');
    for (const line of ch.lines ?? []) {
      nLines++;
      const lw = `${where}/${ch.id}/${line.id}`;
      if (ids.has(line.id)) fail(lw, 'duplicate line id');
      ids.add(line.id);
      if (!isText(line.name)) fail(lw, 'name missing');
      for (const [k, v] of Object.entries(line.notes ?? {})) {
        if (!isText(v)) fail(lw, `note ${k} must have az and en`);
        if (Number(k) >= line.moves.length) fail(lw, `note ${k} points past the last move`);
      }
      const c = new Chess(line.startFen);
      const fens = [c.fen()];
      let legal = true;
      for (const [i, san] of line.moves.entries()) {
        try {
          c.move(san);
          fens.push(c.fen());
        } catch {
          fail(lw, `illegal move #${i} "${san}" after ${line.moves.slice(0, i).join(' ')}`);
          legal = false;
          break;
        }
      }
      if (!legal || NO_ENGINE) continue;

      // Engine checks for our moves.
      const ours = course.side;
      const limit = line.dubious ? DUBIOUS_LOSS : line.isGambit ? GAMBIT_LOSS : MAX_LOSS;
      for (let i = 0; i < line.moves.length; i++) {
        const mover = new Chess(fens[i]).turn();
        if (mover !== ours) continue;
        const best = await evalFen(fens[i]); // mover POV
        const after = -(await evalFen(fens[i + 1])); // back to mover POV
        const loss = winFromCp(best) - winFromCp(after);
        if (loss > limit) {
          fail(lw, `move #${i} ${line.moves[i]} loses ${loss.toFixed(1)} win% (best ${best}cp, after ${after}cp)`);
        }
      }
      const finalFen = fens[fens.length - 1];
      const stm = new Chess(finalFen).turn();
      const finalEval = (await evalFen(finalFen)) * (stm === ours ? 1 : -1);
      const min = line.dubious ? FINAL_MIN_DUBIOUS : line.isGambit ? FINAL_MIN_GAMBIT : FINAL_MIN;
      if (finalEval < min) fail(lw, `final position is ${finalEval}cp for our side (min ${min})`);
      process.stdout.write('.');
    }
  }
  return nLines;
}

const targets = files.length
  ? files.map((f) => resolve(f))
  : readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => join(DIR, f));

if (!NO_ENGINE) {
  engine = startEngine();
  engine.send('uci');
  engine.send('isready');
  await engine.wait();
}
let total = 0;
for (const t of targets) total += await validateCourse(t);
if (engine) engine.proc.kill();
console.log(`\n${targets.length} course file(s), ${total} line(s) checked at depth ${DEPTH}.`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log('All courses valid.');
