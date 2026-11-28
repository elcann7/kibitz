import { describe, expect, it } from 'vitest';
import { reclassifyAnalysis } from '../reclassify';
import { createEmptyClassCounts } from '../analyseGame';
import type { AnalysisRecord, AnalysedMoveRecord } from '../../types/models';
import type { PlyInput } from '../types';

describe('reclassifyAnalysis', () => {
  it('re-labels a stored false Brilliant and fixes the counts', () => {
    const fen = '4r3/5p2/7k/p1b2B2/2p2N1P/2P5/PP5P/R3K1R1 w - - 0 31';
    const after = '4r3/5p2/7k/p1b2B2/2p2N1P/2P5/PP5P/R4KR1 b - - 1 31';
    const input: PlyInput = {
      fenBefore: fen,
      playedUci: 'e1f1',
      isBook: false,
      moveNumber: 31,
      before: { fen, depth: 16, lines: [{ uci: 'e1f1', score: { type: 'cp', value: 250 }, pv: ['e1f1', 'c5g1', 'f1g1'] }, { uci: 'e1d1', score: { type: 'cp', value: 150 }, pv: ['e1d1'] }] },
      after: { fen: after, depth: 16, lines: [{ uci: 'c5g1', score: { type: 'cp', value: -250 }, pv: ['c5g1', 'f1g1'] }] },
    };
    const whiteCounts = { ...createEmptyClassCounts(), brilliant: 1 };
    const move = { ply: 60, moveNumber: 31, color: 'white', san: 'Kf1', uci: 'e1f1', fenBefore: fen, fenAfter: after, input, result: { cls: 'brilliant' }, accuracy: 100, classification: 'brilliant', phase: 'endgame' } as unknown as AnalysedMoveRecord;
    const analysis = { gameId: 'g', moves: [move], whiteCounts, blackCounts: createEmptyClassCounts() } as unknown as AnalysisRecord;
    const fixed = reclassifyAnalysis(analysis);
    expect(fixed.moves[0]!.classification).not.toBe('brilliant');
    expect(fixed.whiteCounts.brilliant).toBe(0);
    expect(fixed.whiteCounts[fixed.moves[0]!.classification]).toBe(1);
  });
});
