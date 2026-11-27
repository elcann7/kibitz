import { useCallback, useMemo, useRef, useState } from 'react';
import { Chess, type Square as ChessSquare } from 'chess.js';
import { ArrowUpDown, RotateCcw, Undo2 } from 'lucide-react';
import {
  Board,
  type BoardArrow,
  type BoardSquareBadge,
  type LegalMoveTarget,
  type PromotionPiece,
  type Square,
} from '../components/Board';
import { ClassBadge } from '../components/ClassBadge';
import { playSound } from '../audio/sounds';
import { useI18n } from '../i18n/useI18n';
import type { MoveClass, PlayerColor } from '../types/models';
import './DevBoardPage.css';

const PROMOTION_TEST_FEN = '4k3/P7/8/8/8/8/7p/4K3 w - - 0 1';
const CASTLING_TEST_FEN = 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 4 8';

const ALL_CLASSES: readonly MoveClass[] = [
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

interface GameSnapshot {
  fen: string;
  turn: 'w' | 'b';
  inCheck: boolean;
  isCheckmate: boolean;
  isDraw: boolean;
  isGameOver: boolean;
  checkSquare: Square | null;
  history: string[];
  lastMove: { from: Square; to: Square } | null;
}

function findKingInCheckSquare(game: Chess): Square | null {
  if (!game.inCheck()) return null;
  const turn = game.turn();
  const board = game.board();
  for (let r = 0; r < 8; r += 1) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < 8; c += 1) {
      const cell = row[c];
      if (cell && cell.type === 'k' && cell.color === turn) {
        return cell.square as Square;
      }
    }
  }
  return null;
}

function readSnapshot(game: Chess): GameSnapshot {
  const verbose = game.history({ verbose: true });
  const last = verbose[verbose.length - 1];
  return {
    fen: game.fen(),
    turn: game.turn(),
    inCheck: game.inCheck(),
    isCheckmate: game.isCheckmate(),
    isDraw: game.isDraw(),
    isGameOver: game.isGameOver(),
    checkSquare: findKingInCheckSquare(game),
    history: verbose.map((m) => m.san),
    lastMove: last ? { from: last.from as Square, to: last.to as Square } : null,
  };
}

export function DevBoardPage() {
  const { t } = useI18n();
  const chessRef = useRef<Chess | null>(null);

  const getGame = useCallback(() => {
    if (!chessRef.current) {
      chessRef.current = new Chess();
    }
    return chessRef.current;
  }, []);

  const [snapshot, setSnapshot] = useState<GameSnapshot>(() => readSnapshot(new Chess()));
  const [orientation, setOrientation] = useState<PlayerColor>('white');
  const [showSampleArrows, setShowSampleArrows] = useState(false);
  const [showCoordinates, setShowCoordinates] = useState(true);
  const [badgeClass, setBadgeClass] = useState<MoveClass | 'none'>('none');
  const [badgeTick, setBadgeTick] = useState(0);

  const syncFromChess = useCallback(() => {
    setSnapshot(readSnapshot(getGame()));
  }, [getGame]);

  const getLegalMoves = useCallback(
    (square: Square): LegalMoveTarget[] => {
      const moves = getGame().moves({
        square: square as ChessSquare,
        verbose: true,
      });

      const deduped = new Map<Square, LegalMoveTarget>();
      for (const m of moves) {
        const to = m.to as Square;
        const existing = deduped.get(to);
        const isCapture = Boolean(m.captured);
        const isPromotion = Boolean(m.promotion);
        if (!existing) {
          deduped.set(to, { to, capture: isCapture, promotion: isPromotion });
        } else {
          existing.capture = existing.capture || isCapture;
          existing.promotion = existing.promotion || isPromotion;
        }
      }
      return Array.from(deduped.values());
    },
    [getGame],
  );

  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece): boolean => {
      const game = getGame();
      try {
        const result = game.move({
          from: from as ChessSquare,
          to: to as ChessSquare,
          promotion,
        });
        if (!result) return false;

        syncFromChess();
        setBadgeTick((n) => n + 1);

        if (game.isCheckmate()) {
          playSound('success');
        } else if (game.inCheck()) {
          playSound('check');
        } else if (result.captured) {
          playSound('capture');
        } else {
          playSound('move');
        }
        return true;
      } catch {
        return false;
      }
    },
    [getGame, syncFromChess],
  );

  const handleUndo = () => {
    getGame().undo();
    syncFromChess();
  };

  const handleReset = () => {
    getGame().reset();
    syncFromChess();
  };

  const handleLoadFen = (targetFen: string) => {
    getGame().load(targetFen);
    syncFromChess();
  };

  const sampleArrows = useMemo<BoardArrow[]>(() => {
    if (!showSampleArrows) return [];
    if (snapshot.lastMove) {
      return [
        { from: snapshot.lastMove.from, to: snapshot.lastMove.to, variant: 'played' },
        { from: 'e2', to: 'e4', variant: 'best' },
      ];
    }
    return [
      { from: 'g1', to: 'f3', variant: 'played' },
      { from: 'e2', to: 'e4', variant: 'best' },
    ];
  }, [snapshot.lastMove, showSampleArrows]);

  const activeBadge = useMemo<BoardSquareBadge | null>(() => {
    if (badgeClass === 'none') return null;
    return {
      square: snapshot.lastMove?.to ?? 'e4',
      classification: badgeClass,
      animateKey: `${badgeClass}-${badgeTick}`,
    };
  }, [badgeClass, badgeTick, snapshot.lastMove]);

  const turnLabel = snapshot.turn === 'w' ? t('common.white') : t('common.black');
  const statusLabel = snapshot.isCheckmate
    ? t('devBoard.statusCheckmate')
    : snapshot.isDraw
      ? t('devBoard.statusDraw')
      : snapshot.inCheck
        ? t('devBoard.statusCheck')
        : t('devBoard.statusPlaying');

  const movePairs = useMemo(() => {
    const pairs: Array<{ num: number; white: string; black?: string }> = [];
    for (let i = 0; i < snapshot.history.length; i += 2) {
      pairs.push({
        num: i / 2 + 1,
        white: snapshot.history[i] ?? '',
        black: snapshot.history[i + 1],
      });
    }
    return pairs;
  }, [snapshot.history]);

  return (
    <div className="dev-board-page">
      <div className="dev-board-stage">
        <Board
          fen={snapshot.fen}
          orientation={orientation}
          movableColor={
            snapshot.isGameOver ? 'none' : snapshot.turn === 'w' ? 'white' : 'black'
          }
          getLegalMoves={getLegalMoves}
          lastMove={snapshot.lastMove}
          checkSquare={snapshot.checkSquare}
          arrows={sampleArrows}
          badge={activeBadge}
          showCoordinates={showCoordinates}
          onMove={handleMove}
        />
      </div>

      <aside className="dev-board-panel">
        <div className="dev-board-panel__header">
          <h1 className="dev-board-panel__title">{t('devBoard.title')}</h1>
          <p className="dev-board-panel__subtitle">{t('devBoard.subtitle')}</p>
        </div>

        <div className="dev-board-status">
          <div className="dev-board-stat">
            <span className="dev-board-stat__label">{t('devBoard.turn')}</span>
            <span className="dev-board-stat__value">{turnLabel}</span>
          </div>
          <div className="dev-board-stat">
            <span className="dev-board-stat__label">{t('devBoard.status')}</span>
            <span className="dev-board-stat__value">{statusLabel}</span>
          </div>
        </div>

        <div className="dev-board-controls">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
          >
            <ArrowUpDown size={14} strokeWidth={1.5} />
            <span>{t('common.flip')}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleUndo}
            disabled={snapshot.history.length === 0}
          >
            <Undo2 size={14} strokeWidth={1.5} />
            <span>{t('common.undo')}</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleReset}>
            <RotateCcw size={14} strokeWidth={1.5} />
            <span>{t('common.reset')}</span>
          </button>
        </div>

        <div className="dev-board-controls">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => handleLoadFen(PROMOTION_TEST_FEN)}
          >
            {t('devBoard.loadPromotion')}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => handleLoadFen(CASTLING_TEST_FEN)}
          >
            {t('devBoard.loadCastling')}
          </button>
          <button
            type="button"
            className={showSampleArrows ? 'btn btn-sm btn-primary' : 'btn btn-sm'}
            onClick={() => setShowSampleArrows((v) => !v)}
          >
            {t('devBoard.toggleArrows')}
          </button>
          <button
            type="button"
            className={showCoordinates ? 'btn btn-sm btn-primary' : 'btn btn-sm'}
            onClick={() => setShowCoordinates((v) => !v)}
          >
            {t('devBoard.coordinates')}
          </button>
        </div>

        <div className="dev-board-field">
          <label htmlFor="dev-badge-select" className="dev-board-field__label">
            {t('devBoard.badgePreview')}
          </label>
          <select
            id="dev-badge-select"
            className="select"
            value={badgeClass}
            onChange={(e) => {
              setBadgeClass(e.target.value as MoveClass | 'none');
              setBadgeTick((n) => n + 1);
            }}
          >
            <option value="none">{t('devBoard.badgeNone')}</option>
            {ALL_CLASSES.map((cls) => (
              <option key={cls} value={cls}>
                {t(`class.${cls}`)}
              </option>
            ))}
          </select>

          <div className="dev-board-badges-row" aria-label="Classification badge set">
            {ALL_CLASSES.map((cls) => (
              <ClassBadge key={cls} classification={cls} size="list" />
            ))}
          </div>
        </div>

        <div className="dev-board-moves">
          <span className="dev-board-field__label">{t('devBoard.moves')}</span>
          {movePairs.length === 0 ? (
            <p className="dev-board-moves__empty">{t('devBoard.noMoves')}</p>
          ) : (
            <div className="dev-board-moves__list">
              {movePairs.map((pair) => (
                <div key={pair.num} style={{ display: 'contents' }}>
                  <span className="dev-board-moves__num">{pair.num}.</span>
                  <span>{pair.white}</span>
                  <span>{pair.black ?? ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
