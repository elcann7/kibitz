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
  /** Position after the user's move. */
  fenAfterWrong: string;
  /** The opponent's best reply (UCI), i.e. how the mistake is punished; null if the game ended. */
  replyUci: string | null;
  /** Position after that reply, for showing it on the board. */
  fenAfterReply: string | null;
}

/**
 * How a move other than the engine's first choice is graded when the position has no
 * single forced answer (your own game mistakes, Review "Retry"):
 *  - 'accept': loses at most ACCEPT_LOSS win% vs the best move: it also fixes the mistake;
 *  - 'close':  loses at most CLOSE_LOSS: a decent move, but there is a clearly stronger one
 *              (try again, not counted as a failure);
 *  - 'wrong':  anything worse.
 * The tolerance also absorbs the noise of quick, shallow engine checks.
 */
export const ACCEPT_LOSS = 3;
export const CLOSE_LOSS = 6;
export type AlternativeGrade = 'accept' | 'close' | 'wrong';

export function gradeAlternative(lossPct: number): AlternativeGrade {
  if (lossPct <= ACCEPT_LOSS) return 'accept';
  if (lossPct <= CLOSE_LOSS) return 'close';
  return 'wrong';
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
  const replyUci = after.lines[0]?.uci ?? null;
  let fenAfterReply: string | null = null;
  if (replyUci) {
    const r = new Chess(fenAfter);
    try {
      r.move({ from: replyUci.slice(0, 2), to: replyUci.slice(2, 4), promotion: replyUci[4] });
      fenAfterReply = r.fen();
    } catch {
      fenAfterReply = null;
    }
  }
  return { result, explanation, playable, fenAfterWrong: fenAfter, replyUci: fenAfterReply ? replyUci : null, fenAfterReply };
}
