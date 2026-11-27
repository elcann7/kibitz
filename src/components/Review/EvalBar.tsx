import { formatScore, positionWinWhite } from '../../engine/winprob';
import type { PositionEval } from '../../engine/types';
import type { PlayerColor } from '../../types/models';
import './EvalBar.css';

interface EvalBarProps {
  positionEval: PositionEval | null;
  orientation: PlayerColor;
}

function getEvalLabel(pe: PositionEval | null): { text: string; whiteWinning: boolean } {
  if (!pe) return { text: '0.0', whiteWinning: true };
  if (pe.terminal === 'checkmate') {
    const winW = positionWinWhite(pe);
    return { text: '#', whiteWinning: winW >= 50 };
  }
  if (pe.terminal === 'stalemate' || pe.terminal === 'draw') {
    return { text: '0.0', whiteWinning: true };
  }
  const best = pe.lines[0];
  if (!best) return { text: '0.0', whiteWinning: true };

  const whiteWinning =
    best.score.type === 'mate' ? best.score.value > 0 : best.score.value >= 0;

  if (best.score.type === 'mate') {
    return { text: formatScore(best.score), whiteWinning };
  }
  const abs = Math.abs(best.score.value / 100);
  const text = abs >= 10 ? abs.toFixed(0) : abs.toFixed(1);
  const signed = best.score.value > 0 ? `+${text}` : best.score.value < 0 ? `−${text}` : '0.0';
  return { text: signed, whiteWinning };
}

export function EvalBar({ positionEval, orientation }: EvalBarProps) {
  const winWhitePct = positionEval ? positionWinWhite(positionEval) : 50;
  // Clamp slightly so both sides remain visible unless mate/terminal
  const isMate =
    positionEval?.terminal === 'checkmate' || positionEval?.lines[0]?.score.type === 'mate';
  const whiteFillPct = isMate ? winWhitePct : Math.max(4, Math.min(96, winWhitePct));

  const { text, whiteWinning } = getEvalLabel(positionEval);

  // When White is at the bottom, White fill grows from bottom; when Black is at bottom, from top.
  const whiteAtBottom = orientation === 'white';
  const labelOnWhite = whiteWinning;
  const labelAtTop = whiteAtBottom ? !labelOnWhite : labelOnWhite;

  return (
    <div
      className="eval-bar"
      role="meter"
      aria-label="Evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(winWhitePct)}
    >
      <div
        className={
          whiteAtBottom
            ? 'eval-bar__white eval-bar__white--bottom'
            : 'eval-bar__white eval-bar__white--top'
        }
        style={{ height: `${whiteFillPct.toFixed(1)}%` }}
      />
      <div className="eval-bar__midline" aria-hidden="true" />
      <span
        className={[
          'eval-bar__label font-mono',
          labelAtTop ? 'eval-bar__label--top' : 'eval-bar__label--bottom',
          labelOnWhite ? 'eval-bar__label--on-white' : 'eval-bar__label--on-black',
        ].join(' ')}
      >
        {text}
      </span>
    </div>
  );
}
