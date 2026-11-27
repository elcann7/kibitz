import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  detectGameOpening,
  getOpeningsCount,
  isBookPosition,
  lookupOpeningByFen,
} from './openings';

describe('openings database', () => {
  it('contains thousands of Lichess ECO openings', () => {
    expect(getOpeningsCount()).toBeGreaterThan(3000);
  });

  it('detects Italian Game and marks book moves up to move 15', () => {
    const chess = new Chess();
    const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
    const fensAfter: string[] = [];
    for (const san of moves) {
      chess.move(san);
      fensAfter.push(chess.fen());
    }

    const lastFen = fensAfter[fensAfter.length - 1]!;
    const hit = lookupOpeningByFen(lastFen);
    expect(hit).not.toBeNull();
    expect(hit?.eco).toMatch(/^C5/);
    expect(hit?.name).toContain('Italian');

    expect(isBookPosition(lastFen, 3)).toBe(true);
    expect(isBookPosition(lastFen, 16)).toBe(false);

    const detected = detectGameOpening(fensAfter);
    expect(detected?.name).toBe(hit?.name);
  });
});
