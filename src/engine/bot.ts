/**
 * Bots: Stockfish that plays like a human of a given strength (lead-owned).
 *
 * Instead of a crippled engine we search a few candidate moves (MultiPV) and pick
 * one at random, weighted by how good it is. Weaker bots pick from a flatter
 * distribution, search less deeply and sometimes make an outright blunder
 * (a random legal move), which is how real low-rated games look. Ratings are
 * approximate labels calibrated by feel, not measured Elo.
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
    return uciOf(legal[Math.floor(random() * legal.length)]!);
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

function uciOf(m: { from: string; to: string; promotion?: string }): string {
  return m.from + m.to + (m.promotion ?? '');
}
