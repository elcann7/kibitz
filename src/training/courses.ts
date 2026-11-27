/**
 * Loads the 5 validated opening courses from src/data/courses/*.json.
 * Course JSON files and schema.ts are lead-owned and imported read-only.
 */
import { Chess } from 'chess.js';
import type { Course, CourseChapter, CourseLine } from '../data/courses/schema';
import type { Square } from '../components/Board';
import principlesData from '../data/courses/principles.json';
import italianWhiteData from '../data/courses/italian-white.json';
import e5BlackData from '../data/courses/e5-black.json';
import qgdBlackData from '../data/courses/qgd-black.json';
import gambitsWhiteData from '../data/courses/gambits-white.json';

export const COURSES: readonly Course[] = [
  principlesData as unknown as Course,
  italianWhiteData as unknown as Course,
  e5BlackData as unknown as Course,
  qgdBlackData as unknown as Course,
  gambitsWhiteData as unknown as Course,
];

export function getCourseById(courseId: string): Course | undefined {
  return COURSES.find((c) => c.id === courseId);
}

export function getCourseLines(course: Course): Array<{
  chapter: CourseChapter;
  line: CourseLine;
}> {
  const list: Array<{ chapter: CourseChapter; line: CourseLine }> = [];
  for (const chapter of course.chapters) {
    for (const line of chapter.lines) {
      list.push({ chapter, line });
    }
  }
  return list;
}

export function findCourseLine(
  courseId: string,
  lineId: string,
): { course: Course; chapter: CourseChapter; line: CourseLine } | null {
  const course = getCourseById(courseId);
  if (!course) return null;
  for (const chapter of course.chapters) {
    const line = chapter.lines.find((l) => l.id === lineId);
    if (line) return { course, chapter, line };
  }
  return null;
}

export interface ComputedLinePly {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: Square;
  to: Square;
  promotion?: 'q' | 'r' | 'b' | 'n';
  fenBefore: string;
  fenAfter: string;
}

export interface ComputedLine {
  initialFen: string;
  plies: ComputedLinePly[];
}

/**
 * Replays a CourseLine's SAN moves with chess.js into structured plies with FENs and squares.
 */
export function computeCourseLine(line: CourseLine): ComputedLine {
  const chess = line.startFen ? new Chess(line.startFen) : new Chess();
  const initialFen = chess.fen();
  const plies: ComputedLinePly[] = [];

  for (let i = 0; i < line.moves.length; i += 1) {
    const sanInput = line.moves[i]!;
    const fenBefore = chess.fen();
    const moveNumber = chess.moveNumber();
    const turn = chess.turn();
    const applied = chess.move(sanInput);
    const fenAfter = chess.fen();
    plies.push({
      ply: i,
      moveNumber,
      color: turn,
      san: applied.san,
      uci: `${applied.from}${applied.to}${applied.promotion ?? ''}`,
      from: applied.from as Square,
      to: applied.to as Square,
      ...(applied.promotion
        ? { promotion: applied.promotion as 'q' | 'r' | 'b' | 'n' }
        : {}),
      fenBefore,
      fenAfter,
    });
  }

  return { initialFen, plies };
}
