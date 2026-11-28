import { describe, expect, it } from 'vitest';
import {
  computeStreak,
  createEmptyDailyActivity,
  getDailyChecklistStatus,
  shiftDateKey,
  toLocalDateKey,
} from './activity';
import type { DailyActivityRecord } from '../types/models';

function activeDay(date: string, overrides: Partial<DailyActivityRecord> = {}): DailyActivityRecord {
  return {
    ...createEmptyDailyActivity(date),
    gamesReviewed: 1,
    reviewedGameIds: ['g1'],
    ...overrides,
  };
}

describe('daily activity & streak', () => {
  it('formats local date keys and shifts across month/year boundaries', () => {
    const d = new Date(2026, 0, 1, 12, 0, 0); // 2026-01-01
    expect(toLocalDateKey(d)).toBe('2026-01-01');
    expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDateKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDateKey('2026-11-28', 3)).toBe('2026-12-01');
  });

  it('computes checklist item completion flags accurately', () => {
    expect(getDailyChecklistStatus(undefined)).toEqual({
      reviewDone: false,
      puzzlesDone: false,
      openingsDone: false,
      mistakesDone: false,
      completedCount: 0,
      anyDone: false,
    });

    const partial = createEmptyDailyActivity('2026-11-28');
    partial.puzzlesSolved = 4;
    expect(getDailyChecklistStatus(partial).puzzlesDone).toBe(false);
    expect(getDailyChecklistStatus(partial).anyDone).toBe(false);

    partial.puzzlesSolved = 10;
    partial.openingDrillsDone = 2;
    expect(getDailyChecklistStatus(partial)).toEqual({
      reviewDone: false,
      puzzlesDone: true,
      openingsDone: true,
      mistakesDone: false,
      completedCount: 2,
      anyDone: true,
    });
  });

  it('counts consecutive active days ending today', () => {
    const now = new Date(2026, 10, 28, 10, 0, 0); // 2026-11-28
    const records = [
      activeDay('2026-11-28'),
      activeDay('2026-11-27'),
      activeDay('2026-11-26'),
      activeDay('2026-11-24'), // gap on Nov 25
    ];
    expect(computeStreak(records, now)).toBe(3);
  });

  it('preserves streak ending yesterday if today has no completed item yet', () => {
    const now = new Date(2026, 10, 28, 9, 0, 0); // 2026-11-28
    const records = [
      createEmptyDailyActivity('2026-11-28'),
      activeDay('2026-11-27', { gamesReviewed: 0, openingDrillsDone: 1 }),
      activeDay('2026-11-26', { gamesReviewed: 0, dailyPuzzlesDone: true }),
    ];
    expect(computeStreak(records, now)).toBe(2);
  });

  it('returns 0 when neither today nor yesterday has completed items', () => {
    const now = new Date(2026, 10, 28, 9, 0, 0);
    const records = [activeDay('2026-11-25'), activeDay('2026-11-24')];
    expect(computeStreak(records, now)).toBe(0);
  });
});
