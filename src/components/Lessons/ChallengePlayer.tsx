import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { ArrowRight, Eye, Lightbulb, RotateCcw } from 'lucide-react';
import { Board, type BoardArrow, type PromotionPiece, type Square } from '../Board';
import { CoachBubble, type CoachBubbleTone } from '../CoachBubble';
import { explainWrongMove } from '../../coach/wrongMove';
import { quickCheckEngine } from '../../engine/stockfish';
import { playSound } from '../../audio/sounds';
import { useAppStore } from '../../store/useAppStore';
import { useI18n } from '../../i18n/useI18n';
import { findCheckedKingSquare, getLegalMovesForFen, playMoveFeedbackSound } from '../../training/chessHelpers';
import type { Challenge } from '../../data/lessons/schema';

const evaluateQuick = (fen: string, opts: { depth: number; multiPv: number }) =>
  quickCheckEngine.evaluate(fen, { depth: opts.depth, multiPv: opts.multiPv, threads: 1, useCache: true });

interface Wrong {
  fenAfter: string;
  from: Square;
  to: Square;
  stage: 'thinking' | 'explained' | 'reply';
  replyUci: string | null;
  fenAfterReply: string | null;
  headline: string | null;
  sentences: string[];
  playable: boolean;
}

export interface ChallengePlayerProps {
  challenge: Challenge;
  index: number;
  total: number;
  onSolved: (clean: boolean) => void;
  onNext: (() => void) | null;
}

function applyUci(fen: string, uci: string): { fen: string; san: string } | null {
  const c = new Chess(fen);
  try {
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { fen: c.fen(), san: m.san };
  } catch {
    return null;
  }
}

/** One lesson challenge: find the move(s); wrong moves are played out and explained. */
export function ChallengePlayer({ challenge, index, total, onSolved, onNext }: ChallengePlayerProps) {
  const { t, lang } = useI18n();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const learner = new Chess(challenge.fen).turn();
  const orientation = learner === 'w' ? 'white' : 'black';

  const [fen, setFen] = useState(challenge.fen);
  const [ply, setPly] = useState(0);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [hadMistake, setHadMistake] = useState(false);
  const [hint, setHint] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [solved, setSolved] = useState(false);
  const reqRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const learnerTurn = !solved && !wrong && ply % 2 === 0 && ply < challenge.solution.length;
  const expected = challenge.solution[ply] ?? null;

  const finish = useCallback(
    (clean: boolean) => {
      setSolved(true);
      playSound(clean ? 'success' : 'move');
      onSolved(clean);
    },
    [onSolved],
  );

  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!learnerTurn || !expected) return;
      const uci = `${from}${to}${promotion ?? ''}`;
      if (uci.slice(0, 4) === expected.slice(0, 4)) {
        const res = applyUci(fen, expected);
        if (!res) return;
        playMoveFeedbackSound(res.san);
        setFen(res.fen);
        setLastMove({ from, to });
        setHint(false);
        const next = ply + 1;
        if (next >= challenge.solution.length) {
          setPly(next);
          finish(!hadMistake && !revealed);
          return;
        }
        // Opponent reply from the solution.
        setPly(next);
        timerRef.current = window.setTimeout(() => {
          const reply = challenge.solution[next]!;
          const r = applyUci(res.fen, reply);
          if (!r) return;
          playMoveFeedbackSound(r.san);
          setFen(r.fen);
          setLastMove({ from: reply.slice(0, 2) as Square, to: reply.slice(2, 4) as Square });
          const after = next + 1;
          setPly(after);
          if (after >= challenge.solution.length) finish(!hadMistake && !revealed);
        }, 450);
        return;
      }

      // Wrong: play it out and explain.
      const res = applyUci(fen, uci);
      if (!res) return;
      playSound('fail');
      setHadMistake(true);
      const req = ++reqRef.current;
      setWrong({ fenAfter: res.fen, from, to, stage: 'thinking', replyUci: null, fenAfterReply: null, headline: null, sentences: [], playable: false });
      void explainWrongMove(fen, uci, lang, evaluateQuick, { depth: 12 })
        .then((fb) => {
          if (reqRef.current !== req) return;
          const base: Wrong = {
            fenAfter: fb.fenAfterWrong,
            from,
            to,
            stage: 'explained',
            replyUci: fb.replyUci,
            fenAfterReply: fb.fenAfterReply,
            headline: fb.explanation.headline,
            sentences: fb.explanation.sentences,
            playable: fb.playable,
          };
          setWrong(base);
          if (fb.fenAfterReply && !fb.playable) {
            window.setTimeout(() => {
              if (reqRef.current !== req) return;
              setWrong({ ...base, stage: 'reply' });
              playSound('move');
            }, 700);
          }
        })
        .catch(() => {
          if (reqRef.current === req) setWrong((w) => (w ? { ...w, stage: 'explained' } : w));
        });
    },
    [challenge.solution, expected, fen, finish, hadMistake, lang, learnerTurn, ply, revealed],
  );

  const retry = useCallback(() => {
    reqRef.current++;
    setWrong(null);
  }, []);

  const reveal = useCallback(() => {
    reqRef.current++;
    setWrong(null);
    setRevealed(true);
  }, []);

  const shownFen = wrong ? (wrong.stage === 'reply' && wrong.fenAfterReply ? wrong.fenAfterReply : wrong.fenAfter) : fen;
  const shownLast = wrong
    ? wrong.stage === 'reply' && wrong.replyUci
      ? { from: wrong.replyUci.slice(0, 2) as Square, to: wrong.replyUci.slice(2, 4) as Square }
      : { from: wrong.from, to: wrong.to }
    : lastMove;
  const arrows: BoardArrow[] = useMemo(() => {
    if (wrong?.stage === 'explained' && wrong.replyUci && !wrong.playable) {
      return [{ from: wrong.replyUci.slice(0, 2) as Square, to: wrong.replyUci.slice(2, 4) as Square, variant: 'played' }];
    }
    if (!wrong && revealed && expected && learnerTurn) {
      return [{ from: expected.slice(0, 2) as Square, to: expected.slice(2, 4) as Square, variant: 'best' }];
    }
    return [];
  }, [expected, learnerTurn, revealed, wrong]);
  const checkSquare = useMemo(() => findCheckedKingSquare(shownFen), [shownFen]);
  const getLegal = useCallback((sq: Square) => (learnerTurn ? getLegalMovesForFen(fen, sq) : []), [fen, learnerTurn]);
  const tone: CoachBubbleTone = solved ? 'success' : wrong ? (wrong.playable ? 'neutral' : 'blunder') : 'neutral';

  return (
    <div className="trainer-workspace">
      <div className="trainer-board-col">
        <div className="trainer-board-frame">
          <Board
            fen={shownFen}
            orientation={orientation}
            interactive={learnerTurn}
            movableColor={learnerTurn ? orientation : 'none'}
            getLegalMoves={getLegal}
            lastMove={shownLast}
            checkSquare={checkSquare}
            hintSquare={hint && expected ? (expected.slice(0, 2) as Square) : null}
            arrows={arrows}
            boardTheme={boardTheme}
            onMove={handleMove}
          />
        </div>
      </div>
      <aside className="trainer-panel">
        <section className="trainer-card" aria-live="polite">
          <div className="trainer-card__head">
            <div className="trainer-card__titles">
              <h2 className="trainer-card__title">{challenge.prompt[lang]}</h2>
            </div>
            <span className="trainer-card__meta font-mono">
              {t('lessons.challengeOf', { n: index + 1, total })}
            </span>
          </div>
          <CoachBubble tone={tone}>
            {solved ? (
              <>
                <p className="coach-bubble__serif">{hadMistake || revealed ? t('lessons.solvedWithHelp') : t('lessons.solved')}</p>
                <p className="coach-bubble__sub coach-bubble__sub--serif">{challenge.success[lang]}</p>
              </>
            ) : wrong ? (
              <>
                <p className="coach-bubble__serif">{wrong.headline ?? t('openings.drill.thinking')}</p>
                {wrong.sentences.map((s) => (
                  <p key={s} className="coach-bubble__sub coach-bubble__sub--serif">
                    {s}
                  </p>
                ))}
                {wrong.playable && <p className="coach-bubble__sub coach-bubble__sub--serif">{t('lessons.playableButLook')}</p>}
              </>
            ) : (
              <p className="coach-bubble__serif">
                {learnerTurn ? (learner === 'w' ? t('lessons.whiteToMove') : t('lessons.blackToMove')) : t('openings.drill.opponentMoving')}
              </p>
            )}
            {!solved && !wrong && hint && challenge.hint && (
              <p className="coach-bubble__sub coach-bubble__sub--serif">{challenge.hint[lang]}</p>
            )}
          </CoachBubble>
          <div className="trainer-drill-actions">
            {wrong ? (
              <>
                <button type="button" className="btn btn-sm btn-primary" onClick={retry}>
                  <RotateCcw size={14} strokeWidth={1.75} />
                  <span>{t('openings.drill.retryMove')}</span>
                </button>
                <button type="button" className="btn btn-sm" onClick={reveal}>
                  <Eye size={14} strokeWidth={1.5} />
                  <span>{t('lessons.solution')}</span>
                </button>
              </>
            ) : solved ? (
              onNext && (
                <button type="button" className="btn btn-sm btn-primary" onClick={onNext}>
                  <span>{t('lessons.nextChallenge')}</span>
                  <ArrowRight size={14} strokeWidth={1.75} />
                </button>
              )
            ) : (
              <>
                <button type="button" className="btn btn-sm" onClick={() => {
                    setHint(true);
                    setHadMistake(true);
                  }}
                  disabled={!learnerTurn}>
                  <Lightbulb size={14} strokeWidth={1.5} />
                  <span>{t('openings.btn.hint')}</span>
                </button>
                <button type="button" className="btn btn-sm" onClick={reveal} disabled={!learnerTurn}>
                  <Eye size={14} strokeWidth={1.5} />
                  <span>{t('lessons.solution')}</span>
                </button>
              </>
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
