import { describe, expect, it } from 'vitest';
import {
  buildStreamingPositionEval,
  formatPositionEvalChip,
  formatScoreChip,
  pvUciToSanList,
} from './liveEngine';
import { parseFigurineSan } from '../components/FigurineSan';
import { clampBucketFrom, type PuzzleBucketMeta } from '../training/puzzles';
import type { EngineLine } from './types';

describe('liveEngine helpers', () => {
  it('converts UCI PV lines into up to 6 SAN tokens with move numbers', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const pv = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4'];
    const list = pvUciToSanList(startFen, pv, 6);
    expect(list).toHaveLength(6);
    expect(list[0]).toMatchObject({ moveNumber: 1, color: 'w', san: 'e4', showNumber: true });
    expect(list[1]).toMatchObject({ moveNumber: 1, color: 'b', san: 'e5', showNumber: false });
    expect(list[2]).toMatchObject({ moveNumber: 2, color: 'w', san: 'Nf3', showNumber: true });
    expect(list[5]).toMatchObject({ moveNumber: 3, color: 'b', san: 'a6', showNumber: false });
  });

  it('starts black-to-move PV with showNumber=true on move 0', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const list = pvUciToSanList(afterE4, ['c7c5', 'g1f3'], 6);
    expect(list[0]).toMatchObject({ moveNumber: 1, color: 'b', san: 'c5', showNumber: true });
    expect(list[1]).toMatchObject({ moveNumber: 2, color: 'w', san: 'Nf3', showNumber: true });
  });

  it('formats eval chips cleanly with white/black/equal sides', () => {
    expect(formatScoreChip({ type: 'cp', value: 17 })).toEqual({ text: '+0.17', side: 'white' });
    expect(formatScoreChip({ type: 'cp', value: -145 })).toEqual({ text: '−1.45', side: 'black' });
    expect(formatScoreChip({ type: 'cp', value: 0 })).toEqual({ text: '0.00', side: 'equal' });
    expect(formatScoreChip({ type: 'mate', value: 3 })).toEqual({ text: 'M3', side: 'white' });
    expect(formatScoreChip({ type: 'mate', value: -2 })).toEqual({ text: '-M2', side: 'black' });

    const mateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    expect(
      formatPositionEvalChip({ fen: mateFen, depth: 0, lines: [], terminal: 'checkmate' }),
    ).toEqual({ text: '#', side: 'black' });
  });

  it('builds stable MultiPV 3 snapshots by borrowing missing slots from prior completed depth', () => {
    const exact = new Map<number, Map<number, EngineLine>>();
    const any = new Map<number, Map<number, EngineLine>>();

    const d12 = new Map<number, EngineLine>([
      [1, { uci: 'e2e4', score: { type: 'cp', value: 30 }, pv: ['e2e4'] }],
      [2, { uci: 'd2d4', score: { type: 'cp', value: 25 }, pv: ['d2d4'] }],
      [3, { uci: 'g1f3', score: { type: 'cp', value: 20 }, pv: ['g1f3'] }],
    ]);
    const d13 = new Map<number, EngineLine>([
      [1, { uci: 'e2e4', score: { type: 'cp', value: 34 }, pv: ['e2e4', 'e7e5'] }],
    ]);

    exact.set(12, d12);
    exact.set(13, d13);
    any.set(12, d12);
    any.set(13, d13);

    const snap = buildStreamingPositionEval('fen', 3, exact, any);
    expect(snap).not.toBeNull();
    expect(snap?.depth).toBe(13);
    expect(snap?.lines.map((l) => l.uci)).toEqual(['e2e4', 'd2d4', 'g1f3']);
  });
});

describe('FigurineSan parser & dynamic puzzle buckets', () => {
  it('parses piece moves, pawn moves, castling, and promotions', () => {
    expect(parseFigurineSan('Nf3')).toEqual({
      leadingPiece: 'N',
      body: 'f3',
      promotionPiece: null,
      suffix: '',
    });
    expect(parseFigurineSan('Bxc6+')).toEqual({
      leadingPiece: 'B',
      body: 'xc6+',
      promotionPiece: null,
      suffix: '',
    });
    expect(parseFigurineSan('e4')).toEqual({
      leadingPiece: null,
      body: 'e4',
      promotionPiece: null,
      suffix: '',
    });
    expect(parseFigurineSan('O-O-O')).toEqual({
      leadingPiece: null,
      body: 'O-O-O',
      promotionPiece: null,
      suffix: '',
    });
    expect(parseFigurineSan('e8=Q#')).toEqual({
      leadingPiece: null,
      body: 'e8=',
      promotionPiece: 'Q',
      suffix: '#',
    });
  });

  it('selects puzzle buckets dynamically up to 2699 from index metadata', () => {
    const buckets: PuzzleBucketMeta[] = Array.from({ length: 23 }, (_, i) => {
      const from = 400 + i * 100;
      return { from, to: from + 99, count: 2000, file: `${from}.json` };
    });
    expect(clampBucketFrom(350, buckets)).toBe(400);
    expect(clampBucketFrom(1540, buckets)).toBe(1500);
    expect(clampBucketFrom(2480, buckets)).toBe(2400);
    expect(clampBucketFrom(2699, buckets)).toBe(2600);
    expect(clampBucketFrom(2800, buckets)).toBe(2600);
  });
});
