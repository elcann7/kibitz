import { ArrowLeft, ArrowRight, RotateCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CLASS_LABEL } from '../../coach/explain';
import { formatPlayerRating } from '../../data/bots';
import { ClassBadge } from '../ClassBadge';
import { AnalysisModePicker } from '../AnalysisModePicker';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import type { Classification } from '../../engine/types';
import type { AnalysisRecord, GameRecord } from '../../types/models';
import './ReviewSummary.css';

interface ReviewSummaryProps {
  game: GameRecord;
  analysis: AnalysisRecord;
  onStartReview: () => void;
  onReanalyse: () => void;
}

const CLASS_ORDER: readonly Classification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

function formatAcc(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(1);
}

export function ReviewSummary({
  game,
  analysis,
  onStartReview,
  onReanalyse,
}: ReviewSummaryProps) {
  const { t } = useI18n();
  const activeVariant = useAppStore((s) => s.settings.engineVariant ?? 'lite');
  const whiteRatingText = formatPlayerRating(game.whiteRating, game.whiteRatingLabel);
  const blackRatingText = formatPlayerRating(game.blackRating, game.blackRatingLabel);
  const analysisVariant = analysis.engineVariant ?? 'lite';
  const canUpgradeToDeep = activeVariant === 'full' && analysisVariant !== 'full';

  return (
    <div className="review-summary">
      <div className="review-summary__top">
        <Link to="/games" className="review-summary__back">
          <ArrowLeft size={15} strokeWidth={1.5} />
          <span>{t('review.backToGames')}</span>
        </Link>
        <span className="review-summary__depth font-mono">
          {t(
            analysisVariant === 'full' ? 'review.engineTag.full' : 'review.engineTag.lite',
            { depth: analysis.depth },
          )}
        </span>
      </div>

      <header className="review-summary__header">
        <h1 className="review-summary__title">{t('review.summaryTitle')}</h1>
        {analysis.openingName && (
          <p className="review-summary__opening">
            {analysis.openingEco ? (
              <span className="font-mono review-summary__eco">{analysis.openingEco}</span>
            ) : null}
            <span>{analysis.openingName}</span>
          </p>
        )}
      </header>

      {/* Both players with accuracy in boxed Plex Mono numbers (no fake game ratings) */}
      <section className="review-summary__accuracies" aria-label={t('review.accuracy')}>
        <div
          className={
            game.playerColor === 'white'
              ? 'review-summary__side review-summary__side--you'
              : 'review-summary__side'
          }
        >
          <div className="review-summary__player-row">
            <span className="side-swatch side-swatch--white" aria-hidden="true" />
            <span className="review-summary__player-name">{game.whiteUsername}</span>
            {whiteRatingText && (
              <span className="review-summary__player-rating font-mono">
                {whiteRatingText}
              </span>
            )}
          </div>
          <div className="review-summary__acc-box review-summary__acc-box--white font-mono">
            <span>{formatAcc(analysis.whiteAccuracy)}</span>
          </div>
          <div className="review-summary__acc-label">{t('review.accuracy')}</div>
        </div>

        <div
          className={
            game.playerColor === 'black'
              ? 'review-summary__side review-summary__side--you'
              : 'review-summary__side'
          }
        >
          <div className="review-summary__player-row">
            <span className="side-swatch side-swatch--black" aria-hidden="true" />
            <span className="review-summary__player-name">{game.blackUsername}</span>
            {blackRatingText && (
              <span className="review-summary__player-rating font-mono">
                {blackRatingText}
              </span>
            )}
          </div>
          <div className="review-summary__acc-box review-summary__acc-box--black font-mono">
            <span>{formatAcc(analysis.blackAccuracy)}</span>
          </div>
          <div className="review-summary__acc-label">{t('review.accuracy')}</div>
        </div>
      </section>

      {/* Counts table per class with ClassBadge */}
      <section className="review-summary__counts">
        <table className="summary-table">
          <thead>
            <tr>
              <th className="summary-table__col-side">{t('common.white')}</th>
              <th className="summary-table__col-class" aria-label="Classification" />
              <th className="summary-table__col-side">{t('common.black')}</th>
            </tr>
          </thead>
          <tbody>
            {CLASS_ORDER.map((cls) => {
              const wCount = analysis.whiteCounts[cls] ?? 0;
              const bCount = analysis.blackCounts[cls] ?? 0;
              return (
                <tr key={cls} className="summary-table__row">
                  <td
                    className={
                      wCount > 0
                        ? `summary-table__num summary-table__num--${cls} font-mono`
                        : 'summary-table__num summary-table__num--zero font-mono'
                    }
                  >
                    {wCount}
                  </td>
                  <td className="summary-table__class-cell">
                    <ClassBadge classification={cls} size="list" />
                    <span className="summary-table__class-name">{CLASS_LABEL[cls]}</span>
                  </td>
                  <td
                    className={
                      bCount > 0
                        ? `summary-table__num summary-table__num--${cls} font-mono`
                        : 'summary-table__num summary-table__num--zero font-mono'
                    }
                  >
                    {bCount}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="review-summary__engine" aria-label={t('engine.mode.label')}>
        <AnalysisModePicker />
      </section>

      <div className="review-summary__actions">
        <button
          type="button"
          className="btn btn-primary review-summary__start-btn"
          onClick={onStartReview}
        >
          <span>{t('review.startReview')}</span>
          <ArrowRight size={15} strokeWidth={1.75} />
        </button>

        <button type="button" className="btn" onClick={onReanalyse}>
          <RotateCw size={14} strokeWidth={1.5} />
          <span>
            {canUpgradeToDeep ? t('engine.mode.deepReanalyse') : t('review.reanalyse')}
          </span>
        </button>
      </div>
    </div>
  );
}
