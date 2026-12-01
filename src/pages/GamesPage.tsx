import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { liveQuery } from 'dexie';
import {
  FileText,
  Loader2,
  Play,
  RefreshCw,
  Square,
  UserPlus,
} from 'lucide-react';
import { db } from '../db';
import { analysisQueue, type QueueSnapshot } from '../engine/analysisQueue';
import { filterGamesForAccount } from '../services/accountGames';
import { switchAndSyncAccount, syncAccountNow } from '../services/syncCoordinator';
import { formatPlayerRating } from '../data/bots';
import { formatTimeControl } from '../services/pgn';
import { formatShortDate } from '../utils/dates';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { AnalysisModePicker } from '../components/AnalysisModePicker';
import { ConnectAccountForm } from '../components/ConnectAccountForm';
import { PastePgnDialog } from '../components/PastePgnDialog';
import type { GameRecord, TimeClass } from '../types/models';
import './GamesPage.css';

type FilterKind = 'all' | Exclude<TimeClass, 'other'>;

const FILTERS: ReadonlyArray<{ id: FilterKind; labelKey: 'games.filter.all' | 'games.filter.rapid' | 'games.filter.blitz' | 'games.filter.bullet' | 'games.filter.daily' }> = [
  { id: 'all', labelKey: 'games.filter.all' },
  { id: 'rapid', labelKey: 'games.filter.rapid' },
  { id: 'blitz', labelKey: 'games.filter.blitz' },
  { id: 'bullet', labelKey: 'games.filter.bullet' },
  { id: 'daily', labelKey: 'games.filter.daily' },
];

type SourceFilter = 'all' | 'chess.com' | 'lichess' | 'bot' | 'pgn';
const SOURCE_FILTERS: readonly SourceFilter[] = ['all', 'chess.com', 'lichess', 'bot', 'pgn'];

/** Where a game comes from: real chess.com / Lichess games, games vs Kibitz bots, pasted PGNs. */
function gameSourceKind(g: GameRecord): Exclude<SourceFilter, 'all'> {
  if (g.source === 'chess.com') return 'chess.com';
  if (g.source === 'lichess') return 'lichess';
  return g.id.startsWith('bot-') ? 'bot' : 'pgn';
}

export function GamesPage() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();

  const initialized = useAppStore((s) => s.initialized);
  const username = useAppStore((s) => s.settings.username);
  const recentUsernames = useAppStore((s) => s.settings.recentUsernames);
  const syncState = useAppStore((s) => s.syncState);
  const syncError = useAppStore((s) => s.syncError);

  const [rawGames, setRawGames] = useState<GameRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [queueSnap, setQueueSnap] = useState<QueueSnapshot>(() => analysisQueue.getSnapshot());
  const [filter, setFilter] = useState<FilterKind>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [pgnOpen, setPgnOpen] = useState(false);
  const [showConnectForm, setShowConnectForm] = useState(false);

  useEffect(() => {
    const sub = liveQuery(() =>
      db.games.orderBy('endTime').reverse().toArray(),
    ).subscribe({
      next: (rows) => {
        setRawGames(rows);
        setLoaded(true);
      },
      error: () => {
        setLoaded(true);
      },
    });
    return () => sub.unsubscribe();
  }, []);

  useEffect(() => {
    return analysisQueue.subscribe(setQueueSnap);
  }, []);

  const games = useMemo(
    () => filterGamesForAccount(rawGames, username),
    [rawGames, username],
  );

  const filteredGames = useMemo(() => {
    const bySource = sourceFilter === 'all' ? games : games.filter((g) => gameSourceKind(g) === sourceFilter);
    if (filter === 'all') return bySource;
    return bySource.filter((g) => g.timeClass === filter);
  }, [games, filter, sourceFilter]);

  const unanalysedIds = useMemo(
    () =>
      filteredGames
        .filter((g) => {
          const isActive = queueSnap.activeGameId === g.id;
          const isQueued = queueSnap.queuedIds.includes(g.id);
          return !isActive && !isQueued && (g.status === 'idle' || g.status === 'error');
        })
        .map((g) => g.id),
    [filteredGames, queueSnap.activeGameId, queueSnap.queuedIds],
  );

  const hasActiveQueue =
    queueSnap.activeGameId !== null ||
    queueSnap.queuedIds.length > 0 ||
    games.some((g) => g.status === 'queued' || g.status === 'analysing');

  const handleManualSync = async () => {
    const trimmed = username.trim();
    if (!trimmed || syncState === 'checking') return;
    await syncAccountNow(trimmed);
  };

  const otherRecentUsernames = useMemo(() => {
    const cur = username.trim().toLowerCase();
    return (recentUsernames ?? []).filter((u) => u.trim().toLowerCase() !== cur);
  }, [recentUsernames, username]);

  const syncErrorText = (() => {
    if (!syncError) return null;
    if (syncError === '404') {
      return t('games.error404', { username: username.trim() });
    }
    if (syncError === '429') {
      return t('games.error429');
    }
    if (syncError === 'timeout-db') return t('db.stuck');
    if (syncError === 'timeout-network' || syncError === 'timeout-sync') return t('account.timeout');
    return t('games.errorGeneric');
  })();

  // First run with no username and no imported games: centred connect form (also reachable from Games)
  const shouldShowOnboarding =
    showConnectForm || (initialized && loaded && !username.trim() && games.length === 0);

  if (shouldShowOnboarding) {
    return (
      <>
        <ConnectAccountForm
          onConnected={() => setShowConnectForm(false)}
          onOpenPastePgn={() => {
            setShowConnectForm(false);
            setPgnOpen(true);
          }}
        />
        <PastePgnDialog
          open={pgnOpen}
          onClose={() => setPgnOpen(false)}
          onImported={(id) => navigate(`/review/${encodeURIComponent(id)}`)}
        />
      </>
    );
  }

  return (
    <div className="games-page">
      <header className="games-header">
        <div className="games-header__titles">
          <div className="games-header__title-row">
            <h1 className="games-header__title">{t('games.title')}</h1>
            <span className="games-header__count font-mono">
              {t('games.count', { count: filteredGames.length })}
            </span>
          </div>
          <p className="games-header__subtitle">{t('games.subtitle')}</p>
        </div>

        <div className="games-header__actions">
          {!username.trim() ? (
            <button
              type="button"
              className="btn"
              onClick={() => setShowConnectForm(true)}
            >
              <UserPlus size={15} strokeWidth={1.5} />
              <span>{t('games.changeUser')}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={() => void handleManualSync()}
              disabled={syncState === 'checking'}
            >
              <RefreshCw
                size={15}
                strokeWidth={1.5}
                className={syncState === 'checking' ? 'games-spin' : undefined}
              />
              <span>
                {syncState === 'checking' ? t('games.syncing') : t('games.syncNow')}
              </span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setPgnOpen(true)}
          >
            <FileText size={15} strokeWidth={1.5} />
            <span>{t('games.pastePgn')}</span>
          </button>
        </div>
      </header>

      {syncErrorText && (
        <div className="games-banner games-banner--error" role="status">
          {syncErrorText}
        </div>
      )}

      <AnalysisModePicker compact />

      <div className="games-toolbar">
        <div className="games-filters" role="tablist" aria-label={t('games.source.label')}>
          {SOURCE_FILTERS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={sourceFilter === id}
              className={sourceFilter === id ? 'games-filter-btn games-filter-btn--active' : 'games-filter-btn'}
              onClick={() => setSourceFilter(id)}
            >
              {t(`games.source.${id === 'chess.com' ? 'chesscom' : id}`)}
            </button>
          ))}
        </div>
        <div className="games-filters" role="tablist" aria-label={t('games.col.timeControl')}>
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              className={
                filter === item.id
                  ? 'games-filter-btn games-filter-btn--active'
                  : 'games-filter-btn'
              }
              onClick={() => setFilter(item.id)}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>

        <div className="games-toolbar__right">
          {unanalysedIds.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void analysisQueue.enqueueMany(unanalysedIds)}
            >
              <Play size={12} strokeWidth={1.75} />
              <span>{t('games.action.analyseAll', { count: unanalysedIds.length })}</span>
            </button>
          )}
          {hasActiveQueue && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void analysisQueue.cancelAll()}
            >
              <Square size={12} strokeWidth={2} />
              <span>{t('games.action.cancelAll')}</span>
            </button>
          )}
          {username.trim() && (
            <div className="games-account-tag font-mono">
              <span>{username.trim()}</span>
              {otherRecentUsernames.slice(0, 3).map((u) => (
                <button
                  key={u}
                  type="button"
                  className="games-recent-chip"
                  onClick={() => void switchAndSyncAccount(u)}
                  disabled={syncState === 'checking'}
                  title={t('account.switchTo', { username: u })}
                >
                  {u}
                </button>
              ))}
              <button
                type="button"
                className="games-account-change"
                onClick={() => setShowConnectForm(true)}
              >
                {t('games.changeUser')}
              </button>
            </div>
          )}
        </div>
      </div>

      {filteredGames.length === 0 ? (
        <section className="games-empty">
          <p className="games-empty__text">{t('games.empty')}</p>
        </section>
      ) : (
        <div className="games-table-wrap">
          <table className="games-table">
            <thead>
              <tr>
                <th className="games-cell-date">{t('games.col.date')}</th>
                <th>{t('games.col.color')}</th>
                <th>{t('games.col.opponent')}</th>
                <th>{t('games.col.result')}</th>
                <th className="games-col-tc">{t('games.col.timeControl')}</th>
                <th className="games-col-opening">{t('games.col.opening')}</th>
                <th className="games-col-acc">{t('games.col.accuracy')}</th>
                <th className="games-col-status">{t('games.col.status')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredGames.map((game) => {
                const isActive = queueSnap.activeGameId === game.id;
                const isQueued = queueSnap.queuedIds.includes(game.id);
                const liveProgress = queueSnap.progressByGameId[game.id] ?? game.analysisProgress;

                const effectiveStatus = isActive
                  ? 'analysing'
                  : isQueued
                    ? 'queued'
                    : game.status;

                const reviewPath = `/review/${encodeURIComponent(game.id)}`;

                return (
                  <tr
                    key={game.id}
                    className="games-row"
                    onClick={() => navigate(reviewPath)}
                  >
                    <td className="games-cell-date font-mono">
                      {formatShortDate(game.endTime, lang)}
                    </td>
                    <td className="games-cell-side">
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
                        aria-label={
                          game.playerColor === 'white'
                            ? t('common.white')
                            : t('common.black')
                        }
                      />
                    </td>
                    <td className="games-cell-opponent">
                      <span className="games-opponent-name">{game.opponentUsername}</span>
                      {(() => {
                        const oppRating = formatPlayerRating(
                          game.opponentRating,
                          game.opponentRatingLabel,
                        );
                        return oppRating ? (
                          <span className="games-opponent-rating font-mono">
                            ({oppRating})
                          </span>
                        ) : null;
                      })()}
                    </td>
                    <td className="games-cell-result">
                      <span className={`result-tag result-tag--${game.result}`}>
                        {t(`games.result.${game.result}`)}
                      </span>
                    </td>
                    <td className="games-col-tc font-mono">
                      {formatTimeControl(game.timeControl)}
                    </td>
                    <td className="games-col-opening">
                      <span className="games-opening-name" title={game.openingName ?? undefined}>
                        {game.openingName ?? '—'}
                      </span>
                    </td>
                    <td className="games-col-acc font-mono">
                      {typeof game.accuracy === 'number'
                        ? `${game.accuracy.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td
                      className="games-col-status"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="games-status-cell">
                        {effectiveStatus === 'ready' && (
                          <Link to={reviewPath} className="btn btn-sm btn-primary">
                            {t('games.action.review')}
                          </Link>
                        )}

                        {effectiveStatus === 'analysing' && (
                          <div className="games-progress-group">
                            <span className="games-status-text games-status-text--active font-mono">
                              <Loader2 size={13} strokeWidth={1.75} className="games-spin" />
                              <span>
                                {t('games.status.analysing', {
                                  progress: Math.round(liveProgress),
                                })}
                              </span>
                            </span>
                            <button
                              type="button"
                              className="games-icon-btn"
                              onClick={() => void analysisQueue.cancel(game.id)}
                              title={t('games.action.cancel')}
                              aria-label={t('games.action.cancel')}
                            >
                              <Square size={12} strokeWidth={2} />
                            </button>
                          </div>
                        )}

                        {effectiveStatus === 'queued' && (
                          <div className="games-progress-group">
                            <span className="games-status-text font-mono">
                              {t('games.status.queued')}
                            </span>
                            <button
                              type="button"
                              className="games-icon-btn"
                              onClick={() => void analysisQueue.cancel(game.id)}
                              title={t('games.action.cancel')}
                              aria-label={t('games.action.cancel')}
                            >
                              <Square size={12} strokeWidth={2} />
                            </button>
                          </div>
                        )}

                        {(effectiveStatus === 'idle' || effectiveStatus === 'error') && (
                          <div className="games-progress-group">
                            <span className="games-status-text">
                              {effectiveStatus === 'error'
                                ? t('games.status.error')
                                : t('games.status.idle')}
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void analysisQueue.enqueue(game.id, true)}
                            >
                              <Play size={12} strokeWidth={1.75} />
                              <span>
                                {effectiveStatus === 'error'
                                  ? t('games.action.retry')
                                  : t('games.action.analyse')}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <PastePgnDialog
        open={pgnOpen}
        onClose={() => setPgnOpen(false)}
        onImported={(id) => navigate(`/review/${encodeURIComponent(id)}`)}
      />
    </div>
  );
}
