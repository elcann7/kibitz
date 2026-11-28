/**
 * Custom start positions for friend challenges: building a FEN from the board editor,
 * checking that the position can actually be played, and a few ready-made setups.
 */
import { Chess } from 'chess.js';
import type { PieceCode, Square } from '../components/Board';

export const STANDARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type PiecePlacement = Partial<Record<Square, PieceCode>>;

export type PositionProblem =
  | 'whiteKing'
  | 'blackKing'
  | 'pawnOnEdge'
  | 'opponentInCheck'
  | 'noMoves'
  | 'invalid';

export type PositionCheck = { ok: true; fen: string } | { ok: false; problem: PositionProblem };

const FILES = 'abcdefgh';

export function placementFromFen(fen: string): PiecePlacement {
  const out: PiecePlacement = {};
  const rows = (fen.split(' ')[0] ?? '').split('/');
  rows.forEach((row, i) => {
    const rank = 8 - i;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const color = ch === ch.toUpperCase() ? 'w' : 'b';
      out[`${FILES[file]}${rank}` as Square] = `${color}${ch.toUpperCase()}` as PieceCode;
      file += 1;
    }
  });
  return out;
}

function boardField(p: PiecePlacement): string {
  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const piece = p[`${FILES[f]}${rank}` as Square];
      if (!piece) {
        empty += 1;
        continue;
      }
      if (empty) row += String(empty);
      empty = 0;
      row += piece[0] === 'w' ? piece.charAt(1) : piece.charAt(1).toLowerCase();
    }
    if (empty) row += String(empty);
    rows.push(row);
  }
  return rows.join('/');
}

/** Castling is allowed exactly where king and rook still stand on their home squares. */
function castlingField(p: PiecePlacement): string {
  let s = '';
  if (p.e1 === 'wK') {
    if (p.h1 === 'wR') s += 'K';
    if (p.a1 === 'wR') s += 'Q';
  }
  if (p.e8 === 'bK') {
    if (p.h8 === 'bR') s += 'k';
    if (p.a8 === 'bR') s += 'q';
  }
  return s || '-';
}

export function buildFen(p: PiecePlacement, turn: 'w' | 'b'): string {
  return `${boardField(p)} ${turn} ${castlingField(p)} - 0 1`;
}

/** Checks that a position is a fair, playable start: one king each, no pawns on the edge ranks,
 *  the side not to move is not in check, and the side to move has a legal move. */
export function checkStartPosition(fen: string): PositionCheck {
  const p = placementFromFen(fen);
  const pieces = Object.entries(p) as [Square, PieceCode][];
  if (pieces.filter(([, c]) => c === 'wK').length !== 1) return { ok: false, problem: 'whiteKing' };
  if (pieces.filter(([, c]) => c === 'bK').length !== 1) return { ok: false, problem: 'blackKing' };
  if (pieces.some(([sq, c]) => c[1] === 'P' && (sq[1] === '1' || sq[1] === '8'))) {
    return { ok: false, problem: 'pawnOnEdge' };
  }
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return { ok: false, problem: 'invalid' };
  }
  const parts = fen.split(' ');
  const flipped = [parts[0], parts[1] === 'w' ? 'b' : 'w', '-', '-', '0', '1'].join(' ');
  try {
    if (new Chess(flipped, { skipValidation: true }).isCheck()) return { ok: false, problem: 'opponentInCheck' };
  } catch {
    return { ok: false, problem: 'invalid' };
  }
  if (chess.moves().length === 0) return { ok: false, problem: 'noMoves' };
  return { ok: true, fen: chess.fen() };
}

export function isStandardStart(fen: string): boolean {
  return fen.split(' ').slice(0, 4).join(' ') === STANDARD_FEN.split(' ').slice(0, 4).join(' ');
}

/** A random Chess960 (Fischer random) back rank, mirrored for both sides. */
export function chess960Fen(rand: () => number = Math.random): string {
  const rank: (string | null)[] = Array(8).fill(null);
  const pick = (cands: number[]): number => cands[Math.floor(rand() * cands.length)] ?? 0;
  const free = () => rank.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  rank[pick([0, 2, 4, 6])] = 'B';
  rank[pick([1, 3, 5, 7])] = 'B';
  rank[pick(free())] = 'Q';
  rank[pick(free())] = 'N';
  rank[pick(free())] = 'N';
  const [a = 0, k = 0, h = 0] = free();
  rank[a] = 'R';
  rank[k] = 'K';
  rank[h] = 'R';
  const white = rank.join('');
  // No castling: chess.js does not support Chess960 castling rules.
  return `${white.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${white} w - - 0 1`;
}

export interface PositionPreset {
  id: 'standard' | 'queens' | 'noQueens' | 'pawns' | 'chess960' | 'kings';
  fen: () => string;
}

export const POSITION_PRESETS: readonly PositionPreset[] = [
  { id: 'standard', fen: () => STANDARD_FEN },
  { id: 'queens', fen: () => 'rqqqkqqr/pppppppp/8/8/8/8/PPPPPPPP/RQQQKQQR w KQkq - 0 1' },
  { id: 'noQueens', fen: () => 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1' },
  { id: 'pawns', fen: () => '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1' },
  { id: 'chess960', fen: () => chess960Fen() },
  { id: 'kings', fen: () => '4k3/8/8/8/8/8/8/4K3 w - - 0 1' },
];
