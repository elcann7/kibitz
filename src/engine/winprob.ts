import { Chess } from 'chess.js';
import type { Color, PositionEval, Score } from './types';

/**
 * Win probability model used by Lichess (lila: `WinPercent.fromCentiPawns`).
 * Fitted on real games: maps a centipawn eval to the expected win chance.
 *   win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
 * Lichess clamps cp to ±1000 before converting.
 */
const K = 0.00368208;
const CP_CEIL = 1000;

export function winFromCp(cp: number): number {
  const c = Math.max(-CP_CEIL, Math.min(CP_CEIL, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-K * c)) - 1);
}

/** Win% for White (0..100) from a White-POV score. */
export function winWhite(score: Score): number {
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    // "mate 0" should not appear for a non-terminal position; treat as neutral.
    return 50;
  }
  return winFromCp(score.value);
}

export function forColor(winWhitePct: number, color: Color): number {
  return color === 'w' ? winWhitePct : 100 - winWhitePct;
}

export function sideToMove(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/**
 * Win% for White of a position, using its best engine line, or the result for
 * terminal positions. If `terminal` is missing and there are no lines, the
 * position is inspected with chess.js.
 */
export function positionWinWhite(pe: PositionEval): number {
  let terminal = pe.terminal;
  if (!terminal && pe.lines.length === 0) {
    const c = new Chess(pe.fen);
    if (c.isCheckmate()) terminal = 'checkmate';
    else if (c.isDraw() || c.isStalemate()) terminal = 'draw';
  }
  if (terminal === 'checkmate') return sideToMove(pe.fen) === 'w' ? 0 : 100;
  if (terminal === 'stalemate' || terminal === 'draw') return 50;
  const best = pe.lines[0];
  return best ? winWhite(best.score) : 50;
}

/** Human readable eval string from White's POV: "+1.25", "-0.40", "M3", "-M2". */
export function formatScore(score: Score): string {
  if (score.type === 'mate') {
    if (score.value === 0) return '#';
    return score.value > 0 ? `M${score.value}` : `-M${-score.value}`;
  }
  const v = score.value / 100;
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}`;
}
