#!/usr/bin/env node
/**
 * Validates src/data/lessons/*.json (see src/data/lessons/schema.ts):
 *  - texts have az + en, ids unique,
 *  - every FEN loads, main lines and challenge solutions are legal,
 *  - Stockfish: each learner move in a solution is the best move or within
 *    MAX_LOSS win% of it (so a lesson never teaches a bad move),
 *  - endgame drills: 'mate'/'win'/'promote' positions are winning for the
 *    learner (>= +4.0 or mate), 'draw' positions are within ±1.0.
 * Usage: node scripts/validate-lessons.mjs [--depth 16] [--no-engine] [file...]
 */
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'src', 'data', 'lessons');
const args = process.argv.slice(2);
const di = args.indexOf('--depth');
const DEPTH = di >= 0 ? Number(args[di + 1]) : 16;
const NO_ENGINE = args.includes('--no-engine');
const files = args.filter((a) => a.endsWith('.json'));
const MAX_LOSS = 6;

const winFromCp = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1);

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
  return { proc, send: (s) => proc.stdin.write(s + '\n'), wait: () => new Promise((r) => (waiter = r)) };
}

/** Side-to-move POV centipawns (mate = ±10000) and best move. */
async function evalFen(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { cp: -10000, best: null };
  if (c.isDraw() || c.isStalemate()) return { cp: 0, best: null };
  engine.send(`position fen ${fen}`);
  engine.send(`go depth ${DEPTH}`);
  const out = await engine.wait();
  let cp = 0;
  let best = null;
  for (const l of out) {
    const m = l.match(/ depth (\d+) .*score (cp|mate) (-?\d+).* pv (\S+)/);
    if (m && Number(m[1]) === DEPTH) {
      cp = m[2] === 'cp' ? Number(m[3]) : Number(m[3]) > 0 ? 10000 : -10000;
      best = m[4];
    }
    const bm = l.match(/^bestmove (\S+)/);
    if (bm && !best) best = bm[1];
  }
  return { cp, best };
}

const problems = [];
const fail = (w, msg) => problems.push(`${w}: ${msg}`);
const isText = (t) => t && typeof t.az === 'string' && typeof t.en === 'string' && t.az && t.en;
const ids = new Set();
const uniq = (w, id) => {
  if (ids.has(id)) fail(w, `duplicate id ${id}`);
  ids.add(id);
};
const load = (w, fen) => {
  try {
    return new Chess(fen);
  } catch (e) {
    fail(w, `bad FEN ${fen}: ${e.message}`);
    return null;
  }
};
const play = (c, uci) => {
  try {
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
};

async function checkLesson(l, file) {
  const w = `${file}/${l.id}`;
  uniq(w, l.id);
  if (!isText(l.title)) fail(w, 'title');
  if (!Array.isArray(l.ideas) || l.ideas.length === 0 || !l.ideas.every(isText)) fail(w, 'ideas');
  if (l.mainLine) {
    const c = new Chess();
    for (const san of l.mainLine) {
      try {
        c.move(san);
      } catch {
        fail(w, `illegal main line move ${san}`);
        break;
      }
    }
  }
  for (const ch of l.challenges ?? []) {
    const cw = `${w}/${ch.id}`;
    uniq(cw, ch.id);
    if (!isText(ch.prompt) || !isText(ch.success)) fail(cw, 'prompt/success text');
    const c = load(cw, ch.fen);
    if (!c || !Array.isArray(ch.solution) || ch.solution.length === 0) {
      fail(cw, 'no solution');
      continue;
    }
    for (let i = 0; i < ch.solution.length; i++) {
      const fen = c.fen();
      const uci = ch.solution[i];
      const learner = i % 2 === 0;
      if (learner && !NO_ENGINE) {
        const before = await evalFen(fen);
        const m = play(c, uci);
        if (!m) {
          fail(cw, `illegal solution move #${i} ${uci}`);
          break;
        }
        const after = await evalFen(c.fen());
        const loss = winFromCp(before.cp) - winFromCp(-after.cp);
        if (loss > MAX_LOSS) fail(cw, `solution move #${i} ${uci} loses ${loss.toFixed(1)} win% (engine prefers ${before.best})`);
      } else if (!play(c, uci)) {
        fail(cw, `illegal solution move #${i} ${uci}`);
        break;
      }
    }
    process.stdout.write('.');
  }
}


/** Lone defending king against Q, R, two bishops or bishop + knight: a known forced mate. */
function isBasicMate(c) {
  const me = c.turn();
  const mine = [];
  let theirs = 0;
  for (const row of c.board()) for (const p of row) {
    if (!p || p.type === 'k') continue;
    if (p.color === me) mine.push(p.type);
    else theirs++;
  }
  if (theirs > 0) return false;
  const s = mine.sort().join('');
  return mine.includes('q') || mine.includes('r') || s === 'bb' || s === 'bn';
}

async function checkEndgame(e, file) {
  const w = `${file}/${e.id}`;
  uniq(w, e.id);
  if (!isText(e.title) || !isText(e.explanation)) fail(w, 'title/explanation');
  const c = load(w, e.fen);
  if (!c || NO_ENGINE) return;
  if (c.isGameOver()) return fail(w, 'position is already over');
  const { cp } = await evalFen(e.fen);
  if (e.goal === 'mate' && isBasicMate(c)) return process.stdout.write('.');
  if (e.goal === 'draw' ? Math.abs(cp) > 100 : cp < 400) fail(w, `goal ${e.goal} but engine says ${cp}cp for the learner`);
  process.stdout.write('.');
}

const targets = files.length
  ? files.map((f) => resolve(f))
  : existsSync(DIR)
    ? readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => join(DIR, f))
    : [];
if (!NO_ENGINE) {
  engine = startEngine();
  engine.send('uci');
  engine.send('isready');
  await engine.wait();
}
let nL = 0;
let nE = 0;
for (const t of targets) {
  const data = JSON.parse(readFileSync(t, 'utf-8'));
  const name = t.split(/[\\/]/).pop();
  for (const l of data.lessons ?? []) {
    await checkLesson(l, name);
    nL++;
  }
  for (const e of data.endgames ?? []) {
    await checkEndgame(e, name);
    nE++;
  }
}
if (engine) engine.proc.kill();
console.log(`\n${targets.length} file(s): ${nL} lesson(s), ${nE} endgame drill(s) checked at depth ${DEPTH}.`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log('All lessons valid.');
