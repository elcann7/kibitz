/**
 * Shared engine types. Owned by the lead (see AGENTS.md).
 *
 * IMPORTANT for the Stockfish wrapper: UCI `score cp|mate` is reported from the
 * side-to-move's point of view. Convert every score to WHITE's point of view
 * before storing it in these types (negate when the FEN's side to move is black).
 */

export type Color = 'w' | 'b';

/** Engine score, always from White's point of view. */
export type Score =
  | { type: 'cp'; value: number }
  /** value > 0: White mates in `value`; value < 0: Black mates in `-value`. */
  | { type: 'mate'; value: number };

export interface EngineLine {
  /** First move of the line in UCI, e.g. "e2e4", "e7e8q". */
  uci: string;
  score: Score;
  /** Principal variation in UCI, starting with `uci`. */
  pv: string[];
}

export interface PositionEval {
  fen: string;
  depth: number;
  /** MultiPV lines sorted best first (index 0 = best). Empty for terminal positions. */
  lines: EngineLine[];
  /** Set when the position has no legal moves or is a draw by rule. */
  terminal?: 'checkmate' | 'stalemate' | 'draw';
}

export type Classification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface PlyInput {
  /** Position before the move. */
  fenBefore: string;
  /** Move actually played, UCI. */
  playedUci: string;
  /** Engine analysis of `fenBefore` (MultiPV 2 recommended). */
  before: PositionEval;
  /** Engine analysis of the position after the played move. */
  after: PositionEval;
  /** True when the position after the move is in the opening book. */
  isBook: boolean;
  /** 1-based full-move number of this move. */
  moveNumber: number;
  /** Opponent's previous move, if any (used to avoid "Great" spam on recaptures). */
  prevMove?: { to: string; captured: boolean };
  /** Classification of the opponent's previous move (used for "Miss"). */
  prevClass?: Classification;
}

export interface PlyResult {
  cls: Classification;
  /** Win% (0..100) for the mover before the move, assuming best play. */
  winBefore: number;
  /** Win% (0..100) for the mover after the played move. */
  winAfter: number;
  /** Percentage points lost versus the engine's best move (>= 0). */
  loss: number;
  /** Engine best move in UCI for `fenBefore`. */
  bestUci: string | null;
  /** The played move offered material (see classify.ts). */
  isSacrifice: boolean;
  /** The played move was the only move that kept the evaluation. */
  onlyMove: boolean;
}
