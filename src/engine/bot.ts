/**
 * Bots: Stockfish that plays like a human of a given strength (lead-owned).
 *
 * Instead of a crippled engine we search a few candidate moves (MultiPV) and pick
 * one at random, weighted by how good it is. Weaker bots pick from a flatter
 * distribution, search less deeply and sometimes make a human-looking mistake
 * (pickPlausibleMistake: a natural move that loses 8-60 win%). Ratings are
 * approximate labels, not measured Elo.
 */
import { Chess } from 'chess.js';
import type { PositionEval } from './types';
import { forColor, sideToMove, winWhite } from './winprob';

export interface BotLevel {
  id: string;
  /** Approximate playing strength shown to the user. */
  rating: number;
  /** Full-strength engine: shown as 'Max' instead of a number. */
  isMax?: boolean;
  /** Search depth for the candidate moves. */
  depth: number;
  /** Number of candidate moves considered. */
  multiPv: number;
  /** Softmax temperature over win% points: higher = more random among candidates. */
  temperature: number;
  /** Probability of playing a random legal move instead (a human blunder). */
  blunderRate: number;
}

export const BOT_LEVELS: BotLevel[] = [
  { id: 'r250', rating: 250, depth: 4, multiPv: 8, temperature: 30, blunderRate: 0.3 },
  { id: 'r400', rating: 400, depth: 5, multiPv: 8, temperature: 22, blunderRate: 0.22 },
  { id: 'r600', rating: 600, depth: 6, multiPv: 7, temperature: 15, blunderRate: 0.14 },
  { id: 'r800', rating: 800, depth: 7, multiPv: 6, temperature: 10, blunderRate: 0.09 },
  { id: 'r1000', rating: 1000, depth: 8, multiPv: 6, temperature: 7, blunderRate: 0.05 },
  { id: 'r1200', rating: 1200, depth: 9, multiPv: 5, temperature: 4.5, blunderRate: 0.03 },
  { id: 'r1400', rating: 1400, depth: 10, multiPv: 5, temperature: 3, blunderRate: 0.015 },
  { id: 'r1600', rating: 1600, depth: 11, multiPv: 4, temperature: 2, blunderRate: 0.008 },
  { id: 'r1800', rating: 1800, depth: 12, multiPv: 4, temperature: 1.3, blunderRate: 0.004 },
  { id: 'r2000', rating: 2000, depth: 13, multiPv: 3, temperature: 0.8, blunderRate: 0 },
  { id: 'r2200', rating: 2200, depth: 14, multiPv: 3, temperature: 0.45, blunderRate: 0 },
  { id: 'r2500', rating: 2500, depth: 16, multiPv: 2, temperature: 0.2, blunderRate: 0 },
  // Full Stockfish 19 strength (~3500+ at long time controls). In the browser it plays a
  // deep fixed-depth search; still far beyond any human, so no number is shown.
  { id: 'max', rating: 3500, isMax: true, depth: 22, multiPv: 1, temperature: 0, blunderRate: 0 },
];

export type BotEvaluate = (fen: string, opts: { depth: number; multiPv: number }) => Promise<PositionEval>;

/** Deterministic tests pass their own random source. */
export type Random = () => number;

/**
 * Picks the bot's move in `fen`. Never misses a mate in one for itself at any level
 * above 400, and never plays an illegal move.
 */
export async function chooseBotMove(
  fen: string,
  level: BotLevel,
  evaluate: BotEvaluate,
  random: Random = Math.random,
): Promise<string> {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) throw new Error('No legal moves');
  if (legal.length === 1) return uciOf(legal[0]!);

  // Mate in one is found by everyone above beginner level.
  if (level.rating > 400) {
    for (const m of legal) {
      chess.move(m);
      const mate = chess.isCheckmate();
      chess.undo();
      if (mate) return uciOf(m);
    }
  }

  if (level.blunderRate > 0 && random() < level.blunderRate) {
    // A human mistake, not a random move: a natural-looking move that really loses something.
    const wide = await evaluate(fen, { depth: Math.max(4, level.depth - 2), multiPv: Math.min(12, legal.length) });
    const mistake = pickPlausibleMistake(fen, wide, random);
    if (mistake) return mistake;
  }

  const pe = await evaluate(fen, { depth: level.depth, multiPv: Math.min(level.multiPv, legal.length) });
  const lines = pe.lines.filter((l) => l.uci);
  if (lines.length === 0) return uciOf(legal[0]!);
  if (level.temperature <= 0 || lines.length === 1) return lines[0]!.uci;

  const mover = sideToMove(fen);
  const wins = lines.map((l) => forColor(winWhite(l.score), mover));
  const best = Math.max(...wins);
  const weights = wins.map((w) => Math.exp((w - best) / level.temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = random() * total;
  for (let i = 0; i < lines.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return lines[i]!.uci;
  }
  return lines[0]!.uci;
}

/** A short human-like pause before the bot moves (ms), longer for stronger bots. */
export function botThinkMs(level: BotLevel, random: Random = Math.random): number {
  const base = 350 + level.rating / 6;
  return Math.round(base + random() * base * 0.8);
}

/** Loss band (win% points) that counts as a real but human-sized mistake. */
const MISTAKE_MIN_LOSS = 8;
const MISTAKE_MAX_LOSS = 60;

/**
 * Chooses among engine candidates that lose 8-60 win% the one a human would most
 * plausibly play: captures, checks, developing and central moves are attractive;
 * aimless king walks and edge-pawn pushes are not. Returns null when no candidate
 * falls in the band (then the bot simply plays its normal move).
 */
export function pickPlausibleMistake(fen: string, pe: PositionEval, random: Random = Math.random): string | null {
  const mover = sideToMove(fen);
  const lines = pe.lines.filter((l) => l.uci);
  if (lines.length < 2) return null;
  const wins = lines.map((l) => forColor(winWhite(l.score), mover));
  const best = Math.max(...wins);
  const chess = new Chess(fen);
  const moveNo = chess.moveNumber();
  const pool: Array<{ uci: string; weight: number }> = [];
  lines.forEach((l, i) => {
    const loss = best - wins[i]!;
    if (loss < MISTAKE_MIN_LOSS || loss > MISTAKE_MAX_LOSS) return;
    let m;
    try {
      m = chess.move({ from: l.uci.slice(0, 2), to: l.uci.slice(2, 4), promotion: l.uci[4] });
    } catch {
      return;
    }
    const check = chess.inCheck();
    chess.undo();
    let natural = 0;
    if (m.captured) natural += 2.5;
    if (check) natural += 1.5;
    if ((m.piece === 'n' || m.piece === 'b') && moveNo <= 12) natural += 1.5;
    if (m.piece === 'p' && 'cdef'.includes(m.to[0]!)) natural += 1;
    if (m.piece === 'q' && moveNo <= 10) natural += 1; // the early queen sortie
    if (m.piece === 'k' && !m.isKingsideCastle() && !m.isQueensideCastle()) natural -= 2;
    if (m.piece === 'p' && 'ah'.includes(m.to[0]!)) natural -= 1;
    pool.push({ uci: l.uci, weight: Math.exp(natural / 1.5) });
  });
  if (pool.length === 0) return null;
  const total = pool.reduce((a, b) => a + b.weight, 0);
  let r = random() * total;
  for (const c of pool) {
    r -= c.weight;
    if (r <= 0) return c.uci;
  }
  return pool[pool.length - 1]!.uci;
}

function uciOf(m: { from: string; to: string; promotion?: string }): string {
  return m.from + m.to + (m.promotion ?? '');
}
