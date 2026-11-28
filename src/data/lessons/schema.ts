/**
 * Lessons and endgame drills (lead-owned). Files: src/data/lessons/*.json, validated by
 * scripts/validate-lessons.mjs (legal moves, engine-checked solutions, winnable goals).
 */
import type { Color } from '../../engine/types';
import type { Text } from '../courses/schema';

export interface Challenge {
  id: string;
  /** Position to solve; the side to move is the learner. */
  fen: string;
  /** What to look for, e.g. "Develop with tempo" / "Punish the early queen". */
  prompt: Text;
  /**
   * UCI moves alternating learner, opponent, learner... starting with the learner.
   * The opponent's replies are played automatically.
   */
  solution: string[];
  /** Shown after solving: why the move works. */
  success: Text;
  /** Optional nudge shown on request (costs the 'clean solve'). */
  hint?: Text;
}

export interface Lesson {
  id: string;
  title: Text;
  level: 'beginner' | 'intermediate' | 'advanced';
  category: 'opening' | 'tactics' | 'strategy';
  /** Side the lesson is mainly about (openings). */
  side?: Color;
  /** Key ideas, 3-6 short paragraphs, shown before the challenges. */
  ideas: Text[];
  /** Moves of the main line in SAN from the start position, shown on the board while reading. */
  mainLine?: string[];
  /** YouTube search query for "Watch videos" (we link to search results, never to guessed URLs). */
  youtubeQuery?: string;
  challenges: Challenge[];
}

export type EndgameGoal = 'mate' | 'promote' | 'win' | 'draw';

export interface EndgameDrill {
  id: string;
  title: Text;
  category: 'checkmates' | 'pawn' | 'minor' | 'rook' | 'queen';
  level: 'beginner' | 'intermediate' | 'advanced';
  /** Learner to move. The opponent is played by the strongest bot. */
  fen: string;
  goal: EndgameGoal;
  /** Fail when the goal is not reached within this many learner moves. */
  maxMoves: number;
  /** The technique in 2-4 sentences. */
  explanation: Text;
  hint?: Text;
}

export interface LessonFile {
  lessons?: Lesson[];
  endgames?: EndgameDrill[];
}
