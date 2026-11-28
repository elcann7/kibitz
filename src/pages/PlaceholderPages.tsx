import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n';
import { ConnectAccountForm } from '../components/ConnectAccountForm';
import { PastePgnDialog } from '../components/PastePgnDialog';
import { computeDefaultTargetRating } from '../services/chesscom';
import './PlaceholderPages.css';

export function TodayPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const initialized = useAppStore((s) => s.initialized);
  const username = useAppStore((s) => s.settings.username);
  const rapidRating = useAppStore((s) => s.settings.chessComRapidRating);
  const storedTargetRating = useAppStore((s) => s.settings.targetRating);
  const [pgnOpen, setPgnOpen] = useState(false);

  const targetRating = storedTargetRating ?? computeDefaultTargetRating(rapidRating);
  const goalPct =
    typeof rapidRating === 'number' && rapidRating > 0 && targetRating > 0
      ? Math.max(4, Math.min(100, Math.round((rapidRating / targetRating) * 100)))
      : 0;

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

  const steps: ReadonlyArray<{ labelKey: TranslationKey; phase?: number; to: string }> = [
    { labelKey: 'today.stepReview', to: '/games' },
    { labelKey: 'today.stepPuzzles', to: '/puzzles' },
    { labelKey: 'today.stepOpenings', to: '/openings' },
    { labelKey: 'today.stepMistakes', to: '/puzzles?tab=mistakes' },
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
          <span className="placeholder-goal__numbers">
            {rapidRating ? `${rapidRating} → ${targetRating}` : `${targetRating}`}
          </span>
        </div>
        <div className="placeholder-goal__track" aria-hidden="true">
          <div className="placeholder-goal__fill" style={{ width: `${goalPct}%` }} />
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
            {step.phase ? (
              <span className="placeholder-meta">
                {t('common.comingInPhase', { phase: step.phase })}
              </span>
            ) : (
              <Link to={step.to} className="btn btn-sm btn-primary">
                {t('games.action.review')}
              </Link>
            )}
          </li>
        ))}
      </ol>

      <div className="placeholder-actions">
        <Link to="/games" className="btn btn-primary">
          <span>{t('nav.games')}</span>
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

export function ProgressPage() {
  return (
    <GenericPlaceholder titleKey="progress.title" subtitleKey="progress.subtitle" phase={5} />
  );
}
