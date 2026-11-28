import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Target } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { COURSES } from '../training/courses';
import { useOpeningsProgress } from '../training/openingsProgress';
import './OpeningsPage.css';

export function OpeningsPage() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const { summary } = useOpeningsProgress();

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

      {/* Grid-free vertical list of courses */}
      <ul className="courses-list">
        {COURSES.map((course) => {
          const stats = summary.byCourse[course.id] ?? {
            courseId: course.id,
            totalLines: 0,
            learnedLines: 0,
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
                    <h2 className="course-row__title">{course.title[lang]}</h2>
                    <span className="course-row__side">
                      {course.side === 'w'
                        ? t('openings.sideWhite')
                        : t('openings.sideBlack')}
                    </span>
                    <span className="course-row__level">
                      {course.id === 'principles'
                        ? t('openings.level.beginner')
                        : t('openings.level.beginnerIntermediate')}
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
    </div>
  );
}
