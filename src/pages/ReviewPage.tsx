import { upToDate } from '../engine/reclassifyStored';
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
  Cpu,
  GitBranch,
  Loader2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Square as StopIcon,
  Undo2,
} from 'lucide-react';
import { db } from '../db';
import { filterGamesForAccount, projectGameForAccount } from '../services/accountGames';
import { recordGameReviewed } from '../training/activity';
import { explain } from '../coach/explain';
import { gradeAlternative } from '../coach/wrongMove';
import { formatPlayerRating } from '../data/bots';
import { lookupOpeningByFen } from '../data/openings';
import { analysisQueue, type QueueSnapshot } from '../engine/analysisQueue';
import { classifyPly } from '../engine/classify';
import {
  formatPositionEvalChip,
  LIVE_MAX_DEPTH,
  LIVE_MAX_TIME_MS,
  LIVE_MULTI_PV,
  LiveStockfishEngine,
} from '../engine/liveEngine';
import { quickCheckEngine } from '../engine/stockfish';
import { forColor, positionWinWhite, sideToMove, winWhite } from '../engine/winprob';
import type { Classification, PlyInput, PlyResult, PositionEval } from '../engine/types';
import { playSound } from '../audio/sounds';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import {
  Board,
  type BoardArrow,
  type LegalMoveTarget,
  type PromotionPiece,
  type Square,
} from '../components/Board';
import { ClassBadge } from '../components/ClassBadge';
import { AnalysisModePicker } from '../components/AnalysisModePicker';
import { CoachBubble, type CoachBubbleTone } from '../components/CoachBubble';
import { FigurineSan } from '../components/FigurineSan';
import { EngineLinesPanel } from '../components/Review/EngineLinesPanel';
import { EvalBar } from '../components/Review/EvalBar';
import { EvalGraph } from '../components/Review/EvalGraph';
import { ReviewSummary } from '../components/Review/ReviewSummary';
import type { AnalysedMoveRecord, AnalysisRecord, GameRecord, PlayerColor } from '../types/models';
import './ReviewPage.css';

interface RetryState {
  active: boolean;
  checking: boolean;
  status: 'idle' | 'success' | 'close' | 'fail';
  triedSan?: string;
  triedMove?: { from: Square; to: Square };
  displayFen?: string;
  lossPct?: number;
}

interface VariationMove {
  index: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  captured: boolean;
  fenBefore: string;
  fenAfter: string;
  beforeEval: PositionEval | null;
  afterEval: PositionEval | null;
  plyInput: PlyInput | null;
  plyResult: PlyResult | null;
  openingName?: string;
}

interface VariationState {
  branchPly: number;
  branchFen: string;
  moves: VariationMove[];
  /** -1 = branch point, 0..moves.length-1 = move index inside variation. */
  cursor: number;
}

const INITIAL_RETRY: RetryState = {
  active: false,
  checking: false,
  status: 'idle',
};

const EMPTY_MOVES: readonly AnalysedMoveRecord[] = [];
const AUTOPLAY_INTERVAL_MS = 1200;
const MIN_CLASSIFY_DEPTH = 8;

const COLORED_SAN_CLASSES = new Set<Classification>([
  'brilliant',
  'great',
  'best',
  'mistake',
  'blunder',
]);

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

function isBetterEval(candidate: PositionEval, current: PositionEval | undefined): boolean {
  if (!current) return true;
  if (candidate.terminal && !current.terminal) return true;
  if (candidate.depth > current.depth) return true;
  if (candidate.depth === current.depth && candidate.lines.length >= current.lines.length) {
    return true;
  }
  return false;
}

function buildVariationClassification(
  move: VariationMove,
  beforeEval: PositionEval,
  afterEval: PositionEval,
  prevMove?: { to: string; captured: boolean },
  prevClass?: Classification,
): { plyInput: PlyInput; plyResult: PlyResult; openingName?: string } {
  const openingAtPly = lookupOpeningByFen(move.fenAfter);
  const isBook = move.moveNumber <= 15 && openingAtPly !== null;

  const plyInput: PlyInput = {
    fenBefore: move.fenBefore,
    playedUci: move.uci,
    before: beforeEval,
    after: afterEval,
    isBook,
    moveNumber: move.moveNumber,
    ...(prevMove ? { prevMove } : {}),
    ...(prevClass ? { prevClass } : {}),
  };

  const plyResult = classifyPly(plyInput);
  return {
    plyInput,
    plyResult,
    openingName: openingAtPly?.name,
  };
}

export function ReviewPage() {
  const { id: rawId } = useParams<{ id?: string }>();
  const gameId = rawId ? decodeURIComponent(rawId) : undefined;
  return <ReviewPageInner key={gameId ?? '__none__'} gameId={gameId} />;
}

function ReviewPageInner({ gameId }: { gameId: string | undefined }) {
  const navigate = useNavigate();
  const { t, lang } = useI18n();

  const username = useAppStore((s) => s.settings.username);
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const engineDepth = useAppStore((s) => s.settings.engineDepth);
  const engineThreads = useAppStore((s) => s.settings.engineThreads);
  const engineVariant = useAppStore((s) => s.settings.engineVariant ?? 'lite');

  const [game, setGame] = useState<GameRecord | null | undefined>(undefined);
  const [analysis, setAnalysis] = useState<AnalysisRecord | null | undefined>(undefined);
  const [queueSnap, setQueueSnap] = useState<QueueSnapshot>(() => analysisQueue.getSnapshot());

  // Summary shown first once analysis is ready
  const [view, setView] = useState<'summary' | 'review'>('summary');
  const [plyIndex, setPlyIndex] = useState<number>(0);
  const [orientationOverride, setOrientationOverride] = useState<PlayerColor | null>(null);
  const [showBest, setShowBest] = useState<boolean>(false);
  const [retry, setRetry] = useState<RetryState>(INITIAL_RETRY);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Free analysis & live engine state
  const [variation, setVariation] = useState<VariationState | null>(null);
  const [engineLinesEnabled, setEngineLinesEnabled] = useState<boolean>(false);
  const [liveState, setLiveState] = useState<{
    fen: string;
    eval: PositionEval | null;
    done: boolean;
  } | null>(null);

  const retryAbortRef = useRef<AbortController | null>(null);
  const beforeEvalAbortRef = useRef<AbortController | null>(null);
  const movesListRef = useRef<HTMLDivElement | null>(null);
  const liveEngineRef = useRef<LiveStockfishEngine | null>(null);
  const evalByFenRef = useRef<Map<string, PositionEval>>(new Map());
  const reviewRecordedForRef = useRef<string | null>(null);

  // Record daily review activity once an analysed game is opened in Review
  useEffect(() => {
    if (!game || !analysis) return;
    if (reviewRecordedForRef.current === game.id) return;
    reviewRecordedForRef.current = game.id;
    void recordGameReviewed(game.id);
  }, [analysis, game]);

  // Seed eval cache map whenever game analysis loads
  useEffect(() => {
    if (!analysis) return;
    const map = evalByFenRef.current;
    if (isBetterEval(analysis.initialEval, map.get(analysis.initialFen))) {
      map.set(analysis.initialFen, analysis.initialEval);
    }
    for (const m of analysis.moves) {
      if (isBetterEval(m.input.before, map.get(m.fenBefore))) {
        map.set(m.fenBefore, m.input.before);
      }
      if (isBetterEval(m.input.after, map.get(m.fenAfter))) {
        map.set(m.fenAfter, m.input.after);
      }
    }
  }, [analysis]);

  // If /review without :id, redirect to latest ready game of the active account if any
  useEffect(() => {
    if (gameId) return;
    let cancelled = false;
    void db.games
      .orderBy('endTime')
      .reverse()
      .toArray()
      .then((list) => {
        if (cancelled) return;
        const accountGames = filterGamesForAccount(list, username);
        const target = accountGames.find((g) => g.status === 'ready') ?? accountGames[0];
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
  }, [gameId, navigate, username]);

  // Subscribe to GameRecord + AnalysisRecord in Dexie
  useEffect(() => {
    if (!gameId) return;
    const gameSub = liveQuery(() => db.games.get(gameId)).subscribe({
      next: (g) => setGame(g ? projectGameForAccount(g, username) : null),
      error: () => setGame(null),
    });
    const analysisSub = liveQuery(() => db.analyses.get(gameId)).subscribe({
      next: (a) => setAnalysis(a ? upToDate(a) : null),
      error: () => setAnalysis(null),
    });
    return () => {
      gameSub.unsubscribe();
      analysisSub.unsubscribe();
    };
  }, [gameId, username]);

  // Subscribe to queue progress
  useEffect(() => {
    return analysisQueue.subscribe(setQueueSnap);
  }, []);

  // Terminate live worker & quickCheck worker when leaving Review
  useEffect(() => {
    const onBeforeUnload = () => {
      liveEngineRef.current?.terminate();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      retryAbortRef.current?.abort();
      beforeEvalAbortRef.current?.abort();
      quickCheckEngine.terminate();
      liveEngineRef.current?.terminate();
      liveEngineRef.current = null;
    };
  }, []);

  const moves = analysis?.moves ?? EMPTY_MOVES;
  const clampedPly =
    moves.length === 0 ? -1 : Math.max(-1, Math.min(moves.length - 1, plyIndex));
  const currentMove: AnalysedMoveRecord | null =
    clampedPly >= 0 ? (moves[clampedPly] ?? null) : null;

  const activeVariationMove: VariationMove | null =
    variation && variation.cursor >= 0 ? (variation.moves[variation.cursor] ?? null) : null;

  const orientation: PlayerColor = orientationOverride ?? game?.playerColor ?? 'white';

  const cancelRetry = useCallback(() => {
    retryAbortRef.current?.abort();
    retryAbortRef.current = null;
    setRetry(INITIAL_RETRY);
  }, []);

  const exitVariation = useCallback(() => {
    beforeEvalAbortRef.current?.abort();
    setVariation(null);
    setShowBest(false);
    setIsPlaying(false);
  }, []);

  const goToPly = useCallback(
    (nextPly: number, withSound = true) => {
      cancelRetry();
      beforeEvalAbortRef.current?.abort();
      setVariation(null);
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

  const stepVariation = useCallback((nextCursor: number, withSound = true) => {
    setIsPlaying(false);
    setShowBest(false);
    setVariation((prev) => {
      if (!prev) return null;
      const bounded = Math.max(-1, Math.min(prev.moves.length - 1, nextCursor));
      if (withSound && bounded >= 0 && bounded !== prev.cursor) {
        const m = prev.moves[bounded];
        if (m) playMoveFeedbackSound(m.san);
      }
      return { ...prev, cursor: bounded };
    });
  }, []);

  const toggleRetry = useCallback(() => {
    if (!currentMove || variation) return;
    setIsPlaying(false);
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
  }, [cancelRetry, currentMove, retry.active, variation]);

  const toggleFlip = useCallback(() => {
    setOrientationOverride((prev) => {
      const current = prev ?? game?.playerColor ?? 'white';
      return current === 'white' ? 'black' : 'white';
    });
  }, [game?.playerColor]);

  const toggleAutoplay = useCallback(() => {
    if (retry.active) cancelRetry();
    if (variation) {
      if (variation.cursor >= variation.moves.length - 1) {
        setIsPlaying(false);
        return;
      }
      setIsPlaying((prev) => !prev);
      return;
    }
    if (moves.length === 0) return;
    setIsPlaying((prev) => {
      if (!prev && clampedPly >= moves.length - 1) {
        goToPly(0, true);
      }
      return !prev;
    });
  }, [cancelRetry, clampedPly, goToPly, moves.length, retry.active, variation]);

  // Autoplay timer (1.2 s per move)
  useEffect(() => {
    if (!isPlaying || view !== 'review' || retry.active || !analysis) return;

    const timerId = window.setTimeout(() => {
      if (variation) {
        if (variation.cursor < variation.moves.length - 1) {
          setVariation((prev) => {
            if (!prev) return null;
            const next = prev.cursor + 1;
            const m = prev.moves[next];
            if (m) playMoveFeedbackSound(m.san);
            return { ...prev, cursor: next };
          });
        } else {
          setIsPlaying(false);
        }
      } else if (clampedPly < moves.length - 1) {
        const nextPly = clampedPly + 1;
        setPlyIndex(nextPly);
        const move = moves[nextPly];
        if (move) playMoveFeedbackSound(move.san);
      } else {
        setIsPlaying(false);
      }
    }, AUTOPLAY_INTERVAL_MS);

    return () => window.clearTimeout(timerId);
  }, [analysis, clampedPly, isPlaying, moves, retry.active, variation, view]);

  // Auto-scroll active move into view in move list
  useEffect(() => {
    if (view !== 'review' || variation || clampedPly < 0) return;
    const btn = movesListRef.current?.querySelector<HTMLButtonElement>(
      `[data-ply="${clampedPly}"]`,
    );
    btn?.scrollIntoView({ block: 'nearest' });
  }, [clampedPly, variation, view]);

  // Compute current board FEN (game, retry, or variation)
  const boardFen = useMemo(() => {
    if (!analysis) return '';
    if (retry.active && currentMove) {
      return retry.displayFen ?? currentMove.input.fenBefore;
    }
    if (variation) {
      if (activeVariationMove) return activeVariationMove.fenAfter;
      return variation.branchFen;
    }
    return currentMove ? currentMove.fenAfter : analysis.initialFen;
  }, [activeVariationMove, analysis, currentMove, retry.active, retry.displayFen, variation]);

  // Separate live Stockfish worker for variations and optional Engine lines toggle
  const inVariation = variation !== null;
  const shouldRunLiveEngine =
    view === 'review' &&
    Boolean(analysis) &&
    Boolean(boardFen) &&
    !retry.active &&
    (inVariation || engineLinesEnabled);

  useEffect(() => {
    if (!shouldRunLiveEngine || !boardFen) {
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
        if (isBetterEval(evalSnap, evalByFenRef.current.get(targetFen))) {
          evalByFenRef.current.set(targetFen, evalSnap);
        }
        setLiveState({ fen: targetFen, eval: evalSnap, done: isFinal });

        // Classify any variation move whose fenAfter matches this live evaluation
        setVariation((prev) => {
          if (!prev) return prev;
          let changed = false;
          const nextMoves = prev.moves.map((vm, idx) => {
            if (vm.fenAfter !== targetFen) return vm;

            const prevGameMove =
              prev.branchPly >= 0 ? moves[prev.branchPly] : undefined;
            const prevVarMove = idx > 0 ? prev.moves[idx - 1] : undefined;
            const beforeEval =
              vm.beforeEval ??
              evalByFenRef.current.get(vm.fenBefore) ??
              (idx === 0
                ? prevGameMove?.input.after ?? analysis?.initialEval ?? null
                : prevVarMove?.afterEval ?? null);

            const readyToClassify =
              Boolean(beforeEval) &&
              (Boolean(evalSnap.terminal) ||
                evalSnap.depth >= MIN_CLASSIFY_DEPTH ||
                isFinal);

            if (!readyToClassify || !beforeEval) {
              changed = true;
              return { ...vm, beforeEval, afterEval: evalSnap };
            }

            const prevMoveMeta =
              idx > 0 && prevVarMove
                ? { to: prevVarMove.to, captured: prevVarMove.captured }
                : prevGameMove
                  ? {
                      to: prevGameMove.uci.slice(2, 4),
                      captured: prevGameMove.san.includes('x'),
                    }
                  : undefined;

            const prevClass =
              idx > 0
                ? prevVarMove?.plyResult?.cls
                : prevGameMove?.classification;

            const classified = buildVariationClassification(
              vm,
              beforeEval,
              evalSnap,
              prevMoveMeta,
              prevClass,
            );

            changed = true;
            return {
              ...vm,
              beforeEval,
              afterEval: evalSnap,
              plyInput: classified.plyInput,
              plyResult: classified.plyResult,
              openingName: classified.openingName,
            };
          });

          return changed ? { ...prev, moves: nextMoves } : prev;
        });
      },
    });

    return () => {
      liveEngineRef.current?.stop();
    };
  }, [analysis, boardFen, engineThreads, engineVariant, moves, shouldRunLiveEngine]);

  const liveEval: PositionEval | null =
    shouldRunLiveEngine && liveState && liveState.fen === boardFen ? liveState.eval : null;
  const liveSearching: boolean =
    shouldRunLiveEngine && !(liveState && liveState.fen === boardFen && liveState.done);

  // Keyboard shortcuts on window (never broken by clicking board or panel buttons)
  useEffect(() => {
    if (view !== 'review' || !analysis) return;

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
        case 'Escape':
          if (variation) {
            event.preventDefault();
            exitVariation();
          } else if (retry.active) {
            event.preventDefault();
            cancelRetry();
          } else if (isPlaying) {
            event.preventDefault();
            setIsPlaying(false);
          }
          break;
        case 'ArrowLeft':
          event.preventDefault();
          setIsPlaying(false);
          if (variation) {
            stepVariation(variation.cursor - 1);
          } else {
            goToPly(clampedPly - 1);
          }
          break;
        case 'ArrowRight':
          event.preventDefault();
          setIsPlaying(false);
          if (variation) {
            stepVariation(variation.cursor + 1);
          } else {
            goToPly(clampedPly + 1);
          }
          break;
        case 'Home':
          event.preventDefault();
          setIsPlaying(false);
          if (variation) {
            stepVariation(-1, false);
          } else {
            goToPly(-1, false);
          }
          break;
        case 'End':
          event.preventDefault();
          setIsPlaying(false);
          if (variation) {
            stepVariation(variation.moves.length - 1, false);
          } else {
            goToPly(moves.length - 1, false);
          }
          break;
        case 'b':
        case 'B':
          event.preventDefault();
          setShowBest((prev) => !prev);
          break;
        case 'r':
        case 'R':
          if (!variation) {
            event.preventDefault();
            toggleRetry();
          }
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
  }, [
    analysis,
    cancelRetry,
    clampedPly,
    exitVariation,
    goToPly,
    isPlaying,
    moves.length,
    retry.active,
    stepVariation,
    toggleFlip,
    toggleRetry,
    variation,
    view,
  ]);

  // Live coach explanation (game move OR active variation move)
  const gameExplanation = useMemo(() => {
    if (!currentMove || !analysis) return null;
    return explain(
      currentMove.input,
      currentMove.result,
      lang,
      currentMove.openingName ?? analysis.openingName,
    );
  }, [analysis, currentMove, lang]);

  const variationExplanation = useMemo(() => {
    if (!activeVariationMove?.plyInput || !activeVariationMove?.plyResult) return null;
    return explain(
      activeVariationMove.plyInput,
      activeVariationMove.plyResult,
      lang,
      activeVariationMove.openingName,
    );
  }, [activeVariationMove, lang]);

  // Legal moves callback (always interactive: Retry or Free Analysis)
  const getBoardLegalMoves = useCallback(
    (square: Square): LegalMoveTarget[] => {
      if (!boardFen) return [];
      try {
        const chess = new Chess(boardFen);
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
      } catch {
        return [];
      }
    },
    [boardFen],
  );

  // Free analysis move handler (board drag/click OR clicking an engine line)
  const handleFreeMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!analysis || !boardFen) return;
      setIsPlaying(false);
      setShowBest(false);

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
      const fenAfter = chess.fen();
      const color: PlayerColor = turn === 'w' ? 'white' : 'black';

      // Case 1: Normal game mode — if move matches next game move, advance main line!
      if (!variation) {
        const nextGameMove = moves[clampedPly + 1];
        if (nextGameMove && sameUci(uci, nextGameMove.uci)) {
          goToPly(clampedPly + 1, true);
          return;
        }

        playMoveFeedbackSound(applied.san);

        const branchEval =
          evalByFenRef.current.get(boardFen) ??
          (currentMove ? currentMove.input.after : analysis.initialEval);

        const cachedAfter = evalByFenRef.current.get(fenAfter) ?? null;

        const baseMove: VariationMove = {
          index: 0,
          moveNumber,
          color,
          san: applied.san,
          uci,
          from: applied.from as Square,
          to: applied.to as Square,
          captured: Boolean(applied.captured),
          fenBefore: boardFen,
          fenAfter,
          beforeEval: branchEval,
          afterEval: cachedAfter,
          plyInput: null,
          plyResult: null,
        };

        if (branchEval && cachedAfter && (cachedAfter.terminal || cachedAfter.depth >= MIN_CLASSIFY_DEPTH)) {
          const prevMoveMeta = currentMove
            ? {
                to: currentMove.uci.slice(2, 4),
                captured: currentMove.san.includes('x'),
              }
            : undefined;
          const classified = buildVariationClassification(
            baseMove,
            branchEval,
            cachedAfter,
            prevMoveMeta,
            currentMove?.classification,
          );
          baseMove.plyInput = classified.plyInput;
          baseMove.plyResult = classified.plyResult;
          baseMove.openingName = classified.openingName;
        }

        setVariation({
          branchPly: clampedPly,
          branchFen: boardFen,
          moves: [baseMove],
          cursor: 0,
        });
        return;
      }

      // Case 2: Already in a variation
      const nextExisting = variation.moves[variation.cursor + 1];
      if (nextExisting && sameUci(uci, nextExisting.uci)) {
        stepVariation(variation.cursor + 1, true);
        return;
      }

      playMoveFeedbackSound(applied.san);

      // Truncate any future moves when branching earlier in the variation
      const prefix = variation.moves.slice(0, variation.cursor + 1);
      const prevVarMove = prefix[prefix.length - 1];
      const prevGameMove =
        variation.branchPly >= 0 ? moves[variation.branchPly] : undefined;

      const knownBeforeEval =
        evalByFenRef.current.get(boardFen) ??
        (prevVarMove?.afterEval ??
          (variation.cursor === -1
            ? prevGameMove?.input.after ?? analysis.initialEval
            : null));

      const cachedAfter = evalByFenRef.current.get(fenAfter) ?? null;
      const newIndex = prefix.length;

      const newMove: VariationMove = {
        index: newIndex,
        moveNumber,
        color,
        san: applied.san,
        uci,
        from: applied.from as Square,
        to: applied.to as Square,
        captured: Boolean(applied.captured),
        fenBefore: boardFen,
        fenAfter,
        beforeEval: knownBeforeEval,
        afterEval: cachedAfter,
        plyInput: null,
        plyResult: null,
      };

      if (
        knownBeforeEval &&
        cachedAfter &&
        (cachedAfter.terminal || cachedAfter.depth >= MIN_CLASSIFY_DEPTH)
      ) {
        const prevMoveMeta = prevVarMove
          ? { to: prevVarMove.to, captured: prevVarMove.captured }
          : prevGameMove
            ? {
                to: prevGameMove.uci.slice(2, 4),
                captured: prevGameMove.san.includes('x'),
              }
            : undefined;
        const prevClass = prevVarMove
          ? prevVarMove.plyResult?.cls
          : prevGameMove?.classification;
        const classified = buildVariationClassification(
          newMove,
          knownBeforeEval,
          cachedAfter,
          prevMoveMeta,
          prevClass,
        );
        newMove.plyInput = classified.plyInput;
        newMove.plyResult = classified.plyResult;
        newMove.openingName = classified.openingName;
      }

      setVariation({
        ...variation,
        moves: [...prefix, newMove],
        cursor: newIndex,
      });

      // If user played fast before the previous position had any eval, quickly evaluate fenBefore
      if (!knownBeforeEval) {
        beforeEvalAbortRef.current?.abort();
        const controller = new AbortController();
        beforeEvalAbortRef.current = controller;
        const missingFen = boardFen;
        void quickCheckEngine
          .evaluate(missingFen, {
            depth: Math.min(12, engineDepth),
            threads: engineThreads,
            multiPv: 2,
            useCache: true,
            signal: controller.signal,
          })
          .then((pe) => {
            if (controller.signal.aborted) return;
            if (isBetterEval(pe, evalByFenRef.current.get(missingFen))) {
              evalByFenRef.current.set(missingFen, pe);
            }
            setVariation((prev) => {
              if (!prev) return prev;
              let updated = false;
              const nextMoves = prev.moves.map((vm, idx) => {
                if (vm.fenBefore !== missingFen || vm.beforeEval) return vm;
                updated = true;
                if (
                  vm.afterEval &&
                  (vm.afterEval.terminal || vm.afterEval.depth >= MIN_CLASSIFY_DEPTH)
                ) {
                  const prevVm = idx > 0 ? prev.moves[idx - 1] : undefined;
                  const prevGm =
                    prev.branchPly >= 0 ? moves[prev.branchPly] : undefined;
                  const prevMoveMeta = prevVm
                    ? { to: prevVm.to, captured: prevVm.captured }
                    : prevGm
                      ? {
                          to: prevGm.uci.slice(2, 4),
                          captured: prevGm.san.includes('x'),
                        }
                      : undefined;
                  const prevClass = prevVm
                    ? prevVm.plyResult?.cls
                    : prevGm?.classification;
                  const classified = buildVariationClassification(
                    vm,
                    pe,
                    vm.afterEval,
                    prevMoveMeta,
                    prevClass,
                  );
                  return {
                    ...vm,
                    beforeEval: pe,
                    plyInput: classified.plyInput,
                    plyResult: classified.plyResult,
                    openingName: classified.openingName,
                  };
                }
                return { ...vm, beforeEval: pe };
              });
              return updated ? { ...prev, moves: nextMoves } : prev;
            });
          })
          .catch(() => {
            // Ignore aborted quick-check
          });
      }
    },
    [
      analysis,
      boardFen,
      clampedPly,
      currentMove,
      engineDepth,
      engineThreads,
      goToPly,
      moves,
      stepVariation,
      variation,
    ],
  );

  // Clicking an engine PV line plays its first move on the board
  const handlePlayEngineUci = useCallback(
    (uci: string) => {
      if (uci.length < 4) return;
      const from = uci.slice(0, 2) as Square;
      const to = uci.slice(2, 4) as Square;
      const promo =
        uci.length >= 5 ? (uci[4] as PromotionPiece) : undefined;
      handleFreeMove(from, to, promo);
    },
    [handleFreeMove],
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
        if (gradeAlternative(loss) === 'accept') {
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
            status: gradeAlternative(loss) === 'close' ? 'close' : 'fail',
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
          if (gradeAlternative(loss) === 'accept') {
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
              status: gradeAlternative(loss) === 'close' ? 'close' : 'fail',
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
    const targetDepth =
      engineVariant === 'full' ? Math.max(engineDepth, 18) : engineDepth;
    return (
      <div className="review-state">
        <div className="review-state__panel">
          <div className="review-state__title-row">
            <Loader2 size={18} strokeWidth={1.75} className="games-spin" />
            <h1 className="review-state__title">
              {engineVariant === 'full'
                ? t('review.analysingTitleFull')
                : t('review.analysingTitle')}
            </h1>
          </div>
          <p className="review-state__meta font-mono">
            {t('review.analysingMeta', { depth: targetDepth, progress: pct })}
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
          <AnalysisModePicker />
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
          setVariation(null);
          setShowBest(false);
          setIsPlaying(false);
          cancelRetry();
        }}
        onReanalyse={() => {
          void analysisQueue.enqueue(game.id, true, { bypassCache: true });
        }}
      />
    );
  }

  // --- Interactive Review View ---
  const storedEval = currentMove ? currentMove.input.after : analysis.initialEval;

  const displayedEval: PositionEval | null = (() => {
    if (retry.active && currentMove) {
      return currentMove.input.before;
    }
    if (variation) {
      if (liveEval && liveEval.fen === boardFen) return liveEval;
      if (activeVariationMove?.afterEval) return activeVariationMove.afterEval;
      return storedEval;
    }
    if (engineLinesEnabled && liveEval && liveEval.fen === boardFen && liveEval.depth >= storedEval.depth) {
      return liveEval;
    }
    return storedEval;
  })();

  const evalChip = formatPositionEvalChip(displayedEval);

  const lastMoveHighlight = (() => {
    if (retry.active) {
      if (retry.triedMove) return retry.triedMove;
      const prevMove = clampedPly > 0 ? moves[clampedPly - 1] : null;
      return prevMove ? uciToSquares(prevMove.uci) : null;
    }
    if (variation) {
      if (activeVariationMove) {
        return { from: activeVariationMove.from, to: activeVariationMove.to };
      }
      return currentMove ? uciToSquares(currentMove.uci) : null;
    }
    return currentMove ? uciToSquares(currentMove.uci) : null;
  })();

  const checkSquare = findCheckedKingSquare(boardFen);

  const arrows: BoardArrow[] = (() => {
    // Variation mode: show played move + live best-move arrow for the side to move immediately
    if (variation) {
      const list: BoardArrow[] = [];
      if (activeVariationMove) {
        list.push({
          from: activeVariationMove.from,
          to: activeVariationMove.to,
          variant: 'played',
        });
      }
      const liveBestUci =
        liveEval && liveEval.fen === boardFen ? liveEval.lines[0]?.uci : undefined;
      const liveBest = uciToSquares(liveBestUci);
      if (liveBest) {
        list.push({ from: liveBest.from, to: liveBest.to, variant: 'best' });
      }
      return list;
    }

    // Engine lines ON (outside retry): show played move + live best-move arrow for the side to move immediately
    if (engineLinesEnabled && !retry.active) {
      const list: BoardArrow[] = [];
      if (currentMove) {
        const played = uciToSquares(currentMove.uci);
        if (played) {
          list.push({ from: played.from, to: played.to, variant: 'played' });
        }
      }
      const activeEval =
        liveEval && liveEval.fen === boardFen ? liveEval : storedEval;
      const liveBest = uciToSquares(activeEval?.lines[0]?.uci);
      if (liveBest) {
        list.push({ from: liveBest.from, to: liveBest.to, variant: 'best' });
      }
      return list;
    }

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

    const moveWasNotBest =
      currentMove.classification !== 'best' &&
      currentMove.classification !== 'brilliant' &&
      currentMove.classification !== 'great' &&
      currentMove.classification !== 'book';

    if ((showBest || moveWasNotBest) && bestDiffers && best) {
      list.push({ from: best.from, to: best.to, variant: 'best' });
    } else if (showBest && best && !bestDiffers) {
      list.push({ from: best.from, to: best.to, variant: 'best' });
    }

    return list;
  })();

  const boardBadge = (() => {
    if (retry.active) return null;
    if (variation) {
      if (!activeVariationMove?.plyResult) return null;
      return {
        square: activeVariationMove.to,
        classification: activeVariationMove.plyResult.cls,
        animateKey: `var-${variation.branchPly}-${activeVariationMove.index}-${activeVariationMove.uci}-${activeVariationMove.plyResult.cls}`,
      };
    }
    if (!currentMove) return null;
    const sq = uciToSquares(currentMove.uci);
    if (!sq) return null;
    return {
      square: sq.to,
      classification: currentMove.classification,
      animateKey: `${game.id}-${clampedPly}`,
    };
  })();

  const boardInteractive = retry.active
    ? !retry.checking && retry.status !== 'success'
    : true;

  const boardMovableColor: PlayerColor | 'none' = retry.active
    ? currentMove?.color ?? 'none'
    : sideToMove(boardFen) === 'w'
      ? 'white'
      : 'black';

  const topPlayer =
    orientation === 'white'
      ? {
          name: game.blackUsername,
          ratingText: formatPlayerRating(game.blackRating, game.blackRatingLabel),
          acc: analysis.blackAccuracy,
          color: 'black' as const,
        }
      : {
          name: game.whiteUsername,
          ratingText: formatPlayerRating(game.whiteRating, game.whiteRatingLabel),
          acc: analysis.whiteAccuracy,
          color: 'white' as const,
        };
  const bottomPlayer =
    orientation === 'white'
      ? {
          name: game.whiteUsername,
          ratingText: formatPlayerRating(game.whiteRating, game.whiteRatingLabel),
          acc: analysis.whiteAccuracy,
          color: 'white' as const,
        }
      : {
          name: game.blackUsername,
          ratingText: formatPlayerRating(game.blackRating, game.blackRatingLabel),
          acc: analysis.blackAccuracy,
          color: 'black' as const,
        };

  const canStepPrev = variation ? variation.cursor > -1 : clampedPly > -1;
  const canStepNext = variation
    ? variation.cursor < variation.moves.length - 1
    : clampedPly < moves.length - 1;

  const branchMoveNumber =
    variation && variation.branchPly >= 0
      ? moves[variation.branchPly]?.moveNumber ?? 1
      : 1;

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
              setVariation(null);
              setIsPlaying(false);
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

      {/* Main layout: Eval bar + Board on left, Premium Review panel on right */}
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
                {topPlayer.ratingText && (
                  <span className="review-player-bar__rating font-mono">
                    ({topPlayer.ratingText})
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
                interactive={boardInteractive}
                movableColor={boardMovableColor}
                getLegalMoves={getBoardLegalMoves}
                lastMove={lastMoveHighlight}
                checkSquare={checkSquare}
                arrows={arrows}
                badge={boardBadge}
                boardTheme={boardTheme}
                onMove={retry.active ? handleRetryMove : handleFreeMove}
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
                {bottomPlayer.ratingText && (
                  <span className="review-player-bar__rating font-mono">
                    ({bottomPlayer.ratingText})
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

        {/* Right panel order: Coach bubble -> Full-width Next -> [Variation + Engine lines] -> Move list -> Eval graph -> Playback bar */}
        <aside className="review-panel">
          {/* 1. Coach speech bubble */}
          {(() => {
            const evalChipEl = (
              <span className={`eval-chip eval-chip--${evalChip.side} font-mono`}>
                {evalChip.text}
              </span>
            );

            const toneForClass = (cls: Classification | undefined): CoachBubbleTone => {
              if (cls === 'blunder' || cls === 'miss') return 'blunder';
              if (cls === 'mistake') return 'mistake';
              if (cls === 'brilliant' || cls === 'great' || cls === 'best') return 'success';
              return 'neutral';
            };

            if (variation) {
              if (activeVariationMove && activeVariationMove.plyResult && variationExplanation) {
                return (
                  <CoachBubble
                    classification={activeVariationMove.plyResult.cls}
                    badgeKey={`coach-var-${activeVariationMove.index}-${activeVariationMove.plyResult.cls}`}
                    headline={variationExplanation.headline}
                    meta={
                      <>
                        {activeVariationMove.moveNumber}
                        {activeVariationMove.color === 'white' ? '.' : '…'}{' '}
                        <FigurineSan
                          san={activeVariationMove.san}
                          color={activeVariationMove.color === 'white' ? 'w' : 'b'}
                        />
                      </>
                    }
                    rightSlot={evalChipEl}
                    tone={toneForClass(activeVariationMove.plyResult.cls)}
                    actions={
                      <>
                        <button type="button" className="btn btn-sm" onClick={exitVariation}>
                          <Undo2 size={14} strokeWidth={1.75} />
                          <span>{t('review.btn.backToGame')}</span>
                        </button>
                        <button
                          type="button"
                          className={showBest ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'}
                          onClick={() => setShowBest((prev) => !prev)}
                        >
                          <Compass size={14} strokeWidth={1.75} />
                          <span>
                            {showBest ? t('review.btn.hideBest') : t('review.btn.showBest')}
                          </span>
                        </button>
                      </>
                    }
                  >
                    {variationExplanation.sentences.map((s, i) => (
                      <p key={i} className="coach-bubble__serif">
                        {s}
                      </p>
                    ))}
                  </CoachBubble>
                );
              }

              if (activeVariationMove) {
                return (
                  <CoachBubble
                    headline={
                      <>
                        {activeVariationMove.moveNumber}
                        {activeVariationMove.color === 'white' ? '.' : '…'}{' '}
                        <FigurineSan
                          san={activeVariationMove.san}
                          color={activeVariationMove.color === 'white' ? 'w' : 'b'}
                        />
                      </>
                    }
                    meta={t('review.variation.analysing')}
                    rightSlot={evalChipEl}
                    actions={
                      <>
                        <button type="button" className="btn btn-sm" onClick={exitVariation}>
                          <Undo2 size={14} strokeWidth={1.75} />
                          <span>{t('review.btn.backToGame')}</span>
                        </button>
                        <button
                          type="button"
                          className={showBest ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'}
                          onClick={() => setShowBest((prev) => !prev)}
                        >
                          <Compass size={14} strokeWidth={1.75} />
                          <span>
                            {showBest ? t('review.btn.hideBest') : t('review.btn.showBest')}
                          </span>
                        </button>
                      </>
                    }
                  />
                );
              }

              return (
                <CoachBubble
                  headline={t('review.variation.title')}
                  rightSlot={evalChipEl}
                  actions={
                    <>
                      <button type="button" className="btn btn-sm" onClick={exitVariation}>
                        <Undo2 size={14} strokeWidth={1.75} />
                        <span>{t('review.btn.backToGame')}</span>
                      </button>
                      <button
                        type="button"
                        className={showBest ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'}
                        onClick={() => setShowBest((prev) => !prev)}
                      >
                        <Compass size={14} strokeWidth={1.75} />
                        <span>
                          {showBest ? t('review.btn.hideBest') : t('review.btn.showBest')}
                        </span>
                      </button>
                    </>
                  }
                >
                  <p className="coach-bubble__serif">{t('review.variation.atBranch')}</p>
                </CoachBubble>
              );
            }

            if (currentMove && gameExplanation) {
              return (
                <CoachBubble
                  classification={currentMove.classification}
                  badgeKey={`coach-${clampedPly}-${currentMove.classification}`}
                  headline={gameExplanation.headline}
                  meta={
                    <>
                      {currentMove.moveNumber}
                      {currentMove.color === 'white' ? '.' : '…'}{' '}
                      <FigurineSan
                        san={currentMove.san}
                        color={currentMove.color === 'white' ? 'w' : 'b'}
                      />
                    </>
                  }
                  rightSlot={evalChipEl}
                  tone={toneForClass(currentMove.classification)}
                  actions={
                    <>
                      <button
                        type="button"
                        className={showBest ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'}
                        onClick={() => setShowBest((prev) => !prev)}
                      >
                        <Compass size={14} strokeWidth={1.75} />
                        <span>
                          {showBest ? t('review.btn.hideBest') : t('review.btn.showBest')}
                        </span>
                      </button>

                      <button
                        type="button"
                        className={retry.active ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'}
                        onClick={toggleRetry}
                      >
                        <RotateCcw size={14} strokeWidth={1.75} />
                        <span>
                          {retry.active ? t('review.btn.exitRetry') : t('review.btn.retry')}
                        </span>
                      </button>

                      <button
                        type="button"
                        className={
                          engineLinesEnabled ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'
                        }
                        onClick={() => setEngineLinesEnabled((prev) => !prev)}
                        aria-pressed={engineLinesEnabled}
                      >
                        <Cpu size={14} strokeWidth={1.75} />
                        <span>{t('review.btn.engineLines')}</span>
                      </button>
                    </>
                  }
                >
                  {retry.active ? (
                    <div
                      className={[
                        'coach-bubble__retry-box',
                        retry.status === 'success' ? 'coach-bubble__retry-box--success' : '',
                        retry.status === 'fail' ? 'coach-bubble__retry-box--fail' : '',
                        retry.status === 'close' ? 'coach-bubble__retry-box--close' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {retry.checking ? (
                        <span className="coach-bubble__retry-row">
                          <Loader2 size={14} strokeWidth={1.75} className="games-spin" />
                          <span>{t('review.retry.checking')}</span>
                        </span>
                      ) : retry.status === 'success' ? (
                        <p className="coach-bubble__serif">
                          {t('review.retry.success', { san: retry.triedSan ?? '' })}
                        </p>
                      ) : retry.status === 'close' ? (
                        <span>{t('review.retry.close', { san: retry.triedSan ?? '', loss: Math.round(retry.lossPct ?? 0) })}</span>
                      ) : retry.status === 'fail' ? (
                        <p className="coach-bubble__serif">
                          {t('review.retry.fail', {
                            san: retry.triedSan ?? '',
                            loss: Math.round(retry.lossPct ?? 0),
                          })}
                        </p>
                      ) : (
                        <p className="coach-bubble__serif">
                          {t('review.retry.prompt', { san: currentMove.san })}
                        </p>
                      )}
                    </div>
                  ) : (
                    gameExplanation.sentences.map((s, i) => (
                      <p key={i} className="coach-bubble__serif">
                        {s}
                      </p>
                    ))
                  )}
                </CoachBubble>
              );
            }

            return (
              <CoachBubble
                headline={t('review.openingPosition')}
                rightSlot={evalChipEl}
                actions={
                  <button
                    type="button"
                    className={
                      engineLinesEnabled ? 'btn btn-sm coach-btn--active' : 'btn btn-sm'
                    }
                    onClick={() => setEngineLinesEnabled((prev) => !prev)}
                    aria-pressed={engineLinesEnabled}
                  >
                    <Cpu size={14} strokeWidth={1.75} />
                    <span>{t('review.btn.engineLines')}</span>
                  </button>
                }
              >
                <p className="coach-bubble__serif">{t('review.openingHint')}</p>
              </CoachBubble>
            );
          })()}

          {/* 2. Full-width primary 'Next' button */}
          <button
            type="button"
            className="btn btn-primary review-next-btn"
            disabled={!canStepNext}
            onClick={() => {
              setIsPlaying(false);
              if (variation) {
                stepVariation(variation.cursor + 1);
              } else {
                goToPly(clampedPly + 1);
              }
            }}
          >
            <span>{t('review.btn.next')}</span>
            <ChevronRight size={16} strokeWidth={2} />
          </button>

          {/* Variation strip (shown while in a variation) */}
          {variation && (
            <section className="variation-card" aria-label={t('review.variation.title')}>
              <div className="variation-card__header">
                <div className="variation-card__title-group">
                  <GitBranch size={13} strokeWidth={1.75} />
                  <span className="variation-card__title">{t('review.variation.title')}</span>
                  <span className="variation-card__branch font-mono">
                    {t('review.variation.branchFrom', { move: branchMoveNumber })}
                  </span>
                </div>
                <button
                  type="button"
                  className="variation-card__back"
                  onClick={exitVariation}
                >
                  <Undo2 size={12} strokeWidth={1.75} />
                  <span>{t('review.btn.backToGame')}</span>
                </button>
              </div>

              <div className="variation-card__moves font-mono">
                {variation.moves.map((vm, idx) => {
                  const showNum = idx === 0 || vm.color === 'white';
                  const active = variation.cursor === idx;
                  const cls = vm.plyResult?.cls;
                  const sanColorClass =
                    cls && COLORED_SAN_CLASSES.has(cls) ? `move-san--${cls}` : '';
                  return (
                    <button
                      key={`${vm.index}-${vm.uci}`}
                      type="button"
                      className={
                        active
                          ? 'variation-move variation-move--active'
                          : 'variation-move'
                      }
                      onClick={() => stepVariation(idx)}
                    >
                      {showNum && (
                        <span className="variation-move__num">
                          {vm.moveNumber}
                          {vm.color === 'white' ? '.' : '…'}
                        </span>
                      )}
                      {cls && <ClassBadge classification={cls} size="list" />}
                      <FigurineSan
                        san={vm.san}
                        color={vm.color === 'white' ? 'w' : 'b'}
                        className={sanColorClass}
                      />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Live MultiPV 3 Engine lines (always in variation, optional in normal positions) */}
          {(variation !== null || engineLinesEnabled) && !retry.active && (
            <EngineLinesPanel
              fen={boardFen}
              positionEval={liveEval && liveEval.fen === boardFen ? liveEval : null}
              searching={liveSearching}
              onPlayUci={handlePlayEngineUci}
            />
          )}

          {/* 3. Move list in FIGURINE notation (badge before move, coloured SAN for key classes) */}
          <section className="review-moves-section" aria-label={t('review.moves.label')}>
            <div className="scoresheet-head" aria-hidden="true">
              <span>#</span>
              <span>{t('review.scoresheet.white')}</span>
              <span>{t('review.scoresheet.black')}</span>
            </div>
            <div ref={movesListRef} className="review-moves-list">
              {moveRows.map((row) => (
                <div key={row.moveNumber} className="move-row">
                  <span className="move-row__num font-mono">{row.moveNumber}.</span>

                  {row.white ? (
                    <button
                      data-ply={row.white.ply}
                      type="button"
                      className={
                        !variation && clampedPly === row.white.ply
                          ? 'move-cell move-cell--active font-mono'
                          : variation && variation.branchPly === row.white.ply
                            ? 'move-cell move-cell--branch font-mono'
                            : 'move-cell font-mono'
                      }
                      onClick={() => {
                        setIsPlaying(false);
                        goToPly(row.white!.ply);
                      }}
                    >
                      <ClassBadge classification={row.white.classification} size="list" />
                      <FigurineSan
                        san={row.white.san}
                        color="w"
                        className={
                          COLORED_SAN_CLASSES.has(row.white.classification)
                            ? `move-cell__san move-san--${row.white.classification}`
                            : 'move-cell__san'
                        }
                      />
                    </button>
                  ) : (
                    <span className="move-cell move-cell--empty font-mono">…</span>
                  )}

                  {row.black ? (
                    <button
                      data-ply={row.black.ply}
                      type="button"
                      className={
                        !variation && clampedPly === row.black.ply
                          ? 'move-cell move-cell--active font-mono'
                          : variation && variation.branchPly === row.black.ply
                            ? 'move-cell move-cell--branch font-mono'
                            : 'move-cell font-mono'
                      }
                      onClick={() => {
                        setIsPlaying(false);
                        goToPly(row.black!.ply);
                      }}
                    >
                      <ClassBadge classification={row.black.classification} size="list" />
                      <FigurineSan
                        san={row.black.san}
                        color="b"
                        className={
                          COLORED_SAN_CLASSES.has(row.black.classification)
                            ? `move-cell__san move-san--${row.black.classification}`
                            : 'move-cell__san'
                        }
                      />
                    </button>
                  ) : (
                    <span className="move-cell move-cell--empty" />
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* 4. Eval graph */}
          <section className="review-graph-section">
            <EvalGraph
              winsWhite={analysis.winsWhite}
              moves={moves}
              currentPly={clampedPly}
              onSelectPly={(p) => {
                setIsPlaying(false);
                goToPly(p, false);
              }}
              ariaLabel={t('review.graph.label')}
            />
          </section>

          {/* 5. Playback bar: first / prev / play-pause (1.2 s) / next / last */}
          <section className="review-playback" aria-label="Playback controls">
            <div className="review-nav-controls">
              <button
                type="button"
                className="btn btn-sm review-nav-btn"
                disabled={!canStepPrev}
                onClick={() => {
                  setIsPlaying(false);
                  if (variation) {
                    stepVariation(-1, false);
                  } else {
                    goToPly(-1, false);
                  }
                }}
                aria-label={t('review.btn.first')}
                title={t('review.btn.first')}
              >
                <ChevronFirst size={16} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className="btn btn-sm review-nav-btn"
                disabled={!canStepPrev}
                onClick={() => {
                  setIsPlaying(false);
                  if (variation) {
                    stepVariation(variation.cursor - 1);
                  } else {
                    goToPly(clampedPly - 1);
                  }
                }}
                aria-label={t('review.btn.prev')}
                title={t('review.btn.prev')}
              >
                <ChevronLeft size={16} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className={
                  isPlaying
                    ? 'btn btn-sm review-nav-btn coach-btn--active'
                    : 'btn btn-sm review-nav-btn'
                }
                disabled={moves.length === 0 && !variation}
                onClick={toggleAutoplay}
                aria-label={isPlaying ? t('review.btn.pause') : t('review.btn.play')}
                title={isPlaying ? t('review.btn.pause') : t('review.btn.play')}
              >
                {isPlaying ? (
                  <Pause size={15} strokeWidth={1.75} />
                ) : (
                  <Play size={15} strokeWidth={1.75} />
                )}
              </button>
              <button
                type="button"
                className="btn btn-sm review-nav-btn"
                disabled={!canStepNext}
                onClick={() => {
                  setIsPlaying(false);
                  if (variation) {
                    stepVariation(variation.cursor + 1);
                  } else {
                    goToPly(clampedPly + 1);
                  }
                }}
                aria-label={t('review.btn.next')}
                title={t('review.btn.next')}
              >
                <ChevronRight size={16} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                className="btn btn-sm review-nav-btn"
                disabled={!canStepNext}
                onClick={() => {
                  setIsPlaying(false);
                  if (variation) {
                    stepVariation(variation.moves.length - 1, false);
                  } else {
                    goToPly(moves.length - 1, false);
                  }
                }}
                aria-label={t('review.btn.last')}
                title={t('review.btn.last')}
              >
                <ChevronLast size={16} strokeWidth={1.5} />
              </button>
            </div>
            <p className="review-shortcuts font-mono">{t('review.shortcuts')}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
