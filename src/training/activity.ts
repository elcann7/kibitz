/**
 * Per-day training activity tracking and streak calculation backed by Dexie `dailyActivity`.
 */
import { db } from '../db';
import type { DailyActivityRecord } from '../types/models';

export const DAILY_PUZZLE_GOAL = 10;

const PREV_VISIT_SESSION_KEY = 'kibitz:prev-today-visit';

/**
 * Formats a local calendar date key as YYYY-MM-DD.
 */
export function toLocalDateKey(input: Date | number = Date.now()): string {
  const d = input instanceof Date ? input : new Date(input);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a YYYY-MM-DD date key by `deltaDays` local calendar days safely across DST.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, Number(dStr) + deltaDays);
  return toLocalDateKey(d);
}

export function createEmptyDailyActivity(date: string, now = Date.now()): DailyActivityRecord {
  return {
    date,
    reviewedGameIds: [],
    gamesReviewed: 0,
    puzzlesSolved: 0,
    dailyPuzzlesDone: false,
    openingDrillsDone: 0,
    mistakesPracticed: 0,
    updatedAt: now,
  };
}

export interface DailyChecklistStatus {
  reviewDone: boolean;
  puzzlesDone: boolean;
  openingsDone: boolean;
  mistakesDone: boolean;
  completedCount: number;
  anyDone: boolean;
}

/**
 * Evaluates completion of each of the 4 daily checklist items for a given day's record.
 */
export function getDailyChecklistStatus(
  record: DailyActivityRecord | undefined,
): DailyChecklistStatus {
  const reviewDone = (record?.gamesReviewed ?? 0) > 0;
  const puzzlesDone =
    Boolean(record?.dailyPuzzlesDone) || (record?.puzzlesSolved ?? 0) >= DAILY_PUZZLE_GOAL;
  const openingsDone = (record?.openingDrillsDone ?? 0) > 0;
  const mistakesDone = (record?.mistakesPracticed ?? 0) > 0;
  const completedCount =
    (reviewDone ? 1 : 0) +
    (puzzlesDone ? 1 : 0) +
    (openingsDone ? 1 : 0) +
    (mistakesDone ? 1 : 0);

  return {
    reviewDone,
    puzzlesDone,
    openingsDone,
    mistakesDone,
    completedCount,
    anyDone: completedCount > 0,
  };
}

/**
 * Computes consecutive active days (each with at least one completed checklist item).
 * If today has no completed item yet, preserves an ongoing streak ending yesterday.
 */
export function computeStreak(
  records: readonly DailyActivityRecord[],
  now: Date | number = Date.now(),
): number {
  const activeDates = new Set<string>();
  for (const rec of records) {
    if (getDailyChecklistStatus(rec).anyDone) {
      activeDates.add(rec.date);
    }
  }

  const todayKey = toLocalDateKey(now);
  const yesterdayKey = shiftDateKey(todayKey, -1);

  let cursor: string;
  if (activeDates.has(todayKey)) {
    cursor = todayKey;
  } else if (activeDates.has(yesterdayKey)) {
    cursor = yesterdayKey;
  } else {
    return 0;
  }

  let streak = 0;
  while (activeDates.has(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

async function mutateTodayActivity(
  updater: (rec: DailyActivityRecord) => DailyActivityRecord,
  now = Date.now(),
): Promise<DailyActivityRecord> {
  const dateKey = toLocalDateKey(now);
  return db.transaction('rw', db.dailyActivity, async () => {
    const existing =
      (await db.dailyActivity.get(dateKey)) ?? createEmptyDailyActivity(dateKey, now);
    const next: DailyActivityRecord = {
      ...updater(existing),
      date: dateKey,
      updatedAt: now,
    };
    await db.dailyActivity.put(next);
    return next;
  });
}

export async function recordGameReviewed(
  gameId: string,
  now = Date.now(),
): Promise<DailyActivityRecord> {
  return mutateTodayActivity((rec) => {
    const ids = new Set(rec.reviewedGameIds ?? []);
    ids.add(gameId);
    return {
      ...rec,
      reviewedGameIds: [...ids],
      gamesReviewed: ids.size,
    };
  }, now);
}

export async function recordPuzzleCompleted(
  options: { isPersonal: boolean; solved?: boolean },
  now = Date.now(),
): Promise<DailyActivityRecord> {
  const solvedCleanly = options.solved ?? true;
  return mutateTodayActivity((rec) => {
    const nextPuzzles = rec.puzzlesSolved + (solvedCleanly ? 1 : 0);
    return {
      ...rec,
      puzzlesSolved: nextPuzzles,
      dailyPuzzlesDone: rec.dailyPuzzlesDone || nextPuzzles >= DAILY_PUZZLE_GOAL,
      mistakesPracticed: rec.mistakesPracticed + (options.isPersonal ? 1 : 0),
    };
  }, now);
}

export async function recordDailyPuzzleSetDone(now = Date.now()): Promise<DailyActivityRecord> {
  return mutateTodayActivity(
    (rec) => ({
      ...rec,
      dailyPuzzlesDone: true,
    }),
    now,
  );
}

export async function recordOpeningActivity(now = Date.now()): Promise<DailyActivityRecord> {
  return mutateTodayActivity(
    (rec) => ({
      ...rec,
      openingDrillsDone: rec.openingDrillsDone + 1,
    }),
    now,
  );
}

/**
 * Captures the previous Today visit timestamp once per browser session so refreshing
 * or navigating back to Today during the same session does not clear "new games since last visit".
 */
export function resolveSessionLastVisitCutoff(storedLastVisitAt: number | undefined): number {
  if (typeof window === 'undefined') return storedLastVisitAt ?? 0;
  try {
    const existing = window.sessionStorage.getItem(PREV_VISIT_SESSION_KEY);
    if (existing !== null) {
      const parsed = Number(existing);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
    const baseline =
      typeof storedLastVisitAt === 'number' && Number.isFinite(storedLastVisitAt)
        ? storedLastVisitAt
        : 0;
    window.sessionStorage.setItem(PREV_VISIT_SESSION_KEY, String(baseline));
    return baseline;
  } catch {
    return storedLastVisitAt ?? 0;
  }
}
