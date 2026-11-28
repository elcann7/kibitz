import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../engine/types';

/** Conventional piece values (pawn units). King is not counted as material. */
export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function opposite(c: Color): Color {
  return c === 'w' ? 'b' : 'w';
}

export function uciToMove(uci: string): { from: Square; to: Square; promotion?: PieceSymbol } {
  const from = uci.slice(0, 2) as Square;
  const to = uci.slice(2, 4) as Square;
  const promo = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
  return promo ? { from, to, promotion: promo } : { from, to };
}

/** Plays a UCI move on a copy; returns null when illegal. */
export function tryMove(chess: Chess, uci: string): Move | null {
  try {
    return chess.move(uciToMove(uci));
  } catch {
    return null;
  }
}

/** Material balance (mover POV): own material minus opponent material. */
export function materialBalance(chess: Chess, color: Color): number {
  let own = 0;
  let opp = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      if (sq.color === color) own += VALUE[sq.type];
      else opp += VALUE[sq.type];
    }
  }
  return own - opp;
}

/** Non-pawn, non-king piece count for both sides (used for game phase). */
export function minorMajorCount(chess: Chess): number {
  let n = 0;
  for (const row of chess.board()) for (const sq of row) if (sq && sq.type !== 'p' && sq.type !== 'k') n++;
  return n;
}

/**
 * Static exchange evaluation: material the side to move gains by starting a
 * capture sequence on `square` (both sides always recapture with the least
 * valuable piece and may stop when it no longer pays). Only the attackers of the
 * square are tried (chess.js `attackers`), and each capture is checked for
 * legality by playing it, so pins and x-rays are respected without generating
 * every legal move. Returns 0 when capturing does not pay.
 */
export function see(chess: Chess, square: Square): number {
  const target = chess.get(square);
  if (!target) return 0;
  const side = chess.turn();
  const order = (p: PieceSymbol): number => (p === 'k' ? 100 : VALUE[p]);
  const attackers = chess
    .attackers(square, side)
    .map((from) => ({ from, piece: chess.get(from)! }))
    .filter((a) => a.piece)
    .sort((a, b) => order(a.piece.type) - order(b.piece.type));
  for (const a of attackers) {
    const promo = a.piece.type === 'p' && (square[1] === '8' || square[1] === '1') ? 'q' : undefined;
    let moved = false;
    try {
      chess.move(promo ? { from: a.from, to: square, promotion: promo } : { from: a.from, to: square });
      moved = true;
    } catch {
      continue; // pinned or otherwise illegal: try the next attacker
    }
    if (moved) {
      const reply = see(chess, square);
      chess.undo();
      return Math.max(0, VALUE[target.type] - reply);
    }
  }
  return 0;
}

/** Copy of the position with the other side to move (en passant cleared). Null if illegal. */
export function withTurn(fen: string, color: Color): Chess | null {
  const parts = fen.split(' ');
  if (parts[1] === color) return new Chess(fen);
  parts[1] = color;
  parts[3] = '-';
  try {
    return new Chess(parts.join(' '));
  } catch {
    return null;
  }
}

export interface Hanging {
  square: Square;
  piece: PieceSymbol;
  /** Material the opponent wins by capturing (SEE). */
  gain: number;
}

/** Pieces of `color` that the opponent can win material from right now. */
export function hangingPieces(fen: string, color: Color): Hanging[] {
  const opp = withTurn(fen, opposite(color));
  if (!opp) return [];
  const out: Hanging[] = [];
  for (const row of opp.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== color || sq.type === 'k') continue;
      if (!opp.isAttacked(sq.square, opposite(color))) continue;
      const gain = see(opp, sq.square);
      if (gain > 0) out.push({ square: sq.square, piece: sq.type, gain });
    }
  }
  return out.sort((a, b) => b.gain - a.gain);
}

/** Squares attacked by the piece standing on `from` (pseudo: uses legal captures + check). */
export function attackedTargets(fen: string, from: Square): Array<{ square: Square; piece: PieceSymbol }> {
  const base = new Chess(fen);
  const p = base.get(from);
  if (!p) return [];
  const c = withTurn(fen, p.color);
  if (!c) return [];
  const out: Array<{ square: Square; piece: PieceSymbol }> = [];
  for (const row of c.board()) {
    for (const sq of row) {
      if (!sq || sq.color === p.color) continue;
      if (c.attackers(sq.square, p.color).includes(from)) out.push({ square: sq.square, piece: sq.type });
    }
  }
  return out;
}

/** Plays up to `plies` moves of a UCI PV on a copy of `fen`; stops at the first illegal move. */
export function playLine(fen: string, pv: string[], plies: number): { chess: Chess; moves: Move[] } {
  const chess = new Chess(fen);
  const moves: Move[] = [];
  for (const uci of pv.slice(0, plies)) {
    const m = tryMove(chess, uci);
    if (!m) break;
    moves.push(m);
  }
  return { chess, moves };
}

export function sanOf(fen: string, uci: string): string {
  const c = new Chess(fen);
  const m = tryMove(c, uci);
  return m ? m.san : uci;
}
