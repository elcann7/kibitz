import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { liveQuery } from 'dexie';
import { ArrowRight } from 'lucide-react';
import { db } from '../db';
import { filterGamesForAccount } from '../services/accountGames';
import { computeDefaultTargetRating } from '../services/chesscom';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n';
import { RatingChart } from '../components/Progress/RatingChart';
import {
  buildRatingHistoryByTimeClass,
  computeProgressProfile,
  pickDefaultChartTimeClass,
  type ChartTimeClass,
  type FocusSuggestion,
  type TrackedMotifKind,
} from '../analytics/progressStats';
import { formatThemeName } from '../training/puzzles';
import { getCourseById } from '../training/courses';
import type { AnalysisRecord, GameRecord, TimeClass } from '../types/models';
import './ProgressPage.css';

const TIME_CLASS_TABS: ReadonlyArray<{
  id: ChartTimeClass;
  labelKey:
    | 'games.filter.rapid'
    | 'games.filter.blitz'
    | 'games.filter.bullet'
    | 'games.filter.daily';
}> = [
  { id: 'rapid', labelKey: 'games.filter.rapid' },
  { id: 'blitz', labelKey: 'games.filter.blitz' },
  { id: 'bullet', labelKey: 'games.filter.bullet' },
  { id: 'daily', labelKey: 'games.filter.daily' },
];

const MOTIF_LABEL_KEYS: Record<TrackedMotifKind, TranslationKey> = {
  hangs: 'progress.motif.hangs',
  allowsFork: 'progress.motif.allowsFork',
  allowsMate: 'progress.motif.allowsMate',
  allowsPin: 'progress.motif.allowsPin',
  losesMaterial: 'progress.motif.losesMaterial',
  missedWin: 'progress.motif.missedWin',
  missedFork: 'progress.motif.missedFork',
  missedMate: 'progress.motif.missedMate',
  missedPin: 'progress.motif.missedPin',
  missedMaterial: 'progress.motif.missedMaterial',
};

const PHASE_LABEL_KEYS: Record<'opening' | 'middlegame' | 'endgame', TranslationKey> = {
  opening: 'progress.phase.opening',
  middlegame: 'progress.phase.middlegame',
  endgame: 'progress.phase.endgame',
};

const ACCURACY_TIME_CLASSES: ReadonlyArray<{
  id: TimeClass;
  labelKey:
    | 'games.filter.rapid'
    | 'games.filter.blitz'
    | 'games.filter.bullet'
    | 'games.filter.daily'
    | 'progress.timeClassOther';
}> = [
  { id: 'rapid', labelKey: 'games.filter.rapid' },
  { id: 'blitz', labelKey: 'games.filter.blitz' },
  { id: 'bullet', labelKey: 'games.filter.bullet' },
  { id: 'daily', labelKey: 'games.filter.daily' },
  { id: 'other', labelKey: 'progress.timeClassOther' },
];

function fmtPct(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

function fmtPerGame(value: number): string {
  return value.toFixed(2);
}

export function ProgressPage() {
  const { t, lang } = useI18n();

  const username = useAppStore((s) => s.settings.username);
  const statsUsername = useAppStore((s) => s.settings.chessComStatsUsername);
  const rawRapidRating = useAppStore((s) => s.settings.chessComRapidRating);
  const rapidRating =
    statsUsername?.trim().toLowerCase() === username.trim().toLowerCase()
      ? rawRapidRating
      : undefined;
  const storedTargetRating = useAppStore((s) => s.settings.targetRating);

  const [rawGames, setRawGames] = useState<GameRecord[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>([]);
  const [selectedTimeClass, setSelectedTimeClass] = useState<ChartTimeClass | null>(null);

  useEffect(() => {
    const gamesSub = liveQuery(() => db.games.toArray()).subscribe({
      next: (rows) => setRawGames(rows),
      error: () => setRawGames([]),
    });
    const analysesSub = liveQuery(() => db.analyses.toArray()).subscribe({
      next: (rows) => setAnalyses(rows),
      error: () => setAnalyses([]),
    });
    return () => {
      gamesSub.unsubscribe();
      analysesSub.unsubscribe();
    };
  }, []);

  const games = useMemo(
    () => filterGamesForAccount(rawGames, username),
    [rawGames, username],
  );

  const ratingSeries = useMemo(
    () => buildRatingHistoryByTimeClass(games, username),
    [games, username],
  );

  const activeTimeClass: ChartTimeClass =
    selectedTimeClass ?? pickDefaultChartTimeClass(ratingSeries);

  const profile = useMemo(
    () => computeProgressProfile(games, analyses, username),
    [analyses, games, username],
  );

  const targetRating = storedTargetRating ?? computeDefaultTargetRating(rapidRating);

  const renderFocusItem = (item: FocusSuggestion) => {
    let title: string;
    let reason: string;
    let actionLabel: string;

    if (item.kind === 'weakOpening') {
      const course = getCourseById(item.courseId);
      title = item.openingName;
      reason = t('progress.focus.reason.weakOpening', {
        games: item.games,
        score: Math.round(item.scorePct),
      });
      actionLabel = course
        ? t('progress.focus.actionCourse', { course: course.title[lang] })
        : t('today.openOpenings');
    } else if (item.kind === 'openingPhase') {
      const course = item.courseId ? getCourseById(item.courseId) : undefined;
      title = t('progress.focus.title.openingPhase');
      reason = t('progress.focus.reason.openingPhase', {
        count: item.count,
        perGame: item.perGame.toFixed(1),
      });
      actionLabel = course
        ? t('progress.focus.actionCourse', { course: course.title[lang] })
        : t('today.openOpenings');
    } else if (item.kind === 'endgamePhase') {
      title = t('progress.focus.title.endgamePhase');
      reason = t('progress.focus.reason.endgamePhase', {
        count: item.count,
        perGame: item.perGame.toFixed(1),
      });
      actionLabel = t('progress.focus.actionTheme', {
        theme: formatThemeName(item.themeKey ?? 'endgame'),
      });
    } else {
      title = t(`progress.focus.title.${item.kind}` as TranslationKey);
      reason = t(`progress.focus.reason.${item.kind}` as TranslationKey, {
        count: item.count,
        perGame: item.perGame.toFixed(1),
      });
      actionLabel = t('progress.focus.actionTheme', {
        theme: formatThemeName(item.themeKey ?? 'hangingPiece'),
      });
    }

    return (
      <li key={item.id} className="progress-focus__item">
        <div className="progress-focus__text">
          <span className="progress-focus__name">{title}</span>
          <span className="progress-focus__reason">{reason}</span>
        </div>
        <Link to={item.linkTo} className="btn btn-sm btn-primary progress-focus__cta">
          <span>{actionLabel}</span>
          <ArrowRight size={13} strokeWidth={1.75} />
        </Link>
      </li>
    );
  };

  return (
    <div className="progress-page">
      <header className="progress-header">
        <h1 className="progress-header__title">{t('progress.title')}</h1>
        <p className="progress-header__subtitle">
          {profile.analysedGames > 0
            ? t('progress.subtitleCount', { count: profile.analysedGames })
            : t('progress.subtitle')}
        </p>
      </header>

      {/* (c) Focus this week — surfaced clearly when real analysed data exists */}
      <section className="progress-section" aria-labelledby="progress-focus-heading">
        <div className="progress-section__head">
          <h2 id="progress-focus-heading" className="progress-section__title">
            {t('progress.focus.title')}
          </h2>
        </div>

        {profile.focus.length === 0 ? (
          <p className="progress-empty">{t('progress.focus.empty')}</p>
        ) : (
          <ol className="progress-focus__list">
            {profile.focus.map(renderFocusItem)}
          </ol>
        )}
      </section>

      {/* (a) Rating history SVG line chart */}
      <section className="progress-section" aria-labelledby="progress-chart-heading">
        <div className="progress-section__head">
          <h2 id="progress-chart-heading" className="progress-section__title">
            {t('progress.chart.title')}
          </h2>
          <div className="games-filters" role="tablist" aria-label={t('games.col.timeControl')}>
            {TIME_CLASS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTimeClass === tab.id}
                className={
                  activeTimeClass === tab.id
                    ? 'games-filter-btn games-filter-btn--active'
                    : 'games-filter-btn'
                }
                onClick={() => setSelectedTimeClass(tab.id)}
              >
                {t(tab.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <RatingChart
          points={ratingSeries[activeTimeClass]}
          targetRating={targetRating}
          lang={lang}
        />
      </section>

      {/* (b) Style & weakness profile */}
      <section className="progress-section" aria-labelledby="progress-profile-heading">
        <div className="progress-section__head">
          <h2 id="progress-profile-heading" className="progress-section__title">
            {t('progress.profile.title')}
          </h2>
          {profile.analysedGames > 0 && (
            <span className="progress-section__meta font-mono">
              {t('games.count', { count: profile.analysedGames })}
            </span>
          )}
        </div>

        {profile.analysedGames === 0 ? (
          <div className="progress-empty-block">
            <p className="progress-empty">{t('progress.profile.empty')}</p>
            <Link to="/games" className="btn btn-sm">
              <span>{t('today.openGames')}</span>
              <ArrowRight size={13} strokeWidth={1.75} />
            </Link>
          </div>
        ) : (
          <div className="progress-profile">
            {/* Key habits: hung pieces & time trouble */}
            <dl className="progress-keylist">
              <div className="progress-keylist__row">
                <dt className="progress-keylist__label">{t('progress.hungPieces.label')}</dt>
                <dd className="progress-keylist__value font-mono">
                  {t('progress.perGameValue', { value: fmtPerGame(profile.hungPiecesPerGame) })}
                  <span className="progress-keylist__sub">
                    {' '}
                    ({profile.hungPiecesTotal})
                  </span>
                </dd>
              </div>
              <div className="progress-keylist__row">
                <dt className="progress-keylist__label">
                  {t('progress.timeTrouble.label')}
                  <span className="progress-keylist__hint">
                    {' '}
                    — {t('progress.timeTrouble.hint')}
                  </span>
                </dt>
                <dd className="progress-keylist__value font-mono">
                  {profile.gamesWithClocks === 0 ? (
                    <span className="progress-keylist__sub">{t('progress.timeTrouble.noClocks')}</span>
                  ) : profile.clockedErrors === 0 ? (
                    '0'
                  ) : (
                    <>
                      {profile.timeTroubleErrors} / {profile.clockedErrors}
                      <span className="progress-keylist__sub">
                        {' '}
                        ({fmtPct(profile.timeTroublePct)})
                      </span>
                    </>
                  )}
                </dd>
              </div>
            </dl>

            {/* Mistakes + blunders per game by phase */}
            <div className="progress-subsection">
              <h3 className="progress-subsection__title">{t('progress.phase.title')}</h3>
              <table className="progress-table">
                <thead>
                  <tr>
                    <th>{t('progress.phase.colPhase')}</th>
                    <th className="progress-table__num">{t('progress.phase.colCount')}</th>
                    <th className="progress-table__num">{t('progress.phase.colPerGame')}</th>
                  </tr>
                </thead>
                <tbody>
                  {profile.phaseErrors.map((row) => (
                    <tr key={row.phase}>
                      <td>{t(PHASE_LABEL_KEYS[row.phase])}</td>
                      <td className="progress-table__num font-mono">{row.errors}</td>
                      <td className="progress-table__num font-mono">
                        {fmtPerGame(row.perGame)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Average accuracy by side & time class */}
            <div className="progress-subsection">
              <h3 className="progress-subsection__title">{t('progress.accuracy.title')}</h3>
              <table className="progress-table">
                <thead>
                  <tr>
                    <th>{t('progress.accuracy.colGroup')}</th>
                    <th className="progress-table__num">{t('progress.openings.colGames')}</th>
                    <th className="progress-table__num">{t('progress.openings.colAccuracy')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <span className="progress-side-cell">
                        <span className="side-swatch side-swatch--white" aria-hidden="true" />
                        <span>{t('common.white')}</span>
                      </span>
                    </td>
                    <td className="progress-table__num font-mono">
                      {profile.whiteAccuracy.games}
                    </td>
                    <td className="progress-table__num font-mono">
                      {fmtPct(profile.whiteAccuracy.avgAccuracy)}
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <span className="progress-side-cell">
                        <span className="side-swatch side-swatch--black" aria-hidden="true" />
                        <span>{t('common.black')}</span>
                      </span>
                    </td>
                    <td className="progress-table__num font-mono">
                      {profile.blackAccuracy.games}
                    </td>
                    <td className="progress-table__num font-mono">
                      {fmtPct(profile.blackAccuracy.avgAccuracy)}
                    </td>
                  </tr>
                  {ACCURACY_TIME_CLASSES.filter(
                    (tc) => profile.byTimeClass[tc.id].games > 0,
                  ).map((tc) => (
                    <tr key={tc.id}>
                      <td>{t(tc.labelKey)}</td>
                      <td className="progress-table__num font-mono">
                        {profile.byTimeClass[tc.id].games}
                      </td>
                      <td className="progress-table__num font-mono">
                        {fmtPct(profile.byTimeClass[tc.id].avgAccuracy)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Most frequent tactical motifs */}
            <div className="progress-subsection">
              <h3 className="progress-subsection__title">{t('progress.motifs.title')}</h3>
              {profile.motifs.length === 0 ? (
                <p className="progress-empty">{t('progress.motifs.empty')}</p>
              ) : (
                <table className="progress-table">
                  <thead>
                    <tr>
                      <th>{t('progress.motifs.colMotif')}</th>
                      <th className="progress-table__num">{t('progress.phase.colCount')}</th>
                      <th className="progress-table__num">{t('progress.phase.colPerGame')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile.motifs.map((m) => (
                      <tr key={m.kind}>
                        <td>{t(MOTIF_LABEL_KEYS[m.kind])}</td>
                        <td className="progress-table__num font-mono">{m.count}</td>
                        <td className="progress-table__num font-mono">
                          {fmtPerGame(m.perGame)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Opening results table */}
            <div className="progress-subsection">
              <h3 className="progress-subsection__title">{t('progress.openings.title')}</h3>
              {profile.openings.length === 0 ? (
                <p className="progress-empty">{t('progress.openings.empty')}</p>
              ) : (
                <div className="progress-table-scroll">
                  <table className="progress-table">
                    <thead>
                      <tr>
                        <th>{t('progress.openings.colOpening')}</th>
                        <th className="progress-table__num">{t('progress.openings.colGames')}</th>
                        <th className="progress-table__num">{t('progress.openings.colScore')}</th>
                        <th className="progress-table__num">{t('progress.openings.colAccuracy')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {profile.openings.map((row) => (
                        <tr key={row.openingName ?? '__unknown__'}>
                          <td className="progress-opening-cell">
                            {row.eco && (
                              <span className="progress-opening-eco font-mono">{row.eco}</span>
                            )}
                            <span>
                              {row.openingName ?? t('progress.openingUnknown')}
                            </span>
                          </td>
                          <td className="progress-table__num font-mono">{row.games}</td>
                          <td className="progress-table__num font-mono">
                            {`${Math.round(row.scorePct)}%`}
                          </td>
                          <td className="progress-table__num font-mono">
                            {fmtPct(row.avgAccuracy)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
