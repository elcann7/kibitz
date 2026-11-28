import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { liveQuery } from 'dexie';
import { ArrowRight, Check, Circle, Loader2 } from 'lucide-react';
import { db, saveSettingsPatch } from '../db';
import { analysisQueue, type QueueSnapshot } from '../engine/analysisQueue';
import {
  computeDefaultTargetRating,
  refreshChessComStatsIfStale,
} from '../services/chesscom';
import { filterGamesForAccount } from '../services/accountGames';
import { formatPlayerRating } from '../data/bots';
import { formatTimeControl } from '../services/pgn';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { ConnectAccountForm } from '../components/ConnectAccountForm';
import { PastePgnDialog } from '../components/PastePgnDialog';
import {
  computeStreak,
  DAILY_PUZZLE_GOAL,
  getDailyChecklistStatus,
  resolveSessionLastVisitCutoff,
  toLocalDateKey,
} from '../training/activity';
import { useOpeningDueCount, useOpeningsProgress } from '../training/openingsProgress';
import { isCardDue } from '../training/srs';
import { formatFullTodayDate } from '../utils/dates';
import type {
  DailyActivityRecord,
  GameRecord,
  PuzzleProgressRecord,
  SrsCardRecord,
} from '../types/models';
import { BiggestMistakeCard } from '../components/Today/BiggestMistakeCard';
import './TodayPage.css';

const MAX_INLINE_NEW_GAMES = 5;

export function TodayPage() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();

  const initialized = useAppStore((s) => s.initialized);
  const settings = useAppStore((s) => s.settings);
  const hydrate = useAppStore((s) => s.hydrate);

  const username = settings.username;
  const rapidRating =
    settings.chessComStatsUsername?.trim().toLowerCase() === username.trim().toLowerCase()
      ? settings.chessComRapidRating
      : undefined;
  const storedTargetRating = settings.targetRating;
  const puzzleRating = settings.puzzleRating;

  const [pgnOpen, setPgnOpen] = useState(false);
  const [rawGames, setRawGames] = useState<GameRecord[]>([]);
  const [activityRows, setActivityRows] = useState<DailyActivityRecord[]>([]);
  const [rawPersonalPuzzles, setRawPersonalPuzzles] = useState<PuzzleProgressRecord[]>([]);
  const [puzzleSrsCards, setPuzzleSrsCards] = useState<SrsCardRecord[]>([]);
  const [queueSnap, setQueueSnap] = useState<QueueSnapshot>(() => analysisQueue.getSnapshot());
  const [now, setNow] = useState<number>(() => Date.now());
  const [visitCutoff, setVisitCutoff] = useState<number | null>(null);

  const openingDueCount = useOpeningDueCount();
  const { summary: openingsSummary } = useOpeningsProgress();

  const visitRecordedForRef = useRef<string | null>(null);

  // Capture last-visit cutoff once per session/username, then record current visit timestamp
  useEffect(() => {
    const norm = username.trim().toLowerCase();
    if (!initialized || !norm || visitRecordedForRef.current === norm) return;
    const switched = visitRecordedForRef.current !== null && visitRecordedForRef.current !== norm;
    visitRecordedForRef.current = norm;
    const cutoff = switched ? 0 : resolveSessionLastVisitCutoff(settings.lastTodayVisitAt);
    setVisitCutoff(cutoff);
    void saveSettingsPatch({ lastTodayVisitAt: Date.now() });
  }, [initialized, settings.lastTodayVisitAt, username]);

  // Refresh chess.com stats at most every 10 minutes
  useEffect(() => {
    if (!initialized) return;
    const trimmed = username.trim();
    if (!trimmed) return;
    const controller = new AbortController();
    void refreshChessComStatsIfStale(trimmed, { signal: controller.signal }).then((refreshed) => {
      if (refreshed && !controller.signal.aborted) {
        void hydrate();
      }
    });
    return () => controller.abort();
  }, [hydrate, initialized, username]);

  // Keep `now` ticking every 30 s so due counts & date stay fresh
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Subscribe to Dexie tables reactively
  useEffect(() => {
    const gamesSub = liveQuery(() =>
      db.games.orderBy('endTime').reverse().toArray(),
    ).subscribe({
      next: (rows) => setRawGames(rows),
      error: () => setRawGames([]),
    });

    const activitySub = liveQuery(() => db.dailyActivity.toArray()).subscribe({
      next: (rows) => setActivityRows(rows),
      error: () => setActivityRows([]),
    });

    const personalSub = liveQuery(() =>
      db.puzzleProgress.where('source').equals('personal').toArray(),
    ).subscribe({
      next: (rows) => setRawPersonalPuzzles(rows),
      error: () => setRawPersonalPuzzles([]),
    });

    const srsSub = liveQuery(() =>
      db.srsCards.where('kind').equals('puzzle').toArray(),
    ).subscribe({
      next: (rows) => setPuzzleSrsCards(rows),
      error: () => setPuzzleSrsCards([]),
    });

    const unsubQueue = analysisQueue.subscribe(setQueueSnap);

    return () => {
      gamesSub.unsubscribe();
      activitySub.unsubscribe();
      personalSub.unsubscribe();
      srsSub.unsubscribe();
      unsubQueue();
    };
  }, []);

  const games = useMemo(
    () => filterGamesForAccount(rawGames, username),
    [rawGames, username],
  );

  const visibleGameIds = useMemo(() => new Set(games.map((g) => g.id)), [games]);

  const personalPuzzles = useMemo(
    () => rawPersonalPuzzles.filter((rec) => !rec.gameId || visibleGameIds.has(rec.gameId)),
    [rawPersonalPuzzles, visibleGameIds],
  );

  const todayKey = toLocalDateKey(now);
  const todayRecord = useMemo(
    () => activityRows.find((r) => r.date === todayKey),
    [activityRows, todayKey],
  );
  const checklist = useMemo(() => getDailyChecklistStatus(todayRecord), [todayRecord]);
  const streak = useMemo(() => computeStreak(activityRows, now), [activityRows, now]);

  const reviewedTodaySet = useMemo(
    () => new Set(todayRecord?.reviewedGameIds ?? []),
    [todayRecord],
  );

  // New games since last visit (or up to 3 most recent games on first-ever visit)
  const newGames = useMemo(() => {
    const cutoff = visitCutoff ?? 0;
    if (cutoff === 0) {
      return games.slice(0, 3);
    }
    return games.filter((g) => g.importedAt > cutoff || g.endTime > cutoff);
  }, [games, visitCutoff]);

  const displayedNewGames = newGames.slice(0, MAX_INLINE_NEW_GAMES);
  const extraNewGamesCount = Math.max(0, newGames.length - displayedNewGames.length);

  // Due personal mistake puzzles
  const dueMistakesCount = useMemo(() => {
    const srsByPuzzleId = new Map<string, SrsCardRecord>();
    for (const card of puzzleSrsCards) {
      srsByPuzzleId.set(card.refId, card);
    }
    let count = 0;
    for (const rec of personalPuzzles) {
      const card = srsByPuzzleId.get(rec.id);
      const due = card ? isCardDue(card, now) : rec.attempts === 0;
      if (due) count += 1;
    }
    return count;
  }, [now, personalPuzzles, puzzleSrsCards]);

  // First-run onboarding when no username is configured
  if (initialized && !username.trim()) {
    return (
      <>
        <ConnectAccountForm
          onConnected={() => navigate('/games')}
          onOpenPastePgn={() => setPgnOpen(true)}
        />
        <PastePgnDialog
          open={pgnOpen}
          onClose={() => setPgnOpen(false)}
          onImported={(id) => navigate(`/review/${encodeURIComponent(id)}`)}
        />
      </>
    );
  }

  const targetRating = storedTargetRating ?? computeDefaultTargetRating(rapidRating);
  const goalPct =
    typeof rapidRating === 'number' && rapidRating > 0 && targetRating > 0
      ? Math.max(4, Math.min(100, Math.round((rapidRating / targetRating) * 100)))
      : 0;

  const todayDateLabel = formatFullTodayDate(new Date(now), lang);
  const puzzlesSolvedToday = todayRecord?.puzzlesSolved ?? 0;

  return (
    <div className="today-page">
      <header className="today-header">
        <div className="today-header__top">
          <div className="today-header__titles">
            <h1 className="today-header__title">{t('today.title')}</h1>
            <p className="today-header__date">{todayDateLabel}</p>
          </div>

          <div className="today-header__meta">
            <span className="today-streak">
              {streak > 0
                ? t('today.streakDays', { count: streak })
                : t('today.streakZero')}
            </span>
            <span className="today-session-count font-mono">
              {t('today.sessionProgress', {
                done: checklist.completedCount,
                total: 4,
              })}
            </span>
          </div>
        </div>
      </header>

      {/* Rating goal line */}
      <section className="today-goal" aria-label={t('today.goalLabel')}>
        <div className="today-goal__row">
          <span className="today-goal__label">{t('today.goalLabel')}</span>
          <span className="today-goal__numbers font-mono">
            {typeof rapidRating === 'number' && rapidRating > 0
              ? `${rapidRating} → ${targetRating}`
              : t('today.goalUnrated', { target: targetRating })}
          </span>
        </div>
        <div className="today-goal__track" aria-hidden="true">
          <div className="today-goal__fill" style={{ width: `${goalPct}%` }} />
        </div>
      </section>

      {/* Daily session vertical checklist */}
      <div className="today-layout">
      <div className="today-main">
      <ol className="today-checklist">
        {/* 1. New games since last visit */}
        <li
          className={
            checklist.reviewDone
              ? 'today-item today-item--done'
              : 'today-item'
          }
        >
          <div className="today-item__header">
            <div className="today-item__left">
              <span
                className={
                  checklist.reviewDone
                    ? 'today-check today-check--done'
                    : 'today-check'
                }
                aria-hidden="true"
              >
                {checklist.reviewDone ? (
                  <Check size={13} strokeWidth={2.5} />
                ) : (
                  <Circle size={12} strokeWidth={1.75} />
                )}
              </span>
              <span className="today-item__index font-mono">01</span>
              <div className="today-item__titles">
                <h2 className="today-item__name">{t('today.stepReview')}</h2>
                <p className="today-item__sub">
                  {newGames.length > 0
                    ? newGames.length === 1
                      ? t('today.newGameSingular')
                      : t('today.newGamesCount', { count: newGames.length })
                    : games.length > 0
                      ? t('today.noNewGames')
                      : t('today.noGamesYet')}
                </p>
              </div>
            </div>

            <div className="today-item__right">
              <span
                className={
                  checklist.reviewDone
                    ? 'today-status today-status--done font-mono'
                    : 'today-status font-mono'
                }
              >
                {checklist.reviewDone ? t('today.statusDone') : t('today.statusTodo')}
              </span>
              {newGames.length === 0 && (
                <Link to="/games" className="btn btn-sm">
                  <span>{t('today.openGames')}</span>
                  <ArrowRight size={13} strokeWidth={1.75} />
                </Link>
              )}
            </div>
          </div>

          {displayedNewGames.length > 0 && (
            <ul className="today-games-list">
              {displayedNewGames.map((game) => {
                const isActive = queueSnap.activeGameId === game.id;
                const isQueued = queueSnap.queuedIds.includes(game.id);
                const liveProgress =
                  queueSnap.progressByGameId[game.id] ?? game.analysisProgress;
                const effectiveStatus = isActive
                  ? 'analysing'
                  : isQueued
                    ? 'queued'
                    : game.status;
                const reviewPath = `/review/${encodeURIComponent(game.id)}`;
                const wasReviewedToday = reviewedTodaySet.has(game.id);

                return (
                  <li key={game.id} className="today-game-row">
                    <div className="today-game-row__main">
                      <span
                        className={
                          game.playerColor === 'white'
                            ? 'side-swatch side-swatch--white'
                            : 'side-swatch side-swatch--black'
                        }
                        title={
                          game.playerColor === 'white'
                            ? t('common.white')
                            : t('common.black')
                        }
                      />
                      <span className={`result-tag result-tag--${game.result}`}>
                        {t(`games.result.${game.result}`)}
                      </span>
                      <span className="today-game-row__opponent">
                        {game.opponentUsername}
                        {(() => {
                          const oppRating = formatPlayerRating(
                            game.opponentRating,
                            game.opponentRatingLabel,
                          );
                          return oppRating ? (
                            <span className="today-game-row__rating font-mono">
                              ({oppRating})
                            </span>
                          ) : null;
                        })()}
                      </span>
                      <span className="today-game-row__tc font-mono">
                        {formatTimeControl(game.timeControl)}
                      </span>
                    </div>

                    <div className="today-game-row__right">
                      {typeof game.accuracy === 'number' ? (
                        <span className="today-game-row__acc font-mono">
                          {game.accuracy.toFixed(1)}%
                        </span>
                      ) : effectiveStatus === 'analysing' ? (
                        <span className="today-game-row__status font-mono">
                          <Loader2 size={12} strokeWidth={1.75} className="today-spin" />
                          <span>
                            {t('games.status.analysing', {
                              progress: Math.round(liveProgress),
                            })}
                          </span>
                        </span>
                      ) : effectiveStatus === 'queued' ? (
                        <span className="today-game-row__status font-mono">
                          {t('games.status.queued')}
                        </span>
                      ) : null}

                      <Link
                        to={reviewPath}
                        className={
                          wasReviewedToday
                            ? 'btn btn-sm'
                            : 'btn btn-sm btn-primary'
                        }
                      >
                        {t('games.action.review')}
                      </Link>
                    </div>
                  </li>
                );
              })}

              {extraNewGamesCount > 0 && (
                <li className="today-game-row today-game-row--more">
                  <Link to="/games" className="today-more-link">
                    <span>{t('today.moreGames', { count: extraNewGamesCount })}</span>
                    <ArrowRight size={13} strokeWidth={1.75} />
                  </Link>
                </li>
              )}
            </ul>
          )}
        </li>

        {/* 2. Puzzles: 10 puzzles + current puzzle rating -> Daily tab */}
        <li
          className={
            checklist.puzzlesDone
              ? 'today-item today-item--done'
              : 'today-item'
          }
        >
          <div className="today-item__header">
            <div className="today-item__left">
              <span
                className={
                  checklist.puzzlesDone
                    ? 'today-check today-check--done'
                    : 'today-check'
                }
                aria-hidden="true"
              >
                {checklist.puzzlesDone ? (
                  <Check size={13} strokeWidth={2.5} />
                ) : (
                  <Circle size={12} strokeWidth={1.75} />
                )}
              </span>
              <span className="today-item__index font-mono">02</span>
              <div className="today-item__titles">
                <h2 className="today-item__name">{t('today.stepPuzzles')}</h2>
                <p className="today-item__sub font-mono">
                  {t('today.puzzlesDetail', {
                    count: DAILY_PUZZLE_GOAL,
                    rating: Math.round(puzzleRating),
                  })}
                  {puzzlesSolvedToday > 0 && !checklist.puzzlesDone
                    ? ` · ${t('today.puzzlesTodayProgress', {
                        solved: puzzlesSolvedToday,
                        goal: DAILY_PUZZLE_GOAL,
                      })}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="today-item__right">
              <span
                className={
                  checklist.puzzlesDone
                    ? 'today-status today-status--done font-mono'
                    : 'today-status font-mono'
                }
              >
                {checklist.puzzlesDone ? t('today.statusDone') : t('today.statusTodo')}
              </span>
              <Link
                to="/puzzles?tab=daily"
                className={
                  checklist.puzzlesDone ? 'btn btn-sm' : 'btn btn-sm btn-primary'
                }
              >
                <span>{t('today.startPuzzles')}</span>
                <ArrowRight size={13} strokeWidth={1.75} />
              </Link>
            </div>
          </div>
        </li>

        {/* 3. Opening drill: due cards from existing useOpeningDueCount hook */}
        <li
          className={
            checklist.openingsDone
              ? 'today-item today-item--done'
              : 'today-item'
          }
        >
          <div className="today-item__header">
            <div className="today-item__left">
              <span
                className={
                  checklist.openingsDone
                    ? 'today-check today-check--done'
                    : 'today-check'
                }
                aria-hidden="true"
              >
                {checklist.openingsDone ? (
                  <Check size={13} strokeWidth={2.5} />
                ) : (
                  <Circle size={12} strokeWidth={1.75} />
                )}
              </span>
              <span className="today-item__index font-mono">03</span>
              <div className="today-item__titles">
                <h2 className="today-item__name">{t('today.stepOpenings')}</h2>
                <p className="today-item__sub font-mono">
                  {openingDueCount > 0
                    ? t('openings.dueTodayCount', { count: openingDueCount })
                    : openingsSummary.totalLearned > 0
                      ? t('openings.allCaughtUp')
                      : t('today.openingsStartHint')}
                </p>
              </div>
            </div>

            <div className="today-item__right">
              <span
                className={
                  checklist.openingsDone
                    ? 'today-status today-status--done font-mono'
                    : 'today-status font-mono'
                }
              >
                {checklist.openingsDone ? t('today.statusDone') : t('today.statusTodo')}
              </span>
              <Link
                to={openingDueCount > 0 ? '/openings/drill' : '/openings'}
                className={
                  openingDueCount > 0 && !checklist.openingsDone
                    ? 'btn btn-sm btn-primary'
                    : 'btn btn-sm'
                }
              >
                <span>
                  {openingDueCount > 0
                    ? t('openings.btn.drill')
                    : t('today.openOpenings')}
                </span>
                <ArrowRight size={13} strokeWidth={1.75} />
              </Link>
            </div>
          </div>
        </li>

        {/* 4. Your mistakes: due personal puzzles */}
        <li
          className={
            checklist.mistakesDone
              ? 'today-item today-item--done'
              : 'today-item'
          }
        >
          <div className="today-item__header">
            <div className="today-item__left">
              <span
                className={
                  checklist.mistakesDone
                    ? 'today-check today-check--done'
                    : 'today-check'
                }
                aria-hidden="true"
              >
                {checklist.mistakesDone ? (
                  <Check size={13} strokeWidth={2.5} />
                ) : (
                  <Circle size={12} strokeWidth={1.75} />
                )}
              </span>
              <span className="today-item__index font-mono">04</span>
              <div className="today-item__titles">
                <h2 className="today-item__name">{t('today.stepMistakes')}</h2>
                <p className="today-item__sub font-mono">
                  {dueMistakesCount > 0
                    ? t('today.mistakesDue', { count: dueMistakesCount })
                    : personalPuzzles.length > 0
                      ? t('openings.allCaughtUp')
                      : t('today.mistakesNone')}
                </p>
              </div>
            </div>

            <div className="today-item__right">
              <span
                className={
                  checklist.mistakesDone
                    ? 'today-status today-status--done font-mono'
                    : 'today-status font-mono'
                }
              >
                {checklist.mistakesDone ? t('today.statusDone') : t('today.statusTodo')}
              </span>
              <Link
                to="/puzzles?tab=mistakes"
                className={
                  dueMistakesCount > 0 && !checklist.mistakesDone
                    ? 'btn btn-sm btn-primary'
                    : 'btn btn-sm'
                }
              >
                <span>{t('today.practiceMistakes')}</span>
                <ArrowRight size={13} strokeWidth={1.75} />
              </Link>
            </div>
          </div>
        </li>
      </ol>
      </div>
      <aside className="today-aside">
        <BiggestMistakeCard />
      </aside>
      </div>
    </div>
  );
}
