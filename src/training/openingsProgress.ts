/**
 * Opening course progress & SRS due-count helpers/hooks.
 * Exported for both the Openings screens (Phase 4) and the Today screen (Phase 5).
 */
import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db } from '../db';
import type { SrsCardRecord } from '../types/models';
import { COURSES, getCourseLines } from './courses';
import { isCardDue, openingSrsCardId } from './srs';

export interface CourseProgressStats {
  courseId: string;
  totalLines: number;
  /** Lines passed cleanly in Drill mode (SM-2 repetitions >= 1). Learn mode alone does not count. */
  learnedLines: number;
  /** Lines unlocked for drill (SRS card exists from Learn or Drill). */
  unlockedLines: number;
  dueLines: number;
}

export interface OpeningsProgressSummary {
  totalDue: number;
  totalLearned: number;
  totalUnlocked: number;
  totalLines: number;
  byCourse: Record<string, CourseProgressStats>;
}

/**
 * Pure computation of opening progress & due counts from `srsCards`.
 * Only cards that have passed at least one clean Drill (`repetitions >= 1`) count as drilled/learned;
 * finishing Learn mode creates a card with `repetitions = 0` that unlocks Drill and makes it due.
 */
export function computeOpeningsProgress(
  openingCards: readonly SrsCardRecord[],
  now = Date.now(),
): OpeningsProgressSummary {
  const cardById = new Map<string, SrsCardRecord>();
  for (const card of openingCards) {
    if (card.kind === 'opening') {
      cardById.set(card.id, card);
    }
  }

  let totalDue = 0;
  let totalLearned = 0;
  let totalUnlocked = 0;
  let totalLines = 0;
  const byCourse: Record<string, CourseProgressStats> = {};

  for (const course of COURSES) {
    const lines = getCourseLines(course);
    let learnedLines = 0;
    let unlockedLines = 0;
    let dueLines = 0;

    for (const { line } of lines) {
      const card = cardById.get(openingSrsCardId(course.id, line.id));
      if (card) {
        unlockedLines += 1;
        if (card.repetitions >= 1) {
          learnedLines += 1;
        }
        if (isCardDue(card, now)) {
          dueLines += 1;
        }
      }
    }

    totalLines += lines.length;
    totalLearned += learnedLines;
    totalUnlocked += unlockedLines;
    totalDue += dueLines;

    byCourse[course.id] = {
      courseId: course.id,
      totalLines: lines.length,
      learnedLines,
      unlockedLines,
      dueLines,
    };
  }

  return { totalDue, totalLearned, totalUnlocked, totalLines, byCourse };
}

/**
 * Async function returning how many opening drill cards are currently due.
 * Reusable by the Today screen in Phase 5.
 */
export async function getOpeningDueCount(now = Date.now()): Promise<number> {
  const cards = await db.srsCards.where('kind').equals('opening').toArray();
  return computeOpeningsProgress(cards, now).totalDue;
}

/**
 * Async function returning full per-course opening progress & due counts.
 */
export async function getOpeningsProgressSummary(
  now = Date.now(),
): Promise<OpeningsProgressSummary> {
  const cards = await db.srsCards.where('kind').equals('opening').toArray();
  return computeOpeningsProgress(cards, now);
}

/**
 * Reactive hook returning all opening SRS cards from Dexie.
 */
export function useOpeningSrsCards(): { cards: SrsCardRecord[]; loaded: boolean } {
  const [state, setState] = useState<{ cards: SrsCardRecord[]; loaded: boolean }>({
    cards: [],
    loaded: false,
  });

  useEffect(() => {
    const sub = liveQuery(() =>
      db.srsCards.where('kind').equals('opening').toArray(),
    ).subscribe({
      next: (rows) => setState({ cards: rows, loaded: true }),
      error: () => setState({ cards: [], loaded: true }),
    });
    return () => sub.unsubscribe();
  }, []);

  return state;
}

/**
 * Reactive hook returning the number of opening SRS cards due today/now.
 * Updates automatically when cards are learned, drilled, or when time passes (every 30s).
 * Reusable by the Today screen in Phase 5.
 */
export function useOpeningDueCount(): number {
  const { cards } = useOpeningSrsCards();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  return computeOpeningsProgress(cards, now).totalDue;
}

/**
 * Reactive hook returning full per-course progress stats + total due count.
 */
export function useOpeningsProgress(): {
  summary: OpeningsProgressSummary;
  cardsById: Map<string, SrsCardRecord>;
  now: number;
  loaded: boolean;
} {
  const { cards, loaded } = useOpeningSrsCards();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const cardsById = new Map<string, SrsCardRecord>();
  for (const card of cards) {
    cardsById.set(card.id, card);
  }

  return {
    summary: computeOpeningsProgress(cards, now),
    cardsById,
    now,
    loaded,
  };
}
