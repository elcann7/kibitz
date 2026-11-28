/**
 * "Why is this move wrong?" for lessons, opening drills and puzzles (lead-owned).
 * Evaluates the position before and after the user's move with the engine and
 * reuses the review coach, so the user gets the same kind of sentence as in
 * Game Review: what the move allows and what the opponent can do now.
 */
import { Chess } from 'chess.js';
import { classifyPly } from '../engine/classify';
import type { PlyResult, PositionEval } from '../engine/types';
import { explain, type Explanation, type Lang } from './explain';

export type QuickEvaluate = (fen: string, opts: { depth: number; multiPv: number }) => Promise<PositionEval>;

export interface WrongMoveFeedback {
  result: PlyResult;
  explanation: Explanation;
  /** True when the move is objectively fine (e.g. a playable alternative to the course move). */
  playable: boolean;
}

/**
 * @param expectedUci the move the lesson/drill wanted (shown as "better" when the engine agrees).
 */
export async function explainWrongMove(
  fenBefore: string,
  wrongUci: string,
  lang: Lang,
  evaluate: QuickEvaluate,
  opts: { depth?: number; moveNumber?: number } = {},
): Promise<WrongMoveFeedback> {
  const depth = opts.depth ?? 12;
  const c = new Chess(fenBefore);
  c.move({ from: wrongUci.slice(0, 2), to: wrongUci.slice(2, 4), promotion: wrongUci[4] ?? 'q' });
  const fenAfter = c.fen();
  const [before, after] = await Promise.all([
    evaluate(fenBefore, { depth, multiPv: 2 }),
    c.isGameOver() ? Promise.resolve<PositionEval>({ fen: fenAfter, depth: 0, lines: [], terminal: c.isCheckmate() ? 'checkmate' : 'draw' }) : evaluate(fenAfter, { depth, multiPv: 1 }),
  ]);
  const moveNumber = opts.moveNumber ?? Number(fenBefore.split(' ')[5] ?? 1);
  const input = { fenBefore, playedUci: wrongUci, before, after, isBook: false, moveNumber };
  const result = classifyPly(input);
  const explanation = explain(input, result, lang);
  const playable = result.cls === 'best' || result.cls === 'excellent' || result.cls === 'good' || result.cls === 'great' || result.cls === 'brilliant';
  return { result, explanation, playable };
}
