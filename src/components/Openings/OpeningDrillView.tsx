import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Lightbulb, Repeat, RotateCcw } from 'lucide-react';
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
  const [queueIdx, setQueueIdx] = useState<number>(0);
  const [cleanLines, setCleanLines] = useState<number>(0);
  const [sessionDone, setSessionDone] = useState<boolean>(false);
  const [retryKey, setRetryKey] = useState<number>(0);

  if (queue.length === 0) {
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
            total: queue.length,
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

  const currentItem = queue[queueIdx]!;

  return (
    <OpeningDrillLine
      key={`${currentItem.course.id}:${currentItem.line.id}:${queueIdx}:${retryKey}`}
      item={currentItem}
      queueIndex={queueIdx}
      queueLength={queue.length}
      backLabel={backLabel}
      onBack={onBack}
      onLineComplete={(wasClean) => {
        if (wasClean) setCleanLines((c) => c + 1);
      }}
      onRetryLine={() => setRetryKey((k) => k + 1)}
      onNextLine={() => {
        if (queueIdx + 1 >= queue.length) {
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
  const [wrongArrow, setWrongArrow] = useState<BoardArrow | null>(null);
  const [wrongExpectedSan, setWrongExpectedSan] = useState<string | null>(null);
  const [hintSquare, setHintSquare] = useState<Square | null>(null);
  const [completedInterval, setCompletedInterval] = useState<string | null>(null);
  const [finished, setFinished] = useState<boolean>(false);

  const recordedRef = useRef<boolean>(false);
  const timerRef = useRef<number | null>(null);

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

  const finishLine = useCallback(
    (mistakeHappened: boolean) => {
      if (recordedRef.current) return;
      recordedRef.current = true;
      setFinished(true);
      setWrongArrow(null);
      setWrongExpectedSan(null);
      setHintSquare(null);

      const clean = !mistakeHappened;
      if (clean) {
        playSound('success');
      }

      void recordOpeningDrillSrs(course.id, line.id, clean).then((updatedCard) => {
        void recordOpeningActivity();
        setCompletedInterval(formatSrsInterval(updatedCard.intervalDays, lang));
        onLineComplete(clean);
      });
    },
    [course.id, lang, line.id, onLineComplete],
  );

  // Auto-play opponent moves (including ply 0 when user plays Black, and trailing opponent moves)
  useEffect(() => {
    if (finished) return;
    if (plyCursor >= plies.length) {
      finishLine(hadMistake);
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
        finishLine(hadMistake);
      }
    }, delay);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [finishLine, finished, hadMistake, plyCursor, plies, userSideColor]);

  const boardFen = lastPlayedPly ? lastPlayedPly.fenAfter : computed.initialFen;
  const checkSquare = useMemo(() => findCheckedKingSquare(boardFen), [boardFen]);
  const lastMove = lastPlayedPly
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
        setHadMistake(true);
        setHintSquare(null);
        setWrongExpectedSan(currentExpectedPly.san);
        setWrongArrow({
          from: currentExpectedPly.from,
          to: currentExpectedPly.to,
          variant: 'best',
        });
        return;
      }

      // Correct course move!
      setWrongArrow(null);
      setWrongExpectedSan(null);
      setHintSquare(null);

      const nextCursor = plyCursor + 1;
      const isEnd = nextCursor >= plies.length;

      if (!isEnd) {
        playMoveFeedbackSound(currentExpectedPly.san);
      } else if (hadMistake) {
        // Line finished with a mistake -> play normal move sound (no success chime)
        playMoveFeedbackSound(currentExpectedPly.san);
      }

      setPlyCursor(nextCursor);

      if (isEnd) {
        finishLine(hadMistake);
      }
    },
    [currentExpectedPly, finishLine, hadMistake, isUserTurn, plyCursor, plies.length],
  );

  const handleHint = useCallback(() => {
    if (!isUserTurn || !currentExpectedPly) return;
    setHintSquare(currentExpectedPly.from);
  }, [currentExpectedPly, isUserTurn]);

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
          onRetryLine();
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
  }, [finished, handleHint, isUserTurn, onNextLine, onRetryLine, toggleFlip]);

  const arrows: BoardArrow[] = wrongArrow ? [wrongArrow] : [];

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

  const statusTone = (() => {
    if (finished && !hadMistake) return 'trainer-note-box--success';
    if (wrongArrow || (finished && hadMistake)) return 'trainer-note-box--fail';
    return '';
  })();

  const statusHeadline = (() => {
    if (finished) {
      const interval = completedInterval ?? formatSrsInterval(10 / 1440, lang);
      return hadMistake
        ? t('openings.drill.lineHadMistake', { interval })
        : t('openings.drill.lineClean', { interval });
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
              fen={boardFen}
              orientation={orientation}
              interactive={isUserTurn}
              movableColor={isUserTurn ? userPlayerColor : 'none'}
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
                  <span className="trainer-tag">{t('openings.tag.trap')}</span>
                )}
              </div>
            </div>

            <div className={`trainer-note-box ${statusTone}`}>
              <p className="trainer-note-box__serif">{statusHeadline}</p>
              {contextNote && (
                <p className="trainer-note-box__sub trainer-note-box__sub--serif">
                  {contextNote}
                </p>
              )}
            </div>

            <div className="trainer-drill-actions">
              {!finished ? (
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
                <p className="trainer-muted">{t('openings.drill.yourTurn')}</p>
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
