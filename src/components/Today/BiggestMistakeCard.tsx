import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Board, type BoardArrow, type Square } from '../Board';
import { ClassBadge } from '../ClassBadge';
import { db } from '../../db';
import { filterGamesForAccount } from '../../services/accountGames';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import { sanOf } from '../../coach/board-utils';
import type { AnalysedMoveRecord, GameRecord } from '../../types/models';

interface Found {
  game: GameRecord;
  move: AnalysedMoveRecord;
  bestSan: string;
}

const BAD = new Set(['blunder', 'mistake', 'miss', 'inaccuracy']);

/** The user's costliest move in their most recent analysed game, as a small board. */
export function BiggestMistakeCard() {
  const { t } = useI18n();
  const username = useAppStore((s) => s.settings.username);
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const [found, setFound] = useState<Found | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const games = filterGamesForAccount(await db.games.orderBy('endTime').reverse().toArray(), username);
      for (const game of games) {
        if (game.status !== 'ready') continue;
        const analysis = await db.analyses.get(game.id);
        if (!analysis) continue;
        const mine = analysis.moves.filter(
          (m) => BAD.has(m.classification) && (game.source === 'pgn' || m.color === game.playerColor),
        );
        if (mine.length === 0) continue;
        const worst = mine.reduce((a, b) => (b.result.loss > a.result.loss ? b : a));
        const bestSan = worst.result.bestUci ? sanOf(worst.fenBefore, worst.result.bestUci) : '';
        if (!cancelled) setFound({ game, move: worst, bestSan });
        return;
      }
      if (!cancelled) setFound(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  if (found === undefined) return null;
  if (found === null) {
    return (
      <section className="today-aside-card">
        <h2 className="today-aside-card__title">{t('today.mistake.title')}</h2>
        <p className="today-aside-card__text">{t('today.mistake.empty')}</p>
      </section>
    );
  }

  const { game, move, bestSan } = found;
  const arrows: BoardArrow[] = [{ from: move.uci.slice(0, 2) as Square, to: move.uci.slice(2, 4) as Square, variant: 'played' }];
  if (move.result.bestUci) {
    arrows.push({ from: move.result.bestUci.slice(0, 2) as Square, to: move.result.bestUci.slice(2, 4) as Square, variant: 'best' });
  }

  return (
    <section className="today-aside-card">
      <h2 className="today-aside-card__title">{t('today.mistake.title')}</h2>
      <p className="today-aside-card__text">
        {t('today.mistake.vs', { opponent: game.opponentUsername, opening: game.openingName ?? '—' })}
      </p>
      <div className="today-aside-card__board">
        <Board
          fen={move.fenBefore}
          orientation={move.color}
          interactive={false}
          movableColor="none"
          arrows={arrows}
          boardTheme={boardTheme}
        />
      </div>
      <p className="today-aside-card__verdict">
        <ClassBadge classification={move.classification} size="list" />
        <span>
          {t('today.mistake.verdict', { n: move.moveNumber, san: move.san, best: bestSan })}
        </span>
      </p>
      <Link className="btn btn-sm btn-primary" to={`/review/${encodeURIComponent(game.id)}`}>
        {t('today.mistake.open')}
      </Link>
    </section>
  );
}
