import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { classifyPly, isSacrifice } from '../classify';
import type { PlyInput, PositionEval, Score } from '../types';

/**
 * A bishop given for two pawns is a sacrifice (chess.com marks these Brilliant).
 * Real Stockfish 19 scores (depth 16, White's point of view) from a game where
 * 15...Bxh3! gxh3 Qxh3 wins: Bxh3 -429, the next best (...Be6) only -73.
 */
const FEN = 'r1b3k1/p1p2ppp/1pp5/8/2NPr2q/2P4P/PP1B2P1/RN1Q2K1 b - - 0 15';
const cp = (value: number): Score => ({ type: 'cp', value });

function after(fen: string, uci: string): string {
  const c = new Chess(fen);
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  return c.fen();
}

function pe(fen: string, lines: Array<[string, Score, string[]]>): PositionEval {
  return { fen, depth: 16, lines: lines.map(([uci, score, pv]) => ({ uci, score, pv })) };
}

const BEFORE = pe(FEN, [
  ['c8h3', cp(-429), ['c8h3', 'g2h3', 'h4h3']],
  ['c8e6', cp(-73), ['c8e6']],
]);

function input(played: string, afterScore: Score, afterPv: string[]): PlyInput {
  const fenAfter = after(FEN, played);
  return {
    fenBefore: FEN,
    playedUci: played,
    before: BEFORE,
    after: pe(fenAfter, [[afterPv[0]!, afterScore, afterPv]]),
    isBook: false,
    moveNumber: 15,
  };
}

describe('piece sacrifices', () => {
  it('a bishop for two pawns is a sacrifice', () => {
    expect(isSacrifice(FEN, 'c8h3', ['g2h3', 'h4h3'])).toBe(true);
  });

  it('15...Bxh3! is Brilliant', () => {
    expect(classifyPly(input('c8h3', cp(-521), ['g2h3', 'h4h3'])).cls).toBe('brilliant');
  });

  it('a quiet developing move is not a sacrifice', () => {
    expect(isSacrifice(FEN, 'c8e6', ['d1f3'])).toBe(false);
    expect(classifyPly(input('c8e6', cp(-73), ['d1f3'])).cls).not.toBe('brilliant');
  });
});
