import { Link, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n';
import './PlaceholderPages.css';

export function TodayPage() {
  const { t } = useI18n();

  const steps: ReadonlyArray<{ labelKey: TranslationKey; phase: number; to: string }> = [
    { labelKey: 'today.stepReview', phase: 2, to: '/games' },
    { labelKey: 'today.stepPuzzles', phase: 3, to: '/puzzles' },
    { labelKey: 'today.stepOpenings', phase: 4, to: '/openings' },
    { labelKey: 'today.stepMistakes', phase: 3, to: '/puzzles' },
  ];

  return (
    <div className="placeholder-page">
      <header className="placeholder-header">
        <h1 className="placeholder-header__title">{t('today.title')}</h1>
        <p className="placeholder-header__subtitle">{t('today.subtitle')}</p>
      </header>

      <div className="placeholder-goal">
        <div className="placeholder-goal__row">
          <span className="placeholder-goal__label">{t('today.goalLabel')}</span>
          <span className="placeholder-goal__numbers">600 → 1500</span>
        </div>
        <div className="placeholder-goal__track" aria-hidden="true">
          <div className="placeholder-goal__fill" />
        </div>
      </div>

      <ol className="placeholder-checklist">
        {steps.map((step, index) => (
          <li key={step.labelKey} className="placeholder-checklist__item">
            <div className="placeholder-checklist__left">
              <span className="placeholder-checklist__index">0{index + 1}</span>
              <Link to={step.to} className="placeholder-checklist__name">
                {t(step.labelKey)}
              </Link>
            </div>
            <span className="placeholder-meta">
              {t('common.comingInPhase', { phase: step.phase })}
            </span>
          </li>
        ))}
      </ol>

      <div className="placeholder-actions">
        <Link to="/dev/board" className="btn btn-primary">
          <span>{t('today.openBoardSandbox')}</span>
          <ArrowRight size={15} strokeWidth={1.75} />
        </Link>
        <Link to="/settings" className="btn">
          {t('nav.settings')}
        </Link>
      </div>
    </div>
  );
}

interface GenericPlaceholderProps {
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  phase: number;
  extraMeta?: string;
}

function GenericPlaceholder({ titleKey, subtitleKey, phase, extraMeta }: GenericPlaceholderProps) {
  const { t } = useI18n();
  return (
    <div className="placeholder-page">
      <header className="placeholder-header">
        <h1 className="placeholder-header__title">{t(titleKey)}</h1>
        <p className="placeholder-header__subtitle">{t(subtitleKey)}</p>
      </header>

      <section className="placeholder-panel">
        <span className="placeholder-meta">
          {t('common.comingInPhase', { phase })}
          {extraMeta ? ` · ${extraMeta}` : ''}
        </span>
      </section>
    </div>
  );
}

export function GamesPage() {
  return <GenericPlaceholder titleKey="games.title" subtitleKey="games.subtitle" phase={2} />;
}

export function ReviewPage() {
  const { id } = useParams<{ id?: string }>();
  return (
    <GenericPlaceholder
      titleKey="review.title"
      subtitleKey="review.subtitle"
      phase={2}
      extraMeta={id ? `#${id}` : undefined}
    />
  );
}

export function PuzzlesPage() {
  return <GenericPlaceholder titleKey="puzzles.title" subtitleKey="puzzles.subtitle" phase={3} />;
}

export function OpeningsPage() {
  return (
    <GenericPlaceholder titleKey="openings.title" subtitleKey="openings.subtitle" phase={4} />
  );
}

export function ProgressPage() {
  return (
    <GenericPlaceholder titleKey="progress.title" subtitleKey="progress.subtitle" phase={5} />
  );
}
