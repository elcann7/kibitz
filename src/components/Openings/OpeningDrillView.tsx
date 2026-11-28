import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, Lightbulb, Repeat, RotateCcw } from 'lucide-react';
import { Chess } from 'chess.js';
import { explainWrongMove } from '../../coach/wrongMove';
import { quickCheckEngine } from '../../engine/stockfish';
import type { Course, CourseChapter, CourseLine } from '../../data/courses/schema';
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
import { CoachBubble, type CoachBubbleTone } from '../CoachBubble';
import { computeCourseLine, type ComputedLinePly } from '../../training/courses';
import {
  findCheckedKingSquare,
  getLegalMovesForFen,
  playMoveFeedbackSound,
  sameUci,
} from '../../training/chessHelpers';
import { formatSrsInterval, recordOpeningDrillSrs } from '../../training/srs';
import { recordOpeningActivity } from '../../training/activity';
import type { PlayerColor } from '../../types/models';
import './OpeningTrainer.css';

interface Refutation {
  wrongFrom: Square;
  wrongTo: Square;
  fenAfterWrong: string;
  /** thinking: engine running; explained: text ready; reply: opponent reply shown on the board */
  stage: 'thinking' | 'explained' | 'reply';
  replyUci: string | null;
  fenAfterReply: string | null;
  headline: string | null;
  sentences: string[];
  playable: boolean;
}

const evaluateQuick = (fen: string, opts: { depth: number; multiPv: number }) =>
  quickCheckEngine.evaluate(fen, { depth: opts.depth, multiPv: opts.multiPv, threads: 1, useCache: true });

export interface DrillQueueItem {
  course: Course;
  chapter: CourseChapter;
  line: CourseLine;
}

export interface OpeningDrillViewProps {
  queue: readonly DrillQueueItem[];
  backLabel: string;
  onBack: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function OpeningDrillView({ queue, backLabel, onBack }: OpeningDrillViewProps) {
  const { t } = useI18n();
  // Snapshot the session queue once non-empty so Dexie SRS updates mid-session never shift indices
  const [sessionQueue, setSessionQueue] = useState<readonly DrillQueueItem[]>(() => [...queue]);
  const [queueIdx, setQueueIdx] = useState<number>(0);
  const [cleanLines, setCleanLines] = useState<number>(0);
  const [sessionDone, setSessionDone] = useState<boolean>(false);
  const [retryKey, setRetryKey] = useState<number>(0);

  if (sessionQueue.length === 0) {
    return (
      <div className="trainer-empty-panel">
        <h2 className="trainer-empty-panel__title">{t('openings.drill.noDueTitle')}</h2>
        <p className="trainer-empty-panel__text">{t('openings.drill.noDueDesc')}</p>
        <button type="button" className="btn btn-primary" onClick={onBack}>
          {backLabel}
        </button>
      </div>
    );
  }

  if (sessionDone) {
    return (
      <div className="trainer-empty-panel">
        <h2 className="trainer-empty-panel__title">
          {t('openings.drill.sessionCompleteTitle')}
        </h2>
        <p className="trainer-empty-panel__serif">
          {t('openings.drill.sessionCompleteDesc', {
            clean: cleanLines,
            total: sessionQueue.length,
          })}
        </p>
        <div className="trainer-finish-actions">
          <button type="button" className="btn btn-primary" onClick={onBack}>
            {backLabel}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setSessionQueue([...sessionQueue]);
              setQueueIdx(0);
              setCleanLines(0);
              setSessionDone(false);
              setRetryKey((k) => k + 1);
            }}
          >
            <RotateCcw size={14} strokeWidth={1.75} />
            <span>{t('openings.btn.restart')}</span>
          </button>
        </div>
      </div>
    );
  }

  const currentItem = sessionQueue[queueIdx] ?? sessionQueue[0]!;

  return (
    <OpeningDrillLine
      key={`${currentItem.course.id}:${currentItem.line.id}:${queueIdx}:${retryKey}`}
      item={currentItem}
      queueIndex={queueIdx}
      queueLength={sessionQueue.length}
      backLabel={backLabel}
      onBack={onBack}
      onLineComplete={(wasClean) => {
        if (wasClean) setCleanLines((c) => c + 1);
      }}
      onRetryLine={() => setRetryKey((k) => k + 1)}
      onNextLine={() => {
        if (queueIdx + 1 >= sessionQueue.length) {
          setSessionDone(true);
        } else {
          setQueueIdx((i) => i + 1);
        }
      }}
    />
  );
}

interface OpeningDrillLineProps {
  item: DrillQueueItem;
  queueIndex: number;
  queueLength: number;
  backLabel: string;
  onBack: () => void;
  onLineComplete: (wasClean: boolean) => void;
  onRetryLine: () => void;
  onNextLine: () => void;
}

function OpeningDrillLine({
  item,
  queueIndex,
  queueLength,
  backLabel,
  onBack,
  onLineComplete,
  onRetryLine,
  onNextLine,
}: OpeningDrillLineProps) {
  const { t, lang } = useI18n();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);

  const { course, chapter, line } = item;
  const computed = useMemo(() => computeCourseLine(line), [line]);
  const plies = computed.plies;

  const userSideColor = course.side; // 'w' | 'b'
  const userPlayerColor: PlayerColor = userSideColor === 'b' ? 'black' : 'white';
  const [orientationOverride, setOrientationOverride] = useState<PlayerColor | null>(null);
  const orientation = orientationOverride ?? userPlayerColor;

  // `plyCursor` = index of next ply to be played (0..plies.length)
  const [plyCursor, setPlyCursor] = useState<number>(0);
  const [hadMistake, setHadMistake] = useState<boolean>(false);
  const [usedHint, setUsedHint] = useState<boolean>(false);
  const [wrongArrow, setWrongArrow] = useState<BoardArrow | null>(null);
  const [wrongExpectedSan, setWrongExpectedSan] = useState<string | null>(null);
  const [hintSquare, setHintSquare] = useState<Square | null>(null);
  const [completedInterval, setCompletedInterval] = useState<string | null>(null);
  const [finished, setFinished] = useState<boolean>(false);
  /**
   * A wrong move is played on the board, the engine shows how the opponent punishes it,
   * and the coach explains why; the user then retries from the position before the move.
   */
  const [refutation, setRefutation] = useState<Refutation | null>(null);
  const refutationReqRef = useRef(0);

  const recordedRef = useRef<boolean>(false);
  const hadMistakeRef = useRef<boolean>(false);
  const usedHintRef = useRef<boolean>(false);
  const onLineCompleteRef = useRef(onLineComplete);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    onLineCompleteRef.current = onLineComplete;
  }, [onLineComplete]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const currentExpectedPly: ComputedLinePly | null =
    plyCursor < plies.length ? (plies[plyCursor] ?? null) : null;
  const lastPlayedPly: ComputedLinePly | null =
    plyCursor > 0 ? (plies[plyCursor - 1] ?? null) : null;
  const isUserTurn =
    !finished && currentExpectedPly !== null && currentExpectedPly.color === userSideColor;

  const finishLine = useCallback(() => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    setFinished(true);
    setWrongArrow(null);
    setWrongExpectedSan(null);
    setHintSquare(null);

    // Passing requires zero wrong moves AND zero hints; otherwise SM-2 'again'
    const passed = !hadMistakeRef.current && !usedHintRef.current;
    if (passed) {
      playSound('success');
    }

    void recordOpeningDrillSrs(course.id, line.id, passed).then((updatedCard) => {
      if (passed) {
        void recordOpeningActivity();
      }
      setCompletedInterval(formatSrsInterval(updatedCard.intervalDays, lang));
      onLineCompleteRef.current(passed);
    });
  }, [course.id, lang, line.id]);

  // Auto-play opponent moves (including ply 0 when user plays Black, and trailing opponent moves)
  useEffect(() => {
    if (finished) return;
    if (plyCursor >= plies.length) {
      finishLine();
      return;
    }

    const nextPly = plies[plyCursor]!;
    if (nextPly.color === userSideColor) return;

    const delay = prefersReducedMotion() ? 0 : 340;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      playMoveFeedbackSound(nextPly.san);
      const nextCursor = plyCursor + 1;
      setPlyCursor(nextCursor);
      if (nextCursor >= plies.length) {
        finishLine();
      }
    }, delay);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [finishLine, finished, plyCursor, plies, userSideColor]);

  const boardFen = lastPlayedPly ? lastPlayedPly.fenAfter : computed.initialFen;
  const displayFen = refutation
    ? refutation.stage === 'reply' && refutation.fenAfterReply
      ? refutation.fenAfterReply
      : refutation.fenAfterWrong
    : boardFen;
  const checkSquare = useMemo(() => findCheckedKingSquare(displayFen), [displayFen]);
  const lastMove = refutation
    ? refutation.stage === 'reply' && refutation.replyUci
      ? { from: refutation.replyUci.slice(0, 2) as Square, to: refutation.replyUci.slice(2, 4) as Square }
      : { from: refutation.wrongFrom, to: refutation.wrongTo }
    : lastPlayedPly
      ? { from: lastPlayedPly.from, to: lastPlayedPly.to }
      : null;

  const getLegalMoves = useCallback(
    (square: Square): LegalMoveTarget[] => {
      if (!isUserTurn) return [];
      return getLegalMovesForFen(boardFen, square);
    },
    [boardFen, isUserTurn],
  );

  const handleUserMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!isUserTurn || !currentExpectedPly) return;

      const playedUci = `${from}${to}${promotion ?? ''}`;
      const isCorrect = sameUci(playedUci, currentExpectedPly.uci);

      if (!isCorrect) {
        playSound('fail');
        hadMistakeRef.current = true;
        setHadMistake(true);
        setHintSquare(null);
        setWrongArrow(null);
        setWrongExpectedSan(null);

        const fenBefore = boardFen;
        const after = new Chess(fenBefore);
        try {
          after.move({ from, to, promotion: promotion ?? 'q' });
        } catch {
          return;
        }
        const reqId = ++refutationReqRef.current;
        setRefutation({
          wrongFrom: from,
          wrongTo: to,
          fenAfterWrong: after.fen(),
          stage: 'thinking',
          replyUci: null,
          fenAfterReply: null,
          headline: null,
          sentences: [],
          playable: false,
        });

        void explainWrongMove(fenBefore, playedUci, lang, evaluateQuick, { depth: 12 })
          .then((fb) => {
            if (refutationReqRef.current !== reqId) return;
            const base: Refutation = {
              wrongFrom: from,
              wrongTo: to,
              fenAfterWrong: fb.fenAfterWrong,
              stage: 'explained',
              replyUci: fb.replyUci,
              fenAfterReply: fb.fenAfterReply,
              headline: fb.explanation.headline,
              sentences: fb.explanation.sentences,
              playable: fb.playable,
            };
            setRefutation(base);
            // Then play the opponent's punishing reply on the board.
            if (fb.fenAfterReply && !fb.playable) {
              window.setTimeout(
                () => {
                  if (refutationReqRef.current !== reqId) return;
                  setRefutation({ ...base, stage: 'reply' });
                  playSound('move');
                },
                prefersReducedMotion() ? 0 : 700,
              );
            }
          })
          .catch(() => {
            if (refutationReqRef.current !== reqId) return;
            setRefutation((r) => (r ? { ...r, stage: 'explained' } : r));
          });
        return;
      }

      // Correct course move!
      setWrongArrow(null);
      setWrongExpectedSan(null);
      setHintSquare(null);

      const nextCursor = plyCursor + 1;
      const isEnd = nextCursor >= plies.length;
      const willPass = !hadMistakeRef.current && !usedHintRef.current;

      if (!isEnd || !willPass) {
        playMoveFeedbackSound(currentExpectedPly.san);
      }

      setPlyCursor(nextCursor);

      if (isEnd) {
        finishLine();
      }
    },
    [boardFen, currentExpectedPly, finishLine, isUserTurn, lang, plyCursor, plies.length],
  );

  const handleHint = useCallback(() => {
    if (!isUserTurn || !currentExpectedPly) return;
    usedHintRef.current = true;
    setUsedHint(true);
    setHintSquare(currentExpectedPly.from);
  }, [currentExpectedPly, isUserTurn]);

  const retryMove = useCallback(() => {
    refutationReqRef.current++;
    setRefutation(null);
  }, []);

  const showCourseMove = useCallback(() => {
    if (!currentExpectedPly) return;
    refutationReqRef.current++;
    setRefutation(null);
    setWrongExpectedSan(currentExpectedPly.san);
    setWrongArrow({ from: currentExpectedPly.from, to: currentExpectedPly.to, variant: 'best' });
  }, [currentExpectedPly]);

  const toggleFlip = useCallback(() => {
    setOrientationOverride((prev) => {
      const cur = prev ?? userPlayerColor;
      return cur === 'white' ? 'black' : 'white';
    });
  }, [userPlayerColor]);

  // Keyboard shortcuts: H hint, R restart, F flip, Enter/N next when finished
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
          if (isUserTurn) {
            event.preventDefault();
            handleHint();
          }
          break;
        case 'r':
        case 'R':
          event.preventDefault();
          if (refutation) retryMove();
          else onRetryLine();
          break;
        case 'f':
        case 'F':
          event.preventDefault();
          toggleFlip();
          break;
        case 'Enter':
        case 'n':
        case 'N':
          if (finished) {
            event.preventDefault();
            onNextLine();
          }
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, handleHint, isUserTurn, onNextLine, onRetryLine, refutation, retryMove, toggleFlip]);

  const arrows: BoardArrow[] = refutation
    ? refutation.stage === 'explained' && refutation.replyUci && !refutation.playable
      ? [
          {
            from: refutation.replyUci.slice(0, 2) as Square,
            to: refutation.replyUci.slice(2, 4) as Square,
            variant: 'played',
          },
        ]
      : []
    : wrongArrow
      ? [wrongArrow]
      : [];

  // Show the note for the expected move when wrong, or for the last played move when correct
  const contextNote = useMemo(() => {
    if (wrongArrow && currentExpectedPly) {
      return line.notes[String(currentExpectedPly.ply)]?.[lang] ?? null;
    }
    if (lastPlayedPly) {
      return line.notes[String(lastPlayedPly.ply)]?.[lang] ?? null;
    }
    return null;
  }, [currentExpectedPly, lang, lastPlayedPly, line.notes, wrongArrow]);

  const playedPlies = plies.slice(0, plyCursor);

  const lineFailed = hadMistake || usedHint;

  const bubbleTone: CoachBubbleTone = (() => {
    if (refutation) return refutation.playable ? 'neutral' : 'blunder';
    if (finished && !lineFailed) return 'success';
    if (wrongArrow || (finished && lineFailed)) return 'blunder';
    return 'neutral';
  })();

  const statusHeadline = (() => {
    if (finished) {
      const interval = completedInterval ?? formatSrsInterval(10 / 1440, lang);
      if (hadMistake) {
        return t('openings.drill.lineHadMistake', { interval });
      }
      if (usedHint) {
        return t('openings.drill.lineUsedHint', { interval });
      }
      return t('openings.drill.lineClean', { interval });
    }
    if (wrongExpectedSan) {
      return t('openings.drill.wrongMove', { san: wrongExpectedSan });
    }
    if (isUserTurn) {
      return t('openings.drill.yourTurn');
    }
    return t('openings.drill.opponentMoving');
  })();

  return (
    <div className="trainer-page">
      <div className="trainer-topbar">
        <div className="trainer-topbar__left">
          <button type="button" className="trainer-back-link" onClick={onBack}>
            <ArrowLeft size={15} strokeWidth={1.5} />
            <span>{backLabel}</span>
          </button>
          <span className="trainer-topbar__crumb">
            {course.title[lang]} · {chapter.title[lang]}
          </span>
        </div>

        <div className="trainer-topbar__actions">
          <span className="trainer-mode-tag">{t('openings.drill.modeLabel')}</span>
          {queueLength > 1 && (
            <span className="trainer-queue-meta font-mono">
              {t('openings.drill.queueProgress', {
                current: queueIndex + 1,
                total: queueLength,
              })}
            </span>
          )}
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

      <div className="trainer-workspace">
        <div className="trainer-board-col">
          <div className="trainer-board-frame">
            <Board
              fen={displayFen}
              orientation={orientation}
              interactive={isUserTurn && !refutation}
              movableColor={isUserTurn && !refutation ? userPlayerColor : 'none'}
              getLegalMoves={getLegalMoves}
              lastMove={lastMove}
              checkSquare={checkSquare}
              hintSquare={hintSquare}
              arrows={arrows}
              boardTheme={boardTheme}
              onMove={handleUserMove}
            />
          </div>
        </div>

        <aside className="trainer-panel">
          <section className="trainer-card" aria-live="polite">
            <div className="trainer-card__head">
              <div className="trainer-card__titles">
                <div className="trainer-side-row">
                  <span
                    className={
                      userPlayerColor === 'white'
                        ? 'side-swatch side-swatch--white'
                        : 'side-swatch side-swatch--black'
                    }
                    aria-hidden="true"
                  />
                  <h2 className="trainer-card__title">{line.name[lang]}</h2>
                </div>
                <span className="trainer-card__meta font-mono">
                  {t('openings.learn.plyProgress', {
                    current: plyCursor,
                    total: plies.length,
                  })}
                </span>
              </div>

              <div className="trainer-card__tags">
                {line.isGambit && (
                  <span className="trainer-tag">{t('openings.tag.gambit')}</span>
                )}
                {line.isTrap && (
                  <span className="trainer-tag trainer-tag--trap">
                    {t('openings.tag.trap')}
                  </span>
                )}
                {line.dubious && (
                  <span className="trainer-tag trainer-tag--risky">
                    {t('openings.tag.risky')}
                  </span>
                )}
              </div>
            </div>

            <CoachBubble tone={bubbleTone}>
              {refutation ? (
                <>
                  <p className="coach-bubble__serif">
                    {refutation.headline ?? t('openings.drill.thinking')}
                  </p>
                  {refutation.sentences.map((sentence) => (
                    <p key={sentence} className="coach-bubble__sub coach-bubble__sub--serif">
                      {sentence}
                    </p>
                  ))}
                  {refutation.playable && currentExpectedPly && (
                    <p className="coach-bubble__sub coach-bubble__sub--serif">
                      {t('openings.drill.playableButCourse', { san: currentExpectedPly.san })}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="coach-bubble__serif">{statusHeadline}</p>
                  {contextNote && (
                    <p className="coach-bubble__sub coach-bubble__sub--serif">{contextNote}</p>
                  )}
                </>
              )}
            </CoachBubble>

            <div className="trainer-drill-actions">
              {refutation ? (
                <>
                  <button type="button" className="btn btn-sm btn-primary" onClick={retryMove}>
                    <RotateCcw size={14} strokeWidth={1.75} />
                    <span>{t('openings.drill.retryMove')}</span>
                  </button>
                  <button type="button" className="btn btn-sm" onClick={showCourseMove}>
                    <Eye size={14} strokeWidth={1.5} />
                    <span>{t('openings.drill.showCourseMove')}</span>
                  </button>
                </>
              ) : !finished ? (
                <>
                  <button
                    type="button"
                    className={hintSquare ? 'btn btn-sm trainer-btn--active' : 'btn btn-sm'}
                    onClick={handleHint}
                    disabled={!isUserTurn}
                  >
                    <Lightbulb size={14} strokeWidth={1.5} />
                    <span>{t('openings.btn.hint')}</span>
                  </button>
                  <button type="button" className="btn btn-sm" onClick={onRetryLine}>
                    <RotateCcw size={14} strokeWidth={1.5} />
                    <span>{t('openings.btn.restart')}</span>
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn btn-sm" onClick={onRetryLine}>
                    <RotateCcw size={14} strokeWidth={1.5} />
                    <span>{t('openings.btn.retryLine')}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary trainer-btn--next"
                    onClick={onNextLine}
                  >
                    <span>
                      {queueIndex + 1 < queueLength
                        ? t('openings.btn.nextLine')
                        : backLabel}
                    </span>
                    <ArrowRight size={14} strokeWidth={1.75} />
                  </button>
                </>
              )}
            </div>
          </section>

          {/* Played moves so far */}
          <section className="trainer-moves-card">
            <div className="trainer-played-flow">
              {playedPlies.length === 0 ? (
                <p className="trainer-muted">
                  {isUserTurn
                    ? t('openings.drill.yourTurn')
                    : t('openings.drill.opponentMoving')}
                </p>
              ) : (
                playedPlies.map((p) => (
                  <span key={p.ply} className="trainer-flow-move font-mono">
                    {p.color === 'w' ? (
                      <span className="trainer-flow-move__num">{p.moveNumber}.</span>
                    ) : p.ply === 0 ? (
                      <span className="trainer-flow-move__num">{p.moveNumber}…</span>
                    ) : null}
                    <span>{p.san}</span>
                  </span>
                ))
              )}
            </div>

            <div className="trainer-shortcuts-footer">
              <p className="trainer-shortcuts font-mono">
                {t('openings.drill.shortcuts')}
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
