/**
 * SM-2 Spaced Repetition Scheduler shared by puzzles and opening drill cards.
 *
 * Rules:
 * - Default ease factor: 2.5, minimum ease: 1.3.
 * - Interval progression on correct answers:
 *   10 min -> 1 d -> 3 d -> interval * ease
 * - Wrong answer:
 *   resets interval to 10 min, repetitions to 0, ease -= 0.2 (min 1.3), lapses += 1.
 */
import { db } from '../db';
import type { PuzzleAttemptResult, SrsCardRecord } from '../types/models';

export const SRS_DEFAULT_EASE = 2.5;
export const SRS_MIN_EASE = 1.3;
export const SRS_WRONG_EASE_PENALTY = 0.2;

export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const TEN_MIN_MS = 10 * MINUTE_MS;
export const TEN_MIN_DAYS = TEN_MIN_MS / DAY_MS;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function openingSrsCardId(courseId: string, lineId: string): string {
  return `opening:${courseId}:${lineId}`;
}

export function puzzleSrsCardId(puzzleId: string): string {
  return `puzzle:${puzzleId}`;
}

export interface CreateSrsCardInput {
  id: string;
  kind: 'opening' | 'puzzle' | 'repertoire';
  refId: string;
  courseId?: string;
  lineId?: string;
  now?: number;
  /** Optional initial delay in ms (default 0 -> immediately due). */
  initialDelayMs?: number;
}

export function createSrsCard(input: CreateSrsCardInput): SrsCardRecord {
  const now = input.now ?? Date.now();
  const delayMs = input.initialDelayMs ?? 0;
  return {
    id: input.id,
    kind: input.kind,
    refId: input.refId,
    ...(input.courseId !== undefined ? { courseId: input.courseId } : {}),
    ...(input.lineId !== undefined ? { lineId: input.lineId } : {}),
    dueAt: now + delayMs,
    intervalDays: delayMs > 0 ? delayMs / DAY_MS : 0,
    easeFactor: SRS_DEFAULT_EASE,
    repetitions: 0,
    lapses: 0,
  };
}

/**
 * Pure SM-2 review transition.
 *
 * Progression for a fresh card (repetitions=0, intervalDays=0):
 * - 1st correct -> 10 min (repetitions = 1)
 * - 2nd correct -> 1 d    (repetitions = 2)
 * - 3rd correct -> 3 d    (repetitions = 3)
 * - 4th+ correct -> intervalDays * easeFactor (repetitions += 1)
 *
 * Wrong answer:
 * - resets interval to 10 min, repetitions = 0, lapses += 1, ease = max(1.3, ease - 0.2).
 *
 * After a lapse (repetitions = 0, intervalDays > 0, i.e. already on the 10-min step),
 * a correct review advances directly to 1 d (repetitions = 2) so the learner is not
 * stuck repeating the 10-min step twice.
 */
export function reviewSrsCard(
  card: SrsCardRecord,
  correct: boolean,
  now = Date.now(),
): SrsCardRecord {
  if (!correct) {
    const nextEase = Math.max(SRS_MIN_EASE, round2(card.easeFactor - SRS_WRONG_EASE_PENALTY));
    return {
      ...card,
      easeFactor: nextEase,
      repetitions: 0,
      intervalDays: TEN_MIN_DAYS,
      lapses: card.lapses + 1,
      lastReviewedAt: now,
      dueAt: now + TEN_MIN_MS,
    };
  }

  let nextIntervalDays: number;
  let nextRepetitions: number;

  if (card.repetitions === 0) {
    if (card.intervalDays > 0) {
      // Graduating from a 10-min relearning/failed step -> 1 day
      nextIntervalDays = 1;
      nextRepetitions = 2;
    } else {
      // First pass on a brand-new card -> 10 min
      nextIntervalDays = TEN_MIN_DAYS;
      nextRepetitions = 1;
    }
  } else if (card.repetitions === 1) {
    nextIntervalDays = 1;
    nextRepetitions = 2;
  } else if (card.repetitions === 2) {
    nextIntervalDays = 3;
    nextRepetitions = 3;
  } else {
    const base = Math.max(1, card.intervalDays);
    nextIntervalDays = round2(base * card.easeFactor);
    nextRepetitions = card.repetitions + 1;
  }

  const nextDueAt =
    nextIntervalDays === TEN_MIN_DAYS
      ? now + TEN_MIN_MS
      : now + Math.round(nextIntervalDays * DAY_MS);

  return {
    ...card,
    intervalDays: nextIntervalDays,
    repetitions: nextRepetitions,
    lastReviewedAt: now,
    dueAt: nextDueAt,
  };
}

export function isCardDue(card: SrsCardRecord, now = Date.now()): boolean {
  return card.dueAt <= now;
}

export function countDueCards(cards: readonly SrsCardRecord[], now = Date.now()): number {
  let count = 0;
  for (const card of cards) {
    if (isCardDue(card, now)) count += 1;
  }
  return count;
}

/**
 * Formats an SRS interval for display in AZ or EN (compact human string).
 */
export function formatSrsInterval(intervalDays: number, lang: 'az' | 'en'): string {
  const minutes = Math.round(intervalDays * 24 * 60);
  if (minutes < 60) {
    const m = Math.max(1, minutes);
    return lang === 'az' ? `${m} dəq` : `${m} min`;
  }
  if (intervalDays < 1) {
    const h = Math.max(1, Math.round(minutes / 60));
    return lang === 'az' ? `${h} saat` : `${h} h`;
  }
  const days = Math.max(1, Math.round(intervalDays));
  if (lang === 'az') {
    return `${days} gün`;
  }
  return days === 1 ? '1 day' : `${days} days`;
}

/**
 * Formats how long until `dueAt` relative to `now` (e.g. "Due", "10 min", "3 days").
 */
export function formatTimeUntilDue(dueAt: number, lang: 'az' | 'en', now = Date.now()): string {
  const remainingMs = dueAt - now;
  if (remainingMs <= 0) {
    return lang === 'az' ? 'Vaxtıdır' : 'Due';
  }
  return formatSrsInterval(remainingMs / DAY_MS, lang);
}

// --- Dexie persistence helpers ---

/**
 * Ensures an opening line has an SRS card (called when a line is learned).
 * If it already exists, returns the existing card unchanged.
 */
export async function ensureOpeningSrsCard(
  courseId: string,
  lineId: string,
  now = Date.now(),
): Promise<SrsCardRecord> {
  const id = openingSrsCardId(courseId, lineId);
  const existing = await db.srsCards.get(id);
  if (existing) return existing;

  const created = createSrsCard({
    id,
    kind: 'opening',
    refId: lineId,
    courseId,
    lineId,
    now,
  });
  await db.srsCards.put(created);
  return created;
}

/**
 * Records a completed opening drill attempt (whole line correct vs had wrong move).
 */
export async function recordOpeningDrillSrs(
  courseId: string,
  lineId: string,
  correct: boolean,
  now = Date.now(),
): Promise<SrsCardRecord> {
  const id = openingSrsCardId(courseId, lineId);
  const existing =
    (await db.srsCards.get(id)) ??
    createSrsCard({
      id,
      kind: 'opening',
      refId: lineId,
      courseId,
      lineId,
      now,
    });
  const updated = reviewSrsCard(existing, correct, now);
  await db.srsCards.put(updated);
  return updated;
}

/**
 * Records a puzzle outcome into SRS:
 * - On failure or assisted (hinted): creates (if missing) or lapses the puzzle's SRS card (due in 10 min).
 * - On clean solve:
 *   - For Lichess puzzles: clears any pending SRS card so an already-solved puzzle is never served again.
 *   - For personal puzzles: advances the existing SM-2 card interval.
 */
export async function recordPuzzleSrs(
  puzzleId: string,
  outcome: boolean | PuzzleAttemptResult,
  now = Date.now(),
  source: 'lichess' | 'personal' = 'lichess',
): Promise<SrsCardRecord | null> {
  const id = puzzleSrsCardId(puzzleId);
  const existing = await db.srsCards.get(id);
  const solvedCleanly = outcome === true || outcome === 'solved';

  if (!solvedCleanly) {
    const base =
      existing ??
      createSrsCard({
        id,
        kind: 'puzzle',
        refId: puzzleId,
        now,
      });
    const lapsed = reviewSrsCard(base, false, now);
    await db.srsCards.put(lapsed);
    return lapsed;
  }

  if (!existing) return null;
  if (source === 'lichess') {
    await db.srsCards.delete(id);
    return null;
  }
  const updated = reviewSrsCard(existing, true, now);
  await db.srsCards.put(updated);
  return updated;
}

/**
 * Ensures a personal mistake puzzle has an immediately due SRS card so it enters
 * the Daily and My mistakes queues.
 */
export async function ensurePersonalPuzzleSrsCard(
  puzzleId: string,
  now = Date.now(),
): Promise<SrsCardRecord> {
  const id = puzzleSrsCardId(puzzleId);
  const existing = await db.srsCards.get(id);
  if (existing) return existing;

  const created = createSrsCard({
    id,
    kind: 'puzzle',
    refId: puzzleId,
    now,
  });
  await db.srsCards.put(created);
  return created;
}

export async function getDuePuzzleSrsCards(now = Date.now()): Promise<SrsCardRecord[]> {
  const cards = await db.srsCards.where('kind').equals('puzzle').toArray();
  return cards.filter((c) => c.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt);
}

export async function getDueOpeningSrsCards(now = Date.now()): Promise<SrsCardRecord[]> {
  const cards = await db.srsCards.where('kind').equals('opening').toArray();
  return cards.filter((c) => c.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt);
}
