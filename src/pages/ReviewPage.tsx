import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { liveQuery } from 'dexie';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  BarChart2,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Compass,
  Loader2,
  Play,
  Repeat,
  RotateCcw,
  Square as StopIcon,
} from 'lucide-react';
import { db } from '../db';
import { explain } from '../coach/explain';
import { analysisQueue, type QueueSnapshot } from '../engine/analysisQueue';
import { quickCheckEngine } from '../engine/stockfish';
import { forColor, positionWinWhite, winWhite } from '../engine/winprob';
import { playSound } from '../audio/sounds';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { Board, type BoardArrow, type LegalMoveTarget, type PromotionPiece, type Square } from '../components/Board';
import { ClassBadge } from '../components/ClassBadge';
import { EvalBar } from '../components/Review/EvalBar';
import { EvalGraph } from '../components/Review/EvalGraph';
import { ReviewSummary } from '../components/Review/ReviewSummary';
import type { AnalysedMoveRecord, AnalysisRecord, GameRecord, PlayerColor } from '../types/models';
import './ReviewPage.css';

interface RetryState {
  active: boolean;
  checking: boolean;
  status: 'idle' | 'success' | 'fail';
  triedSan?: string;
  triedMove?: { from: Square; to: Square };
  displayFen?: string;
  lossPct?: number;
}

const INITIAL_RETRY: RetryState = {
  active: false,
  checking: false,
  status: 'idle',
};

const EMPTY_MOVES: readonly AnalysedMoveRecord[] = [];

function sameUci(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return (
    a.length !== b.length &&
    a.slice(0, 4) === b.slice(0, 4) &&
    (a[4] ?? 'q') === (b[4] ?? 'q')
  );
}

function uciToSquares(uci: string | null | undefined): { from: Square; to: Square } | null {
  if (!uci || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
  };
}

function findCheckedKingSquare(fen: string): Square | null {
  try {
    const chess = new Chess(fen);
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === turn) {
          return cell.square as Square;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function playMoveFeedbackSound(san: string): void {
  if (san.endsWith('#') || san.endsWith('+')) {
    playSound('check');
  } else if (san.includes('x')) {
    playSound('capture');
  } else {
    playSound('move');
  }
}

export function ReviewPage() {
  const { id: rawId } = useParams<{ id?: string }>();
  const gameId = rawId ? decodeURIComponent(rawId) : undefined;
  return <ReviewPageInner key={gameId ?? '__none__'} gameId={gameId} />;
}

function ReviewPageInner({ gameId }: { gameId: string | undefined }) {
  const navigate = useNavigate();
  const { t, lang } = useI18n();

  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const engineDepth = useAppStore((s) => s.settings.engineDepth);
  const engineThreads = useAppStore((s) => s.settings.engineThreads);

  const [game, setGame] = useState<GameRecord | null | undefined>(undefined);
  const [analysis, setAnalysis] = useState<AnalysisRecord | null | undefined>(undefined);
  const [queueSnap, setQueueSnap] = useState<QueueSnapshot>(() => analysisQueue.getSnapshot());

  // Summary shown first once analysis is ready (SPEC §6.3)
  const [view, setView] = useState<'summary' | 'review'>('summary');
  const [plyIndex, setPlyIndex] = useState<number>(0);
  const [orientationOverride, setOrientationOverride] = useState<PlayerColor | null>(null);
  const [showBest, setShowBest] = useState<boolean>(false);
  const [retry, setRetry] = useState<RetryState>(INITIAL_RETRY);

  const retryAbortRef = useRef<AbortController | null>(null);
  const movesListRef = useRef<HTMLDivElement | null>(null);

  // If /review without :id, redirect to latest ready game if any
  useEffect(() => {
    if (gameId) return;
    let cancelled = false;
    void db.games
      .orderBy('endTime')
      .reverse()
      .toArray()
      .then((list) => {
        if (cancelled) return;
        const target = list.find((g) => g.status === 'ready') ?? list[0];
        if (target) {
          navigate(`/review/${encodeURIComponent(target.id)}`, { replace: true });
        } else {
          setGame(null);
          setAnalysis(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [gameId, navigate]);

  // Subscribe to GameRecord + AnalysisRecord in Dexie
  useEffect(() => {
    if (!gameId) return;
    const gameSub = liveQuery(() => db.games.get(gameId)).subscribe({
      next: (g) => setGame(g ?? null),
      error: () => setGame(null),
    });
    const analysisSub = liveQuery(() => db.analyses.get(gameId)).subscribe({
      next: (a) => setAnalysis(a ?? null),
      error: () => setAnalysis(null),
    });
    return () => {
      gameSub.unsubscribe();
      analysisSub.unsubscribe();
    };
  }, [gameId]);

  // Subscribe to queue progress
  useEffect(() => {
    return analysisQueue.subscribe(setQueueSnap);
  }, []);

  // Terminate quick check worker on unmount
  useEffect(() => {
    return () => {
      retryAbortRef.current?.abort();
      quickCheckEngine.terminate();
    };
  }, []);

  const moves = analysis?.moves ?? EMPTY_MOVES;
  const clampedPly =
    moves.length === 0 ? -1 : Math.max(-1, Math.min(moves.length - 1, plyIndex));
  const currentMove: AnalysedMoveRecord | null =
    clampedPly >= 0 ? (moves[clampedPly] ?? null) : null;

  const orientation: PlayerColor = orientationOverride ?? game?.playerColor ?? 'white';

  const cancelRetry = useCallback(() => {
    retryAbortRef.current?.abort();
    retryAbortRef.current = null;
    setRetry(INITIAL_RETRY);
  }, []);

  const goToPly = useCallback(
    (nextPly: number, withSound = true) => {
      cancelRetry();
      setShowBest(false);
      const bounded =
        moves.length === 0 ? -1 : Math.max(-1, Math.min(moves.length - 1, nextPly));
      setPlyIndex(bounded);
      if (withSound && bounded >= 0) {
        const move = moves[bounded];
        if (move) playMoveFeedbackSound(move.san);
      }
    },
    [cancelRetry, moves],
  );

  const toggleRetry = useCallback(() => {
    if (!currentMove) return;
    if (retry.active) {
      cancelRetry();
      return;
    }
    setShowBest(false);
    setRetry({
      active: true,
      checking: false,
      status: 'idle',
    });
  }, [cancelRetry, currentMove, retry.active]);

  const toggleFlip = useCallback(() => {
    setOrientationOverride((prev) => {
      const current = prev ?? game?.playerColor ?? 'white';
      return current === 'white' ? 'black' : 'white';
    });
  }, [game?.playerColor]);

  // Auto-scroll active move into view in move list
  useEffect(() => {
    if (view !== 'review' || clampedPly < 0) return;
    const btn = movesListRef.current?.querySelector<HTMLButtonElement>(
      `[data-ply="${clampedPly}"]`,
    );
    btn?.scrollIntoView({ block: 'nearest' });
  }, [clampedPly, view]);

  // Keyboard shortcuts (SPEC §6.3): ←/→, Home/End, b, r, f
  useEffect(() => {
    if (view !== 'review' || !analysis) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          goToPly(clampedPly - 1);
          break;
        case 'ArrowRight':
          event.preventDefault();
          goToPly(clampedPly + 1);
          break;
        case 'Home':
          event.preventDefault();
          goToPly(-1, false);
          break;
        case 'End':
          event.preventDefault();
          goToPly(moves.length - 1, false);
          break;
        case 'b':
        case 'B':
          event.preventDefault();
          setShowBest((prev) => !prev);
          break;
        case 'r':
        case 'R':
          event.preventDefault();
          toggleRetry();
          break;
        case 'f':
        case 'F':
          event.preventDefault();
          toggleFlip();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [analysis, clampedPly, goToPly, moves.length, toggleFlip, toggleRetry, view]);

  // Live coach explanation re-computed whenever language or move changes
  const explanation = useMemo(() => {
    if (!currentMove || !analysis) return null;
    return explain(
      currentMove.input,
      currentMove.result,
      lang,
      currentMove.openingName ?? analysis.openingName,
    );
  }, [analysis, currentMove, lang]);

  // Legal moves callback for Retry mode
  const getRetryLegalMoves = useCallback(
    (square: Square): LegalMoveTarget[] => {
      if (!retry.active || !currentMove) return [];
      const chess = new Chess(currentMove.input.fenBefore);
      const legal = chess.moves({ square, verbose: true });
      const seen = new Map<Square, LegalMoveTarget>();
      for (const m of legal) {
        const to = m.to as Square;
        if (!seen.has(to)) {
          seen.set(to, {
            to,
            capture: Boolean(m.captured),
            promotion: Boolean(m.promotion),
          });
        }
      }
      return [...seen.values()];
    },
    [currentMove, retry.active],
  );

  // Handle player move in Retry mode
  const handleRetryMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!retry.active || retry.checking || !currentMove) return;

      const chess = new Chess(currentMove.input.fenBefore);
      let applied;
      try {
        applied = chess.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return;
      }

      const tryUci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
      const fenAfterTry = chess.fen();
      const mover = currentMove.color === 'white' ? 'w' : 'b';

      // Fast path 1: matches engine best move or delivers checkmate
      if (sameUci(tryUci, currentMove.result.bestUci) || chess.isCheckmate()) {
        playSound('success');
        setRetry({
          active: true,
          checking: false,
          status: 'success',
          triedSan: applied.san,
          triedMove: { from, to },
          displayFen: fenAfterTry,
          lossPct: 0,
        });
        return;
      }

      // Fast path 2: matches already-evaluated second PV line
      const secondLine = currentMove.input.before.lines[1];
      if (secondLine && sameUci(tryUci, secondLine.uci)) {
        const winAfterTry = forColor(winWhite(secondLine.score), mover);
        const loss = Math.max(0, currentMove.result.winBefore - winAfterTry);
        if (loss <= 2) {
          playSound('success');
          setRetry({
            active: true,
            checking: false,
            status: 'success',
            triedSan: applied.san,
            triedMove: { from, to },
            displayFen: fenAfterTry,
            lossPct: loss,
          });
        } else {
          playSound('fail');
          setRetry({
            active: true,
            checking: false,
            status: 'fail',
            triedSan: applied.san,
            lossPct: loss,
          });
        }
        return;
      }

      // Quick engine evaluation of fenAfterTry
      retryAbortRef.current?.abort();
      const controller = new AbortController();
      retryAbortRef.current = controller;

      playMoveFeedbackSound(applied.san);
      setRetry({
        active: true,
        checking: true,
        status: 'idle',
        triedSan: applied.san,
        triedMove: { from, to },
        displayFen: fenAfterTry,
      });

      void quickCheckEngine
        .evaluate(fenAfterTry, {
          depth: Math.min(12, engineDepth),
          threads: engineThreads,
          multiPv: 1,
          useCache: true,
          signal: controller.signal,
        })
        .then((pe) => {
          if (controller.signal.aborted) return;
          const winAfterTry = forColor(positionWinWhite(pe), mover);
          const loss = Math.max(0, currentMove.result.winBefore - winAfterTry);
          if (loss <= 2) {
            playSound('success');
            setRetry({
              active: true,
              checking: false,
              status: 'success',
              triedSan: applied.san,
              triedMove: { from, to },
              displayFen: fenAfterTry,
              lossPct: loss,
            });
          } else {
            playSound('fail');
            setRetry({
              active: true,
              checking: false,
              status: 'fail',
              triedSan: applied.san,
              lossPct: loss,
            });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setRetry({
              active: true,
              checking: false,
              status: 'idle',
            });
          }
        });
    },
    [currentMove, engineDepth, engineThreads, retry.active, retry.checking],
  );

  // Move pairs for two-column move list
  const moveRows = useMemo(() => {
    const rows: Array<{
      moveNumber: number;
      white?: AnalysedMoveRecord;
      black?: AnalysedMoveRecord;
    }> = [];
    for (const move of moves) {
      const last = rows[rows.length - 1];
      if (move.color === 'white') {
        rows.push({ moveNumber: move.moveNumber, white: move });
      } else if (last && last.moveNumber === move.moveNumber && !last.black) {
        last.black = move;
      } else {
        rows.push({ moveNumber: move.moveNumber, black: move });
      }
    }
    return rows;
  }, [moves]);

  // --- Non-ready states ---
  if (game === undefined || analysis === undefined) {
    return (
      <div className="review-state">
        <Loader2 size={20} strokeWidth={1.75} className="games-spin" />
      </div>
    );
  }

  if (!game) {
    return (
      <div className="review-state">
        <p className="review-state__text">
          {gameId ? t('review.notFound') : t('review.noGamesYet')}
        </p>
        <Link to="/games" className="btn btn-primary">
          {t('review.backToGames')}
        </Link>
      </div>
    );
  }

  const isActive = queueSnap.activeGameId === game.id;
  const isQueued = queueSnap.queuedIds.includes(game.id);
  const liveProgress = queueSnap.progressByGameId[game.id] ?? game.analysisProgress;

  if (isActive || isQueued || game.status === 'analysing' || game.status === 'queued') {
    const pct = Math.max(0, Math.min(100, Math.round(liveProgress)));
    return (
      <div className="review-state">
        <div className="review-state__panel">
          <div className="review-state__title-row">
            <Loader2 size={18} strokeWidth={1.75} className="games-spin" />
            <h1 className="review-state__title">{t('review.analysingTitle')}</h1>
          </div>
          <p className="review-state__meta font-mono">
            {t('review.analysingMeta', { depth: engineDepth, progress: pct })}
          </p>
          <div className="review-progress-track" aria-hidden="true">
            <div className="review-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="review-state__actions">
            <button
              type="button"
              className="btn"
              onClick={() => void analysisQueue.cancel(game.id)}
            >
              <StopIcon size={13} strokeWidth={2} />
              <span>{t('games.action.cancel')}</span>
            </button>
            <Link to="/games" className="btn btn-ghost">
              {t('review.backToGames')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="review-state">
        <div className="review-state__panel">
          <h1 className="review-state__title">
            {game.whiteUsername} vs {game.blackUsername}
          </h1>
          <p className="review-state__text">{t('review.notAnalysedYet')}</p>
          <div className="review-state__actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void analysisQueue.enqueue(game.id, true)}
            >
              <Play size={14} strokeWidth={1.75} />
              <span>{t('review.startAnalysis')}</span>
            </button>
            <Link to="/games" className="btn">
              {t('review.backToGames')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // --- Summary View (first thing shown after analysis) ---
  if (view === 'summary') {
    return (
      <ReviewSummary
        game={game}
        analysis={analysis}
        onStartReview={() => {
          setView('review');
          setPlyIndex(moves.length > 0 ? 0 : -1);
          setShowBest(false);
          cancelRetry();
        }}
        onReanalyse={() => {
          void analysisQueue.enqueue(game.id, true);
        }}
      />
    );
  }

  // --- Interactive Review View ---
  const boardFen = (() => {
    if (retry.active && currentMove) {
      return retry.displayFen ?? currentMove.input.fenBefore;
    }
    return currentMove ? currentMove.fenAfter : analysis.initialFen;
  })();

  const displayedEval = (() => {
    if (retry.active && currentMove) {
      return currentMove.input.before;
    }
    return currentMove ? currentMove.input.after : analysis.initialEval;
  })();

  const lastMoveHighlight = (() => {
    if (retry.active) {
      if (retry.triedMove) return retry.triedMove;
      const prevMove = clampedPly > 0 ? moves[clampedPly - 1] : null;
      return prevMove ? uciToSquares(prevMove.uci) : null;
    }
    return currentMove ? uciToSquares(currentMove.uci) : null;
  })();

  const checkSquare = findCheckedKingSquare(boardFen);

  const arrows: BoardArrow[] = (() => {
    if (!currentMove) return [];
    const list: BoardArrow[] = [];
    const played = uciToSquares(currentMove.uci);
    const best = uciToSquares(currentMove.result.bestUci);
    const bestDiffers =
      best !== null && !sameUci(currentMove.result.bestUci, currentMove.uci);

    if (retry.active) {
      if ((showBest || retry.status === 'success') && best) {
        list.push({ from: best.from, to: best.to, variant: 'best' });
      }
      return list;
    }

    if (played) {
      list.push({ from: played.from, to: played.to, variant: 'played' });
    }

    // Best move arrow (accent): shown when "Show best" is active OR when the played move was not Best/Book/Great/Brilliant
    const moveWasNotBest =
      currentMove.classification !== 'best' &&
      currentMove.classification !== 'brilliant' &&
      currentMove.classification !== 'great' &&
      currentMove.classification !== 'book';

    if ((showBest || moveWasNotBest) && bestDiffers && best) {
      list.push({ from: best.from, to: best.to, variant: 'best' });
    } else if (showBest && best && !bestDiffers) {
      // Even when played === best, let "Show best" draw the accent arrow clearly
      list.push({ from: best.from, to: best.to, variant: 'best' });
    }

    return list;
  })();

  const boardBadge = (() => {
    if (retry.active || !currentMove) return null;
    const sq = uciToSquares(currentMove.uci);
    if (!sq) return null;
    return {
      square: sq.to,
      classification: currentMove.classification,
      animateKey: `${game.id}-${clampedPly}`,
    };
  })();

  const topPlayer =
    orientation === 'white'
      ? { name: game.blackUsername, rating: game.blackRating, acc: analysis.blackAccuracy, color: 'black' as const }
      : { name: game.whiteUsername, rating: game.whiteRating, acc: analysis.whiteAccuracy, color: 'white' as const };
  const bottomPlayer =
    orientation === 'white'
      ? { name: game.whiteUsername, rating: game.whiteRating, acc: analysis.whiteAccuracy, color: 'white' as const }
      : { name: game.blackUsername, rating: game.blackRating, acc: analysis.blackAccuracy, color: 'black' as const };

  return (
    <div className="review-page">
      {/* Compact top bar */}
      <div className="review-topbar">
        <div className="review-topbar__left">
          <Link to="/games" className="review-topbar__link">
            <ArrowLeft size={15} strokeWidth={1.5} />
            <span>{t('review.backToGames')}</span>
          </Link>
          {analysis.openingName && (
            <span className="review-topbar__opening" title={analysis.openingName}>
              {analysis.openingEco && (
                <span className="font-mono review-topbar__eco">{analysis.openingEco}</span>
              )}
              <span>{analysis.openingName}</span>
            </span>
          )}
        </div>

        <div className="review-topbar__actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              cancelRetry();
              setView('summary');
            }}
          >
            <BarChart2 size={14} strokeWidth={1.5} />
            <span>{t('review.showSummary')}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={toggleFlip}
            title={t('common.flip')}
          >
            <Repeat size={14} strokeWidth={1.5} />
            <span>{t('common.flip')}</span>
          </button>
        </div>
      </div>

      {/* Main layout: Eval bar + Board on left, Coach + Graph + Move list on right */}
      <div className="review-workspace">
        <div className="review-board-area">
          <div className="review-eval-col">
            <EvalBar positionEval={displayedEval} orientation={orientation} />
          </div>

          <div className="review-board-col">
            <div className="review-player-bar">
              <div className="review-player-bar__who">
                <span
                  className={
                    topPlayer.color === 'white'
                      ? 'side-swatch side-swatch--white'
                      : 'side-swatch side-swatch--black'
                  }
                  aria-hidden="true"
                />
                <span className="review-player-bar__name">{topPlayer.name}</span>
                {topPlayer.rating > 0 && (
                  <span className="review-player-bar__rating font-mono">
                    ({topPlayer.rating})
                  </span>
                )}
              </div>
              {topPlayer.acc !== null && (
                <span className="review-player-bar__acc font-mono">
                  {topPlayer.acc.toFixed(1)}%
                </span>
              )}
            </div>

            <div className="review-board-frame">
              <Board
                fen={boardFen}
                orientation={orientation}
                interactive={retry.active && !retry.checking && retry.status !== 'success'}
                movableColor={retry.active && currentMove ? currentMove.color : 'none'}
                getLegalMoves={retry.active ? getRetryLegalMoves : undefined}
                lastMove={lastMoveHighlight}
                checkSquare={checkSquare}
                arrows={arrows}
                badge={boardBadge}
                boardTheme={boardTheme}
                onMove={handleRetryMove}
              />
            </div>

            <div className="review-player-bar">
              <div className="review-player-bar__who">
                <span
                  className={
                    bottomPlayer.color === 'white'
                      ? 'side-swatch side-swatch--white'
                      : 'side-swatch side-swatch--black'
                  }
                  aria-hidden="true"
                />
                <span className="review-player-bar__name">{bottomPlayer.name}</span>
                {bottomPlayer.rating > 0 && (
                  <span className="review-player-bar__rating font-mono">
                    ({bottomPlayer.rating})
                  </span>
                )}
              </div>
              {bottomPlayer.acc !== null && (
                <span className="review-player-bar__acc font-mono">
                  {bottomPlayer.acc.toFixed(1)}%
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right panel: Coach -> Eval graph -> Move list */}
        <aside className="review-panel">
          {/* 1. Coach panel */}
          <section className="coach-card" aria-live="polite">
            {currentMove && explanation ? (
              <>
                <div className="coach-card__head">
                  <ClassBadge
                    key={`coach-${clampedPly}-${currentMove.classification}`}
                    classification={currentMove.classification}
                    size="summary"
                    animate
                  />
                  <div className="coach-card__titles">
                    <h2 className="coach-card__headline">{explanation.headline}</h2>
                    <span className="coach-card__ply-meta font-mono">
                      {currentMove.moveNumber}
                      {currentMove.color === 'white' ? '.' : '…'} {currentMove.san}
                    </span>
                  </div>
                </div>

                {retry.active ? (
                  <div
                    className={[
                      'coach-retry-box',
                      retry.status === 'success' ? 'coach-retry-box--success' : '',
                      retry.status === 'fail' ? 'coach-retry-box--fail' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {retry.checking ? (
                      <span className="coach-retry-box__row">
                        <Loader2 size={14} strokeWidth={1.75} className="games-spin" />
                        <span>{t('review.retry.checking')}</span>
                      </span>
                    ) : retry.status === 'success' ? (
                      <p className="coach-card__serif">
                        {t('review.retry.success', { san: retry.triedSan ?? '' })}
                      </p>
                    ) : retry.status === 'fail' ? (
                      <p className="coach-card__serif">
                        {t('review.retry.fail', {
                          san: retry.triedSan ?? '',
                          loss: Math.round(retry.lossPct ?? 0),
                        })}
                      </p>
                    ) : (
                      <p className="coach-card__serif">
                        {t('review.retry.prompt', { san: currentMove.san })}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="coach-card__body">
                    {explanation.sentences.map((s, i) => (
                      <p key={i} className="coach-card__serif">
                        {s}
                      </p>
                    ))}
                  </div>
                )}

                <div className="coach-card__actions">
                  <button
                    type="button"
                    className={showBest ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'}
                    onClick={() => setShowBest((prev) => !prev)}
                  >
                    <Compass size={14} strokeWidth={1.5} />
                    <span>
                      {showBest ? t('review.btn.hideBest') : t('review.btn.showBest')}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={retry.active ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'}
                    onClick={toggleRetry}
                  >
                    <RotateCcw size={14} strokeWidth={1.5} />
                    <span>
                      {retry.active ? t('review.btn.exitRetry') : t('review.btn.retry')}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm btn-primary coach-btn--next"
                    disabled={clampedPly >= moves.length - 1}
                    onClick={() => goToPly(clampedPly + 1)}
                  >
                    <span>{t('review.btn.next')}</span>
                    <ChevronRight size={14} strokeWidth={1.75} />
                  </button>
                </div>
              </>
            ) : (
              <div className="coach-card__start">
                <h2 className="coach-card__headline">{t('review.openingPosition')}</h2>
                <p className="coach-card__serif">{t('review.openingHint')}</p>
                <div className="coach-card__actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={moves.length === 0}
                    onClick={() => goToPly(0)}
                  >
                    <span>{t('review.btn.next')}</span>
                    <ChevronRight size={14} strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 2. Eval graph */}
          <section className="review-graph-section">
            <EvalGraph
              winsWhite={analysis.winsWhite}
              moves={moves}
              currentPly={clampedPly}
              onSelectPly={(p) => goToPly(p, false)}
              ariaLabel={t('review.graph.label')}
            />
          </section>

          {/* 3. Move list */}
          <section className="review-moves-section" aria-label={t('review.moves.label')}>
            <div ref={movesListRef} className="review-moves-list">
              {moveRows.map((row) => (
                <div key={row.moveNumber} className="move-row">
                  <span className="move-row__num font-mono">{row.moveNumber}.</span>

                  {row.white ? (
                    <button
                      data-ply={row.white.ply}
                      type="button"
                      className={
                        clampedPly === row.white.ply
                          ? 'move-cell move-cell--active font-mono'
                          : 'move-cell font-mono'
                      }
                      onClick={() => goToPly(row.white!.ply)}
                    >
                      <span className="move-cell__san">{row.white.san}</span>
                      <ClassBadge classification={row.white.classification} size="list" />
                    </button>
                  ) : (
                    <span className="move-cell move-cell--empty font-mono">…</span>
                  )}

                  {row.black ? (
                    <button
                      data-ply={row.black.ply}
                      type="button"
                      className={
                        clampedPly === row.black.ply
                          ? 'move-cell move-cell--active font-mono'
                          : 'move-cell font-mono'
                      }
                      onClick={() => goToPly(row.black!.ply)}
                    >
                      <span className="move-cell__san">{row.black.san}</span>
                      <ClassBadge classification={row.black.classification} size="list" />
                    </button>
                  ) : (
                    <span className="move-cell move-cell--empty" />
                  )}
                </div>
              ))}
            </div>

            {/* Playback nav + keyboard hints */}
            <div className="review-nav-footer">
              <div className="review-nav-controls">
                <button
                  type="button"
                  className="btn btn-sm review-nav-btn"
                  disabled={clampedPly <= -1}
                  onClick={() => goToPly(-1, false)}
                  aria-label={t('review.btn.first')}
                  title={t('review.btn.first')}
                >
                  <ChevronFirst size={16} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm review-nav-btn"
                  disabled={clampedPly <= -1}
                  onClick={() => goToPly(clampedPly - 1)}
                  aria-label={t('review.btn.prev')}
                  title={t('review.btn.prev')}
                >
                  <ChevronLeft size={16} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm review-nav-btn"
                  disabled={clampedPly >= moves.length - 1}
                  onClick={() => goToPly(clampedPly + 1)}
                  aria-label={t('review.btn.next')}
                  title={t('review.btn.next')}
                >
                  <ChevronRight size={16} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm review-nav-btn"
                  disabled={clampedPly >= moves.length - 1}
                  onClick={() => goToPly(moves.length - 1, false)}
                  aria-label={t('review.btn.last')}
                  title={t('review.btn.last')}
                >
                  <ChevronLast size={16} strokeWidth={1.5} />
                </button>
              </div>
              <p className="review-shortcuts font-mono">{t('review.shortcuts')}</p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
