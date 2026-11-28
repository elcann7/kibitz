/**
 * Lessons (openings, tactics) and endgame drills loaded from src/data/lessons/*.json,
 * plus progress kept in Dexie (lessonProgress).
 */
import { db, type LessonProgressRecord } from '../db';
import type { EndgameDrill, Lesson, LessonFile } from '../data/lessons/schema';

const files = import.meta.glob<LessonFile>('../data/lessons/*.json', { eager: true, import: 'default' });

export const LESSONS: Lesson[] = Object.values(files).flatMap((f) => f.lessons ?? []);
export const ENDGAMES: EndgameDrill[] = Object.values(files).flatMap((f) => f.endgames ?? []);

export function findLesson(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}

export function findEndgame(id: string): EndgameDrill | undefined {
  return ENDGAMES.find((e) => e.id === id);
}

export function endgameProgressId(id: string): string {
  return `endgame:${id}`;
}

export async function loadLessonProgress(): Promise<Map<string, LessonProgressRecord>> {
  const rows = await db.lessonProgress.toArray();
  return new Map(rows.map((r) => [r.id, r]));
}

export async function markChallengeSolved(lessonId: string, challengeId: string): Promise<void> {
  const existing = await db.lessonProgress.get(lessonId);
  const solved = new Set(existing?.solved ?? []);
  solved.add(challengeId);
  await db.lessonProgress.put({ id: lessonId, solved: [...solved], updatedAt: Date.now() });
}

export async function markEndgameDone(id: string): Promise<void> {
  await db.lessonProgress.put({ id: endgameProgressId(id), solved: ['done'], updatedAt: Date.now() });
}

/** "Watch videos": a YouTube search, never a guessed video URL. */
export function youtubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}
