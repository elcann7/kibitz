import Dexie, { type EntityTable } from 'dexie';
import type { RepertoirePosition } from '../training/repertoire';
import { DEFAULT_PIECE_SET, normalizePieceSet } from '../data/pieceSets';
import { reclassifyAnalysis } from '../engine/reclassify';
import { pgnTimestampFromText } from '../services/pgn';
import type {
  AnalysisRecord,
  DailyActivityRecord,
  EvalCacheRecord,
  GameRecord,
  OutpostExportBundle,
  PuzzleProgressRecord,
  SettingsRecord,
  SrsCardRecord,
  ThemeMode,
  ThemeProgressRecord,
} from '../types/models';

export class OutpostDB extends Dexie {
  games!: EntityTable<GameRecord, 'id'>;
  analyses!: EntityTable<AnalysisRecord, 'gameId'>;
  evalCache!: EntityTable<EvalCacheRecord, 'fen'>;
  puzzleProgress!: EntityTable<PuzzleProgressRecord, 'id'>;
  srsCards!: EntityTable<SrsCardRecord, 'id'>;
  settings!: EntityTable<SettingsRecord, 'id'>;
  dailyActivity!: EntityTable<DailyActivityRecord, 'date'>;
  themeProgress!: EntityTable<ThemeProgressRecord, 'theme'>;
  repertoire!: EntityTable<RepertoirePosition, 'id'>;
  lessonProgress!: EntityTable<LessonProgressRecord, 'id'>;

  constructor(name = 'outpost-db') {
    super(name);
    this.version(1).stores({
      games: 'id, endTime, status, timeClass, openingEco, importedAt',
      analyses: 'gameId, createdAt',
      evalCache: 'fen, depth, updatedAt',
      puzzleProgress: 'id, source, gameId, rating, *themes, nextDueAt, lastAttemptAt',
      srsCards: 'id, kind, refId, courseId, lineId, dueAt',
      settings: 'id',
    });

    // Version 2: analyses store PlyInput + PlyResult + winsWhite; evalCache stores PositionEval.
    this.version(2)
      .stores({
        games: 'id, endTime, status, timeClass, openingEco, importedAt, source',
        analyses: 'gameId, createdAt',
        evalCache: 'fen, depth, updatedAt',
        puzzleProgress: 'id, source, gameId, rating, *themes, nextDueAt, lastAttemptAt',
        srsCards: 'id, kind, refId, courseId, lineId, dueAt',
        settings: 'id',
      })
      .upgrade(async (tx) => {
        // Clear any pre-Phase-2 evalCache or analyses that lack PositionEval / PlyInput structure.
        await tx.table('evalCache').clear();
        await tx.table('analyses').clear();
      });

    // Version 3: per-day activity log for Today checklist completion & streak tracking.
    this.version(3).stores({
      games: 'id, endTime, status, timeClass, openingEco, importedAt, source',
      analyses: 'gameId, createdAt',
      evalCache: 'fen, depth, updatedAt',
      puzzleProgress: 'id, source, gameId, rating, *themes, nextDueAt, lastAttemptAt',
      srsCards: 'id, kind, refId, courseId, lineId, dueAt',
      settings: 'id',
      dailyActivity: 'date, updatedAt',
    });

    // Version 4: persistent per-theme puzzle stream cursor & resume state.
    this.version(4).stores({
      games: 'id, endTime, status, timeClass, openingEco, importedAt, source',
      analyses: 'gameId, createdAt',
      evalCache: 'fen, depth, updatedAt',
      puzzleProgress: 'id, source, gameId, rating, *themes, nextDueAt, lastAttemptAt',
      srsCards: 'id, kind, refId, courseId, lineId, dueAt',
      settings: 'id',
      dailyActivity: 'date, updatedAt',
      themeProgress: 'theme, updatedAt',
    });

    // Version 5: personal repertoire positions extracted from the user's own games.
    this.version(5).stores({
      games: 'id, endTime, status, timeClass, openingEco, importedAt, source',
      analyses: 'gameId, createdAt',
      evalCache: 'fen, depth, updatedAt',
      puzzleProgress: 'id, source, gameId, rating, *themes, nextDueAt, lastAttemptAt',
      srsCards: 'id, kind, refId, courseId, lineId, dueAt',
      settings: 'id',
      dailyActivity: 'date, updatedAt',
      themeProgress: 'theme, updatedAt',
      repertoire: 'id, updatedAt',
    });

    // Version 6: solved lesson challenges and completed endgame drills.
    this.version(6).stores({
      games: 'id, endTime, status, timeClass, openingEco, importedAt, source',
      analyses: 'gameId, createdAt',
      evalCache: 'fen, depth, updatedAt',
      puzzleProgress: 'id, source, gameId, rating, *themes, nextDueAt, lastAttemptAt',
      srsCards: 'id, kind, refId, courseId, lineId, dueAt',
      settings: 'id',
      dailyActivity: 'date, updatedAt',
      themeProgress: 'theme, updatedAt',
      repertoire: 'id, updatedAt',
      lessonProgress: 'id, updatedAt',
    });

    // Version 7: pasted PGNs sort by the date they were played, not when they were pasted.
    this.version(7)
      .stores({
        games: 'id, endTime, status, timeClass, openingEco, importedAt, source',
        analyses: 'gameId, createdAt',
        evalCache: 'fen, depth, updatedAt',
        puzzleProgress: 'id, source, gameId, rating, *themes, nextDueAt, lastAttemptAt',
        srsCards: 'id, kind, refId, courseId, lineId, dueAt',
        settings: 'id',
        dailyActivity: 'date, updatedAt',
        themeProgress: 'theme, updatedAt',
        repertoire: 'id, updatedAt',
        lessonProgress: 'id, updatedAt',
      })
      .upgrade((tx) =>
        tx
          .table('games')
          .toCollection()
          .modify((g: GameRecord) => {
            if (g.id.startsWith('pgn-')) g.endTime = pgnTimestampFromText(g.pgn);
          }),
      );

    // Version 8: a king move that only saves part of an already hanging piece was labelled a
    // "sacrifice" (and Brilliant). Re-label stored analyses with the fixed rules (no engine work).
    this.version(8)
      .stores({
        games: 'id, endTime, status, timeClass, openingEco, importedAt, source',
        analyses: 'gameId, createdAt',
        evalCache: 'fen, depth, updatedAt',
        puzzleProgress: 'id, source, gameId, rating, *themes, nextDueAt, lastAttemptAt',
        srsCards: 'id, kind, refId, courseId, lineId, dueAt',
        settings: 'id',
        dailyActivity: 'date, updatedAt',
        themeProgress: 'theme, updatedAt',
        repertoire: 'id, updatedAt',
        lessonProgress: 'id, updatedAt',
      })
      .upgrade((tx) =>
        tx
          .table('analyses')
          .toCollection()
          .modify((a: AnalysisRecord, ref: { value: AnalysisRecord }) => {
            ref.value = reclassifyAnalysis(a);
          }),
      );

    // v9: mate-distance grading (a move that lets a mate in 7 become mate in 1 is no longer
    // "Best"). Stored engine scores are reused; nothing is re-analysed.
    this.version(9)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('analyses')
          .toCollection()
          .modify((a: AnalysisRecord, ref: { value: AnalysisRecord }) => {
            ref.value = reclassifyAnalysis(a);
          }),
      );

    // v10: a piece given up for less (e.g. a bishop for two pawns) counts as a sacrifice,
    // so such moves can be Brilliant. Stored engine scores are reused.
    this.version(10)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('analyses')
          .toCollection()
          .modify((a: AnalysisRecord, ref: { value: AnalysisRecord }) => {
            ref.value = reclassifyAnalysis(a);
          }),
      );
  }
}

/** Solved challenge ids per lesson; for endgame drills `solved` is ['done'] once passed. */
export interface LessonProgressRecord {
  id: string;
  solved: string[];
  updatedAt: number;
}

export const db = new OutpostDB();

/** Fired on window when the local database cannot open (see DbNotice). */
export const DB_STUCK_EVENT = 'kibitz:db-stuck';

// A Kibitz tab still running an older version keeps the old schema open and blocks the
// upgrade in the new tab (games and the linked account then never load). The old tab
// steps aside and reloads with the new code.
db.on('versionchange', () => {
  db.close();
  window.location.reload();
  return false;
});
db.on('blocked', () => {
  window.dispatchEvent(new Event(DB_STUCK_EVENT));
});

export function detectSystemTheme(): ThemeMode {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function getDefaultThreadCount(): number {
  if (typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number') {
    return Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2) || 1));
  }
  return 2;
}

export function createDefaultSettings(): SettingsRecord {
  return {
    id: 'default',
    username: '',
    language: 'az',
    theme: detectSystemTheme(),
    themeExplicit: false,
    boardTheme: 'cafe',
    pieceSet: DEFAULT_PIECE_SET,
    soundEnabled: true,
    soundVolume: 0.4,
    engineDepth: 16,
    engineThreads: getDefaultThreadCount(),
    autoAnalyse: true,
    puzzleRating: 1200,
    puzzleRd: 350,
    puzzleVol: 0.06,
    targetRating: 1200,
    targetRatingExplicit: false,
  };
}

export async function loadSettings(): Promise<SettingsRecord> {
  const existing = await db.settings.get('default');
  if (existing) {
    return {
      ...createDefaultSettings(),
      ...existing,
      pieceSet: normalizePieceSet(existing.pieceSet),
      id: 'default',
    };
  }
  const defaults = createDefaultSettings();
  await db.settings.put(defaults);
  return defaults;
}

export async function saveSettingsPatch(
  patch: Partial<Omit<SettingsRecord, 'id'>>,
): Promise<SettingsRecord> {
  const current = await loadSettings();
  const next: SettingsRecord = {
    ...current,
    ...patch,
    id: 'default',
  };
  await db.settings.put(next);
  return next;
}

export async function clearEvalCache(): Promise<number> {
  const count = await db.evalCache.count();
  await db.evalCache.clear();
  return count;
}

/**
 * Asks the browser to keep Kibitz data instead of evicting it under storage pressure
 * (best-effort storage can be cleared silently). Called after the user connects an account,
 * so browsers that show a prompt (Firefox) show it in context, not on first visit.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function exportDatabase(): Promise<OutpostExportBundle> {
  const [
    games,
    analyses,
    evalCache,
    puzzleProgress,
    srsCards,
    settings,
    dailyActivity,
    themeProgress,
  ] = await Promise.all([
    db.games.toArray(),
    db.analyses.toArray(),
    db.evalCache.toArray(),
    db.puzzleProgress.toArray(),
    db.srsCards.toArray(),
    db.settings.toArray(),
    db.dailyActivity.toArray(),
    db.themeProgress.toArray(),
  ]);
  const [repertoire, lessonProgress] = await Promise.all([db.repertoire.toArray(), db.lessonProgress.toArray()]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    tables: {
      games,
      analyses,
      evalCache,
      puzzleProgress,
      srsCards,
      settings,
      dailyActivity,
      themeProgress,
      repertoire,
      lessonProgress,
    },
  };
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateExportBundle(input: unknown): OutpostExportBundle {
  if (!isObjectRecord(input) || input.version !== 1 || !isObjectRecord(input.tables)) {
    throw new Error('Invalid Kibitz backup format');
  }

  const tables = input.tables;
  const requiredKeys = [
    'games',
    'analyses',
    'evalCache',
    'puzzleProgress',
    'srsCards',
    'settings',
  ] as const;

  for (const key of requiredKeys) {
    if (!Array.isArray(tables[key])) {
      throw new Error(`Invalid backup: missing table "${key}"`);
    }
  }

  if (tables.dailyActivity !== undefined && !Array.isArray(tables.dailyActivity)) {
    throw new Error('Invalid backup: "dailyActivity" must be an array');
  }
  if (tables.themeProgress !== undefined && !Array.isArray(tables.themeProgress)) {
    throw new Error('Invalid backup: "themeProgress" must be an array');
  }
  for (const key of ['repertoire', 'lessonProgress'] as const) {
    if (tables[key] !== undefined && !Array.isArray(tables[key])) {
      throw new Error(`Invalid backup: "${key}" must be an array`);
    }
  }

  return input as unknown as OutpostExportBundle;
}

export async function importDatabase(raw: unknown): Promise<void> {
  const bundle = validateExportBundle(raw);
  await db.transaction(
    'rw',
    [
      db.games,
      db.analyses,
      db.evalCache,
      db.puzzleProgress,
      db.srsCards,
      db.settings,
      db.dailyActivity,
      db.themeProgress,
      db.repertoire,
      db.lessonProgress,
    ],
    async () => {
      await Promise.all([
        db.games.clear(),
        db.analyses.clear(),
        db.evalCache.clear(),
        db.puzzleProgress.clear(),
        db.srsCards.clear(),
        db.settings.clear(),
        db.dailyActivity.clear(),
        db.themeProgress.clear(),
        db.repertoire.clear(),
        db.lessonProgress.clear(),
      ]);

      if (bundle.tables.games.length > 0) await db.games.bulkPut(bundle.tables.games);
      if (bundle.tables.analyses.length > 0) await db.analyses.bulkPut(bundle.tables.analyses);
      if (bundle.tables.evalCache.length > 0) await db.evalCache.bulkPut(bundle.tables.evalCache);
      if (bundle.tables.puzzleProgress.length > 0) {
        await db.puzzleProgress.bulkPut(bundle.tables.puzzleProgress);
      }
      if (bundle.tables.srsCards.length > 0) await db.srsCards.bulkPut(bundle.tables.srsCards);
      if (bundle.tables.settings.length > 0) {
        await db.settings.bulkPut(bundle.tables.settings);
      }
      if (bundle.tables.dailyActivity && bundle.tables.dailyActivity.length > 0) {
        await db.dailyActivity.bulkPut(bundle.tables.dailyActivity);
      }
      if (bundle.tables.themeProgress && bundle.tables.themeProgress.length > 0) {
        await db.themeProgress.bulkPut(bundle.tables.themeProgress);
      }
      if (bundle.tables.repertoire?.length) await db.repertoire.bulkPut(bundle.tables.repertoire);
      if (bundle.tables.lessonProgress?.length) await db.lessonProgress.bulkPut(bundle.tables.lessonProgress);
    },
  );
}
