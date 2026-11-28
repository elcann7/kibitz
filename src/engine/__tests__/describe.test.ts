import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { moveReasons, reasonSentence } from '../../coach/describe';

const fen = (pgn: string) => {
  const c = new Chess();
  if (pgn) c.loadPgn(pgn);
  return c.fen();
};

describe('move reasons', () => {
  it('explains development and attack', () => {
    const r = moveReasons(fen('1.e4 e5'), 'g1f3', 'en', { moveNumber: 2 });
    expect(r).toContain('attacks the pawn on e5');
    expect(r.some((x) => x.startsWith('develops the knight'))).toBe(true);
  });
  it('recognises castling', () => {
    const r = moveReasons(fen('1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5'), 'e1g1', 'en', { moveNumber: 4 });
    expect(r[0]).toMatch(/^castles/);
  });
  it('finds a fork', () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 4.Nxe5 Qg5 5.Nxf7 Qxg2 6.Rf1 Qxe4+ 7.Be2: Nf3# would be mate; use a simple knight fork
    const f = '4k3/8/8/8/8/8/2r5/4K1N1 w - - 0 1';
    const r = moveReasons(f, 'g1e2', 'en');
    expect(r.join(' ')).not.toContain('Fork'); // e2 does not fork anything
    const f2 = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
    expect(moveReasons(f2, 'd5c7', 'en')[0]).toMatch(/^Fork/);
  });
  it('keeps square names lower case in sentences', () => {
    expect(reasonSentence(['e5 xanasındakı piyadanı qoruyur'], 'az')).toBe('e5 xanasındakı piyadanı qoruyur.');
    expect(reasonSentence(['claims space in the centre'], 'en')).toBe('Claims space in the centre.');
  });
});
