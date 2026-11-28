import { Loader2 } from 'lucide-react';
import { FigurineSan } from '../FigurineSan';
import { formatScoreChip, pvUciToSanList } from '../../engine/liveEngine';
import { useI18n } from '../../i18n/useI18n';
import type { PositionEval } from '../../engine/types';
import './EngineLinesPanel.css';

interface EngineLinesPanelProps {
  fen: string;
  positionEval: PositionEval | null;
  searching: boolean;
  onPlayUci: (uci: string) => void;
}

export function EngineLinesPanel({
  fen,
  positionEval,
  searching,
  onPlayUci,
}: EngineLinesPanelProps) {
  const { t } = useI18n();

  const lines = positionEval?.lines.slice(0, 3) ?? [];
  const depth = positionEval?.depth ?? 0;

  return (
    <section className="engine-lines" aria-label={t('review.btn.engineLines')}>
      <div className="engine-lines__header">
        <span className="engine-lines__title">{t('review.engine.title')}</span>
        <span className="engine-lines__meta font-mono">
          {searching && <Loader2 size={12} strokeWidth={1.75} className="games-spin" />}
          {depth > 0 ? (
            <span>{t('review.engine.depth', { depth })}</span>
          ) : (
            <span>{t('review.engine.thinking')}</span>
          )}
        </span>
      </div>

      {positionEval?.terminal === 'checkmate' ? (
        <p className="engine-lines__empty">{t('review.engine.terminalMate')}</p>
      ) : positionEval?.terminal === 'stalemate' || positionEval?.terminal === 'draw' ? (
        <p className="engine-lines__empty">{t('review.engine.terminalDraw')}</p>
      ) : lines.length === 0 ? (
        <p className="engine-lines__empty">{t('review.engine.thinking')}</p>
      ) : (
        <ul className="engine-lines__list">
          {lines.map((line, idx) => {
            const chip = formatScoreChip(line.score);
            const pvMoves = pvUciToSanList(fen, line.pv, 6);
            if (pvMoves.length === 0) return null;

            return (
              <li key={`${idx}-${line.uci}`} className="engine-lines__item">
                <button
                  type="button"
                  className="engine-lines__row"
                  onClick={() => onPlayUci(line.uci)}
                >
                  <span
                    className={`eval-chip eval-chip--${chip.side} eval-chip--sm font-mono`}
                  >
                    {chip.text}
                  </span>
                  <span className="engine-lines__pv font-mono">
                    {pvMoves.map((m, mIdx) => (
                      <span key={`${m.moveNumber}-${m.color}-${mIdx}`} className="engine-lines__token">
                        {m.showNumber && (
                          <span className="engine-lines__num">
                            {m.moveNumber}
                            {m.color === 'w' ? '.' : '…'}
                          </span>
                        )}
                        <FigurineSan san={m.san} color={m.color} />
                      </span>
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
