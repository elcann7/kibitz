export type Language = 'az' | 'en';

export type ThemeMode = 'dark' | 'light';

export type BoardTheme = 'olive' | 'walnut' | 'slate';

export type PieceSet = 'cburnett';

export type EngineDepth = 14 | 16 | 18 | 20;

export type PlayerColor = 'white' | 'black';

export type MoveClass =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type GameStatus = 'queued' | 'analysing' | 'ready' | 'error';

export type GameResult = 'win' | 'loss' | 'draw';

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily' | 'other';

export interface GameRecord {
  id: string;
  url?: string;
  pgn: string;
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
  accuracy?: number;
  importedAt: number;
  source: 'chess.com' | 'pgn';
}

export interface EngineEvalSnapshot {
  cp?: number;
  mate?: number;
  bestMove: string;
  pv: string[];
  secondCp?: number;
  depth: number;
}

export interface AnalysedMoveRecord {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EngineEvalSnapshot;
  evalAfter: EngineEvalSnapshot;
  winProbBefore: number;
  winProbAfter: number;
  loss: number;
  accuracy: number;
  classification: MoveClass;
  motifs: string[];
  clockSeconds?: number;
}

export type ClassCountMap = Record<MoveClass, number>;

export interface AnalysisRecord {
  gameId: string;
  depth: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteCounts: ClassCountMap;
  blackCounts: ClassCountMap;
  moves: AnalysedMoveRecord[];
  createdAt: number;
}

export interface EvalCacheRecord {
  fen: string;
  depth: number;
  cp?: number;
  mate?: number;
  bestMove: string;
  pv: string[];
  secondCp?: number;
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
  lastSyncAt?: number;
  lastSyncEtag?: string;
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
  };
}
