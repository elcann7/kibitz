import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { classifyPly } from '../classify';
import { explain } from '../../coach/explain';
import type { PlyInput, PositionEval, Score } from '../types';

/**
 * Mate-distance grading. Scores below are the real Stockfish 19 evaluations (depth 14) of
 * this position, converted to White's point of view:
 *   6k1/5ppp/8/8/2Q5/8/5PPP/3R2K1 b  — Black is mated in 7 with ...g6, but ...Kh8 allows Rd8#.
 * Before the fix every Black move here scored a 0 win% loss and ...Kh8 was labelled Best.
 */
const FEN = '6k1/5ppp/8/8/2Q5/8/5PPP/3R2K1 b - - 0 1';
const mate = (value: number): Score => ({ type: 'mate', value });
const cp = (value: number): Score => ({ type: 'cp', value });

function after(fen: string, uci: string): string {
  const c = new Chess(fen);
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return c.fen();
}

function pe(fen: string, lines: Array<[string, Score]>): PositionEval {
  return { fen, depth: 14, lines: lines.map(([uci, score]) => ({ uci, score, pv: [uci] })) };
}

function input(fenBefore: string, played: string, before: Array<[string, Score]>, afterLine: [string, Score]): PlyInput {
  return {
    fenBefore,
    playedUci: played,
    before: pe(fenBefore, before),
    after: pe(after(fenBefore, played), [afterLine]),
    isBook: false,
    moveNumber: 30,
  };
}

const BEFORE: Array<[string, Score]> = [
  ['g7g6', mate(7)],
  ['h7h5', mate(3)],
];

describe('grading moves once a forced mate is on the board', () => {
  it('allowing mate in 1 when the best defence lasts 7 moves is a Mistake, not Best', () => {
    const ply = input(FEN, 'g8h8', BEFORE, ['d1d8', mate(1)]);
    const res = classifyPly(ply);
    expect(res.cls).toBe('mistake');
    expect(res.bestUci).toBe('g7g6');
    // The coach then shows the defence that should have been played.
    const text = explain(ply, res, 'en');
    expect(text.sentences.join(' ')).toContain('Rd8#');
    expect(text.sentences.join(' ')).toContain('g6');
    expect(explain(ply, res, 'az').sentences.join(' ')).not.toContain('  ');
  });

  it('shortening the mate from 7 to 3 is an Inaccuracy', () => {
    expect(classifyPly(input(FEN, 'h7h6', BEFORE, ['c4c8', mate(3)])).cls).toBe('inaccuracy');
  });

  it('the longest defence is Best, and one move of difference is only engine noise', () => {
    expect(classifyPly(input(FEN, 'g7g6', BEFORE, ['c4c8', mate(6)])).cls).toBe('best');
    expect(classifyPly(input(FEN, 'h7h5', [['g7g6', mate(4)], ['h7h5', mate(3)]], ['c4c8', mate(3)])).cls).toBe(
      'excellent',
    );
  });

  it('a slower but still forced mate is Excellent or Good, not Best', () => {
    const fen = after(FEN, 'g7g6'); // White to move, mates in 6
    const best: Array<[string, Score]> = [['d1d8', mate(6)], ['c4c8', mate(7)]];
    expect(classifyPly(input(fen, 'c4c8', best, ['g8g7', mate(6)])).cls).toBe('excellent');
    expect(classifyPly(input(fen, 'h2h3', best, ['g8g7', mate(12)])).cls).toBe('good');
  });

  it('letting a forced mate in, from a position that was only lost on material, is at least a Mistake', () => {
    // Black was −9 (win% ≈ 2), so the win% loss alone is tiny and used to read as Good.
    const res = classifyPly(input(FEN, 'g8h8', [['g7g6', cp(900)], ['h7h6', cp(950)]], ['d1d8', mate(1)]));
    expect(res.cls).toBe('mistake');
  });
});
