import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Chess } from 'chess.js';
import {
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  FileText,
  Redo2,
  Repeat,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { detectGameOpening, lookupOpeningByFen } from '../data/openings';
import {
  formatPositionEvalChip,
  LIVE_MAX_DEPTH,
  LIVE_MAX_TIME_MS,
  LIVE_MULTI_PV,
  LiveStockfishEngine,
} from '../engine/liveEngine';
import { sideToMove } from '../engine/winprob';
import type { PositionEval } from '../engine/types';
import { parsePgnGame } from '../services/pgn';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import {
  Board,
  type BoardArrow,
  type LegalMoveTarget,
  type PromotionPiece,
  type Square,
} from '../components/Board';
import { FigurineSan } from '../components/FigurineSan';
import { EngineLinesPanel } from '../components/Review/EngineLinesPanel';
import { EvalBar } from '../components/Review/EvalBar';
import {
  findCheckedKingSquare,
  getLegalMovesForFen,
  playMoveFeedbackSound,
  sameUci,
  uciToSquares,
} from '../training/chessHelpers';
import type { PlayerColor } from '../types/models';
import './AnalysisPage.css';

interface AnalysisMove {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  fenAfter: string;
}

const START_FEN = new Chess().fen();

/**
 * Standalone study & analysis board (`/analysis`).
 * Offline study only — never reads or connects to live chess.com games.
 */
export function AnalysisPage() {
  const { t } = useI18n();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const engineThreads = useAppStore((s) => s.settings.engineThreads);
  const engineVariant = useAppStore((s) => s.settings.engineVariant ?? 'lite');

  const [initialFen, setInitialFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<AnalysisMove[]>([]);
  /** -1 = initialFen, 0..moves.length-1 = after moves[cursor]. */
  const [cursor, setCursor] = useState<number>(-1);
  const [orientation, setOrientation] = useState<PlayerColor>('white');
  const [engineEnabled, setEngineEnabled] = useState<boolean>(true);
  const [liveState, setLiveState] = useState<{
    fen: string;
    eval: PositionEval | null;
    done: boolean;
  } | null>(null);

  const [loaderOpen, setLoaderOpen] = useState<boolean>(false);
  const [pasteInput, setPasteInput] = useState<string>('');
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [copiedFen, setCopiedFen] = useState<boolean>(false);

  const liveEngineRef = useRef<LiveStockfishEngine | null>(null);
  const movesListRef = useRef<HTMLDivElement | null>(null);

  // Terminate dedicated live Stockfish worker on unmount / tab close
  useEffect(() => {
    const onBeforeUnload = () => {
      liveEngineRef.current?.terminate();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      liveEngineRef.current?.terminate();
      liveEngineRef.current = null;
    };
  }, []);

  const currentMove: AnalysisMove | null = cursor >= 0 ? (moves[cursor] ?? null) : null;
  const boardFen = currentMove ? currentMove.fenAfter : initialFen;

  // Stream MultiPV 3 live analysis on a dedicated worker
  useEffect(() => {
    if (!engineEnabled || !boardFen) {
      liveEngineRef.current?.stop();
      return;
    }

    if (!liveEngineRef.current) {
      liveEngineRef.current = new LiveStockfishEngine();
    }

    const targetFen = boardFen;
    liveEngineRef.current.start(targetFen, {
      threads: engineThreads,
      multiPv: LIVE_MULTI_PV,
      maxDepth: LIVE_MAX_DEPTH,
      maxTimeMs: LIVE_MAX_TIME_MS,
      variant: engineVariant,
      onUpdate: (evalSnap, isFinal) => {
        setLiveState({ fen: targetFen, eval: evalSnap, done: isFinal });
      },
    });

    return () => {
      liveEngineRef.current?.stop();
    };
  }, [boardFen, engineEnabled, engineThreads, engineVariant]);

  const liveEval: PositionEval | null =
    engineEnabled && liveState && liveState.fen === boardFen ? liveState.eval : null;
  const liveSearching: boolean =
    engineEnabled && !(liveState && liveState.fen === boardFen && liveState.done);

  // Scroll active move into view
  useEffect(() => {
    if (cursor < 0) return;
    const btn = movesListRef.current?.querySelector<HTMLButtonElement>(
      `[data-ply="${cursor}"]`,
    );
    btn?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const goToCursor = useCallback(
    (nextCursor: number, withSound = true) => {
      const bounded = Math.max(-1, Math.min(moves.length - 1, nextCursor));
      setCursor(bounded);
      if (withSound && bounded >= 0 && bounded !== cursor) {
        const m = moves[bounded];
        if (m) playMoveFeedbackSound(m.san);
      }
    },
    [cursor, moves],
  );

  const handleResetStart = useCallback(() => {
    setInitialFen(START_FEN);
    setMoves([]);
    setCursor(-1);
    setPasteError(null);
  }, []);

  const handleFlip = useCallback(() => {
    setOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
  }, []);

  const handleBoardMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      const chess = new Chess(boardFen);
      const moveNumber = chess.moveNumber();
      const turn = chess.turn();
      let applied;
      try {
        applied = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      } catch {
        return;
      }
      if (!applied) return;

      const uci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;

      // If matching the next move already in history, step forward instead of truncating
      const nextExisting = moves[cursor + 1];
      if (nextExisting && sameUci(uci, nextExisting.uci)) {
        playMoveFeedbackSound(applied.san);
        setCursor(cursor + 1);
        return;
      }

      playMoveFeedbackSound(applied.san);
      const prefix = moves.slice(0, cursor + 1);
      const nextMove: AnalysisMove = {
        ply: prefix.length,
        moveNumber,
        color: turn === 'w' ? 'white' : 'black',
        san: applied.san,
        uci,
        from: applied.from as Square,
        to: applied.to as Square,
        fenAfter: chess.fen(),
      };
      setMoves([...prefix, nextMove]);
      setCursor(prefix.length);
    },
    [boardFen, cursor, moves],
  );

  const handlePlayEngineUci = useCallback(
    (uci: string) => {
      if (uci.length < 4) return;
      const from = uci.slice(0, 2) as Square;
      const to = uci.slice(2, 4) as Square;
      const promo = uci.length >= 5 ? (uci[4] as PromotionPiece) : undefined;
      handleBoardMove(from, to, promo);
    },
    [handleBoardMove],
  );

  const handleLoadFenOrPgn = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      const raw = pasteInput.trim();
      if (!raw) return;
      setPasteError(null);

      // 1. Try FEN first
      try {
        const fenChess = new Chess(raw);
        setInitialFen(fenChess.fen());
        setMoves([]);
        setCursor(-1);
        setPasteInput('');
        setLoaderOpen(false);
        return;
      } catch {
        // Not a standalone FEN — try PGN next
      }

      // 2. Try PGN
      try {
        const parsed = parsePgnGame(raw);
        const loadedMoves: AnalysisMove[] = parsed.plies.map((p) => ({
          ply: p.ply,
          moveNumber: p.moveNumber,
          color: p.color,
          san: p.san,
          uci: p.uci,
          from: p.from as Square,
          to: p.to as Square,
          fenAfter: p.fenAfter,
        }));
        setInitialFen(parsed.initialFen);
        setMoves(loadedMoves);
        setCursor(loadedMoves.length - 1);
        setPasteInput('');
        setLoaderOpen(false);
      } catch {
        setPasteError(t('analysis.invalidInput'));
      }
    },
    [pasteInput, t],
  );

  const handleCopyFen = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(boardFen).then(() => {
        setCopiedFen(true);
        window.setTimeout(() => setCopiedFen(false), 1800);
      });
    }
  }, [boardFen]);

  // Window keyboard shortcuts: ←/→ undo/redo, Home/End, F flip
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.defaultPrevented) return;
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
          goToCursor(cursor - 1, true);
          break;
        case 'ArrowRight':
          event.preventDefault();
          goToCursor(cursor + 1, true);
          break;
        case 'Home':
          event.preventDefault();
          goToCursor(-1, false);
          break;
        case 'End':
          event.preventDefault();
          goToCursor(moves.length - 1, false);
          break;
        case 'f':
        case 'F':
          event.preventDefault();
          handleFlip();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cursor, goToCursor, handleFlip, moves.length]);

  const getBoardLegalMoves = useCallback(
    (square: Square): LegalMoveTarget[] => getLegalMovesForFen(boardFen, square),
    [boardFen],
  );

  const checkSquare = useMemo(() => findCheckedKingSquare(boardFen), [boardFen]);
  const lastMoveHighlight = currentMove
    ? { from: currentMove.from, to: currentMove.to }
    : null;

  // Immediate best-move arrow for the side to move as soon as the live engine has a line
  const arrows: BoardArrow[] = useMemo(() => {
    if (!engineEnabled || !liveEval || liveEval.fen !== boardFen) return [];
    const bestLine = liveEval.lines[0];
    if (!bestLine) return [];
    const sq = uciToSquares(bestLine.uci);
    if (!sq) return [];
    return [{ from: sq.from, to: sq.to, variant: 'best' }];
  }, [boardFen, engineEnabled, liveEval]);

  const turnColor = sideToMove(boardFen);
  const movableColor: PlayerColor = turnColor === 'w' ? 'white' : 'black';
  const evalChip = formatPositionEvalChip(liveEval);

  const opening = useMemo(() => {
    const fensSoFar = moves.slice(0, cursor + 1).map((m) => m.fenAfter);
    if (fensSoFar.length > 0) {
      return detectGameOpening(fensSoFar);
    }
    return lookupOpeningByFen(boardFen);
  }, [boardFen, cursor, moves]);

  const moveRows = useMemo(() => {
    const rows: Array<{
      moveNumber: number;
      white?: AnalysisMove;
      black?: AnalysisMove;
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

  return (
    <div className="analysis-page">
      <header className="analysis-header">
        <div className="analysis-header__titles">
          <div className="analysis-header__title-row">
            <h1 className="analysis-header__title">{t('analysis.title')}</h1>
            {opening && (
              <span className="analysis-header__opening" title={opening.name}>
                <span className="font-mono analysis-header__eco">{opening.eco}</span>
                <span>{opening.name}</span>
              </span>
            )}
          </div>
          <p className="analysis-header__subtitle">{t('analysis.subtitle')}</p>
        </div>

        <div className="analysis-header__actions">
          <button
            type="button"
            className={engineEnabled ? 'btn btn-sm analysis-btn--active' : 'btn btn-sm'}
            onClick={() => setEngineEnabled((prev) => !prev)}
            aria-pressed={engineEnabled}
          >
            <Cpu size={14} strokeWidth={1.5} />
            <span>{engineEnabled ? t('analysis.engineOn') : t('analysis.engineOff')}</span>
          </button>
          <button
            type="button"
            className={loaderOpen ? 'btn btn-sm analysis-btn--active' : 'btn btn-sm'}
            onClick={() => {
              setLoaderOpen((prev) => !prev);
              setPasteError(null);
            }}
          >
            <FileText size={14} strokeWidth={1.5} />
            <span>{t('analysis.loadFenPgn')}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleResetStart}
          >
            <RotateCcw size={14} strokeWidth={1.5} />
            <span>{t('analysis.startPos')}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleFlip}
            title={t('common.flip')}
          >
            <Repeat size={14} strokeWidth={1.5} />
            <span>{t('common.flip')}</span>
          </button>
        </div>
      </header>

      {loaderOpen && (
        <form className="analysis-loader" onSubmit={handleLoadFenOrPgn}>
          <textarea
            className="analysis-loader__input font-mono"
            rows={4}
            value={pasteInput}
            onChange={(e) => {
              setPasteInput(e.target.value);
              if (pasteError) setPasteError(null);
            }}
            placeholder={t('analysis.pastePlaceholder')}
            spellCheck={false}
            autoFocus
          />
          {pasteError && <p className="analysis-loader__error">{pasteError}</p>}
          <div className="analysis-loader__actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setLoaderOpen(false);
                setPasteError(null);
              }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="btn btn-sm btn-primary"
              disabled={!pasteInput.trim()}
            >
              {t('analysis.loadBtn')}
            </button>
          </div>
        </form>
      )}

      <div className="analysis-workspace">
        <div className="analysis-board-area">
          <div className="analysis-eval-col">
            <EvalBar positionEval={liveEval} orientation={orientation} />
          </div>

          <div className="analysis-board-col">
            <div className="analysis-board-frame">
              <Board
                fen={boardFen}
                orientation={orientation}
                interactive
                movableColor={movableColor}
                getLegalMoves={getBoardLegalMoves}
                lastMove={lastMoveHighlight}
                checkSquare={checkSquare}
                arrows={arrows}
                boardTheme={boardTheme}
                onMove={handleBoardMove}
              />
            </div>

            <div className="analysis-fen-bar">
              <code className="analysis-fen-bar__code font-mono" title={boardFen}>
                {boardFen}
              </code>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleCopyFen}
              >
                {copiedFen ? (
                  <>
                    <Check size={13} strokeWidth={2} />
                    <span>{t('analysis.copied')}</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} strokeWidth={1.5} />
                    <span>{t('analysis.copyFen')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        <aside className="analysis-panel">
          {/* Turn & live eval summary */}
          <section className="analysis-status-card">
            <div className="analysis-status-card__turn">
              <span
                className={
                  turnColor === 'w'
                    ? 'side-swatch side-swatch--white'
                    : 'side-swatch side-swatch--black'
                }
                aria-hidden="true"
              />
              <span className="analysis-status-card__label">
                {turnColor === 'w' ? t('analysis.turnWhite') : t('analysis.turnBlack')}
              </span>
            </div>
            <span className={`eval-chip eval-chip--${evalChip.side} font-mono`}>
              {evalChip.text}
            </span>
          </section>

          {/* Live Stockfish MultiPV 3 lines */}
          {engineEnabled && (
            <EngineLinesPanel
              fen={boardFen}
              positionEval={liveEval}
              searching={liveSearching}
              onPlayUci={handlePlayEngineUci}
            />
          )}

          {/* Move history */}
          <section className="analysis-moves-section" aria-label={t('analysis.movesTitle')}>
            <div className="analysis-moves-section__head">
              <span className="analysis-moves-section__title">{t('analysis.movesTitle')}</span>
              <div className="analysis-undo-redo">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => goToCursor(cursor - 1, true)}
                  disabled={cursor < 0}
                  title={t('common.undo')}
                >
                  <Undo2 size={14} strokeWidth={1.5} />
                  <span>{t('common.undo')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => goToCursor(cursor + 1, true)}
                  disabled={cursor >= moves.length - 1}
                  title={t('common.redo')}
                >
                  <Redo2 size={14} strokeWidth={1.5} />
                  <span>{t('common.redo')}</span>
                </button>
              </div>
            </div>

            <div ref={movesListRef} className="analysis-moves-list">
              {moveRows.length === 0 ? (
                <p className="analysis-moves-empty">{t('analysis.noMoves')}</p>
              ) : (
                moveRows.map((row) => (
                  <div key={row.moveNumber} className="move-row">
                    <span className="move-row__num font-mono">{row.moveNumber}.</span>
                    {row.white ? (
                      <button
                        type="button"
                        data-ply={row.white.ply}
                        className={
                          cursor === row.white.ply
                            ? 'move-cell font-mono move-cell--active'
                            : 'move-cell font-mono'
                        }
                        onClick={() => goToCursor(row.white!.ply, true)}
                      >
                        <FigurineSan san={row.white.san} color="w" />
                      </button>
                    ) : (
                      <span className="move-cell move-cell--empty font-mono">…</span>
                    )}

                    {row.black ? (
                      <button
                        type="button"
                        data-ply={row.black.ply}
                        className={
                          cursor === row.black.ply
                            ? 'move-cell font-mono move-cell--active'
                            : 'move-cell font-mono'
                        }
                        onClick={() => goToCursor(row.black!.ply, true)}
                      >
                        <FigurineSan san={row.black.san} color="b" />
                      </button>
                    ) : (
                      <span className="move-cell move-cell--empty" />
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Navigation bar */}
          <div className="analysis-playback">
            <div className="analysis-nav-controls">
              <button
                type="button"
                className="btn btn-sm analysis-nav-btn"
                onClick={() => goToCursor(-1, false)}
                disabled={cursor <= -1}
                aria-label={t('review.btn.first')}
                title={t('review.btn.first')}
              >
                <ChevronFirst size={16} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className="btn btn-sm analysis-nav-btn"
                onClick={() => goToCursor(cursor - 1, true)}
                disabled={cursor <= -1}
                aria-label={t('review.btn.prev')}
                title={t('review.btn.prev')}
              >
                <ChevronLeft size={16} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className="btn btn-sm analysis-nav-btn"
                onClick={() => goToCursor(cursor + 1, true)}
                disabled={cursor >= moves.length - 1}
                aria-label={t('review.btn.next')}
                title={t('review.btn.next')}
              >
                <ChevronRight size={16} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className="btn btn-sm analysis-nav-btn"
                onClick={() => goToCursor(moves.length - 1, false)}
                disabled={cursor >= moves.length - 1}
                aria-label={t('review.btn.last')}
                title={t('review.btn.last')}
              >
                <ChevronLast size={16} strokeWidth={1.75} />
              </button>
            </div>
            <p className="analysis-shortcuts font-mono">{t('analysis.shortcuts')}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
