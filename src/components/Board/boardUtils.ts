import { DEFAULT_PIECE_SET } from '../../data/pieceSets';
import type { PieceSet, PlayerColor } from '../../types/models';
import type {
  AnnotationArrow,
  AnnotationCircle,
  AnnotationColor,
  FileChar,
  PieceCode,
  RankChar,
  Square,
} from './types';

export const FILES: readonly FileChar[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS: readonly RankChar[] = ['1', '2', '3', '4', '5', '6', '7', '8'];

const FEN_PIECE_MAP: Record<string, PieceCode> = {
  P: 'wP',
  N: 'wN',
  B: 'wB',
  R: 'wR',
  Q: 'wQ',
  K: 'wK',
  p: 'bP',
  n: 'bN',
  b: 'bB',
  r: 'bR',
  q: 'bQ',
  k: 'bK',
};

export function parseFenPieces(fen: string): Map<Square, PieceCode> {
  const map = new Map<Square, PieceCode>();
  const placement = fen.trim().split(/\s+/)[0];
  if (!placement) return map;

  const ranks = placement.split('/');
  if (ranks.length !== 8) return map;

  for (let r = 0; r < 8; r += 1) {
    const rankStr = ranks[r];
    if (!rankStr) continue;
    const rankChar = RANKS[7 - r];
    if (!rankChar) continue;

    let fileIdx = 0;
    for (let i = 0; i < rankStr.length; i += 1) {
      const ch = rankStr[i];
      if (!ch) continue;
      if (ch >= '1' && ch <= '8') {
        fileIdx += Number(ch);
      } else {
        const piece = FEN_PIECE_MAP[ch];
        const fileChar = FILES[fileIdx];
        if (piece && fileChar) {
          map.set(`${fileChar}${rankChar}`, piece);
        }
        fileIdx += 1;
      }
    }
  }

  return map;
}

export function squareToCoords(
  square: Square,
  orientation: PlayerColor,
): { col: number; row: number } {
  const fileIdx = square.charCodeAt(0) - 97; // 'a' = 0
  const rankIdx = square.charCodeAt(1) - 49; // '1' = 0
  if (orientation === 'white') {
    return { col: fileIdx, row: 7 - rankIdx };
  }
  return { col: 7 - fileIdx, row: rankIdx };
}

export function coordsToSquare(
  col: number,
  row: number,
  orientation: PlayerColor,
): Square | null {
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const fileIdx = orientation === 'white' ? col : 7 - col;
  const rankIdx = orientation === 'white' ? 7 - row : row;
  const fileChar = FILES[fileIdx];
  const rankChar = RANKS[rankIdx];
  if (!fileChar || !rankChar) return null;
  return `${fileChar}${rankChar}`;
}

export function isLightSquare(square: Square): boolean {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = square.charCodeAt(1) - 49;
  return (fileIdx + rankIdx) % 2 === 1;
}

export function getPieceImageUrl(
  piece: PieceCode,
  pieceSet: PieceSet = DEFAULT_PIECE_SET,
): string {
  return `/pieces/${pieceSet}/${piece}.svg`;
}

export function resolveAnnotationColor(mods: {
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): AnnotationColor {
  if (mods.shiftKey) return 'red';
  if (mods.ctrlKey || mods.metaKey) return 'blue';
  if (mods.altKey) return 'orange';
  return 'green';
}

export function toggleAnnotationCircle(
  circles: readonly AnnotationCircle[],
  square: Square,
  color: AnnotationColor,
): AnnotationCircle[] {
  const existing = circles.find((c) => c.square === square);
  if (existing && existing.color === color) {
    return circles.filter((c) => c.square !== square);
  }
  if (existing) {
    return circles.map((c) => (c.square === square ? { square, color } : c));
  }
  return [...circles, { square, color }];
}

export function toggleAnnotationArrow(
  arrows: readonly AnnotationArrow[],
  from: Square,
  to: Square,
  color: AnnotationColor,
): AnnotationArrow[] {
  if (from === to) return [...arrows];
  const existing = arrows.find((a) => a.from === from && a.to === to);
  if (existing && existing.color === color) {
    return arrows.filter((a) => !(a.from === from && a.to === to));
  }
  if (existing) {
    return arrows.map((a) => (a.from === from && a.to === to ? { from, to, color } : a));
  }
  return [...arrows, { from, to, color }];
}

export function canMovePiece(
  piece: PieceCode,
  movableColor: PlayerColor | 'both' | 'none',
): boolean {
  if (movableColor === 'none') return false;
  if (movableColor === 'both') return true;
  return movableColor === 'white' ? piece.startsWith('w') : piece.startsWith('b');
}

export interface PositionDiff {
  moved: Array<{ from: Square; to: Square; piece: PieceCode }>;
  captured: Array<{ square: Square; piece: PieceCode }>;
}

/**
 * Diffs two FEN piece maps to find moved pieces (1 for normal move, 2 for castling)
 * and captured pieces (standard capture or en passant).
 * Returns empty diff on bulk resets (> 2 moves) so loading a new position is instant.
 */
export function diffBoardPositions(
  prev: Map<Square, PieceCode>,
  next: Map<Square, PieceCode>,
): PositionDiff {
  const removed: Array<{ square: Square; piece: PieceCode }> = [];
  const added: Array<{ square: Square; piece: PieceCode }> = [];
  const overwritten: Array<{ square: Square; piece: PieceCode }> = [];

  for (const [sq, prevPiece] of prev.entries()) {
    const nextPiece = next.get(sq);
    if (!nextPiece) {
      removed.push({ square: sq, piece: prevPiece });
    } else if (nextPiece !== prevPiece) {
      overwritten.push({ square: sq, piece: prevPiece });
      added.push({ square: sq, piece: nextPiece });
    }
  }

  for (const [sq, nextPiece] of next.entries()) {
    if (!prev.has(sq)) {
      added.push({ square: sq, piece: nextPiece });
    }
  }

  if (added.length === 0 || added.length > 2 || removed.length > 3) {
    return { moved: [], captured: [] };
  }

  const moved: Array<{ from: Square; to: Square; piece: PieceCode }> = [];
  const usedRemoved = new Set<number>();

  for (const item of added) {
    // 1. Exact piece match (standard move, castling, capture)
    let matchIdx = removed.findIndex(
      (r, idx) => !usedRemoved.has(idx) && r.piece === item.piece,
    );

    // 2. Promotion match: pawn of same color disappeared from rank 7/2
    if (matchIdx === -1) {
      const color = item.piece[0];
      const promoPawn = `${color}P` as PieceCode;
      matchIdx = removed.findIndex(
        (r, idx) => !usedRemoved.has(idx) && r.piece === promoPawn,
      );
    }

    if (matchIdx !== -1) {
      usedRemoved.add(matchIdx);
      const source = removed[matchIdx];
      if (source) {
        moved.push({ from: source.square, to: item.square, piece: item.piece });
      }
    }
  }

  const captured: Array<{ square: Square; piece: PieceCode }> = [...overwritten];

  // Remaining unmatched removed pieces (e.g. en passant captured pawn)
  for (let i = 0; i < removed.length; i += 1) {
    if (!usedRemoved.has(i)) {
      const r = removed[i];
      if (r) captured.push(r);
    }
  }

  return { moved, captured };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
