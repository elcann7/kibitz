import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Repeat,
  Target,
} from 'lucide-react';
import type { Course, CourseChapter, CourseLine } from '../../data/courses/schema';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import { Board, type BoardArrow } from '../Board';
import { computeCourseLine, type ComputedLinePly } from '../../training/courses';
import { findCheckedKingSquare, playMoveFeedbackSound } from '../../training/chessHelpers';
import { ensureOpeningSrsCard } from '../../training/srs';
import type { PlayerColor } from '../../types/models';
import './OpeningTrainer.css';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface OpeningLearnViewProps {
  course: Course;
  chapter: CourseChapter;
  line: CourseLine;
  hasNextLine: boolean;
  onBack: () => void;
  onStartDrill: () => void;
  onNextLine?: () => void;
}

export function OpeningLearnView(props: OpeningLearnViewProps) {
  return <OpeningLearnViewInner key={`${props.course.id}:${props.line.id}`} {...props} />;
}

function OpeningLearnViewInner({
  course,
  chapter,
  line,
  hasNextLine,
  onBack,
  onStartDrill,
  onNextLine,
}: OpeningLearnViewProps) {
  const { t, lang } = useI18n();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);

  const computed = useMemo(() => computeCourseLine(line), [line]);
  const plies = computed.plies;

  const defaultOrientation: PlayerColor = course.side === 'b' ? 'black' : 'white';
  const [orientationOverride, setOrientationOverride] = useState<PlayerColor | null>(null);
  const orientation = orientationOverride ?? defaultOrientation;

  // -1 = initial position before move 0; 0..plies.length-1 = after that ply
  const [plyIdx, setPlyIdx] = useState<number>(-1);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);
  const [learnedNow, setLearnedNow] = useState<boolean>(false);

  const learnedTriggeredRef = useRef<boolean>(false);
  const movesListRef = useRef<HTMLDivElement | null>(null);
  const opponentReplyTimerRef = useRef<number | null>(null);

  const clearOpponentReplyTimer = useCallback(() => {
    if (opponentReplyTimerRef.current !== null) {
      window.clearTimeout(opponentReplyTimerRef.current);
      opponentReplyTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearOpponentReplyTimer(), [clearOpponentReplyTimer]);

  const markCompleteIfNeeded = useCallback(
    (nextPly: number) => {
      if (plies.length > 0 && nextPly >= plies.length - 1 && !learnedTriggeredRef.current) {
        learnedTriggeredRef.current = true;
        setLearnedNow(true);
        // Unlocks the line in Drill mode only; does not count as drilled/learned or Today drill activity.
        void ensureOpeningSrsCard(course.id, line.id);
      }
    },
    [course.id, line.id, plies.length],
  );

  const goToPly = useCallback(
    (nextIdx: number, withSound = true, autoReplyOpponent = false) => {
      clearOpponentReplyTimer();
      const bounded = Math.max(-1, Math.min(plies.length - 1, nextIdx));
      setPlyIdx(bounded);
      if (withSound && bounded >= 0) {
        const p = plies[bounded];
        if (p) playMoveFeedbackSound(p.san);
      }
      if (bounded >= plies.length - 1) {
        setAutoPlaying(false);
        markCompleteIfNeeded(bounded);
        return;
      }

      // When stepping forward onto our own move that has no note, auto-play the opponent's reply
      if (autoReplyOpponent && bounded >= 0) {
        const landed = plies[bounded];
        const nextMove = plies[bounded + 1];
        const landedHasNote = Boolean(line.notes[String(bounded)]);
        if (
          landed &&
          nextMove &&
          landed.color === course.side &&
          nextMove.color !== course.side &&
          !landedHasNote
        ) {
          const delay = prefersReducedMotion() ? 0 : 380;
          opponentReplyTimerRef.current = window.setTimeout(() => {
            opponentReplyTimerRef.current = null;
            setPlyIdx(bounded + 1);
            playMoveFeedbackSound(nextMove.san);
            if (bounded + 1 >= plies.length - 1) {
              markCompleteIfNeeded(bounded + 1);
            }
          }, delay);
        }
      }
    },
    [clearOpponentReplyTimer, course.side, line.notes, markCompleteIfNeeded, plies],
  );

  // For Black courses (or any line where opponent moves first), auto-play opponent's opening move on entry
  const initialAutoPlayedRef = useRef(false);
  useEffect(() => {
    if (initialAutoPlayedRef.current) return;
    initialAutoPlayedRef.current = true;
    const firstPly = plies[0];
    if (!firstPly || firstPly.color === course.side) return;

    const delay = prefersReducedMotion() ? 0 : 340;
    opponentReplyTimerRef.current = window.setTimeout(() => {
      opponentReplyTimerRef.current = null;
      setPlyIdx((prev) => {
        if (prev !== -1) return prev;
        playMoveFeedbackSound(firstPly.san);
        if (plies.length === 1) {
          markCompleteIfNeeded(0);
        }
        return 0;
      });
    }, delay);
  }, [course.side, markCompleteIfNeeded, plies]);

  // Auto-play timer: pauses slightly longer on plies with notes so learner can read them
  useEffect(() => {
    if (!autoPlaying || plyIdx >= plies.length - 1) return;

    const currentNote = plyIdx >= 0 ? line.notes[String(plyIdx)] : undefined;
    const delayMs = plyIdx === -1 ? 550 : currentNote ? 2400 : 1050;

    const id = window.setTimeout(() => {
      goToPly(plyIdx + 1, true);
    }, delayMs);

    return () => window.clearTimeout(id);
  }, [autoPlaying, goToPly, line.notes, plyIdx, plies.length]);

  // Scroll active move into view
  useEffect(() => {
    if (plyIdx < 0) return;
    const btn = movesListRef.current?.querySelector<HTMLButtonElement>(
      `[data-ply="${plyIdx}"]`,
    );
    btn?.scrollIntoView({ block: 'nearest' });
  }, [plyIdx]);

  const toggleFlip = useCallback(() => {
    setOrientationOverride((prev) => {
      const cur = prev ?? defaultOrientation;
      return cur === 'white' ? 'black' : 'white';
    });
  }, [defaultOrientation]);

  const toggleAutoPlay = useCallback(() => {
    setAutoPlaying((prev) => {
      if (!prev && plyIdx >= plies.length - 1) {
        setPlyIdx(-1);
      }
      return !prev;
    });
  }, [plyIdx, plies.length]);

  // Keyboard shortcuts: ←/→ step, Space auto-play, Home/End, F flip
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
        case 'ArrowLeft':
          event.preventDefault();
          setAutoPlaying(false);
          goToPly(plyIdx - 1, true);
          break;
        case 'ArrowRight':
          event.preventDefault();
          setAutoPlaying(false);
          goToPly(plyIdx + 1, true, true);
          break;
        case 'Home':
          event.preventDefault();
          setAutoPlaying(false);
          goToPly(-1, false);
          break;
        case 'End':
          event.preventDefault();
          setAutoPlaying(false);
          goToPly(plies.length - 1, false);
          break;
        case ' ':
          event.preventDefault();
          toggleAutoPlay();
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
  }, [goToPly, plyIdx, plies.length, toggleAutoPlay, toggleFlip]);

  const currentPly: ComputedLinePly | null = plyIdx >= 0 ? (plies[plyIdx] ?? null) : null;
  const upcomingPly: ComputedLinePly | null =
    plyIdx + 1 < plies.length ? (plies[plyIdx + 1] ?? null) : null;

  const boardFen = currentPly ? currentPly.fenAfter : computed.initialFen;
  const checkSquare = useMemo(() => findCheckedKingSquare(boardFen), [boardFen]);
  const lastMove = currentPly ? { from: currentPly.from, to: currentPly.to } : null;

  // Arrow shows the move ABOUT to be played (per prompt: "arrows for the move about to be played")
  const arrows: BoardArrow[] = useMemo(() => {
    if (!upcomingPly) return [];
    return [{ from: upcomingPly.from, to: upcomingPly.to, variant: 'best' }];
  }, [upcomingPly]);

  // Note for the current ply (or upcoming ply if we're at initial position and ply 0 has a note)
  const activeNote = useMemo(() => {
    if (plyIdx >= 0) {
      return line.notes[String(plyIdx)]?.[lang] ?? null;
    }
    return null;
  }, [lang, line.notes, plyIdx]);

  const moveRows = useMemo(() => {
    const rows: Array<{
      moveNumber: number;
      white?: ComputedLinePly;
      black?: ComputedLinePly;
    }> = [];
    for (const p of plies) {
      const last = rows[rows.length - 1];
      if (p.color === 'w') {
        rows.push({ moveNumber: p.moveNumber, white: p });
      } else if (last && last.moveNumber === p.moveNumber && !last.black) {
        last.black = p;
      } else {
        rows.push({ moveNumber: p.moveNumber, black: p });
      }
    }
    return rows;
  }, [plies]);

  const atEnd = plies.length > 0 && plyIdx >= plies.length - 1;

  return (
    <div className="trainer-page">
      <div className="trainer-topbar">
        <div className="trainer-topbar__left">
          <button type="button" className="trainer-back-link" onClick={onBack}>
            <ArrowLeft size={15} strokeWidth={1.5} />
            <span>{t('openings.backToCourse')}</span>
          </button>
          <span className="trainer-topbar__crumb">
            {chapter.title[lang]} · <strong>{line.name[lang]}</strong>
          </span>
        </div>

        <div className="trainer-topbar__actions">
          <span className="trainer-mode-tag">{t('openings.learn.modeLabel')}</span>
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
              interactive={false}
              movableColor="none"
              lastMove={lastMove}
              checkSquare={checkSquare}
              arrows={arrows}
              boardTheme={boardTheme}
            />
          </div>
        </div>

        <aside className="trainer-panel">
          {/* Lesson note card */}
          <section className="trainer-card" aria-live="polite">
            <div className="trainer-card__head">
              <div className="trainer-card__titles">
                <h2 className="trainer-card__title">{line.name[lang]}</h2>
                <span className="trainer-card__meta font-mono">
                  {t('openings.learn.plyProgress', {
                    current: Math.max(0, plyIdx + 1),
                    total: plies.length,
                  })}
                  {currentPly
                    ? ` · ${currentPly.moveNumber}${currentPly.color === 'w' ? '.' : '…'} ${currentPly.san}`
                    : ''}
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

            {line.dubious && (
              <div className="trainer-warning-banner" role="note">
                {t('openings.learn.dubiousWarning')}
              </div>
            )}

            {atEnd && learnedNow ? (
              <div className="trainer-note-box trainer-note-box--success">
                <p className="trainer-note-box__heading">{t('openings.learn.completeTitle')}</p>
                {activeNote && <p className="trainer-note-box__serif">{activeNote}</p>}
                <p className="trainer-note-box__sub">{t('openings.learn.completeDesc')}</p>
              </div>
            ) : (
              <div className="trainer-note-box">
                <p className="trainer-note-box__serif">
                  {plyIdx === -1
                    ? t('openings.learn.startPrompt')
                    : (activeNote ?? t('openings.learn.noNote'))}
                </p>
              </div>
            )}

            {/* Playback controls */}
            <div className="trainer-playback-row">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setAutoPlaying(false);
                  goToPly(-1, false);
                }}
                disabled={plyIdx <= -1}
                aria-label={t('review.btn.first')}
              >
                <ChevronFirst size={15} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setAutoPlaying(false);
                  goToPly(plyIdx - 1, true);
                }}
                disabled={plyIdx <= -1}
                aria-label={t('review.btn.prev')}
              >
                <ChevronLeft size={15} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className={autoPlaying ? 'btn btn-sm btn-primary' : 'btn btn-sm'}
                onClick={toggleAutoPlay}
              >
                {autoPlaying ? (
                  <>
                    <Pause size={14} strokeWidth={1.75} />
                    <span>{t('openings.btn.pause')}</span>
                  </>
                ) : (
                  <>
                    <Play size={14} strokeWidth={1.75} />
                    <span>{t('openings.btn.autoPlay')}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setAutoPlaying(false);
                  goToPly(plyIdx + 1, true, true);
                }}
                disabled={plyIdx >= plies.length - 1}
                aria-label={t('review.btn.next')}
              >
                <ChevronRight size={15} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setAutoPlaying(false);
                  goToPly(plies.length - 1, false);
                }}
                disabled={plyIdx >= plies.length - 1}
                aria-label={t('review.btn.last')}
              >
                <ChevronLast size={15} strokeWidth={1.75} />
              </button>
            </div>

            {atEnd && (
              <div className="trainer-finish-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={onStartDrill}
                >
                  <Target size={14} strokeWidth={1.75} />
                  <span>{t('openings.btn.drillThisLine')}</span>
                </button>
                {hasNextLine && onNextLine && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={onNextLine}
                  >
                    <span>{t('openings.btn.nextLine')}</span>
                    <ArrowRight size={14} strokeWidth={1.75} />
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Two-column move list */}
          <section className="trainer-moves-card">
            <div ref={movesListRef} className="trainer-moves-list">
              {moveRows.map((row) => (
                <div key={row.moveNumber} className="move-row">
                  <span className="move-row__num font-mono">{row.moveNumber}.</span>
                  {row.white ? (
                    <button
                      type="button"
                      data-ply={row.white.ply}
                      className={
                        plyIdx === row.white.ply
                          ? 'move-cell font-mono move-cell--active'
                          : 'move-cell font-mono'
                      }
                      onClick={() => {
                        setAutoPlaying(false);
                        goToPly(row.white!.ply, true);
                      }}
                    >
                      <span className="move-cell__san">{row.white.san}</span>
                      {line.notes[String(row.white.ply)] && (
                        <span className="trainer-note-dot" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    <span className="move-cell move-cell--empty font-mono">…</span>
                  )}

                  {row.black ? (
                    <button
                      type="button"
                      data-ply={row.black.ply}
                      className={
                        plyIdx === row.black.ply
                          ? 'move-cell font-mono move-cell--active'
                          : 'move-cell font-mono'
                      }
                      onClick={() => {
                        setAutoPlaying(false);
                        goToPly(row.black!.ply, true);
                      }}
                    >
                      <span className="move-cell__san">{row.black.san}</span>
                      {line.notes[String(row.black.ply)] && (
                        <span className="trainer-note-dot" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    <span className="move-cell move-cell--empty" />
                  )}
                </div>
              ))}
            </div>

            <div className="trainer-shortcuts-footer">
              <p className="trainer-shortcuts font-mono">
                {t('openings.learn.shortcuts')}
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
