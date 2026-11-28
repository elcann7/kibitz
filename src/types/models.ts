import type { Classification, Color, PlyInput, PlyResult, PositionEval } from '../engine/types';

export type Language = 'az' | 'en';

export type ThemeMode = 'dark' | 'light';

export type BoardTheme = 'olive' | 'walnut' | 'slate';

export type PieceSet = 'cburnett';

export type EngineDepth = 14 | 16 | 18 | 20;

export type PlayerColor = 'white' | 'black';

export type MoveClass = Classification;

export type GameStatus = 'idle' | 'queued' | 'analysing' | 'ready' | 'error';

export type GameResult = 'win' | 'loss' | 'draw';

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily' | 'other';

export interface GameRecord {
  id: string;
  url?: string;
  pgn: string;
  /** Unix timestamp in milliseconds when the game ended. */
  endTime: number;
  timeClass: TimeClass;
  timeControl: string;
  rated: boolean;
  playerColor: PlayerColor;
  whiteUsername: string;
  whiteRating: number;
  blackUsername: string;
  blackRating: number;
  opponentUsername: string;
  opponentRating: number;
  result: GameResult;
  termination?: string;
  openingEco?: string;
  openingName?: string;
  status: GameStatus;
  analysisProgress: number;
  analysisError?: string;
  /** Accuracy for the player's side (0..100). */
  accuracy?: number;
  whiteAccuracy?: number;
  blackAccuracy?: number;
  importedAt: number;
  source: 'chess.com' | 'pgn';
}

export interface AnalysedMoveRecord {
  /** 0-based ply index. */
  ply: number;
  /** 1-based full-move number. */
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  /** Stored verbatim so explain() can be re-run when UI language changes. */
  input: PlyInput;
  result: PlyResult;
  /** Per-ply accuracy (0..100). */
  accuracy: number;
  classification: Classification;
  phase: 'opening' | 'middlegame' | 'endgame';
  openingName?: string;
  /** Remaining clock in seconds from PGN `%clk`, if present. */
  clockSeconds?: number;
}

export type ClassCountMap = Record<MoveClass, number>;

export interface AnalysisRecord {
  gameId: string;
  depth: number;
  initialFen: string;
  firstMover: Color;
  initialEval: PositionEval;
  /** White win% for every position (length = moves.length + 1). */
  winsWhite: number[];
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  whiteCounts: ClassCountMap;
  blackCounts: ClassCountMap;
  openingEco?: string;
  openingName?: string;
  moves: AnalysedMoveRecord[];
  createdAt: number;
}

export interface EvalCacheRecord {
  fen: string;
  depth: number;
  eval: PositionEval;
  updatedAt: number;
}

export interface PuzzleProgressRecord {
  id: string;
  source: 'lichess' | 'personal';
  gameId?: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  attempts: number;
  solvedCount: number;
  failedCount: number;
  lastResult?: 'solved' | 'failed';
  lastAttemptAt?: number;
  nextDueAt?: number;
  /** Personal puzzle context metadata. */
  ply?: number;
  moveNumber?: number;
  playedSan?: string;
  playedUci?: string;
  classification?: MoveClass;
  opponentName?: string;
  createdAt?: number;
}

export interface SrsCardRecord {
  id: string;
  kind: 'opening' | 'puzzle';
  refId: string;
  courseId?: string;
  lineId?: string;
  dueAt: number;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  lastReviewedAt?: number;
}

export interface SettingsRecord {
  id: 'default';
  username: string;
  language: Language;
  theme: ThemeMode;
  themeExplicit: boolean;
  boardTheme: BoardTheme;
  pieceSet: PieceSet;
  soundEnabled: boolean;
  soundVolume: number;
  engineDepth: EngineDepth;
  engineThreads: number;
  autoAnalyse: boolean;
  puzzleRating: number;
  puzzleRd: number;
  puzzleVol?: number;
  /** User's target rating goal (default: rapid rounded up to next 100 + 200, or 1200 when unknown). */
  targetRating?: number;
  /** True once the user explicitly edits targetRating in Settings. */
  targetRatingExplicit?: boolean;
  /** Latest known chess.com rapid rating from /pub/player/{u}/stats. */
  chessComRapidRating?: number;
  /** Latest known chess.com blitz rating from /pub/player/{u}/stats. */
  chessComBlitzRating?: number;
  /** Timestamp (ms) when /pub/player/{u}/stats was last fetched. */
  chessComStatsFetchedAt?: number;
  /** Lowercased username corresponding to cached chess.com stats. */
  chessComStatsUsername?: string;
  /** Timestamp (ms) of the user's last visit to the Today screen. */
  lastTodayVisitAt?: number;
  /** Lowercased username for which initial puzzle rating was seeded from chess.com stats. */
  puzzleRatingInitializedFor?: string;
  lastSyncAt?: number;
  lastSyncEtag?: string;
  /** Map of chess.com archive URL -> ETag header for conditional GETs. */
  archiveEtags?: Record<string, string>;
  /** Lowercased username for which initial 2-month backfill already ran. */
  initialImportUsername?: string;
}

export interface DailyActivityRecord {
  /** Local calendar date key (YYYY-MM-DD). */
  date: string;
  /** Unique game IDs reviewed on this date. */
  reviewedGameIds: string[];
  /** Number of games reviewed on this date. */
  gamesReviewed: number;
  /** Number of puzzles completed on this date. */
  puzzlesSolved: number;
  /** True once a Daily 10-puzzle set is completed on this date. */
  dailyPuzzlesDone: boolean;
  /** Number of opening lines learned or drilled on this date. */
  openingDrillsDone: number;
  /** Number of personal mistake puzzles practiced on this date. */
  mistakesPracticed: number;
  /** Timestamp (ms) of latest activity update on this date. */
  updatedAt: number;
}

export interface OutpostExportBundle {
  version: 1;
  exportedAt: string;
  tables: {
    games: GameRecord[];
    analyses: AnalysisRecord[];
    evalCache: EvalCacheRecord[];
    puzzleProgress: PuzzleProgressRecord[];
    srsCards: SrsCardRecord[];
    settings: SettingsRecord[];
    dailyActivity?: DailyActivityRecord[];
  };
}
