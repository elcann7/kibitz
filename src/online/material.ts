/**
 * What each side has taken so far and who is ahead on material, as chess.com shows next to the
 * player names. Counted against the game's own start position, so custom starts work too.
 */
import type { PieceCode } from '../components/Board';

const VALUE: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const ORDER = ['P', 'N', 'B', 'R', 'Q'] as const;

export interface SideMaterial {
  /** Opponent pieces this side has captured, cheapest first. */
  captured: PieceCode[];
  /** Material lead in pawns (0 when not ahead). */
  advantage: number;
}

function count(fen: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ch of (fen.split(' ')[0] ?? '').replace(/[\d/]/g, '')) {
    const key = `${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toUpperCase()}`;
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

function material(c: Record<string, number>, color: 'w' | 'b'): number {
  return ORDER.reduce((sum, p) => sum + (c[`${color}${p}`] ?? 0) * (VALUE[p] ?? 0), 0);
}

export function capturedMaterial(startFen: string, fen: string): { w: SideMaterial; b: SideMaterial } {
  const start = count(startFen);
  const now = count(fen);
  const takenFrom = (victim: 'w' | 'b'): PieceCode[] => {
    const list: PieceCode[] = [];
    // Pawns that promoted were not captured: each piece above its starting count used one up.
    const promoted = ORDER.slice(1).reduce(
      (sum, p) => sum + Math.max(0, (now[`${victim}${p}`] ?? 0) - (start[`${victim}${p}`] ?? 0)),
      0,
    );
    for (const p of ORDER) {
      let missing = Math.max(0, (start[`${victim}${p}`] ?? 0) - (now[`${victim}${p}`] ?? 0));
      if (p === 'P') missing = Math.max(0, missing - promoted);
      for (let i = 0; i < missing; i++) list.push(`${victim}${p}` as PieceCode);
    }
    return list;
  };
  const lead = material(now, 'w') - material(now, 'b') - (material(start, 'w') - material(start, 'b'));
  return {
    w: { captured: takenFrom('b'), advantage: Math.max(0, lead) },
    b: { captured: takenFrom('w'), advantage: Math.max(0, -lead) },
  };
}
