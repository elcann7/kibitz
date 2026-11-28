import type { BoardTheme, MoveClass, PieceSet, PlayerColor } from '../../types/models';

export type FileChar = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type RankChar = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${FileChar}${RankChar}`;

export type PieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
export type PieceColor = 'w' | 'b';
export type PieceCode = `${PieceColor}${PieceType}`;
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface LegalMoveTarget {
  to: Square;
  capture?: boolean;
  promotion?: boolean;
}

export type BoardArrowVariant = 'best' | 'played';

export type AnnotationColor = 'green' | 'red' | 'blue' | 'orange';

export interface AnnotationArrow {
  from: Square;
  to: Square;
  color: AnnotationColor;
}

export interface AnnotationCircle {
  square: Square;
  color: AnnotationColor;
}

export interface BoardArrow {
  from: Square;
  to: Square;
  variant?: BoardArrowVariant;
}

export interface BoardSquareBadge {
  square: Square;
  classification: MoveClass;
  animateKey?: string | number;
}

export interface BoardProps {
  fen: string;
  orientation?: PlayerColor;
  interactive?: boolean;
  movableColor?: PlayerColor | 'both' | 'none';
  getLegalMoves?: (square: Square) => LegalMoveTarget[];
  lastMove?: { from: Square; to: Square } | null;
  checkSquare?: Square | null;
  hintSquare?: Square | null;
  arrows?: BoardArrow[];
  badge?: BoardSquareBadge | null;
  showCoordinates?: boolean;
  boardTheme?: BoardTheme;
  pieceSet?: PieceSet;
  onMove?: (from: Square, to: Square, promotion?: PromotionPiece) => boolean | void;
  onSelectSquare?: (square: Square | null) => void;
  className?: string;
}
