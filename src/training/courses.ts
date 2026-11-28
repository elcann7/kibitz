/**
 * Automatically discovers all validated opening courses in src/data/courses/*.json.
 * Course JSON files and schema.ts are lead-owned and imported read-only.
 */
import { Chess } from 'chess.js';
import type { Course, CourseChapter, CourseLine } from '../data/courses/schema';
import type { Square } from '../components/Board';

const PREFERRED_ORDER: readonly string[] = [
  'principles',
  'italian-white',
  'gambits-white',
  'traps-white',
  'e5-black',
  'qgd-black',
  'caro-kann-black',
  'gambits-black',
  'traps-black',
];

const LEVEL_RANK: Record<NonNullable<Course['level']>, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
};

const courseModules = import.meta.glob<Course>('../data/courses/*.json', {
  eager: true,
  import: 'default',
});

function sortCourses(list: Course[]): Course[] {
  const orderMap = new Map<string, number>();
  PREFERRED_ORDER.forEach((id, idx) => orderMap.set(id, idx));

  return [...list].sort((a, b) => {
    const ai = orderMap.get(a.id);
    const bi = orderMap.get(b.id);
    if (ai !== undefined && bi !== undefined) return ai - bi;
    if (ai !== undefined) return -1;
    if (bi !== undefined) return 1;
    if (a.side !== b.side) return a.side === 'w' ? -1 : 1;
    const al = a.level ? LEVEL_RANK[a.level] : 1;
    const bl = b.level ? LEVEL_RANK[b.level] : 1;
    if (al !== bl) return al - bl;
    return a.id.localeCompare(b.id);
  });
}

export const COURSES: readonly Course[] = sortCourses(
  Object.values(courseModules).filter(
    (entry): entry is Course =>
      Boolean(entry) && typeof entry.id === 'string' && Array.isArray(entry.chapters),
  ),
);

export function getCourseById(courseId: string): Course | undefined {
  return COURSES.find((c) => c.id === courseId);
}

export function getCourseLevelKey(
  course: Course,
):
  | 'openings.level.beginner'
  | 'openings.level.intermediate'
  | 'openings.level.advanced'
  | 'openings.level.beginnerIntermediate' {
  if (course.level === 'beginner') return 'openings.level.beginner';
  if (course.level === 'intermediate') return 'openings.level.intermediate';
  if (course.level === 'advanced') return 'openings.level.advanced';
  return course.id === 'principles'
    ? 'openings.level.beginner'
    : 'openings.level.beginnerIntermediate';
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
