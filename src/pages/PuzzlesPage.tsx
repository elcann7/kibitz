import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { liveQuery } from 'dexie';
import { ArrowLeft, Loader2, Play, RotateCcw, Search } from 'lucide-react';
import { db } from '../db';
import { filterGamesForAccount } from '../services/accountGames';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { ClassBadge } from '../components/ClassBadge';
import { PuzzlePlayer, type PuzzleOutcome } from '../components/Puzzles/PuzzlePlayer';
import {
  computeThemeProgressStats,
  findLichessPuzzleById,
  formatThemeName,
  getAttemptedLichessPuzzleIds,
  getSortedThemeList,
  loadPuzzleIndex,
  pickLichessPuzzles,
  pickNextThemePuzzle,
  type PuzzleIndex,
  type PuzzleItem,
} from '../training/puzzles';
import {
  backfillPersonalPuzzles,
  personalRecordToPuzzleItem,
} from '../training/personalPuzzles';
import {
  formatTimeUntilDue,
  getDuePuzzleSrsCards,
  isCardDue,
  puzzleSrsCardId,
} from '../training/srs';
import { recordDailyPuzzleSetDone } from '../training/activity';
import type { GameRecord, PuzzleProgressRecord, SrsCardRecord } from '../types/models';
import './PuzzlesPage.css';

type PuzzleTab = 'daily' | 'themes' | 'mistakes';

const DAILY_SET_SIZE = 10;

interface QueueEntry {
  puzzle: PuzzleItem;
  isSrsRetry: boolean;
}

export function PuzzlesPage() {
  const { t, lang } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();

  const username = useAppStore((s) => s.settings.username);
  const puzzleRating = useAppStore((s) => s.settings.puzzleRating);
  const puzzleRd = useAppStore((s) => s.settings.puzzleRd);

  const initialTab = (() => {
    const param = searchParams.get('tab');
    if (param === 'themes' || param === 'mistakes' || param === 'daily') return param;
    return 'daily';
  })();

  const [tab, setTab] = useState<PuzzleTab>(initialTab);
  const [indexData, setIndexData] = useState<PuzzleIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);

  // --- Daily mode state ---
  const [dailyQueue, setDailyQueue] = useState<QueueEntry[]>([]);
  const [dailyIdx, setDailyIdx] = useState<number>(0);
  const [dailySolvedClean, setDailySolvedClean] = useState<number>(0);
  const [dailyDone, setDailyDone] = useState<boolean>(false);
  const [dailyLoading, setDailyLoading] = useState<boolean>(false);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const seenDailyIdsRef = useRef<Set<string>>(new Set());

  // --- Themes mode state ---
  const [themeFilter, setThemeFilter] = useState<string>('');
  const [activeTheme, setActiveTheme] = useState<string | null>(
    () => searchParams.get('theme') ?? null,
  );
  const [themePuzzle, setThemePuzzle] = useState<PuzzleItem | null>(null);
  const [themeCursorIdx, setThemeCursorIdx] = useState<number>(0);
  const [themeAnchorRating, setThemeAnchorRating] = useState<number>(puzzleRating);
  const [themeExhausted, setThemeExhausted] = useState<boolean>(false);
  const [themeLoading, setThemeLoading] = useState<boolean>(false);

  // --- Stored puzzle progress & SRS ---
  const [allPuzzleProgress, setAllPuzzleProgress] = useState<PuzzleProgressRecord[]>([]);
  const [allGames, setAllGames] = useState<GameRecord[]>([]);
  const [puzzleSrsCards, setPuzzleSrsCards] = useState<SrsCardRecord[]>([]);
  const [mistakesFilter, setMistakesFilter] = useState<'due' | 'all'>('due');
  const [mistakesQueue, setMistakesQueue] = useState<PuzzleItem[] | null>(null);
  const [mistakesIdx, setMistakesIdx] = useState<number>(0);

  const visibleGameIds = useMemo(
    () => new Set(filterGamesForAccount(allGames, username).map((g) => g.id)),
    [allGames, username],
  );

  const personalRecords = useMemo(
    () =>
      allPuzzleProgress.filter(
        (rec) =>
          rec.source === 'personal' && (!rec.gameId || visibleGameIds.has(rec.gameId)),
      ),
    [allPuzzleProgress, visibleGameIds],
  );

  const themeStatsMap = useMemo(
    () => computeThemeProgressStats(allPuzzleProgress),
    [allPuzzleProgress],
  );

  // Sync URL ?tab= / ?theme=
  const switchTab = useCallback(
    (nextTab: PuzzleTab) => {
      setTab(nextTab);
      if (nextTab === 'themes' && activeTheme) {
        setSearchParams({ tab: nextTab, theme: activeTheme }, { replace: true });
      } else {
        setSearchParams({ tab: nextTab }, { replace: true });
      }
    },
    [activeTheme, setSearchParams],
  );

  // Backfill personal puzzles + load Lichess index on mount
  useEffect(() => {
    void backfillPersonalPuzzles();
    void loadPuzzleIndex()
      .then((data) => {
        setIndexData(data);
        setIndexError(null);
      })
      .catch((err) => {
        setIndexError(err instanceof Error ? err.message : 'Failed');
      });
  }, []);

  // Subscribe to all puzzle progress, games & puzzle SRS cards in Dexie
  useEffect(() => {
    const progressSub = liveQuery(() => db.puzzleProgress.toArray()).subscribe({
      next: (rows) => setAllPuzzleProgress(rows),
      error: () => setAllPuzzleProgress([]),
    });

    const gamesSub = liveQuery(() => db.games.toArray()).subscribe({
      next: (rows) => setAllGames(rows),
      error: () => setAllGames([]),
    });

    const srsSub = liveQuery(() =>
      db.srsCards.where('kind').equals('puzzle').toArray(),
    ).subscribe({
      next: (rows) => setPuzzleSrsCards(rows),
      error: () => setPuzzleSrsCards([]),
    });

    return () => {
      progressSub.unsubscribe();
      gamesSub.unsubscribe();
      srsSub.unsubscribe();
    };
  }, []);

  const srsByPuzzleId = useMemo(() => {
    const map = new Map<string, SrsCardRecord>();
    for (const card of puzzleSrsCards) {
      map.set(card.refId, card);
    }
    return map;
  }, [puzzleSrsCards]);

  // Build a Daily 10-puzzle set: due personal puzzles first, then due failed SRS puzzles, then Lichess near rating
  const loadDailySet = useCallback(async () => {
    setDailyLoading(true);
    setDailyError(null);
    setDailyDone(false);
    setDailyIdx(0);
    setDailySolvedClean(0);

    try {
      await backfillPersonalPuzzles();

      const now = Date.now();
      const [allProgress, dueSrs, storedGames] = await Promise.all([
        db.puzzleProgress.toArray(),
        getDuePuzzleSrsCards(now),
        db.games.toArray(),
      ]);

      const activeGameIds = new Set(
        filterGamesForAccount(storedGames, username).map((g) => g.id),
      );
      const allPersonal = allProgress.filter(
        (rec) =>
          rec.source === 'personal' && (!rec.gameId || activeGameIds.has(rec.gameId)),
      );
      const progressById = new Map<string, PuzzleProgressRecord>();
      for (const rec of allProgress) progressById.set(rec.id, rec);

      const personalById = new Map<string, PuzzleProgressRecord>();
      for (const rec of allPersonal) personalById.set(rec.id, rec);

      const queue: QueueEntry[] = [];
      const chosenIds = new Set<string>(seenDailyIdsRef.current);

      // 1. Personal puzzles due first (matching SRS due OR never attempted)
      const duePersonal: PuzzleProgressRecord[] = [];
      for (const rec of allPersonal) {
        if (chosenIds.has(rec.id)) continue;
        const card = dueSrs.find((c) => c.refId === rec.id);
        const isDue =
          card !== undefined ||
          (rec.attempts === 0 && (rec.nextDueAt ?? 0) <= now);
        if (isDue) duePersonal.push(rec);
      }
      duePersonal.sort((a, b) => (a.nextDueAt ?? 0) - (b.nextDueAt ?? 0));

      for (const rec of duePersonal.slice(0, DAILY_SET_SIZE)) {
        queue.push({
          puzzle: personalRecordToPuzzleItem(rec),
          isSrsRetry: rec.failedCount > 0 || (rec.assistedCount ?? 0) > 0,
        });
        chosenIds.add(rec.id);
        seenDailyIdsRef.current.add(rec.id);
      }

      // 2. Due failed/assisted Lichess SRS puzzles (never serve an already-solved puzzle)
      if (queue.length < DAILY_SET_SIZE) {
        for (const card of dueSrs) {
          if (queue.length >= DAILY_SET_SIZE) break;
          if (chosenIds.has(card.refId) || personalById.has(card.refId)) continue;

          const progress = progressById.get(card.refId);
          if (progress && progress.solvedCount > 0) {
            // Already solved cleanly — never serve again in Daily
            continue;
          }
          if (progress && progress.source === 'lichess') {
            queue.push({
              puzzle: {
                id: progress.id,
                source: 'lichess',
                fen: progress.fen,
                moves: progress.moves,
                hasSetupMove: true,
                rating: progress.rating,
                themes: progress.themes,
              },
              isSrsRetry: true,
            });
            chosenIds.add(progress.id);
            seenDailyIdsRef.current.add(progress.id);
          } else {
            const loaded = await findLichessPuzzleById(card.refId, puzzleRating);
            if (loaded) {
              queue.push({ puzzle: loaded, isSrsRetry: true });
              chosenIds.add(loaded.id);
              seenDailyIdsRef.current.add(loaded.id);
            }
          }
        }
      }

      // 3. Fill remaining up to 10 from unseen Lichess buckets near user's puzzle rating
      // Exclude ALL previously attempted Lichess puzzles (solved never repeat; failed return only via SRS)
      const attemptedLichessIds = getAttemptedLichessPuzzleIds(allProgress);
      const excludeForFresh = new Set<string>([...chosenIds, ...attemptedLichessIds]);

      const needed = DAILY_SET_SIZE - queue.length;
      if (needed > 0) {
        const lichessPicks = await pickLichessPuzzles({
          rating: puzzleRating,
          count: needed,
          excludeIds: excludeForFresh,
        });
        for (const p of lichessPicks) {
          queue.push({ puzzle: p, isSrsRetry: false });
          seenDailyIdsRef.current.add(p.id);
        }
      }

      setDailyQueue(queue);
    } catch (err) {
      setDailyError(err instanceof Error ? err.message : 'Failed to load puzzles');
    } finally {
      setDailyLoading(false);
    }
  }, [puzzleRating, username]);

  // Auto-load Daily set on first mount when on Daily tab
  const dailyBootstrappedRef = useRef(false);
  useEffect(() => {
    if (tab === 'daily' && !dailyBootstrappedRef.current) {
      dailyBootstrappedRef.current = true;
      void loadDailySet();
    }
  }, [loadDailySet, tab]);

  const handleDailyComplete = useCallback((outcome: PuzzleOutcome) => {
    if (outcome.result === 'solved') {
      setDailySolvedClean((c) => c + 1);
    }
  }, []);

  const handleDailyNext = useCallback(() => {
    if (dailyIdx + 1 >= dailyQueue.length) {
      setDailyDone(true);
      void recordDailyPuzzleSetDone();
    } else {
      setDailyIdx((i) => i + 1);
    }
  }, [dailyIdx, dailyQueue.length]);

  // --- Theme stream loader (persistent position per theme in Dexie themeProgress) ---
  const loadThemeStreamPuzzle = useCallback(
    async (themeKey: string, advancePastCurrent = false) => {
      setThemeLoading(true);
      setThemeExhausted(false);
      try {
        const [allProgress, saved] = await Promise.all([
          db.puzzleProgress.toArray(),
          db.themeProgress.get(themeKey),
        ]);

        const excludeIds = getAttemptedLichessPuzzleIds(allProgress);
        if (advancePastCurrent && themePuzzle) {
          excludeIds.add(themePuzzle.id);
        }

        const anchor = saved?.anchorRating ?? puzzleRating;
        const startIndex = saved
          ? advancePastCurrent
            ? saved.cursorIndex + 1
            : saved.cursorIndex
          : 0;

        const picked = await pickNextThemePuzzle({
          theme: themeKey,
          anchorRating: anchor,
          startIndex,
          excludeIds,
          resumePuzzleId: advancePastCurrent ? undefined : saved?.currentPuzzleId,
          resumeBucket: advancePastCurrent ? undefined : saved?.currentBucket,
        });

        if (!picked) {
          setThemePuzzle(null);
          setThemeExhausted(true);
          await db.themeProgress.put({
            theme: themeKey,
            cursorIndex: startIndex,
            anchorRating: anchor,
            updatedAt: Date.now(),
          });
          return;
        }

        setThemePuzzle(picked.puzzle);
        setThemeCursorIdx(picked.cursorIndex);
        setThemeAnchorRating(anchor);
        await db.themeProgress.put({
          theme: themeKey,
          currentPuzzleId: picked.puzzle.id,
          currentBucket: picked.bucketFrom,
          cursorIndex: picked.cursorIndex,
          anchorRating: anchor,
          updatedAt: Date.now(),
        });
      } finally {
        setThemeLoading(false);
      }
    },
    [puzzleRating, themePuzzle],
  );

  const selectTheme = useCallback(
    (themeKey: string) => {
      setActiveTheme(themeKey);
      setThemePuzzle(null);
      setThemeExhausted(false);
      setSearchParams({ tab: 'themes', theme: themeKey }, { replace: true });
      void loadThemeStreamPuzzle(themeKey, false);
    },
    [loadThemeStreamPuzzle, setSearchParams],
  );

  // If URL already had ?tab=themes&theme=fork on load
  const themeBootstrappedRef = useRef(false);
  useEffect(() => {
    if (tab === 'themes' && activeTheme && !themePuzzle && !themeExhausted && !themeBootstrappedRef.current) {
      themeBootstrappedRef.current = true;
      void loadThemeStreamPuzzle(activeTheme, false);
    }
  }, [activeTheme, loadThemeStreamPuzzle, tab, themeExhausted, themePuzzle]);

  const sortedThemes = useMemo(() => {
    if (!indexData) return [];
    const list = getSortedThemeList(indexData.themes);
    const q = themeFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.key.toLowerCase().includes(q),
    );
  }, [indexData, themeFilter]);

  // --- Personal mistakes lists ---
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const personalSorted = useMemo(() => {
    return [...personalRecords].sort((a, b) => {
      const aCard = srsByPuzzleId.get(a.id);
      const bCard = srsByPuzzleId.get(b.id);
      const aDue = aCard ? isCardDue(aCard, now) : a.attempts === 0;
      const bDue = bCard ? isCardDue(bCard, now) : b.attempts === 0;
      if (aDue !== bDue) return aDue ? -1 : 1;
      return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    });
  }, [now, personalRecords, srsByPuzzleId]);

  const duePersonalRecords = useMemo(() => {
    return personalSorted.filter((rec) => {
      const card = srsByPuzzleId.get(rec.id);
      return card ? isCardDue(card, now) : rec.attempts === 0;
    });
  }, [now, personalSorted, srsByPuzzleId]);

  const visiblePersonalRecords =
    mistakesFilter === 'due' ? duePersonalRecords : personalSorted;

  const startMistakesQueue = useCallback((records: PuzzleProgressRecord[], startIndex = 0) => {
    if (records.length === 0) return;
    setMistakesQueue(records.map(personalRecordToPuzzleItem));
    setMistakesIdx(startIndex);
  }, []);

  const currentDailyEntry = dailyQueue[dailyIdx] ?? null;
  const currentMistakeItem =
    mistakesQueue && mistakesQueue[mistakesIdx] ? mistakesQueue[mistakesIdx]! : null;

  return (
    <div className="puzzles-page">
      {/* Header: Title + Tabs + Live Rating */}
      <header className="puzzles-header">
        <div className="puzzles-header__top">
          <div className="puzzles-header__titles">
            <h1 className="puzzles-header__title">{t('puzzles.title')}</h1>
            <p className="puzzles-header__subtitle">{t('puzzles.subtitle')}</p>
          </div>

          <div className="puzzles-rating-box" aria-label={t('puzzles.ratingLabel')}>
            <span className="puzzles-rating-box__label">{t('puzzles.ratingLabel')}</span>
            <div className="puzzles-rating-box__values">
              <span className="puzzles-rating-box__num font-mono">{Math.round(puzzleRating)}</span>
              <span className="puzzles-rating-box__rd font-mono">
                {t('puzzles.rdLabel', { rd: Math.round(puzzleRd) })}
              </span>
            </div>
          </div>
        </div>

        <div className="puzzles-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'daily'}
            className={
              tab === 'daily' ? 'puzzles-tab puzzles-tab--active' : 'puzzles-tab'
            }
            onClick={() => switchTab('daily')}
          >
            {t('puzzles.tab.daily')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'themes'}
            className={
              tab === 'themes' ? 'puzzles-tab puzzles-tab--active' : 'puzzles-tab'
            }
            onClick={() => switchTab('themes')}
          >
            {t('puzzles.tab.themes')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mistakes'}
            className={
              tab === 'mistakes' ? 'puzzles-tab puzzles-tab--active' : 'puzzles-tab'
            }
            onClick={() => {
              setMistakesQueue(null);
              switchTab('mistakes');
            }}
          >
            <span>{t('puzzles.tab.mistakes')}</span>
            {duePersonalRecords.length > 0 && (
              <span className="puzzles-tab__count font-mono">
                {duePersonalRecords.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* ==================== DAILY TAB ==================== */}
      {tab === 'daily' && (
        <div className="puzzles-section">
          {dailyLoading ? (
            <div className="puzzles-state">
              <Loader2 size={20} strokeWidth={1.75} className="games-spin" />
              <span>{t('puzzles.loading')}</span>
            </div>
          ) : dailyError ? (
            <div className="puzzles-state">
              <p className="puzzles-state__text">{t('puzzles.loadError')}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void loadDailySet()}
              >
                {t('puzzles.retryLoad')}
              </button>
            </div>
          ) : dailyDone ? (
            <div className="puzzles-summary-panel">
              <h2 className="puzzles-summary-panel__title">
                {t('puzzles.dailyCompleteTitle')}
              </h2>
              <p className="puzzles-summary-panel__serif">
                {t('puzzles.dailyCompleteDesc', {
                  solved: dailySolvedClean,
                  total: dailyQueue.length,
                })}
              </p>
              <div className="puzzles-summary-panel__stats font-mono">
                <span>
                  {dailySolvedClean} / {dailyQueue.length}
                </span>
                <span>·</span>
                <span>
                  {t('puzzles.ratingLabel')}: {Math.round(puzzleRating)}
                </span>
              </div>
              <div className="puzzles-summary-panel__actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void loadDailySet()}
                >
                  <RotateCcw size={14} strokeWidth={1.75} />
                  <span>{t('puzzles.startMore')}</span>
                </button>
              </div>
            </div>
          ) : currentDailyEntry ? (
            <>
              <div className="puzzles-progress-bar">
                <div className="puzzles-progress-bar__meta font-mono">
                  <span>
                    {t('puzzles.dailyProgress', {
                      current: dailyIdx + 1,
                      total: dailyQueue.length,
                    })}
                  </span>
                </div>
                <div className="puzzles-progress-track" aria-hidden="true">
                  <div
                    className="puzzles-progress-fill"
                    style={{
                      width: `${Math.round(((dailyIdx + 1) / Math.max(1, dailyQueue.length)) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <PuzzlePlayer
                puzzle={currentDailyEntry.puzzle}
                isSrsRetry={currentDailyEntry.isSrsRetry}
                contextLabel={t('puzzles.dailyProgress', {
                  current: dailyIdx + 1,
                  total: dailyQueue.length,
                })}
                onComplete={handleDailyComplete}
                onNext={handleDailyNext}
              />
            </>
          ) : (
            <div className="puzzles-empty">
              <p className="puzzles-empty__text">{t('puzzles.dailyAllDone')}</p>
            </div>
          )}
        </div>
      )}

      {/* ==================== THEMES TAB ==================== */}
      {tab === 'themes' && (
        <div className="puzzles-section">
          {activeTheme ? (
            <>
              <div className="puzzles-subbar">
                <button
                  type="button"
                  className="puzzles-back-link"
                  onClick={() => {
                    setActiveTheme(null);
                    setThemePuzzle(null);
                    setThemeExhausted(false);
                    setSearchParams({ tab: 'themes' }, { replace: true });
                  }}
                >
                  <ArrowLeft size={15} strokeWidth={1.5} />
                  <span>{t('puzzles.themesBack')}</span>
                </button>
                <div className="puzzles-subbar__right">
                  <span className="puzzles-subbar__title">
                    {formatThemeName(activeTheme)}
                  </span>
                  <span className="puzzles-subbar__meta font-mono">
                    {t('puzzles.themesProgress', {
                      solved: themeStatsMap.get(activeTheme)?.solved ?? 0,
                      attempted: themeStatsMap.get(activeTheme)?.attempted ?? 0,
                    })}
                  </span>
                </div>
              </div>

              {themeLoading ? (
                <div className="puzzles-state">
                  <Loader2 size={20} strokeWidth={1.75} className="games-spin" />
                  <span>{t('puzzles.loading')}</span>
                </div>
              ) : themeExhausted || !themePuzzle ? (
                <div className="puzzles-empty">
                  <p className="puzzles-empty__title">{t('puzzles.themesAllDoneTitle')}</p>
                  <p className="puzzles-empty__text">{t('puzzles.themesAllDoneDesc')}</p>
                </div>
              ) : (
                <PuzzlePlayer
                  puzzle={themePuzzle}
                  contextLabel={formatThemeName(activeTheme)}
                  onComplete={() => {
                    // Advance saved cursor so reloading resumes on the NEXT unseen puzzle
                    void db.themeProgress.put({
                      theme: activeTheme,
                      cursorIndex: themeCursorIdx + 1,
                      anchorRating: themeAnchorRating,
                      updatedAt: Date.now(),
                    });
                  }}
                  onNext={() => void loadThemeStreamPuzzle(activeTheme, true)}
                />
              )}
            </>
          ) : indexError ? (
            <div className="puzzles-state">
              <p className="puzzles-state__text">{t('puzzles.loadError')}</p>
            </div>
          ) : !indexData ? (
            <div className="puzzles-state">
              <Loader2 size={20} strokeWidth={1.75} className="games-spin" />
              <span>{t('puzzles.loading')}</span>
            </div>
          ) : (
            <div className="themes-container">
              <div className="themes-search">
                <Search size={15} strokeWidth={1.5} className="themes-search__icon" />
                <input
                  type="search"
                  className="input themes-search__input"
                  value={themeFilter}
                  onChange={(e) => setThemeFilter(e.target.value)}
                  placeholder={t('puzzles.themesSearchPlaceholder')}
                />
              </div>

              {sortedThemes.length === 0 ? (
                <div className="puzzles-empty">
                  <p className="puzzles-empty__text">{t('puzzles.themesEmpty')}</p>
                </div>
              ) : (
                <ul className="themes-list">
                  {sortedThemes.map((item) => {
                    const stats = themeStatsMap.get(item.key);
                    return (
                      <li key={item.key} className="themes-list__row">
                        <button
                          type="button"
                          className="themes-list__btn"
                          onClick={() => selectTheme(item.key)}
                        >
                          <span className="themes-list__name">{item.label}</span>
                          <span className="themes-list__right font-mono">
                            {stats && stats.attempted > 0 && (
                              <span className="themes-list__progress">
                                {t('puzzles.themesProgress', {
                                  solved: stats.solved,
                                  attempted: stats.attempted,
                                })}
                              </span>
                            )}
                            <span className="themes-list__count">
                              {t('puzzles.themesCount', {
                                count: item.count.toLocaleString(),
                              })}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== MY MISTAKES TAB ==================== */}
      {tab === 'mistakes' && (
        <div className="puzzles-section">
          {currentMistakeItem ? (
            <>
              <div className="puzzles-subbar">
                <button
                  type="button"
                  className="puzzles-back-link"
                  onClick={() => setMistakesQueue(null)}
                >
                  <ArrowLeft size={15} strokeWidth={1.5} />
                  <span>{t('puzzles.mistakes.backToList')}</span>
                </button>
                {mistakesQueue && (
                  <span className="puzzles-subbar__meta font-mono">
                    {mistakesIdx + 1} / {mistakesQueue.length}
                  </span>
                )}
              </div>

              <PuzzlePlayer
                puzzle={currentMistakeItem}
                contextLabel={
                  mistakesQueue
                    ? `${mistakesIdx + 1} / ${mistakesQueue.length}`
                    : undefined
                }
                onNext={() => {
                  if (!mistakesQueue || mistakesIdx + 1 >= mistakesQueue.length) {
                    setMistakesQueue(null);
                  } else {
                    setMistakesIdx((i) => i + 1);
                  }
                }}
              />
            </>
          ) : personalRecords.length === 0 ? (
            <div className="puzzles-empty">
              <p className="puzzles-empty__title">{t('puzzles.mistakes.empty')}</p>
              <p className="puzzles-empty__text">{t('puzzles.mistakes.emptyHint')}</p>
              <Link to="/games" className="btn btn-primary">
                {t('puzzles.mistakes.goToGames')}
              </Link>
            </div>
          ) : (
            <div className="mistakes-container">
              <div className="mistakes-toolbar">
                <div className="games-filters" role="group">
                  <button
                    type="button"
                    className={
                      mistakesFilter === 'due'
                        ? 'games-filter-btn games-filter-btn--active'
                        : 'games-filter-btn'
                    }
                    onClick={() => setMistakesFilter('due')}
                  >
                    {t('puzzles.mistakes.filterDue')} ({duePersonalRecords.length})
                  </button>
                  <button
                    type="button"
                    className={
                      mistakesFilter === 'all'
                        ? 'games-filter-btn games-filter-btn--active'
                        : 'games-filter-btn'
                    }
                    onClick={() => setMistakesFilter('all')}
                  >
                    {t('puzzles.mistakes.filterAll')} ({personalRecords.length})
                  </button>
                </div>

                <div className="mistakes-toolbar__actions">
                  {duePersonalRecords.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => startMistakesQueue(duePersonalRecords, 0)}
                    >
                      <Play size={13} strokeWidth={2} />
                      <span>
                        {t('puzzles.mistakes.practiceDue', {
                          count: duePersonalRecords.length,
                        })}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => startMistakesQueue(personalSorted, 0)}
                    >
                      <Play size={13} strokeWidth={2} />
                      <span>{t('puzzles.mistakes.practiceAll')}</span>
                    </button>
                  )}
                </div>
              </div>

              {visiblePersonalRecords.length === 0 ? (
                <div className="puzzles-empty">
                  <p className="puzzles-empty__text">{t('openings.allCaughtUp')}</p>
                </div>
              ) : (
                <ul className="mistakes-list">
                  {visiblePersonalRecords.map((rec, idx) => {
                    const card = srsByPuzzleId.get(rec.id) ??
                      puzzleSrsCards.find((c) => c.id === puzzleSrsCardId(rec.id));
                    const due = card ? isCardDue(card, now) : rec.attempts === 0;
                    const dueLabel = due
                      ? t('puzzles.mistakes.dueNow')
                      : card
                        ? t('puzzles.mistakes.nextIn', {
                            interval: formatTimeUntilDue(card.dueAt, lang, now),
                          })
                        : t('puzzles.mistakes.dueNow');

                    return (
                      <li key={rec.id} className="mistakes-list__row">
                        <button
                          type="button"
                          className="mistakes-list__main"
                          onClick={() => startMistakesQueue(visiblePersonalRecords, idx)}
                        >
                          <div className="mistakes-list__left">
                            {rec.classification && (
                              <ClassBadge classification={rec.classification} size="list" />
                            )}
                            <div className="mistakes-list__info">
                              <span className="mistakes-list__title">
                                {rec.moveNumber && rec.opponentName
                                  ? t('puzzles.mistakes.fromGame', {
                                      move: rec.moveNumber,
                                      opponent: rec.opponentName,
                                    })
                                  : t('puzzles.source.personal')}
                              </span>
                              {rec.playedSan && (
                                <span className="mistakes-list__sub font-mono">
                                  {t('puzzles.mistakes.youPlayed', { san: rec.playedSan })}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mistakes-list__right">
                            <span
                              className={
                                due
                                  ? 'mistakes-due font-mono mistakes-due--now'
                                  : 'mistakes-due font-mono'
                              }
                            >
                              {dueLabel}
                            </span>
                          </div>
                        </button>

                        {rec.gameId && (
                          <Link
                            to={`/review/${encodeURIComponent(rec.gameId)}`}
                            className="mistakes-list__review-link"
                          >
                            {t('games.action.review')}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
