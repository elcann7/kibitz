import { describe, expect, it } from 'vitest';
import { COURSES, computeCourseLine, getCourseById, getCourseLevelKey, getCourseLines } from './courses';
import { computeOpeningsProgress } from './openingsProgress';
import { DAY_MS, createSrsCard, openingSrsCardId, reviewSrsCard } from './srs';

describe('opening courses & progress', () => {
  it('auto-discovers courses via glob and replays every move legally', () => {
    const ids = COURSES.map((c) => c.id);
    expect(ids).toContain('principles');
    expect(ids).toContain('italian-white');
    expect(ids).toContain('e5-black');
    expect(ids).toContain('qgd-black');
    expect(ids).toContain('gambits-white');

    const whiteCourses = COURSES.filter((c) => c.side === 'w');
    const blackCourses = COURSES.filter((c) => c.side === 'b');
    expect(whiteCourses.length).toBeGreaterThan(0);
    expect(blackCourses.length).toBeGreaterThan(0);

    for (const course of COURSES) {
      expect(getCourseLevelKey(course)).toMatch(/^openings\.level\./);
      const lines = getCourseLines(course);
      expect(lines.length).toBeGreaterThan(0);
      for (const { line } of lines) {
        const computed = computeCourseLine(line);
        expect(computed.plies).toHaveLength(line.moves.length);
      }
    }
  });

  it('black courses start with White moving first so opponent auto-plays ply 0', () => {
    const e5 = getCourseById('e5-black');
    expect(e5?.side).toBe('b');
    const lines = getCourseLines(e5!);
    for (const { line } of lines) {
      const computed = computeCourseLine(line);
      expect(computed.plies[0]?.color).toBe('w');
      expect(computed.plies[1]?.color).toBe('b');
    }
  });

  it('counts only cleanly drilled cards (repetitions >= 1) as learned; Learn unlock is due only', () => {
    const now = 1_700_000_000_000;
    const italian = getCourseById('italian-white')!;
    const italianLines = getCourseLines(italian);
    const first = italianLines[0]!.line;
    const second = italianLines[1]!.line;

    // Unlocked via Learn mode only (repetitions = 0) -> due for drill, NOT counted as learned
    const unlockedCard = createSrsCard({
      id: openingSrsCardId('italian-white', first.id),
      kind: 'opening',
      refId: first.id,
      courseId: 'italian-white',
      lineId: first.id,
      now: now - 1000,
    });

    // Passed cleanly in Drill mode (repetitions >= 1) -> counted as learned
    const passedCard = reviewSrsCard(
      createSrsCard({
        id: openingSrsCardId('italian-white', second.id),
        kind: 'opening',
        refId: second.id,
        courseId: 'italian-white',
        lineId: second.id,
        now,
        initialDelayMs: DAY_MS,
      }),
      true,
      now,
    );

    const summary = computeOpeningsProgress([unlockedCard, passedCard], now);
    expect(summary.totalUnlocked).toBe(2);
    expect(summary.totalLearned).toBe(1);
    expect(summary.totalDue).toBe(1);
    expect(summary.byCourse['italian-white']?.learnedLines).toBe(1);
    expect(summary.byCourse['italian-white']?.unlockedLines).toBe(2);
    expect(summary.byCourse['italian-white']?.dueLines).toBe(1);
    expect(summary.byCourse['principles']?.learnedLines).toBe(0);
  });
});
