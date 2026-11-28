import { useMemo } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Target } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import {
  COURSES,
  findCourseLine,
  getCourseById,
  getCourseLevelKey,
  getCourseLines,
} from '../training/courses';
import { useOpeningsProgress } from '../training/openingsProgress';
import { formatTimeUntilDue, isCardDue, openingSrsCardId } from '../training/srs';
import { OpeningLearnView } from '../components/Openings/OpeningLearnView';
import {
  OpeningDrillView,
  type DrillQueueItem,
} from '../components/Openings/OpeningDrillView';
import './OpeningsPage.css';

/**
 * Global drill route (`/openings/drill`): drills all due opening SRS cards across all courses.
 */
export function OpeningsGlobalDrillPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { cardsById, now, loaded } = useOpeningsProgress();

  const dueQueue = useMemo<DrillQueueItem[]>(() => {
    const items: Array<{ item: DrillQueueItem; dueAt: number }> = [];
    for (const course of COURSES) {
      for (const { chapter, line } of getCourseLines(course)) {
        const card = cardsById.get(openingSrsCardId(course.id, line.id));
        if (card && isCardDue(card, now)) {
          items.push({ item: { course, chapter, line }, dueAt: card.dueAt });
        }
      }
    }
    items.sort((a, b) => a.dueAt - b.dueAt);
    return items.map((x) => x.item);
  }, [cardsById, now]);

  if (!loaded) return null;

  return (
    <OpeningDrillView
      queue={dueQueue}
      backLabel={t('openings.backToCourses')}
      onBack={() => navigate('/openings')}
    />
  );
}

/**
 * Course detail screen (`/openings/:courseId`) with chapters/lines list,
 * plus `?mode=learn&line=<id>` and `?mode=drill[&line=<id>|&scope=due|all]` views.
 */
export function OpeningCoursePage() {
  const { courseId: rawCourseId } = useParams<{ courseId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, lang } = useI18n();
  const { summary, cardsById, now, loaded } = useOpeningsProgress();

  const courseId = rawCourseId ? decodeURIComponent(rawCourseId) : '';
  const course = getCourseById(courseId);

  const mode = searchParams.get('mode'); // 'learn' | 'drill' | null
  const activeLineId = searchParams.get('line');
  const drillScope = searchParams.get('scope'); // 'due' | 'learned'

  const flatLines = useMemo(() => (course ? getCourseLines(course) : []), [course]);

  if (!course) {
    return (
      <div className="openings-page">
        <Link to="/openings" className="course-back-link">
          <ArrowLeft size={15} strokeWidth={1.5} />
          <span>{t('openings.backToCourses')}</span>
        </Link>
        <p className="openings-header__subtitle">{t('review.notFound')}</p>
      </div>
    );
  }

  const stats = summary.byCourse[course.id] ?? {
    courseId: course.id,
    totalLines: flatLines.length,
    learnedLines: 0,
    dueLines: 0,
  };

  // --- Learn mode ---
  if (mode === 'learn' && activeLineId) {
    const found = findCourseLine(course.id, activeLineId);
    if (found) {
      const currentIdx = flatLines.findIndex((entry) => entry.line.id === activeLineId);
      const nextEntry = currentIdx >= 0 ? flatLines[currentIdx + 1] : undefined;

      return (
        <OpeningLearnView
          course={course}
          chapter={found.chapter}
          line={found.line}
          hasNextLine={Boolean(nextEntry)}
          onBack={() => setSearchParams({}, { replace: true })}
          onStartDrill={() =>
            setSearchParams({ mode: 'drill', line: found.line.id }, { replace: true })
          }
          onNextLine={
            nextEntry
              ? () =>
                  setSearchParams(
                    { mode: 'learn', line: nextEntry.line.id },
                    { replace: true },
                  )
              : undefined
          }
        />
      );
    }
  }

  // --- Drill mode ---
  if (mode === 'drill') {
    if (!loaded && !activeLineId) return null;

    let drillQueue: DrillQueueItem[] = [];

    if (activeLineId) {
      const found = findCourseLine(course.id, activeLineId);
      if (found) {
        drillQueue = [{ course, chapter: found.chapter, line: found.line }];
      }
    } else if (drillScope === 'learned') {
      drillQueue = flatLines
        .filter(({ line }) => {
          const card = cardsById.get(openingSrsCardId(course.id, line.id));
          return card !== undefined && card.repetitions >= 1;
        })
        .map(({ chapter, line }) => ({ course, chapter, line }));
    } else {
      // Default: due lines in this course
      drillQueue = flatLines
        .filter(({ line }) => {
          const card = cardsById.get(openingSrsCardId(course.id, line.id));
          return card !== undefined && isCardDue(card, now);
        })
        .map(({ chapter, line }) => ({ course, chapter, line }));
    }

    return (
      <OpeningDrillView
        queue={drillQueue}
        backLabel={t('openings.backToCourse')}
        onBack={() => setSearchParams({}, { replace: true })}
      />
    );
  }

  // --- Course overview (chapters & lines) ---
  const firstUnlearned = flatLines.find(
    ({ line }) => !cardsById.has(openingSrsCardId(course.id, line.id)),
  );
  const learnNextTarget = firstUnlearned ?? flatLines[0];
  const pct =
    stats.totalLines > 0 ? Math.round((stats.learnedLines / stats.totalLines) * 100) : 0;

  return (
    <div className="openings-page">
      <div className="course-nav-row">
        <Link to="/openings" className="course-back-link">
          <ArrowLeft size={15} strokeWidth={1.5} />
          <span>{t('openings.backToCourses')}</span>
        </Link>
      </div>

      <header className="course-header">
        <div className="course-header__main">
          <div className="course-row__title-group">
            <span
              className={
                course.side === 'w'
                  ? 'side-swatch side-swatch--white'
                  : 'side-swatch side-swatch--black'
              }
              aria-hidden="true"
            />
            <h1 className="openings-header__title">{course.title[lang]}</h1>
            <span className="course-row__level">
              {t(getCourseLevelKey(course))}
            </span>
          </div>
          <p className="openings-header__subtitle">{course.description[lang]}</p>

          <div className="course-header__progress">
            <div className="course-progress-track" aria-hidden="true">
              <div className="course-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="course-row__progress-text font-mono">
              {t('openings.progressLabel', {
                learned: stats.learnedLines,
                total: stats.totalLines,
              })}
              {stats.dueLines > 0
                ? ` · ${t('openings.dueBadge', { count: stats.dueLines })}`
                : ''}
            </span>
          </div>
        </div>

        <div className="course-header__actions">
          {stats.dueLines > 0 && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setSearchParams({ mode: 'drill', scope: 'due' })}
            >
              <Target size={14} strokeWidth={1.75} />
              <span>{t('openings.drillDue', { count: stats.dueLines })}</span>
            </button>
          )}
          {learnNextTarget && (
            <button
              type="button"
              className={stats.dueLines > 0 ? 'btn btn-sm' : 'btn btn-primary btn-sm'}
              onClick={() =>
                setSearchParams({ mode: 'learn', line: learnNextTarget.line.id })
              }
            >
              <BookOpen size={14} strokeWidth={1.75} />
              <span>{t('openings.learnNext')}</span>
            </button>
          )}
          {stats.learnedLines > 0 && stats.dueLines === 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSearchParams({ mode: 'drill', scope: 'learned' })}
            >
              <Target size={14} strokeWidth={1.75} />
              <span>{t('openings.drillAllLearned')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Chapters & lines */}
      <div className="chapters-stack">
        {course.chapters.map((chapter, chapterIdx) => (
          <section key={chapter.id} className="chapter-block">
            <div className="chapter-block__header">
              <span className="chapter-block__num font-mono">
                {String(chapterIdx + 1).padStart(2, '0')}
              </span>
              <h2 className="chapter-block__title">{chapter.title[lang]}</h2>
              <span className="chapter-block__count font-mono">
                {t('openings.linesCount', { count: chapter.lines.length })}
              </span>
            </div>

            <ul className="lines-list">
              {chapter.lines.map((line) => {
                const card = cardsById.get(openingSrsCardId(course.id, line.id));
                const isDue = card ? isCardDue(card, now) : false;
                const isPassed = card ? card.repetitions >= 1 : false;
                const isUnlockedOnly =
                  card !== undefined && card.repetitions === 0 && !card.lastReviewedAt;
                const statusLabel = !card
                  ? t('openings.status.new')
                  : isUnlockedOnly
                    ? t('openings.status.readyToDrill')
                    : isDue
                      ? t('openings.status.due')
                      : t('openings.status.nextIn', {
                          interval: formatTimeUntilDue(card.dueAt, lang, now),
                        });

                const moveCount = Math.ceil(line.moves.length / 2);

                return (
                  <li key={line.id} className="line-row">
                    <div className="line-row__info">
                      <div className="line-row__title-row">
                        <span className="line-row__name">{line.name[lang]}</span>
                        {line.isGambit && (
                          <span className="line-row__tag">{t('openings.tag.gambit')}</span>
                        )}
                        {line.isTrap && (
                          <span className="line-row__tag line-row__tag--trap">
                            {t('openings.tag.trap')}
                          </span>
                        )}
                        {line.dubious && (
                          <span className="line-row__tag line-row__tag--risky">
                            {t('openings.tag.risky')}
                          </span>
                        )}
                      </div>
                      <div className="line-row__meta font-mono">
                        <span>{t('openings.movesCount', { count: moveCount })}</span>
                        <span>·</span>
                        <span
                          className={
                            isDue
                              ? 'line-row__status line-row__status--due'
                              : isPassed
                                ? 'line-row__status line-row__status--learned'
                                : 'line-row__status'
                          }
                        >
                          {statusLabel}
                        </span>
                      </div>
                    </div>

                    <div className="line-row__actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          setSearchParams({ mode: 'learn', line: line.id })
                        }
                      >
                        <BookOpen size={13} strokeWidth={1.75} />
                        <span>{t('openings.btn.learn')}</span>
                      </button>
                      <button
                        type="button"
                        className={isDue ? 'btn btn-sm btn-primary' : 'btn btn-sm'}
                        onClick={() =>
                          setSearchParams({ mode: 'drill', line: line.id })
                        }
                      >
                        <Target size={13} strokeWidth={1.75} />
                        <span>{t('openings.btn.drill')}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
