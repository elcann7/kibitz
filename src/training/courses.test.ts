import { describe, expect, it } from 'vitest';
import { COURSES, computeCourseLine, getCourseLines } from './courses';
import { computeOpeningsProgress } from './openingsProgress';
import { DAY_MS, createSrsCard, openingSrsCardId } from './srs';

describe('opening courses & progress', () => {
  it('loads all 5 courses and replays every move legally', () => {
    expect(COURSES.map((c) => c.id)).toEqual([
      'principles',
      'italian-white',
      'e5-black',
      'qgd-black',
      'gambits-white',
    ]);

    for (const course of COURSES) {
      const lines = getCourseLines(course);
      expect(lines.length).toBeGreaterThan(0);
      for (const { line } of lines) {
        const computed = computeCourseLine(line);
        expect(computed.plies).toHaveLength(line.moves.length);
      }
    }
  });

  it('computes learned and due counts per course and overall', () => {
    const now = 1_700_000_000_000;
    const italianLines = getCourseLines(COURSES[1]!);
    const first = italianLines[0]!.line;
    const second = italianLines[1]!.line;

    const dueCard = createSrsCard({
      id: openingSrsCardId('italian-white', first.id),
      kind: 'opening',
      refId: first.id,
      courseId: 'italian-white',
      lineId: first.id,
      now: now - 1000,
    });
    const futureCard = createSrsCard({
      id: openingSrsCardId('italian-white', second.id),
      kind: 'opening',
      refId: second.id,
      courseId: 'italian-white',
      lineId: second.id,
      now,
      initialDelayMs: DAY_MS,
    });

    const summary = computeOpeningsProgress([dueCard, futureCard], now);
    expect(summary.totalLearned).toBe(2);
    expect(summary.totalDue).toBe(1);
    expect(summary.byCourse['italian-white']?.learnedLines).toBe(2);
    expect(summary.byCourse['italian-white']?.dueLines).toBe(1);
    expect(summary.byCourse['principles']?.learnedLines).toBe(0);
  });
});
