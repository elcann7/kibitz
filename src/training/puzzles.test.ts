import { describe, expect, it } from 'vitest';
import {
  computeThemeProgressStats,
  getAttemptedLichessPuzzleIds,
  sortThemeBucketCandidates,
  type PuzzleItem,
} from './puzzles';
import type { PuzzleProgressRecord } from '../types/models';

function makeRecord(overrides: Partial<PuzzleProgressRecord>): PuzzleProgressRecord {
  return {
    id: 'p1',
    source: 'lichess',
    fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
    moves: ['a1a2'],
    rating: 1200,
    themes: ['fork', 'short'],
    attempts: 1,
    solvedCount: 0,
    failedCount: 0,
    ...overrides,
  };
}

describe('puzzle progress & theme stream helpers', () => {
  it('computes solved and attempted counts per theme (assisted never counts as solved)', () => {
    const records: PuzzleProgressRecord[] = [
      makeRecord({ id: 'p1', themes: ['fork', 'pin'], solvedCount: 1, lastResult: 'solved' }),
      makeRecord({ id: 'p2', themes: ['fork'], solvedCount: 0, assistedCount: 1, lastResult: 'assisted' }),
      makeRecord({ id: 'p3', themes: ['fork'], solvedCount: 0, failedCount: 1, lastResult: 'failed' }),
      makeRecord({ id: 'personal:g1:4', source: 'personal', themes: ['pin'], attempts: 0 }),
    ];

    const stats = computeThemeProgressStats(records);
    expect(stats.get('fork')).toEqual({ solved: 1, attempted: 3 });
    expect(stats.get('pin')).toEqual({ solved: 1, attempted: 1 });
  });

  it('excludes all attempted lichess puzzles from fresh streams while ignoring personal puzzles', () => {
    const records: PuzzleProgressRecord[] = [
      makeRecord({ id: 'L1', solvedCount: 1, lastResult: 'solved' }),
      makeRecord({ id: 'L2', failedCount: 1, lastResult: 'failed' }),
      makeRecord({ id: 'L3', assistedCount: 1, lastResult: 'assisted' }),
      makeRecord({ id: 'personal:g1:2', source: 'personal', attempts: 1, solvedCount: 1 }),
    ];

    const excluded = getAttemptedLichessPuzzleIds(records);
    expect([...excluded].sort()).toEqual(['L1', 'L2', 'L3']);
  });

  it('sorts theme bucket candidates deterministically around anchorRating', () => {
    const items: PuzzleItem[] = [
      { id: 'c', source: 'lichess', fen: '', moves: [], hasSetupMove: true, rating: 1250, themes: ['fork'] },
      { id: 'b', source: 'lichess', fen: '', moves: [], hasSetupMove: true, rating: 1210, themes: ['fork'] },
      { id: 'a', source: 'lichess', fen: '', moves: [], hasSetupMove: true, rating: 1190, themes: ['fork'] },
    ];
    const sorted = sortThemeBucketCandidates(items, 1200);
    expect(sorted.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
});
