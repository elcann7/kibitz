import { Chess } from 'chess.js';
import { playSound } from '../audio/sounds';
import type { LegalMoveTarget, PromotionPiece, Square } from '../components/Board';

export function sameUci(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return (
    a.length !== b.length &&
    a.slice(0, 4) === b.slice(0, 4) &&
    (a[4] ?? 'q') === (b[4] ?? 'q')
  );
}

export function uciToSquares(uci: string | null | undefined): { from: Square; to: Square } | null {
  if (!uci || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
  };
}

export function applyUciMove(
  chess: Chess,
  uci: string,
): { from: Square; to: Square; san: string; promotion?: PromotionPiece; captured?: string } | null {
  if (uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length >= 5 ? (uci[4] as PromotionPiece) : undefined;
  try {
    const moved = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
    return {
      from: moved.from as Square,
      to: moved.to as Square,
      san: moved.san,
      ...(moved.promotion ? { promotion: moved.promotion as PromotionPiece } : {}),
      ...(moved.captured ? { captured: moved.captured } : {}),
    };
  } catch {
    return null;
  }
}

export function findCheckedKingSquare(fen: string): Square | null {
  try {
    const chess = new Chess(fen);
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === turn) {
          return cell.square as Square;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function getLegalMovesForFen(fen: string, square: Square): LegalMoveTarget[] {
  try {
    const chess = new Chess(fen);
    const legal = chess.moves({ square, verbose: true });
    const seen = new Map<Square, LegalMoveTarget>();
    for (const m of legal) {
      const to = m.to as Square;
      if (!seen.has(to)) {
        seen.set(to, {
          to,
          capture: Boolean(m.captured),
          promotion: Boolean(m.promotion),
        });
      }
    }
    return [...seen.values()];
  } catch {
    return [];
  }
}

export function playMoveFeedbackSound(san: string): void {
  if (san.endsWith('#') || san.endsWith('+')) {
    playSound('check');
  } else if (san.includes('x')) {
    playSound('capture');
  } else {
    playSound('move');
  }
}
