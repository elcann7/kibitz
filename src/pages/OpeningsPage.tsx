import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Target } from 'lucide-react';
import type { Course } from '../data/courses/schema';
import { useI18n } from '../i18n/useI18n';
import { COURSES, getCourseLevelKey } from '../training/courses';
import { useOpeningsProgress } from '../training/openingsProgress';
import { dueRepertoire } from '../training/repertoire';
import './OpeningsPage.css';

type SideFilter = 'all' | 'w' | 'b';

export function OpeningsPage() {
  const [repertoireDue, setRepertoireDue] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void dueRepertoire().then((d) => {
      if (!cancelled) setRepertoireDue(d.length);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const { summary } = useOpeningsProgress();
  const [sideFilter, setSideFilter] = useState<SideFilter>('all');

  const whiteCourses = useMemo(() => COURSES.filter((c) => c.side === 'w'), []);
  const blackCourses = useMemo(() => COURSES.filter((c) => c.side === 'b'), []);

  const renderCourseList = (courses: readonly Course[]) => (
    <ul className="courses-list">
      {courses.map((course) => {
        const stats = summary.byCourse[course.id] ?? {
          courseId: course.id,
          totalLines: 0,
          learnedLines: 0,
          unlockedLines: 0,
          dueLines: 0,
        };
        const pct =
          stats.totalLines > 0
            ? Math.round((stats.learnedLines / stats.totalLines) * 100)
            : 0;

        return (
          <li key={course.id} className="course-row">
            <Link
              to={`/openings/${encodeURIComponent(course.id)}`}
              className="course-row__main"
            >
              <div className="course-row__top">
                <div className="course-row__title-group">
                  <span
                    className={
                      course.side === 'w'
                        ? 'side-swatch side-swatch--white'
                        : 'side-swatch side-swatch--black'
                    }
                    aria-hidden="true"
                  />
                  <h3 className="course-row__title">{course.title[lang]}</h3>
                  <span className="course-row__level">
                    {t(getCourseLevelKey(course))}
                  </span>
                </div>

                <div className="course-row__stats font-mono">
                  {stats.dueLines > 0 && (
                    <span className="course-row__due">
                      {t('openings.dueBadge', { count: stats.dueLines })}
                    </span>
                  )}
                  <span className="course-row__lines">
                    {t('openings.linesCount', { count: stats.totalLines })}
                  </span>
                  <ChevronRight
                    size={16}
                    strokeWidth={1.5}
                    className="course-row__chevron"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <p className="course-row__desc">{course.description[lang]}</p>

              <div className="course-row__progress">
                <div className="course-progress-track" aria-hidden="true">
                  <div
                    className="course-progress-fill"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="course-row__progress-text font-mono">
                  {t('openings.progressLabel', {
                    learned: stats.learnedLines,
                    total: stats.totalLines,
                  })}
                </span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="openings-page">
      <header className="openings-header">
        <div className="openings-header__titles">
          <h1 className="openings-header__title">{t('openings.title')}</h1>
          <p className="openings-header__subtitle">{t('openings.subtitle')}</p>
        </div>

        <div className="openings-due-box">
          <div className="openings-due-box__text">
            <span className="openings-due-box__label">{t('openings.dueTodayLabel')}</span>
            <span className="openings-due-box__count font-mono">
              {summary.totalDue > 0
                ? t('openings.dueTodayCount', { count: summary.totalDue })
                : t('openings.allCaughtUp')}
            </span>
          </div>
          {summary.totalDue > 0 && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => navigate('/openings/drill')}
            >
              <Target size={14} strokeWidth={1.75} />
              <span>{t('openings.drillDue', { count: summary.totalDue })}</span>
            </button>
          )}
        </div>
      </header>

      {/* Personal repertoire from the user's own games */}
      <button type="button" className="repertoire-entry" onClick={() => navigate('/openings/mine')}>
        <span className="repertoire-entry__text">
          <span className="repertoire-entry__title">{t('repertoire.card.title')}</span>
          <span className="repertoire-entry__sub">{t('repertoire.card.text')}</span>
        </span>
        <span className="repertoire-entry__cta">{t('repertoire.card.open', { due: repertoireDue })}</span>
      </button>

      {/* Side filter */}
      <div className="openings-toolbar">
        <div className="games-filters" role="tablist" aria-label={t('openings.title')}>
          {(
            [
              { id: 'all', label: t('openings.filter.all') },
              { id: 'w', label: `${t('openings.filter.white')} (${whiteCourses.length})` },
              { id: 'b', label: `${t('openings.filter.black')} (${blackCourses.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={sideFilter === item.id}
              className={
                sideFilter === item.id
                  ? 'games-filter-btn games-filter-btn--active'
                  : 'games-filter-btn'
              }
              onClick={() => setSideFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grouped course sections */}
      {(sideFilter === 'all' || sideFilter === 'w') && whiteCourses.length > 0 && (
        <section className="openings-side-section" aria-labelledby="openings-white-heading">
          <div className="openings-side-section__head">
            <span className="side-swatch side-swatch--white" aria-hidden="true" />
            <h2 id="openings-white-heading" className="openings-side-section__title">
              {t('openings.section.white')}
            </h2>
            <span className="openings-side-section__count font-mono">
              {whiteCourses.length}
            </span>
          </div>
          {renderCourseList(whiteCourses)}
        </section>
      )}

      {(sideFilter === 'all' || sideFilter === 'b') && blackCourses.length > 0 && (
        <section className="openings-side-section" aria-labelledby="openings-black-heading">
          <div className="openings-side-section__head">
            <span className="side-swatch side-swatch--black" aria-hidden="true" />
            <h2 id="openings-black-heading" className="openings-side-section__title">
              {t('openings.section.black')}
            </h2>
            <span className="openings-side-section__count font-mono">
              {blackCourses.length}
            </span>
          </div>
          {renderCourseList(blackCourses)}
        </section>
      )}
    </div>
  );
}
