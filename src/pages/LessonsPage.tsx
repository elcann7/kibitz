import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/useI18n';
import { ENDGAMES, LESSONS, endgameProgressId, loadLessonProgress } from '../training/lessons';
import type { LessonProgressRecord } from '../db';
import './LessonsPage.css';

type Tab = 'opening' | 'tactics' | 'endgames';

/** Lessons hub: opening lessons, tactics lessons and endgame drills, with progress. */
export function LessonsPage() {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<Tab>('opening');
  const [progress, setProgress] = useState<Map<string, LessonProgressRecord>>(new Map());

  useEffect(() => {
    let cancelled = false;
    void loadLessonProgress().then((p) => {
      if (!cancelled) setProgress(p);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const lessons = useMemo(() => LESSONS.filter((l) => l.category === (tab === 'tactics' ? 'tactics' : 'opening')), [tab]);
  const groups = useMemo(() => {
    if (tab !== 'opening') return [{ key: 'all', title: '', items: lessons }];
    return [
      { key: 'w', title: t('lessons.forWhite'), items: lessons.filter((l) => l.side !== 'b') },
      { key: 'b', title: t('lessons.forBlack'), items: lessons.filter((l) => l.side === 'b') },
    ];
  }, [lessons, t, tab]);

  const endgameGroups = useMemo(() => {
    const cats = ['checkmates', 'pawn', 'minor', 'rook', 'queen'] as const;
    return cats.map((c) => ({ key: c, title: t(`lessons.endgame.${c}`), items: ENDGAMES.filter((e) => e.category === c) }));
  }, [t]);

  return (
    <div className="lessons-page">
      <header className="lessons-header">
        <h1 className="lessons-header__title">{t('lessons.title')}</h1>
        <p className="lessons-header__subtitle">{t('lessons.subtitle')}</p>
      </header>

      <div className="games-filters lessons-tabs" role="tablist">
        {(['opening', 'tactics', 'endgames'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? 'games-filter-btn games-filter-btn--active' : 'games-filter-btn'}
            onClick={() => setTab(id)}
          >
            {t(`lessons.tab.${id}`)}
          </button>
        ))}
      </div>

      {tab !== 'endgames' &&
        groups.map((g) => (
          <section key={g.key} className="lessons-group">
            {g.title && <h2 className="lessons-group__title">{g.title}</h2>}
            <ul className="lessons-list">
              {g.items.map((l) => {
                const solved = progress.get(l.id)?.solved.length ?? 0;
                const total = l.challenges.length;
                return (
                  <li key={l.id}>
                    <Link to={`/lessons/${l.id}`} className="lessons-row">
                      <span className="lessons-row__main">
                        <span className="lessons-row__title">{l.title[lang]}</span>
                        <span className="lessons-row__meta">
                          {t(`lessons.level.${l.level}`)} · {t('lessons.challenges', { n: total })}
                        </span>
                      </span>
                      <span className="lessons-row__progress font-mono">
                        <span className="lessons-bar" aria-hidden="true">
                          <span style={{ width: `${total ? (solved / total) * 100 : 0}%` }} />
                        </span>
                        {solved}/{total}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

      {tab === 'endgames' &&
        endgameGroups.map((g) =>
          g.items.length === 0 ? null : (
            <section key={g.key} className="lessons-group">
              <h2 className="lessons-group__title">{g.title}</h2>
              <ul className="lessons-list">
                {g.items.map((e) => {
                  const done = progress.has(endgameProgressId(e.id));
                  return (
                    <li key={e.id}>
                      <Link to={`/lessons/endgame/${e.id}`} className="lessons-row">
                        <span className="lessons-row__main">
                          <span className="lessons-row__title">{e.title[lang]}</span>
                          <span className="lessons-row__meta">
                            {t(`lessons.level.${e.level}`)} · {t(`lessons.goal.${e.goal}`)}
                          </span>
                        </span>
                        <span className={done ? 'lessons-done lessons-done--yes' : 'lessons-done'}>
                          {done ? t('lessons.done') : t('lessons.todo')}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ),
        )}
    </div>
  );
}
