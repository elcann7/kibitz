import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { classifyPly } from '../classify';
import { gameAccuracy, moveAccuracy } from '../accuracy';
import { winFromCp } from '../winprob';
import { explain } from '../../coach/explain';
import type { PlyInput, PositionEval, Score } from '../types';

const cp = (value: number): Score => ({ type: 'cp', value });
const mate = (value: number): Score => ({ type: 'mate', value });

function fenAfterPgn(pgn: string): string {
  const c = new Chess();
  if (pgn) c.loadPgn(pgn);
  return c.fen();
}

function play(fen: string, uci: string): string {
  const c = new Chess(fen);
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return c.fen();
}

function pe(fen: string, lines: Array<[string, Score, string[]?]>): PositionEval {
  return { fen, depth: 16, lines: lines.map(([uci, score, pv]) => ({ uci, score, pv: pv ?? [uci] })) };
}

function ply(partial: Partial<PlyInput> & Pick<PlyInput, 'fenBefore' | 'playedUci' | 'before' | 'after'>): PlyInput {
  return { isBook: false, moveNumber: 20, ...partial };
}

describe('win probability', () => {
  it('is 50% at 0 cp and symmetric', () => {
    expect(winFromCp(0)).toBeCloseTo(50, 5);
    expect(winFromCp(300) + winFromCp(-300)).toBeCloseTo(100, 5);
  });
});

describe('classification', () => {
  it("Scholar's mate defence failure: 3...Nf6?? is a Blunder", () => {
    const fen = fenAfterPgn('1.e4 e5 2.Bc4 Nc6 3.Qh5');
    const after = play(fen, 'g8f6');
    const input = ply({
      fenBefore: fen,
      playedUci: 'g8f6',
      moveNumber: 3,
      before: pe(fen, [['g7g6', cp(-30)], ['d8e7', cp(-10)]]),
      after: pe(after, [['h5f7', mate(1)]]),
    });
    const r = classifyPly(input);
    expect(r.cls).toBe('blunder');
    const ex = explain(input, r, 'en');
    expect(ex.motifs.some((m) => m.kind === 'allowsMate')).toBe(true);
    expect(ex.sentences.join(' ')).toContain('Mate in 1');
  });

  it("Morphy's 16.Qb8+ queen sacrifice is Brilliant", () => {
    const fen = fenAfterPgn(
      '1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5 Bxf3 5.Qxf3 dxe5 6.Bc4 Nf6 7.Qb3 Qe7 8.Nc3 c6 9.Bg5 b5 10.Nxb5 cxb5 11.Bxb5+ Nbd7 12.O-O-O Rd8 13.Rxd7 Rxd7 14.Rd1 Qe6 15.Bxd7+ Nxd7',
    );
    const after = play(fen, 'b3b8');
    const r = classifyPly(
      ply({
        fenBefore: fen,
        playedUci: 'b3b8',
        moveNumber: 16,
        before: pe(fen, [['b3b8', mate(2), ['b3b8', 'd7b8', 'd1d8']], ['g5f6', cp(700)]]),
        after: pe(after, [['d7b8', mate(1), ['d7b8', 'd1d8']]]),
      }),
    );
    expect(r.isSacrifice).toBe(true);
    expect(r.cls).toBe('brilliant');
  });

  it('a king move that saves part of a hanging rook is not a sacrifice (31.Kf1 Bxg1 Kxg1)', () => {
    // 30...Re8+: the g1-rook already hangs to Bc5. 31.Kf1 defends it, so Black only wins
    // the exchange. That is damage control, not a king "sacrifice".
    const fen = '4r3/5p2/7k/p1b2B2/2p2N1P/2P5/PP5P/R3K1R1 w - - 0 31';
    const after = play(fen, 'e1f1');
    const r = classifyPly(
      ply({
        fenBefore: fen,
        playedUci: 'e1f1',
        moveNumber: 31,
        before: pe(fen, [['e1f1', cp(250), ['e1f1', 'c5g1', 'f1g1']], ['e1d1', cp(150)]]),
        after: pe(after, [['c5g1', cp(-250), ['c5g1', 'f1g1']]]),
      }),
    );
    expect(r.isSacrifice).toBe(false);
    expect(r.cls).not.toBe('brilliant');
  });

  it('does not label a sloppy non-best move in a decided (+15 -> +10.5 or -11 -> -20) position as Best', () => {
    const fen = '4k3/8/8/8/8/8/4Q3/4K2R w K - 0 40';
    const rWin = classifyPly(
      ply({
        fenBefore: fen,
        playedUci: 'h1h2',
        moveNumber: 40,
        before: pe(fen, [['e2e7', cp(1500)], ['h1h2', cp(1050)]]),
        after: pe(play(fen, 'h1h2'), [['e8d8', cp(1050)]]),
      }),
    );
    expect(rWin.cls).toBe('good');

    const fenLost = '4k3/8/8/8/8/6q1/8/4K3 w - - 0 40';
    const rLost = classifyPly(
      ply({
        fenBefore: fenLost,
        playedUci: 'e1f1',
        moveNumber: 40,
        before: pe(fenLost, [['e1d1', cp(-1100)], ['e1f1', cp(-2000)]]),
        after: pe(play(fenLost, 'e1f1'), [['g3f3', cp(-2000)]]),
      }),
    );
    expect(rLost.cls).toBe('good');
  });

  it('a move that mates is Best, not Great', () => {
    const fen = fenAfterPgn('1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6');
    const after = play(fen, 'h5f7');
    const r = classifyPly(
      ply({
        fenBefore: fen,
        playedUci: 'h5f7',
        before: pe(fen, [['h5f7', mate(1)], ['h5e5', cp(100)]]),
        after: { fen: after, depth: 0, lines: [], terminal: 'checkmate' },
      }),
    );
    expect(r.cls).toBe('best');
  });

  it('opening theory is Book', () => {
    const fen = fenAfterPgn('1.e4');
    const r = classifyPly(
      ply({
        fenBefore: fen,
        playedUci: 'e7e5',
        isBook: true,
        moveNumber: 1,
        before: pe(fen, [['c7c5', cp(30)], ['e7e5', cp(32)]]),
        after: pe(play(fen, 'e7e5'), [['g1f3', cp(35)]]),
      }),
    );
    expect(r.cls).toBe('book');
  });

  it('the only move that holds is Great', () => {
    const fen = fenAfterPgn('1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6');
    const r = classifyPly(
      ply({
        fenBefore: fen,
        playedUci: 'd2d3',
        before: pe(fen, [['d2d3', cp(40)], ['b1c3', cp(-250)]]),
        after: pe(play(fen, 'd2d3'), [['f8c5', cp(40)]]),
      }),
    );
    expect(r.onlyMove).toBe(true);
    expect(r.cls).toBe('great');
  });

  it('a recapture is not Great even if it is the only move', () => {
    const fen = fenAfterPgn('1.e4 d5 2.exd5 Qxd5 3.Nc3 Qa5 4.d4 Nf6 5.Nf3 Bg4 6.h3 Bxf3');
    const r = classifyPly(
      ply({
        fenBefore: fen,
        playedUci: 'd1f3',
        prevMove: { to: 'f3', captured: true },
        before: pe(fen, [['d1f3', cp(60)], ['g2f3', cp(-120)]]),
        after: pe(play(fen, 'd1f3'), [['c7c6', cp(60)]]),
      }),
    );
    expect(r.cls).toBe('best');
  });

  it('loss bands', () => {
    const fen = fenAfterPgn('1.e4 e5 2.Nf3');
    const mk = (afterCp: number) =>
      classifyPly(
        ply({
          fenBefore: fen,
          playedUci: 'a7a6',
          before: pe(fen, [['b8c6', cp(-30)], ['g8f6', cp(-25)]]),
          // after-position eval in White POV; black's win% drops as White's cp rises
          after: pe(play(fen, 'a7a6'), [['d2d4', cp(afterCp)]]),
        }),
      ).cls;
    expect(mk(10)).toBe('good');
    expect(mk(60)).toBe('inaccuracy');
    expect(mk(150)).toBe('mistake');
    expect(mk(600)).toBe('blunder');
  });

  it('does not call a fair trade a hanging piece', () => {
    const fen = fenAfterPgn('1.e4 e5 2.Nf3 d6 3.d4 Bg4 4.dxe5');
    const input = ply({
      fenBefore: fen,
      playedUci: 'g4f3',
      before: pe(fen, [['b8c6', cp(90)], ['d6e5', cp(120)]]),
      after: pe(play(fen, 'g4f3'), [['d1f3', cp(180)]]),
    });
    const r = classifyPly(input);
    const ex = explain(input, r, 'en');
    expect(ex.motifs.some((m) => m.kind === 'hangs')).toBe(false);
  });
});

describe('accuracy', () => {
  it('perfect moves are ~100, a blunder costs a lot', () => {
    expect(moveAccuracy(60, 60)).toBeGreaterThan(99);
    expect(moveAccuracy(60, 10)).toBeLessThan(15);
  });
  it('game accuracy for a quiet game is high for both sides', () => {
    const wins = Array.from({ length: 41 }, () => 52);
    const acc = gameAccuracy(wins);
    expect(acc.white).toBeGreaterThan(95);
    expect(acc.black).toBeGreaterThan(95);
    expect(acc.perPly).toHaveLength(40);
  });
});
