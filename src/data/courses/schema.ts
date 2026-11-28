/**
 * Opening course format. Owned by the lead (see AGENTS.md).
 * Files: src/data/courses/<course-id>.json, validated by scripts/validate-courses.mjs
 * (legal moves + Stockfish sanity check). Invalid courses fail the build.
 */
import type { Color } from '../../engine/types';

export interface Text {
  az: string;
  en: string;
}

export interface CourseLine {
  id: string;
  /** e.g. { en: "Fried Liver Attack", az: "Fried Liver Attack" } — opening names stay English. */
  name: Text;
  /** SAN moves from the start position (or from `startFen`). */
  moves: string[];
  /**
   * Ideas for key moves, keyed by ply index into `moves` (0 = first move).
   * Short (one or two sentences), concrete, beginner level. Chess terms in English.
   */
  notes: Record<string, Text>;
  /** Marks lines where our side deliberately gives material. */
  isGambit?: boolean;
  /** Lines that show a trap the opponent may fall into (the trap move is in `moves`). */
  isTrap?: boolean;
  /**
   * Our side plays objectively dubious moves on purpose (e.g. Stafford, Englund, Blackburne
   * Shilling) to set a trap. Shown with a 'Risky' label and a note on how a strong opponent
   * refutes it. Validated differently: the line must end with our side clearly winning
   * after the opponent falls for the trap.
   */
  dubious?: boolean;
  startFen?: string;
}

export interface CourseChapter {
  id: string;
  title: Text;
  lines: CourseLine[];
}

export interface Course {
  id: string;
  title: Text;
  description: Text;
  /** The side the learner plays in this course. */
  side: Color;
  /** Rough audience level, shown as a label. */
  level?: 'beginner' | 'intermediate' | 'advanced';
  chapters: CourseChapter[];
}
