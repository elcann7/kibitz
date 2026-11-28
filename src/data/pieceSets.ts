import type { PieceSet } from '../types/models';

export interface PieceSetMeta {
  id: PieceSet;
  label: string;
  author: string;
  licence: string;
}

export const DEFAULT_PIECE_SET: PieceSet = 'staunty';

export const PIECE_SETS: readonly PieceSetMeta[] = [
  { id: 'staunty', label: 'Staunty', author: 'sadsnake1', licence: 'CC BY-NC-SA 4.0' },
  { id: 'cburnett', label: 'Cburnett', author: 'Colin M.L. Burnett', licence: 'GPLv2+' },
  { id: 'merida', label: 'Merida', author: 'Armando Hernandez Marroquin', licence: 'GPLv2+' },
  { id: 'maestro', label: 'Maestro', author: 'sadsnake1', licence: 'CC BY-NC-SA 4.0' },
  { id: 'cardinal', label: 'Cardinal', author: 'sadsnake1', licence: 'CC BY-NC-SA 4.0' },
  { id: 'california', label: 'California', author: 'Jerry S.', licence: 'CC BY-NC-SA 4.0' },
  { id: 'chessnut', label: 'Chessnut', author: 'Alexis Luengas', licence: 'Apache 2.0' },
  { id: 'fantasy', label: 'Fantasy', author: 'Maurizio Monge', licence: 'MIT' },
];

const PIECE_SET_ID_SET = new Set<string>(PIECE_SETS.map((s) => s.id));

export function normalizePieceSet(value: unknown): PieceSet {
  if (typeof value === 'string' && PIECE_SET_ID_SET.has(value)) {
    return value as PieceSet;
  }
  return DEFAULT_PIECE_SET;
}
