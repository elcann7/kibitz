import { getPieceImageUrl } from './Board/boardUtils';
import type { PieceCode, PieceType } from './Board/types';
import { useAppStore } from '../store/useAppStore';
import './FigurineSan.css';

const PIECE_LETTERS = new Set(['K', 'Q', 'R', 'B', 'N']);

export interface ParsedFigurineSan {
  leadingPiece: PieceType | null;
  body: string;
  promotionPiece: PieceType | null;
  suffix: string;
}

/**
 * Splits a SAN move (e.g. "Nf3", "Bxc6+", "e8=Q#", "O-O") into leading piece icon,
 * main text, optional promotion piece icon, and trailing check/mate suffix.
 */
export function parseFigurineSan(san: string): ParsedFigurineSan {
  const trimmed = san.trim();
  if (!trimmed) {
    return { leadingPiece: null, body: '', promotionPiece: null, suffix: '' };
  }

  let leadingPiece: PieceType | null = null;
  let rest = trimmed;

  const first = trimmed[0];
  if (first && PIECE_LETTERS.has(first)) {
    leadingPiece = first as PieceType;
    rest = trimmed.slice(1);
  }

  const promoMatch = rest.match(/^(.*=)([QRBN])([+#?!]*)$/);
  if (promoMatch) {
    return {
      leadingPiece,
      body: promoMatch[1] ?? rest,
      promotionPiece: promoMatch[2] as PieceType,
      suffix: promoMatch[3] ?? '',
    };
  }

  return {
    leadingPiece,
    body: rest,
    promotionPiece: null,
    suffix: '',
  };
}

export interface FigurineSanProps {
  san: string;
  color: 'w' | 'b';
  className?: string;
}

export function FigurineSan({ san, color, className }: FigurineSanProps) {
  const pieceSet = useAppStore((s) => s.settings.pieceSet);
  const parsed = parseFigurineSan(san);
  const pieceToneClass =
    color === 'b' ? 'figurine-san__piece figurine-san__piece--b' : 'figurine-san__piece';

  return (
    <span className={className ? `figurine-san ${className}` : 'figurine-san'} aria-label={san}>
      {parsed.leadingPiece && (
        <img
          src={getPieceImageUrl(`${color}${parsed.leadingPiece}` as PieceCode, pieceSet)}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={pieceToneClass}
        />
      )}
      <span className="figurine-san__text">{parsed.body}</span>
      {parsed.promotionPiece && (
        <img
          src={getPieceImageUrl(`${color}${parsed.promotionPiece}` as PieceCode, pieceSet)}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={pieceToneClass}
        />
      )}
      {parsed.suffix && <span className="figurine-san__text">{parsed.suffix}</span>}
    </span>
  );
}
