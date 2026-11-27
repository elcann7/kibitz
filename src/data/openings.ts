import openingsData from './openings.json';

export interface OpeningEntry {
  eco: string;
  name: string;
  pgn: string;
  epd: string;
}

const ALL_OPENINGS: readonly OpeningEntry[] = openingsData as OpeningEntry[];

let epdMapCache: Map<string, OpeningEntry> | null = null;

/** Converts a full FEN string to its 4-field EPD (board, turn, castling, en passant). */
export function fenToEpd(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(' ');
}

function getEpdMap(): Map<string, OpeningEntry> {
  if (epdMapCache) return epdMapCache;
  const map = new Map<string, OpeningEntry>();
  for (const entry of ALL_OPENINGS) {
    // Keep the first (canonical) entry if an EPD repeats, or prefer longer PGN specificity
    const existing = map.get(entry.epd);
    if (!existing || entry.pgn.length > existing.pgn.length) {
      map.set(entry.epd, entry);
    }
  }
  epdMapCache = map;
  return map;
}

/** Look up an opening by full FEN or 4-field EPD. */
export function lookupOpeningByFen(fen: string): OpeningEntry | null {
  return getEpdMap().get(fenToEpd(fen)) ?? null;
}

/** True when the position after a move is in the opening book and moveNumber <= 15. */
export function isBookPosition(fenAfter: string, moveNumber: number): boolean {
  if (moveNumber > 15) return false;
  return lookupOpeningByFen(fenAfter) !== null;
}

/**
 * Given a sequence of post-move FENs (index 0 = after ply 0),
 * returns the deepest matching opening entry (within the full opening DB).
 */
export function detectGameOpening(fensAfterMoves: readonly string[]): OpeningEntry | null {
  const map = getEpdMap();
  let deepest: OpeningEntry | null = null;
  for (const fen of fensAfterMoves) {
    const match = map.get(fenToEpd(fen));
    if (match) {
      deepest = match;
    }
  }
  return deepest;
}

export function getOpeningsCount(): number {
  return ALL_OPENINGS.length;
}
