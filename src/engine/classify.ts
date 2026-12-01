/**
 * Move classification (Brilliant … Blunder). Owned by the lead (see AGENTS.md).
 *
 * All win% values are from the mover's point of view, 0..100 (see winprob.ts).
 * `loss` = win%(engine best) − win%(played), in percentage points.
 *
 * chess.com's exact rules are private; these thresholds follow its public
 * descriptions and Lichess' win% model, tuned so a ~600-1500 player sees
 * meaningful labels rather than noise.
 */
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { VALUE, hangingPieces, materialBalance, playLine, see, tryMove, uciToMove } from '../coach/board-utils';
import { forColor, positionWinWhite, sideToMove, winWhite } from './winprob';
import type { Classification, Color, PlyInput, PlyResult, Score } from './types';

export const T = {
  /** Loss ≤ this counts as playing the engine move ("Best"). */
  BEST: 0.5,
  EXCELLENT: 2,
  GOOD: 5,
  INACCURACY: 10,
  MISTAKE: 20,
  /** Brilliant: the sacrifice must be (near) best. */
  BRILLIANT_MAX_LOSS: 2,
  /** Brilliant: not when already completely winning. */
  BRILLIANT_MAX_WIN_BEFORE: 95,
  /** Brilliant: mover must not be worse than equal afterwards. */
  BRILLIANT_MIN_WIN_AFTER: 50,
  /** Sacrifice: net material the opponent can win (pawn units). */
  SAC_MIN_MATERIAL: 2,
  /**
   * Sacrifice of the moved piece itself: a minor or major piece given up for less
   * (e.g. Bxh3 gxh3 Qxh3, a bishop for two pawns) counts, as on chess.com.
   */
  SAC_PIECE_MIN: 1,
  /** Analysis re-checks a near-best sacrifice at a greater depth when it lost at most this much. */
  SAC_RECHECK_MAX_LOSS: 10,
  /** Great: second-best move is at least this much worse. */
  GREAT_GAP: 15,
  /** Great: the position after must still be playable. */
  GREAT_MIN_WIN_AFTER: 40,
  /** Miss: the move gave back at least this much after the opponent's error. */
  MISS_MIN_LOSS: 10,
  /** Being mated: shortening the mate by this many moves or more is an Inaccuracy. */
  MATE_SHORTEN_INACCURACY: 2,
  /** Being mated: letting the mate come in this many moves or fewer (when it was longer) is a Mistake. */
  MATE_SOON: 2,
  /** Delivering mate: taking this many extra moves over the fastest mate drops Best to Excellent/Good. */
  MATE_SLOWER_EXCELLENT: 2,
  /** Decided positions: no Mistake/Blunder labels when already winning/lost. */
  DECIDED_WIN: 97,
  DECIDED_WIN_AFTER: 95,
  DECIDED_LOST: 3,
} as const;

/** Did the played move offer material? Checked statically and along the engine line. */
export function isSacrifice(fenBefore: string, playedUci: string, afterPv: string[]): boolean {
  return sacrificedPiece(fenBefore, playedUci, afterPv) !== null;
}

/** The piece the played move offers (see isSacrifice), or null when it is not a sacrifice. */
export function sacrificedPiece(fenBefore: string, playedUci: string, afterPv: string[]): PieceSymbol | null {
  const chess = new Chess(fenBefore);
  const mover = sideToMove(fenBefore);
  const move = tryMove(chess, playedUci);
  if (!move) return null;
  // Promotions and checkmates are never counted as sacrifices.
  if (move.promotion || chess.isCheckmate()) return null;
  const fenAfter = chess.fen();
  const captured = move.captured ? VALUE[move.captured] : 0;

  // 1) The moved piece itself can be won (e.g. Bxf7+ Kxf7, Qh7+ Kxh7).
  const movedValue = VALUE[move.promotion ?? move.piece];
  if (movedValue >= 3) {
    const opp = new Chess(fenAfter);
    const gain = see(opp, move.to as Square);
    if (gain - captured >= T.SAC_PIECE_MIN) return move.piece;
  }

  // 2) The move leaves another piece en prise that was not en prise before
  //    (e.g. ignoring a threat to play a stronger move).
  const hangingBeforeList = hangingPieces(fenBefore, mover);
  const hangingBefore = new Set(hangingBeforeList.map((h) => h.square));
  for (const h of hangingPieces(fenAfter, mover)) {
    if (h.square === move.to) continue;
    if (VALUE[h.piece] >= 3 && h.gain >= T.SAC_MIN_MATERIAL + captured && !hangingBefore.has(h.square)) return h.piece;
  }

  // 3) Along the engine's best line the mover is down material after the
  //    opponent's reply and the mover's next move. Material that was already
  //    en prise before the move does not count: saving part of it (e.g. a king
  //    move that defends a hanging rook, so the opponent only wins the exchange)
  //    is damage control, not a sacrifice.
  if (afterPv.length >= 1) {
    const base = materialBalance(new Chess(fenBefore), mover);
    const { chess: c, moves } = playLine(fenAfter, afterPv, 2);
    const first = moves[0];
    if (first?.captured && !c.isCheckmate()) {
      const now = materialBalance(c, mover);
      const alreadyEnPrise = hangingBeforeList.reduce((m, h) => Math.max(m, h.gain), 0);
      if (base - now - alreadyEnPrise >= T.SAC_MIN_MATERIAL) return first.captured;
    }
  }
  return null;
}

function isRecapture(playedUci: string, prev: PlyInput['prevMove']): boolean {
  if (!prev || !prev.captured) return false;
  return uciToMove(playedUci).to === prev.to;
}

export function classifyPly(input: PlyInput): PlyResult {
  const mover = sideToMove(input.fenBefore);
  const bestLine = input.before.lines[0];
  const secondLine = input.before.lines[1];
  const bestUci = bestLine?.uci ?? null;

  const winBefore = forColor(positionWinWhite(input.before), mover);
  const winAfter = forColor(positionWinWhite(input.after), mover);
  const playedIsBest = bestUci !== null && sameMove(bestUci, input.playedUci);
  // Different search depths add noise; when the engine move was played, the loss is 0.
  const loss = playedIsBest ? 0 : Math.max(0, winBefore - winAfter);

  const secondWin = secondLine ? forColor(winWhite(secondLine.score), mover) : null;
  const onlyMove = playedIsBest && (secondWin === null ? legalMoveCount(input.fenBefore) === 1 : winBefore - secondWin >= T.GREAT_GAP);

  const sac = loss <= T.BRILLIANT_MAX_LOSS ? isSacrifice(input.fenBefore, input.playedUci, input.after.lines[0]?.pv ?? []) : false;

  const result = (cls: Classification): PlyResult => ({
    cls,
    winBefore,
    winAfter,
    loss,
    bestUci,
    isSacrifice: sac,
    onlyMove,
  });

  // 1. Book
  if (input.isBook && input.moveNumber <= 15 && loss <= T.GOOD) return result('book');

  // A move that delivers mate is simply the best move.
  const deliversMate = input.after.terminal === 'checkmate' || (input.after.lines.length === 0 && new Chess(input.after.fen).isCheckmate());
  if (deliversMate) return result('best');

  // Mating sacrifices count even when the position was already winning (e.g. Qb8+!! Nxb8 Rd8#).
  const mateAfter = input.after.lines[0]?.score;
  const sacMates = mateAfter?.type === 'mate' && (mover === 'w' ? mateAfter.value > 0 : mateAfter.value < 0);

  // 2. Brilliant
  if (
    sac &&
    loss <= T.BRILLIANT_MAX_LOSS &&
    (winBefore < T.BRILLIANT_MAX_WIN_BEFORE || (playedIsBest && sacMates)) &&
    winAfter >= T.BRILLIANT_MIN_WIN_AFTER &&
    !isRecapture(input.playedUci, input.prevMove)
  ) {
    return result('brilliant');
  }

  // 3. Great: the only good move, not a trivial recapture, not a forced single legal move.
  if (
    onlyMove &&
    secondWin !== null &&
    winAfter >= T.GREAT_MIN_WIN_AFTER &&
    !isRecapture(input.playedUci, input.prevMove) &&
    winBefore < T.DECIDED_WIN
  ) {
    return result('great');
  }

  // 4. Mate on the board: grade by mate distance (win% cannot tell these moves apart).
  const byMate = classifyByMateDistance(bestLine?.score, input.after.lines[0]?.score, mover, playedIsBest);
  if (byMate) return result(byMate);

  // 5. Best (exact engine move is always Best; a tiny loss is Best only when win% isn't clamped/decided)
  if (playedIsBest) return result('best');

  // A move that lets the opponent force mate, when no forced mate existed, is never a small error,
  // even in a position that was already lost (win% saturates there).
  const afterMate = mateFor(input.after.lines[0]?.score, mover);
  const beforeMate = mateFor(bestLine?.score, mover);
  const allowsMate = afterMate !== null && afterMate < 0 && (beforeMate === null || beforeMate > 0);

  // Decided-position guard: winFromCp clamps at ±1000 cp, so losing +15 → +10.5 or -11 → -20
  // produces win% loss = 0. Never reward a non-best move in a decided position with Best.
  const decided =
    !allowsMate &&
    ((winBefore >= T.DECIDED_WIN && winAfter >= T.DECIDED_WIN_AFTER) ||
      (winBefore <= T.DECIDED_LOST && winAfter <= T.DECIDED_LOST));

  if (!decided && loss <= T.BEST) return result('best');

  if (decided) {
    const bScore = bestLine?.score;
    const aScore = input.after.lines[0]?.score;
    if (bScore?.type === 'cp' && aScore?.type === 'cp') {
      const sign = mover === 'w' ? 1 : -1;
      const cpDrop = bScore.value * sign - aScore.value * sign;
      if (cpDrop <= 50) return result('excellent');
    }
    return result('good');
  }

  // 6. Miss: the opponent just erred and the chance was not taken.
  if (
    (input.prevClass === 'mistake' || input.prevClass === 'blunder') &&
    loss >= T.MISS_MIN_LOSS
  ) {
    // Still a Blunder when the move throws the game away entirely.
    if (loss > T.MISTAKE && winAfter < 30) return result('blunder');
    return result('miss');
  }

  // 7. Loss bands
  if (allowsMate && loss <= T.INACCURACY) return result('mistake');
  if (loss <= T.EXCELLENT) return result('excellent');
  if (loss <= T.GOOD) return result('good');
  if (loss <= T.INACCURACY) return result('inaccuracy');
  if (loss <= T.MISTAKE) return result('mistake');
  return result('blunder');
}

/** Mate distance from `color`'s point of view: +n = `color` mates in n, -n = `color` is mated in n, null = no mate. */
function mateFor(score: Score | undefined, color: Color): number | null {
  if (!score || score.type !== 'mate' || score.value === 0) return null;
  return color === 'w' ? score.value : -score.value;
}

/**
 * Once a forced mate is on the board, win% is flat (0 or 100), so every move would look
 * loss-free. These rules compare mate distances instead:
 *  - being mated: the best defence holds out longest; letting mate come sooner is an error
 *    (e.g. mated in 7 with best play, but the move allows mate in 1);
 *  - mating: a slower (but still forced) mate is Excellent/Good, not Best.
 * Returns null when the rule does not apply. A difference of one move is engine noise
 * (the before/after searches end at different depths).
 */
function classifyByMateDistance(
  bestScore: Score | undefined,
  afterScore: Score | undefined,
  mover: Color,
  playedIsBest: boolean,
): Classification | null {
  if (playedIsBest) return null;
  const before = mateFor(bestScore, mover);
  const after = mateFor(afterScore, mover);
  if (before === null || after === null) return null;

  if (before < 0 && after < 0) {
    const longest = -before;
    const got = -after;
    const shortened = longest - got;
    if (shortened <= 0) return 'best';
    if (shortened < T.MATE_SHORTEN_INACCURACY) return 'excellent';
    return got <= T.MATE_SOON ? 'mistake' : 'inaccuracy';
  }

  if (before > 0 && after > 0) {
    // After the move it is the opponent's turn, so the fastest mate has one move fewer left.
    const extra = after - (before - 1);
    if (extra <= 0) return 'best';
    return extra <= T.MATE_SLOWER_EXCELLENT ? 'excellent' : 'good';
  }
  return null;
}

function sameMove(a: string, b: string): boolean {
  // "e7e8" vs "e7e8q": engines always add the promotion piece.
  return a === b || (a.length !== b.length && a.slice(0, 4) === b.slice(0, 4) && (a[4] ?? 'q') === (b[4] ?? 'q'));
}

function legalMoveCount(fen: string): number {
  return new Chess(fen).moves().length;
}

/** Game phase for statistics: opening ≤ move 12, endgame when ≤ 6 pieces (non-pawn, non-king) remain. */
export function gamePhase(fen: string, moveNumber: number): 'opening' | 'middlegame' | 'endgame' {
  const c = new Chess(fen);
  let pieces = 0;
  for (const row of c.board()) for (const sq of row) if (sq && sq.type !== 'p' && sq.type !== 'k') pieces++;
  if (pieces <= 6) return 'endgame';
  if (moveNumber <= 12) return 'opening';
  return 'middlegame';
}

