import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  Lightbulb,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import { db } from '../../db';
import { playSound } from '../../audio/sounds';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import {
  Board,
  type BoardArrow,
  type LegalMoveTarget,
  type PromotionPiece,
  type Square,
} from '../Board';
import { ClassBadge } from '../ClassBadge';
import {
  DEFAULT_PUZZLE_RATING,
  DEFAULT_PUZZLE_RD,
  DEFAULT_PUZZLE_VOL,
  updatePuzzleRating,
} from '../../training/glicko2';
import { formatThemeName, isTrainingTheme, type PuzzleItem } from '../../training/puzzles';
import { recordPuzzleCompleted } from '../../training/activity';
import { recordPuzzleSrs } from '../../training/srs';
import {
  applyUciMove,
  findCheckedKingSquare,
  getLegalMovesForFen,
  playMoveFeedbackSound,
  sameUci,
  uciToSquares,
} from '../../training/chessHelpers';
import type {
  PlayerColor,
  PuzzleAttemptResult,
  PuzzleProgressRecord,
} from '../../types/models';
import { explainWrongMove, gradeAlternative } from '../../coach/wrongMove';
import { quickCheckEngine } from '../../engine/stockfish';
import './PuzzlePlayer.css';

/** Wrong move played out on the board, the punishing reply, and the coach's reason. */
interface PuzzleRefutation {
  puzzleId: string;
  wrongFrom: Square;
  wrongTo: Square;
  fenAfterWrong: string;
  stage: 'thinking' | 'explained' | 'reply';
  replyUci: string | null;
  fenAfterReply: string | null;
  headline: string | null;
  sentences: string[];
}

const evaluateQuick = (fen: string, opts: { depth: number; multiPv: number }) =>
  quickCheckEngine.evaluate(fen, { depth: opts.depth, multiPv: opts.multiPv, threads: 1, useCache: true });

export interface PuzzleOutcome {
  puzzleId: string;
  result: PuzzleAttemptResult;
  solvedCleanly: boolean;
  usedHint: boolean;
  attempts: number;
  ratingDelta: number;
}

export interface PuzzlePlayerProps {
  puzzle: PuzzleItem;
  /** Optional tag shown in panel header (e.g. "3 / 10" or "Fork" or "From your game"). */
  contextLabel?: string;
  /** Optional badge text indicating SRS retry. */
  isSrsRetry?: boolean;
  onComplete?: (outcome: PuzzleOutcome) => void;
  onNext?: () => void;
  nextLabel?: string;
}

interface TimelineStep {
  fen: string;
  san?: string;
  uci?: string;
  from?: Square;
  to?: Square;
  moveNumber: number;
  color: 'w' | 'b';
}

type SolverPhase =
  | 'setup'
  | 'solving'
  | 'opponent'
  | 'solved'
  | 'solution';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getSolverColor(puzzle: PuzzleItem): PlayerColor {
  const chess = new Chess(puzzle.fen);
  const initialTurn = chess.turn();
  if (puzzle.hasSetupMove) {
    return initialTurn === 'w' ? 'black' : 'white';
  }
  return initialTurn === 'w' ? 'white' : 'black';
}

export function PuzzlePlayer(props: PuzzlePlayerProps) {
  return <PuzzlePlayerInner key={props.puzzle.id} {...props} />;
}

function PuzzlePlayerInner({
  puzzle,
  contextLabel,
  isSrsRetry = false,
  onComplete,
  onNext,
  nextLabel,
}: PuzzlePlayerProps) {
  const { t, lang } = useI18n();
  const [refutationState, setRefutation] = useState<PuzzleRefutation | null>(null);
  // A new puzzle never inherits the previous puzzle's refutation.
  const refutation = refutationState?.puzzleId === puzzle.id ? refutationState : null;
  const refutationReqRef = useRef(0);
  // A different move that also fixes the mistake (puzzles from your own games only).
  const [altNoteState, setAltNote] = useState<{ puzzleId: string; san: string; bestSan: string } | null>(null);
  const altNote = altNoteState?.puzzleId === puzzle.id ? altNoteState : null;
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const puzzleRating = useAppStore((s) => s.settings.puzzleRating);
  const puzzleRd = useAppStore((s) => s.settings.puzzleRd);
  const puzzleVol = useAppStore((s) => s.settings.puzzleVol);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const solverColor = useMemo(() => getSolverColor(puzzle), [puzzle]);
  const [orientationOverride, setOrientationOverride] = useState<PlayerColor | null>(null);
  const orientation = orientationOverride ?? solverColor;

  // Timeline of positions reached so far (index 0 = puzzle.fen before setup move)
  const [timeline, setTimeline] = useState<TimelineStep[]>(() => {
    const chess = new Chess(puzzle.fen);
    return [
      {
        fen: puzzle.fen,
        moveNumber: chess.moveNumber(),
        color: chess.turn(),
      },
    ];
  });
  const [viewIndex, setViewIndex] = useState<number>(0);

  // `moveIdx` = next expected index in `puzzle.moves`
  const [moveIdx, setMoveIdx] = useState<number>(0);
  const [phase, setPhase] = useState<SolverPhase>(() => {
    if (puzzle.moves.length === 0) return 'solved';
    return puzzle.hasSetupMove ? 'setup' : 'solving';
  });
  const [feedback, setFeedback] = useState<'none' | 'keepGoing' | 'wrong'>('none');
  const [attempts, setAttempts] = useState<number>(0);
  const [hintSquare, setHintSquare] = useState<Square | null>(null);
  const [lockedResult, setLockedResult] = useState<PuzzleAttemptResult | null>(null);
  const [isReplay, setIsReplay] = useState<boolean>(false);
  const [ratingDelta, setRatingDelta] = useState<number | null>(null);

  const lockedResultRef = useRef<PuzzleAttemptResult | null>(null);
  const usedHintRef = useRef<boolean>(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const delay = prefersReducedMotion() ? 0 : ms;
    const id = window.setTimeout(fn, delay);
    timersRef.current.push(id);
  }, []);

  /**
   * Locks and persists the FIRST outcome of this puzzle.
   * Subsequent replays after Show solution / failure / hint never mutate rating, SRS, or stats.
   */
  const lockAndPersistOutcome = useCallback(
    async (
      result: PuzzleAttemptResult,
      currentAttempts: number,
    ): Promise<{ delta: number; wasFirstLock: boolean }> => {
      if (lockedResultRef.current !== null) {
        return { delta: 0, wasFirstLock: false };
      }
      lockedResultRef.current = result;
      setLockedResult(result);

      const nextGlicko = updatePuzzleRating(
        {
          rating: puzzleRating ?? DEFAULT_PUZZLE_RATING,
          rd: puzzleRd ?? DEFAULT_PUZZLE_RD,
          vol: puzzleVol ?? DEFAULT_PUZZLE_VOL,
        },
        puzzle.rating,
        result,
      );

      setRatingDelta(nextGlicko.delta);

      void updateSettings({
        puzzleRating: nextGlicko.rating,
        puzzleRd: nextGlicko.rd,
        puzzleVol: nextGlicko.vol,
      });

      const now = Date.now();
      // Hinted ('assisted') and 'failed' both go to SRS as failed; only 'solved' passes SRS
      const srsCard = await recordPuzzleSrs(puzzle.id, result, now, puzzle.source);

      const existing = await db.puzzleProgress.get(puzzle.id);
      const isSolved = result === 'solved';
      const isAssisted = result === 'assisted';
      const isFailed = result === 'failed';

      const nextRecord: PuzzleProgressRecord = existing
        ? {
            ...existing,
            attempts: existing.attempts + Math.max(1, currentAttempts),
            solvedCount: existing.solvedCount + (isSolved ? 1 : 0),
            assistedCount: (existing.assistedCount ?? 0) + (isAssisted ? 1 : 0),
            failedCount: existing.failedCount + (isFailed ? 1 : 0),
            lastResult: result,
            lastAttemptAt: now,
            nextDueAt: srsCard?.dueAt,
          }
        : {
            id: puzzle.id,
            source: puzzle.source,
            ...(puzzle.gameId ? { gameId: puzzle.gameId } : {}),
            fen: puzzle.fen,
            moves: puzzle.moves,
            rating: puzzle.rating,
            themes: puzzle.themes,
            attempts: Math.max(1, currentAttempts),
            solvedCount: isSolved ? 1 : 0,
            assistedCount: isAssisted ? 1 : 0,
            failedCount: isFailed ? 1 : 0,
            lastResult: result,
            lastAttemptAt: now,
            ...(srsCard ? { nextDueAt: srsCard.dueAt } : {}),
          };

      await db.puzzleProgress.put(nextRecord);
      void recordPuzzleCompleted(
        { isPersonal: puzzle.source === 'personal', solved: isSolved },
        now,
      );

      onComplete?.({
        puzzleId: puzzle.id,
        result,
        solvedCleanly: isSolved,
        usedHint: isAssisted || usedHintRef.current,
        attempts: Math.max(1, currentAttempts),
        ratingDelta: nextGlicko.delta,
      });

      return { delta: nextGlicko.delta, wasFirstLock: true };
    },
    [onComplete, puzzle, puzzleRating, puzzleRd, puzzleVol, updateSettings],
  );

  // Auto-play the opponent's setup move (moves[0]) for Lichess puzzles
  useEffect(() => {
    if (!puzzle.hasSetupMove || puzzle.moves.length === 0) return;

    schedule(() => {
      const chess = new Chess(puzzle.fen);
      const moveNum = chess.moveNumber();
      const turn = chess.turn();
      const applied = applyUciMove(chess, puzzle.moves[0]!);
      if (!applied) {
        setPhase('solving');
        return;
      }
      playMoveFeedbackSound(applied.san);
      const step: TimelineStep = {
        fen: chess.fen(),
        san: applied.san,
        uci: puzzle.moves[0]!,
        from: applied.from,
        to: applied.to,
        moveNumber: moveNum,
        color: turn,
      };
      setTimeline((prev) => [prev[0]!, step]);
      setViewIndex(1);
      setMoveIdx(1);
      setPhase('solving');
    }, 340);
  }, [puzzle, schedule]);

  const currentStep = timeline[viewIndex] ?? timeline[timeline.length - 1]!;
  const latestStep = timeline[timeline.length - 1]!;
  const isViewingLatest = viewIndex === timeline.length - 1;
  const isFinished = phase === 'solved' || phase === 'solution';

  const handleRestart = useCallback(() => {
    clearTimers();
    if (lockedResultRef.current !== null) {
      setIsReplay(true);
    }
    const chess = new Chess(puzzle.fen);
    const startStep: TimelineStep = {
      fen: puzzle.fen,
      moveNumber: chess.moveNumber(),
      color: chess.turn(),
    };
    setTimeline([startStep]);
    setViewIndex(0);
    setMoveIdx(0);
    setFeedback('none');
    setAltNote(null);
    setHintSquare(null);
    if (puzzle.hasSetupMove && puzzle.moves[0]) {
      setPhase('setup');
      schedule(() => {
        const c = new Chess(puzzle.fen);
        const moveNum = c.moveNumber();
        const turn = c.turn();
        const applied = applyUciMove(c, puzzle.moves[0]!);
        if (!applied) {
          setPhase('solving');
          return;
        }
        playMoveFeedbackSound(applied.san);
        setTimeline([
          startStep,
          {
            fen: c.fen(),
            san: applied.san,
            uci: puzzle.moves[0]!,
            from: applied.from,
            to: applied.to,
            moveNumber: moveNum,
            color: turn,
          },
        ]);
        setViewIndex(1);
        setMoveIdx(1);
        setPhase('solving');
      }, 260);
    } else {
      setPhase('solving');
    }
  }, [clearTimers, puzzle, schedule]);

  const handleHint = useCallback(() => {
    if (phase !== 'solving') return;
    const expectedUci = puzzle.moves[moveIdx];
    const sq = uciToSquares(expectedUci);
    if (!sq) return;
    usedHintRef.current = true;
    setHintSquare(sq.from);
    setViewIndex(timeline.length - 1);
  }, [moveIdx, phase, puzzle.moves, timeline.length]);

  const handleShowSolution = useCallback(() => {
    if (phase === 'setup' || phase === 'solution') return;
    clearTimers();
    setHintSquare(null);
    setFeedback('none');
    setPhase('solution');

    if (lockedResultRef.current === null) {
      void lockAndPersistOutcome('failed', Math.max(1, attempts));
    }

    // Play out all remaining moves in puzzle.moves sequentially with normal animation
    const startFen = latestStep.fen;
    const remaining = puzzle.moves.slice(moveIdx);
    if (remaining.length === 0) return;

    const chess = new Chess(startFen);
    const futureSteps: TimelineStep[] = [];
    for (const uci of remaining) {
      const moveNum = chess.moveNumber();
      const turn = chess.turn();
      const applied = applyUciMove(chess, uci);
      if (!applied) break;
      futureSteps.push({
        fen: chess.fen(),
        san: applied.san,
        uci,
        from: applied.from,
        to: applied.to,
        moveNumber: moveNum,
        color: turn,
      });
    }

    const baseLen = timeline.length;
    futureSteps.forEach((step, idx) => {
      schedule(() => {
        if (step.san) playMoveFeedbackSound(step.san);
        setTimeline((prev) => {
          if (prev.length >= baseLen + idx + 1) return prev;
          return [...prev, step];
        });
        setViewIndex(baseLen + idx);
        setMoveIdx(moveIdx + idx + 1);
      }, idx * 460 + 80);
    });
  }, [
    attempts,
    clearTimers,
    latestStep.fen,
    lockAndPersistOutcome,
    moveIdx,
    phase,
    puzzle.moves,
    schedule,
    timeline.length,
  ]);

  const handleFlip = useCallback(() => {
    setOrientationOverride((prev) => {
      const cur = prev ?? solverColor;
      return cur === 'white' ? 'black' : 'white';
    });
  }, [solverColor]);

  const getLegalMoves = useCallback(
    (square: Square): LegalMoveTarget[] => {
      if (phase !== 'solving' || !isViewingLatest) return [];
      return getLegalMovesForFen(latestStep.fen, square);
    },
    [isViewingLatest, latestStep.fen, phase],
  );

  const handleUserMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (phase !== 'solving' || !isViewingLatest) return;
      const expectedUci = puzzle.moves[moveIdx];
      if (!expectedUci) return;

      const chess = new Chess(latestStep.fen);
      const moveNum = chess.moveNumber();
      const turn = chess.turn();
      let applied;
      try {
        applied = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      } catch {
        return;
      }

      const playedUci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
      const isFinalMove = moveIdx >= puzzle.moves.length - 1;

      // Lichess rule: accept exact UCI match OR any legal move delivering checkmate on the final solver move
      const isCorrect =
        sameUci(playedUci, expectedUci) || (isFinalMove && chess.isCheckmate());

      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);

      if (!isCorrect) {
        // A puzzle from your own game is a real position, not a composed puzzle with one
        // answer: any move that also fixes the mistake counts, so let the engine judge first.
        const gradeByEngine = puzzle.source === 'personal';
        const markWrong = () => {
          playSound('fail');
          setFeedback('wrong');
          if (lockedResultRef.current === null) {
            void lockAndPersistOutcome('failed', nextAttempts);
          }
        };
        if (!gradeByEngine) markWrong();
        // Play the wrong move out: show it, then how the opponent punishes it, and why.
        const fenBefore = latestStep.fen;
        const reqId = ++refutationReqRef.current;
        setRefutation({
          puzzleId: puzzle.id,
          wrongFrom: applied.from as Square,
          wrongTo: applied.to as Square,
          fenAfterWrong: chess.fen(),
          stage: 'thinking',
          replyUci: null,
          fenAfterReply: null,
          headline: null,
          sentences: [],
        });
        void explainWrongMove(fenBefore, playedUci, lang, evaluateQuick, { depth: 12 })
          .then((fb) => {
            if (refutationReqRef.current !== reqId) return;
            if (gradeByEngine) {
              const grade = gradeAlternative(fb.result.loss);
              if (grade === 'accept') {
                // Counts as solved: the line ends here, since the stored solution no longer applies.
                setRefutation(null);
                setHintSquare(null);
                const bestChess = new Chess(fenBefore);
                const best = applyUciMove(bestChess, expectedUci);
                setAltNote({ puzzleId: puzzle.id, san: applied.san, bestSan: best?.san ?? expectedUci });
                const altTimeline = [
                  ...timeline,
                  {
                    fen: chess.fen(),
                    san: applied.san,
                    uci: playedUci,
                    from: applied.from as Square,
                    to: applied.to as Square,
                    moveNumber: moveNum,
                    color: turn,
                  },
                ];
                setTimeline(altTimeline);
                setViewIndex(altTimeline.length - 1);
                setMoveIdx(puzzle.moves.length);
                setFeedback('none');
                setPhase('solved');
                if (lockedResultRef.current === null) {
                  const outcome: PuzzleAttemptResult = usedHintRef.current ? 'assisted' : 'solved';
                  playSound(outcome === 'solved' ? 'success' : 'move');
                  void lockAndPersistOutcome(outcome, nextAttempts);
                } else {
                  playMoveFeedbackSound(applied.san);
                }
                return;
              }
              if (grade === 'close') {
                // Decent, but clearly not the fix: try again without counting it as a failure.
                playSound('fail');
                setFeedback('keepGoing');
                setRefutation({
                  puzzleId: puzzle.id,
                  wrongFrom: applied.from as Square,
                  wrongTo: applied.to as Square,
                  fenAfterWrong: fb.fenAfterWrong,
                  stage: 'explained',
                  replyUci: null,
                  fenAfterReply: null,
                  headline: t('puzzles.status.close', { san: applied.san }),
                  sentences: [],
                });
                return;
              }
              markWrong();
            }
            const base: PuzzleRefutation = {
              puzzleId: puzzle.id,
              wrongFrom: applied.from as Square,
              wrongTo: applied.to as Square,
              fenAfterWrong: fb.fenAfterWrong,
              stage: 'explained',
              replyUci: fb.replyUci,
              fenAfterReply: fb.fenAfterReply,
              headline: fb.explanation.headline,
              sentences: fb.explanation.sentences,
            };
            setRefutation(base);
            if (fb.fenAfterReply) {
              window.setTimeout(() => {
                if (refutationReqRef.current !== reqId) return;
                setRefutation({ ...base, stage: 'reply' });
                playSound('move');
              }, 700);
            }
          })
          .catch(() => {
            if (refutationReqRef.current !== reqId) return;
            if (gradeByEngine) markWrong();
            setRefutation((r) => (r ? { ...r, stage: 'explained' } : r));
          });
        return;
      }

      // Correct move!
      setHintSquare(null);
      const userStep: TimelineStep = {
        fen: chess.fen(),
        san: applied.san,
        uci: playedUci,
        from: applied.from as Square,
        to: applied.to as Square,
        moveNumber: moveNum,
        color: turn,
      };
      const nextTimeline = [...timeline, userStep];
      setTimeline(nextTimeline);
      setViewIndex(nextTimeline.length - 1);

      const nextMoveIdx = moveIdx + 1;
      setMoveIdx(nextMoveIdx);

      // Check if puzzle is now complete
      if (nextMoveIdx >= puzzle.moves.length || chess.isCheckmate()) {
        setPhase('solved');
        setFeedback('none');

        if (lockedResultRef.current === null) {
          const outcome: PuzzleAttemptResult = usedHintRef.current ? 'assisted' : 'solved';
          if (outcome === 'solved') {
            playSound('success');
          } else {
            playMoveFeedbackSound(applied.san);
          }
          void lockAndPersistOutcome(outcome, nextAttempts);
        } else {
          // Result is already locked (failed, assisted, or solved earlier); replay never changes it
          playMoveFeedbackSound(applied.san);
        }
        return;
      }

      // Opponent reply remains -> play it automatically with normal animation
      playMoveFeedbackSound(applied.san);
      setFeedback('keepGoing');
      setPhase('opponent');

      const oppUci = puzzle.moves[nextMoveIdx]!;
      const fenAfterUser = chess.fen();

      schedule(() => {
        const oppChess = new Chess(fenAfterUser);
        const oppMoveNum = oppChess.moveNumber();
        const oppTurn = oppChess.turn();
        const oppApplied = applyUciMove(oppChess, oppUci);
        if (!oppApplied) {
          setPhase('solved');
          return;
        }
        playMoveFeedbackSound(oppApplied.san);
        const oppStep: TimelineStep = {
          fen: oppChess.fen(),
          san: oppApplied.san,
          uci: oppUci,
          from: oppApplied.from,
          to: oppApplied.to,
          moveNumber: oppMoveNum,
          color: oppTurn,
        };
        setTimeline((prev) => [...prev, oppStep]);
        setViewIndex(nextTimeline.length);
        setMoveIdx(nextMoveIdx + 1);
        setPhase('solving');
      }, 320);
    },
    [
      attempts,
      isViewingLatest,
      lang,
      latestStep.fen,
      lockAndPersistOutcome,
      moveIdx,
      phase,
      puzzle.id,
      puzzle.moves,
      puzzle.source,
      schedule,
      t,
      timeline,
    ],
  );

  // Keyboard shortcuts: H hint, S solution, F flip, Enter/N next, ←/→ inspect steps
  useEffect(() => {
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
        case 'h':
        case 'H':
          if (phase === 'solving') {
            event.preventDefault();
            handleHint();
          }
          break;
        case 's':
        case 'S':
          if (phase === 'solving') {
            event.preventDefault();
            handleShowSolution();
          }
          break;
        case 'f':
        case 'F':
          event.preventDefault();
          handleFlip();
          break;
        case 'Enter':
        case 'n':
        case 'N':
          if (isFinished && onNext) {
            event.preventDefault();
            onNext();
          }
          break;
        case 'ArrowLeft':
          if (timeline.length > 1) {
            event.preventDefault();
            setViewIndex((idx) => Math.max(0, idx - 1));
          }
          break;
        case 'ArrowRight':
          if (viewIndex < timeline.length - 1) {
            event.preventDefault();
            setViewIndex((idx) => Math.min(timeline.length - 1, idx + 1));
          } else if (isFinished && onNext) {
            event.preventDefault();
            onNext();
          }
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleFlip, handleHint, handleShowSolution, isFinished, onNext, phase, timeline.length, viewIndex]);

  const retryAfterWrong = useCallback(() => {
    refutationReqRef.current++;
    setRefutation(null);
    setFeedback('none');
  }, []);

  const boardFen = refutation
    ? refutation.stage === 'reply' && refutation.fenAfterReply
      ? refutation.fenAfterReply
      : refutation.fenAfterWrong
    : currentStep.fen;
  const checkSquare = useMemo(() => findCheckedKingSquare(boardFen), [boardFen]);
  const lastMove = refutation
    ? refutation.stage === 'reply' && refutation.replyUci
      ? { from: refutation.replyUci.slice(0, 2) as Square, to: refutation.replyUci.slice(2, 4) as Square }
      : { from: refutation.wrongFrom, to: refutation.wrongTo }
    : currentStep.from && currentStep.to
      ? { from: currentStep.from, to: currentStep.to }
      : null;

  // Show an accent arrow when viewing a revealed solution move
  const arrows: BoardArrow[] = useMemo(() => {
    if (refutation) {
      if (refutation.stage === 'explained' && refutation.replyUci) {
        return [
          {
            from: refutation.replyUci.slice(0, 2) as Square,
            to: refutation.replyUci.slice(2, 4) as Square,
            variant: 'played',
          },
        ];
      }
      return [];
    }
    if (phase === 'solution' && currentStep.from && currentStep.to && viewIndex > 0) {
      return [{ from: currentStep.from, to: currentStep.to, variant: 'best' }];
    }
    return [];
  }, [currentStep.from, currentStep.to, phase, refutation, viewIndex]);

  // Visible training themes (shown ONLY after solving or showing solution per SPEC §6.4)
  const revealedThemes = useMemo(() => {
    const primary = puzzle.themes.filter(isTrainingTheme);
    const list = primary.length > 0 ? primary : puzzle.themes;
    return [...new Set(list)].map(formatThemeName);
  }, [puzzle.themes]);

  const statusText = (() => {
    if (phase === 'setup' || phase === 'opponent') return t('puzzles.status.opponentMoving');
    if (phase === 'solved') {
      if (lockedResult === 'failed') {
        return t('puzzles.status.replayLockedFailed');
      }
      if (lockedResult === 'assisted') {
        return isReplay
          ? t('puzzles.status.replayLockedAssisted')
          : t('puzzles.status.solvedHinted');
      }
      if (isReplay && lockedResult === 'solved') {
        return t('puzzles.status.replayLockedSolved');
      }
      if (altNote) return t('puzzles.status.alsoWorks', { san: altNote.san, best: altNote.bestSan });
      return t('puzzles.status.solved');
    }
    if (phase === 'solution') return t('puzzles.status.solutionShown');
    if (feedback === 'wrong') return t('puzzles.status.wrong');
    if (feedback === 'keepGoing') return t('puzzles.status.keepGoing');
    return t('puzzles.status.yourTurn');
  })();

  const statusTone = (() => {
    if (phase === 'solved') {
      if (lockedResult === 'failed') return 'puzzle-status--fail';
      if (lockedResult === 'assisted') return 'puzzle-status--good';
      return 'puzzle-status--success';
    }
    if (feedback === 'wrong' || phase === 'solution') return 'puzzle-status--fail';
    if (feedback === 'keepGoing') return 'puzzle-status--good';
    return '';
  })();

  const playedSteps = timeline.slice(1);

  return (
    <div className="puzzle-workspace">
      <div className="puzzle-board-col">
        <div className="puzzle-board-frame">
          <Board
            fen={boardFen}
            orientation={orientation}
            interactive={phase === 'solving' && isViewingLatest && !refutation}
            movableColor={phase === 'solving' && isViewingLatest && !refutation ? solverColor : 'none'}
            getLegalMoves={getLegalMoves}
            lastMove={lastMove}
            checkSquare={checkSquare}
            hintSquare={isViewingLatest ? hintSquare : null}
            arrows={arrows}
            boardTheme={boardTheme}
            onMove={handleUserMove}
          />
        </div>
      </div>

      <aside className="puzzle-panel">
        {/* Turn & context card */}
        <section className="puzzle-card" aria-live="polite">
          <div className="puzzle-card__head">
            <div className="puzzle-turn">
              <span
                className={
                  solverColor === 'white'
                    ? 'side-swatch side-swatch--white'
                    : 'side-swatch side-swatch--black'
                }
                aria-hidden="true"
              />
              <h2 className="puzzle-turn__title">
                {solverColor === 'white'
                  ? t('puzzles.whiteToMove')
                  : t('puzzles.blackToMove')}
              </h2>
            </div>

            <div className="puzzle-card__badges">
              {isSrsRetry && (
                <span className="puzzle-tag">{t('puzzles.source.srsRetry')}</span>
              )}
              {puzzle.source === 'personal' && (
                <span className="puzzle-tag">{t('puzzles.source.personal')}</span>
              )}
              {contextLabel && (
                <span className="puzzle-context font-mono">{contextLabel}</span>
              )}
            </div>
          </div>

          {/* Personal game context (when from analysed game) */}
          {puzzle.source === 'personal' && puzzle.gameId && (
            <div className="puzzle-origin">
              <div className="puzzle-origin__left">
                {puzzle.classification && (
                  <ClassBadge classification={puzzle.classification} size="list" />
                )}
                <span className="puzzle-origin__text">
                  {puzzle.moveNumber && puzzle.opponentName
                    ? t('puzzles.mistakes.fromGame', {
                        move: puzzle.moveNumber,
                        opponent: puzzle.opponentName,
                      })
                    : t('puzzles.source.personal')}
                  {puzzle.playedSan && (
                    <span className="puzzle-origin__played font-mono">
                      {' · '}
                      {t('puzzles.mistakes.youPlayed', { san: puzzle.playedSan })}
                    </span>
                  )}
                </span>
              </div>
              <Link
                to={`/review/${encodeURIComponent(puzzle.gameId)}`}
                className="puzzle-origin__link"
              >
                {t('puzzles.btn.openReview')}
              </Link>
            </div>
          )}

          {/* Status box */}
          <div className={`puzzle-status ${statusTone}`}>
            {refutation ? (
              <div className="puzzle-refutation">
                <p className="puzzle-status__serif">
                  {refutation.headline ?? t('openings.drill.thinking')}
                </p>
                {refutation.sentences.map((sentence) => (
                  <p key={sentence} className="puzzle-refutation__line">
                    {sentence}
                  </p>
                ))}
              </div>
            ) : (
              <p className="puzzle-status__serif">{statusText}</p>
            )}
            {ratingDelta !== null && (
              <span
                className={
                  ratingDelta > 0
                    ? 'puzzle-delta font-mono puzzle-delta--up'
                    : ratingDelta < 0
                      ? 'puzzle-delta font-mono puzzle-delta--down'
                      : 'puzzle-delta font-mono'
                }
              >
                {ratingDelta > 0 ? `+${ratingDelta}` : `${ratingDelta}`}
              </span>
            )}
          </div>

          {/* Stats row: Attempts + Puzzle rating */}
          <div className="puzzle-meta-row">
            <div className="puzzle-meta-item">
              <span className="puzzle-meta-item__label">{t('puzzles.attempts')}</span>
              <span className="puzzle-meta-item__val font-mono">{attempts}</span>
            </div>
            <div className="puzzle-meta-item">
              <span className="puzzle-meta-item__label">{t('puzzles.puzzleRating')}</span>
              <span className="puzzle-meta-item__val font-mono">
                {isFinished || lockedResult !== null ? puzzle.rating : '—'}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="puzzle-actions">
            {refutation ? (
              <>
                <button type="button" className="btn btn-sm btn-primary" onClick={retryAfterWrong}>
                  <RotateCcw size={14} strokeWidth={1.75} />
                  <span>{t('openings.drill.retryMove')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    retryAfterWrong();
                    handleShowSolution();
                  }}
                >
                  <Eye size={14} strokeWidth={1.5} />
                  <span>{t('puzzles.btn.showSolution')}</span>
                </button>
              </>
            ) : !isFinished ? (
              <>
                <button
                  type="button"
                  className={hintSquare ? 'btn btn-sm puzzle-btn--active' : 'btn btn-sm'}
                  onClick={handleHint}
                  disabled={phase !== 'solving'}
                >
                  <Lightbulb size={14} strokeWidth={1.5} />
                  <span>{t('puzzles.btn.hint')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleShowSolution}
                  disabled={phase !== 'solving'}
                >
                  <Eye size={14} strokeWidth={1.5} />
                  <span>{t('puzzles.btn.showSolution')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={handleFlip}
                  title={t('common.flip')}
                >
                  <Repeat size={14} strokeWidth={1.5} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleRestart}
                >
                  <RotateCcw size={14} strokeWidth={1.5} />
                  <span>{t('puzzles.btn.retry')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={handleFlip}
                  title={t('common.flip')}
                >
                  <Repeat size={14} strokeWidth={1.5} />
                </button>
                {onNext && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary puzzle-btn--next"
                    onClick={onNext}
                  >
                    <span>{nextLabel ?? t('puzzles.btn.next')}</span>
                    <ArrowRight size={14} strokeWidth={1.75} />
                  </button>
                )}
              </>
            )}
          </div>
        </section>

        {/* Themes card (hidden until solved/solution shown per SPEC §6.4) */}
        <section className="puzzle-card puzzle-card--compact">
          <div className="puzzle-section-label">{t('puzzles.themesLabel')}</div>
          {isFinished ? (
            <div className="puzzle-themes-list">
              {revealedThemes.map((label) => (
                <span key={label} className="puzzle-theme-item">
                  {label}
                </span>
              ))}
            </div>
          ) : (
            <p className="puzzle-muted">{t('puzzles.themesHidden')}</p>
          )}
        </section>

        {/* Played / solution moves list + step controls */}
        <section className="puzzle-moves-card">
          <div className="puzzle-moves-list">
            {playedSteps.length === 0 ? (
              <p className="puzzle-muted">{t('puzzles.status.yourTurn')}</p>
            ) : (
              playedSteps.map((step, i) => {
                const idx = i + 1;
                const active = idx === viewIndex;
                return (
                  <button
                    key={`${step.uci}-${idx}`}
                    type="button"
                    className={
                      active
                        ? 'puzzle-move-btn font-mono puzzle-move-btn--active'
                        : 'puzzle-move-btn font-mono'
                    }
                    onClick={() => setViewIndex(idx)}
                  >
                    <span className="puzzle-move-btn__num">
                      {step.moveNumber}
                      {step.color === 'w' ? '.' : '…'}
                    </span>
                    <span>{step.san}</span>
                  </button>
                );
              })
            )}
          </div>

          <div className="puzzle-nav-footer">
            <div className="puzzle-nav-controls">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setViewIndex((v) => Math.max(0, v - 1))}
                disabled={viewIndex <= 0}
                aria-label={t('review.btn.prev')}
              >
                <ChevronLeft size={15} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setViewIndex((v) => Math.min(timeline.length - 1, v + 1))}
                disabled={viewIndex >= timeline.length - 1}
                aria-label={t('review.btn.next')}
              >
                <ChevronRight size={15} strokeWidth={1.75} />
              </button>
            </div>
            <p className="puzzle-shortcuts font-mono">{t('puzzles.shortcuts')}</p>
          </div>
        </section>
      </aside>
    </div>
  );
}
