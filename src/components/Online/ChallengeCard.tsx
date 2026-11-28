import type { ReactNode } from 'react';
import { Board } from '../Board';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import { formatTimeControl } from '../../online/clock';
import { checkStartPosition } from '../../online/position';
import type { ChallengeRow } from '../../online/types';
import './Online.css';

export interface ChallengeCardProps {
  challenge: ChallengeRow;
  /** The other player's username. */
  otherName: string;
  /** True when I received it (colours are then shown from my side). */
  incoming: boolean;
  actions?: ReactNode;
}

/**
 * Everything a player agrees to before a game starts: the exact start position,
 * the clock, the colours and whether move labels are shown during the game.
 */
export function ChallengeCard({ challenge: c, otherName, incoming, actions }: ChallengeCardProps) {
  const { t } = useI18n();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const valid = checkStartPosition(c.start_fen).ok;

  const myColor =
    c.from_color === 'random' ? 'random' : incoming ? (c.from_color === 'white' ? 'black' : 'white') : c.from_color;
  const tc = formatTimeControl(c.initial_sec, c.increment_sec) || t('online.tc.none');

  return (
    <article className="challenge-card">
      <div className="challenge-card__board">
        <Board
          fen={c.start_fen}
          orientation={myColor === 'black' ? 'black' : 'white'}
          interactive={false}
          movableColor="none"
          showCoordinates={false}
          boardTheme={boardTheme}
        />
      </div>
      <div className="challenge-card__body">
        <p className="challenge-card__title">
          {incoming ? t('online.challenge.from', { name: otherName }) : t('online.challenge.to', { name: otherName })}
        </p>
        <dl className="challenge-card__terms">
          <dt>{t('online.terms.position')}</dt>
          <dd>{c.custom ? t('online.terms.custom') : t('online.terms.standard')}</dd>
          <dt>{t('online.terms.clock')}</dt>
          <dd className="font-mono">{tc}</dd>
          <dt>{t('online.terms.youPlay')}</dt>
          <dd>{t(myColor === 'random' ? 'play.sideRandom' : myColor === 'white' ? 'common.white' : 'common.black')}</dd>
          <dt>{t('online.terms.labels')}</dt>
          <dd className={c.live_labels ? 'challenge-card__labels-on' : undefined}>
            {c.live_labels ? t('online.terms.labelsLive') : t('online.terms.labelsOff')}
          </dd>
        </dl>
        {c.custom && incoming && <p className="challenge-card__note">{t('online.challenge.checkBoard')}</p>}
        {!valid && <p className="challenge-card__note challenge-card__note--bad">{t('online.challenge.invalid')}</p>}
        {actions && <div className="challenge-card__actions">{actions}</div>}
      </div>
    </article>
  );
}
