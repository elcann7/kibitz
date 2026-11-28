import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ArrowLeft, ArrowRight, Eye, RotateCcw } from 'lucide-react';
import { Board, type BoardArrow, type PromotionPiece, type Square } from '../components/Board';
import { CoachBubble, type CoachBubbleTone } from '../components/CoachBubble';
import { moveReasons, reasonSentence } from '../coach/describe';
import { explainWrongMove } from '../coach/wrongMove';
import { quickCheckEngine } from '../engine/stockfish';
import { playSound } from '../audio/sounds';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { findCheckedKingSquare, getLegalMovesForFen } from '../training/chessHelpers';
import {
  dueRepertoire,
  recordRepertoireReview,
  syncRepertoire,
  type RepertoirePosition,
} from '../training/repertoire';
import '../components/Openings/OpeningTrainer.css';
import './RepertoirePage.css';

const evaluateQuick = (fen: string, opts: { depth: number; multiPv: number }) =>
  quickCheckEngine.evaluate(fen, { depth: opts.depth, multiPv: opts.multiPv, threads: 1, useCache: true });

type Outcome =
  | { kind: 'none' }
  | { kind: 'thinking'; fenAfter: string; from: Square; to: Square }
  | { kind: 'correct'; fenAfter: string; from: Square; to: Square; text: string }
  | {
      kind: 'wrong';
      fenAfter: string;
      from: Square;
      to: Square;
      replyUci: string | null;
      fenAfterReply: string | null;
      showReply: boolean;
      headline: string;
      sentences: string[];
    };

/**
 * "From your games": opening positions where you went wrong, drilled with spaced repetition.
 */
export function RepertoirePage() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const username = useAppStore((s) => s.settings.username);
  const boardTheme = useAppStore((s) => s.settings.boardTheme);

  const [all, setAll] = useState<RepertoirePosition[] | null>(null);
  const [queue, setQueue] = useState<RepertoirePosition[]>([]);
  const [index, setIndex] = useState(0);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'none' });
  const [recorded, setRecorded] = useState(false);
  const [answerShown, setAnswerShown] = useState(false);
  const reqRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void syncRepertoire(username).then(async (positions) => {
      const due = await dueRepertoire();
      if (cancelled) return;
      setAll(positions);
      // Same order as the list: most repeated, most severe, earliest first.
      const order = new Map(positions.map((p, i) => [p.id, i]));
      setQueue([...due].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)));
      setIndex(0);
    });
    return () => {
      cancelled = true;
    };
  }, [username]);

  const current = queue[index] ?? null;
  const orientation = current?.userColor === 'b' ? 'black' : 'white';

  const resetCard = useCallback(() => {
    reqRef.current++;
    setOutcome({ kind: 'none' });
    setRecorded(false);
    setAnswerShown(false);
  }, []);

  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!current || outcome.kind !== 'none') return;
      const c = new Chess(current.fen);
      let m;
      try {
        m = c.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return;
      }
      const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
      const fenAfter = c.fen();
      const mark = (correct: boolean) => {
        if (recorded) return;
        setRecorded(true);
        void recordRepertoireReview(current.id, correct);
      };

      if (uci.slice(0, 4) === current.bestUci.slice(0, 4)) {
        playSound('success');
        mark(true);
        const why = reasonSentence(moveReasons(current.fen, current.bestUci, lang, { moveNumber: current.moveNumber }), lang);
        setOutcome({ kind: 'correct', fenAfter, from, to, text: why ?? '' });
        return;
      }

      const req = ++reqRef.current;
      setOutcome({ kind: 'thinking', fenAfter, from, to });
      void explainWrongMove(current.fen, uci, lang, evaluateQuick, { depth: 12, moveNumber: current.moveNumber }).then((fb) => {
        if (reqRef.current !== req) return;
        if (fb.playable) {
          playSound('success');
          mark(true);
          setOutcome({ kind: 'correct', fenAfter, from, to, text: t('repertoire.alsoGood', { san: current.bestSan }) });
          return;
        }
        playSound('fail');
        mark(false);
        setOutcome({
          kind: 'wrong',
          fenAfter,
          from,
          to,
          replyUci: fb.replyUci,
          fenAfterReply: fb.fenAfterReply,
          showReply: false,
          headline: fb.explanation.headline,
          sentences: fb.explanation.sentences,
        });
        if (fb.fenAfterReply) {
          window.setTimeout(() => {
            if (reqRef.current !== req) return;
            setOutcome((o) => (o.kind === 'wrong' ? { ...o, showReply: true } : o));
            playSound('move');
          }, 700);
        }
      });
    },
    [current, lang, outcome.kind, recorded, t],
  );

  const showAnswer = useCallback(() => {
    if (!current) return;
    if (!recorded) {
      setRecorded(true);
      void recordRepertoireReview(current.id, false);
    }
    reqRef.current++;
    setOutcome({ kind: 'none' });
    setAnswerShown(true);
  }, [current, recorded]);

  const next = useCallback(() => {
    resetCard();
    setIndex((i) => i + 1);
  }, [resetCard]);

  const practiceAll = useCallback(() => {
    if (!all) return;
    resetCard();
    setQueue(all);
    setIndex(0);
  }, [all, resetCard]);

  const fen = !current
    ? new Chess().fen()
    : outcome.kind === 'wrong' && outcome.showReply && outcome.fenAfterReply
      ? outcome.fenAfterReply
      : outcome.kind !== 'none'
        ? outcome.fenAfter
        : current.fen;

  const lastMove =
    outcome.kind === 'wrong' && outcome.showReply && outcome.replyUci
      ? { from: outcome.replyUci.slice(0, 2) as Square, to: outcome.replyUci.slice(2, 4) as Square }
      : outcome.kind !== 'none'
        ? { from: outcome.from, to: outcome.to }
        : null;

  const arrows: BoardArrow[] = useMemo(() => {
    if (outcome.kind === 'wrong' && !outcome.showReply && outcome.replyUci) {
      return [{ from: outcome.replyUci.slice(0, 2) as Square, to: outcome.replyUci.slice(2, 4) as Square, variant: 'played' }];
    }
    if (outcome.kind === 'none' && answerShown && current) {
      return [{ from: current.bestUci.slice(0, 2) as Square, to: current.bestUci.slice(2, 4) as Square, variant: 'best' }];
    }
    return [];
  }, [answerShown, current, outcome]);

  const tone: CoachBubbleTone = outcome.kind === 'correct' ? 'success' : outcome.kind === 'wrong' ? 'blunder' : 'neutral';
  const interactive = Boolean(current) && outcome.kind === 'none' && !answerShown;
  const checkSquare = useMemo(() => findCheckedKingSquare(fen), [fen]);
  const getLegal = useCallback((sq: Square) => (interactive ? getLegalMovesForFen(fen, sq) : []), [fen, interactive]);

  return (
    <div className="trainer-page repertoire-page">
      <div className="trainer-topbar">
        <div className="trainer-topbar__left">
          <button type="button" className="trainer-back-link" onClick={() => navigate('/openings')}>
            <ArrowLeft size={15} strokeWidth={1.5} />
            <span>{t('repertoire.back')}</span>
          </button>
          <span className="trainer-topbar__crumb">{t('repertoire.title')}</span>
        </div>
        {all && (
          <span className="trainer-queue-meta font-mono">
            {t('repertoire.counts', { due: queue.length - index > 0 ? queue.length - index : 0, total: all.length })}
          </span>
        )}
      </div>

      {all !== null && all.length === 0 ? (
        <div className="repertoire-empty">
          <h2 className="repertoire-empty__title">{t('repertoire.emptyTitle')}</h2>
          <p className="repertoire-empty__text">{t('repertoire.emptyText')}</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/games')}>
            {t('repertoire.goGames')}
          </button>
        </div>
      ) : (
        <div className="trainer-workspace">
          <div className="trainer-board-col">
            <div className="trainer-board-frame">
              <Board
                fen={fen}
                orientation={orientation}
                interactive={interactive}
                movableColor={interactive ? orientation : 'none'}
                getLegalMoves={getLegal}
                lastMove={lastMove}
                checkSquare={checkSquare}
                arrows={arrows}
                boardTheme={boardTheme}
                onMove={handleMove}
              />
            </div>
          </div>

          <aside className="trainer-panel">
            <section className="trainer-card" aria-live="polite">
              {current ? (
                <>
                  <div className="trainer-card__head">
                    <div className="trainer-card__titles">
                      <h2 className="trainer-card__title">{current.openingName ?? t('repertoire.title')}</h2>
                    </div>
                    <span className="trainer-card__meta font-mono">
                      {t('repertoire.moveNo', { n: current.moveNumber })}
                    </span>
                  </div>
                  <CoachBubble tone={tone}>
                    {outcome.kind === 'none' && !answerShown && (
                      <>
                        <p className="coach-bubble__serif">
                          {t('repertoire.prompt', {
                            san: current.played[0]?.san ?? '',
                            games: current.gameIds.length,
                          })}
                        </p>
                        <p className="coach-bubble__sub coach-bubble__sub--serif">{t('repertoire.findBetter')}</p>
                      </>
                    )}
                    {outcome.kind === 'none' && answerShown && (
                      <p className="coach-bubble__serif">{t('repertoire.answer', { san: current.bestSan })}</p>
                    )}
                    {outcome.kind === 'thinking' && <p className="coach-bubble__serif">{t('openings.drill.thinking')}</p>}
                    {outcome.kind === 'correct' && (
                      <>
                        <p className="coach-bubble__serif">{t('repertoire.correct', { san: current.bestSan })}</p>
                        {outcome.text && <p className="coach-bubble__sub coach-bubble__sub--serif">{outcome.text}</p>}
                      </>
                    )}
                    {outcome.kind === 'wrong' && (
                      <>
                        <p className="coach-bubble__serif">{outcome.headline}</p>
                        {outcome.sentences.map((s) => (
                          <p key={s} className="coach-bubble__sub coach-bubble__sub--serif">
                            {s}
                          </p>
                        ))}
                      </>
                    )}
                  </CoachBubble>
                  <div className="trainer-drill-actions">
                    {outcome.kind === 'wrong' && (
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => setOutcome({ kind: 'none' })}>
                        <RotateCcw size={14} strokeWidth={1.75} />
                        <span>{t('openings.drill.retryMove')}</span>
                      </button>
                    )}
                    {outcome.kind !== 'correct' && !answerShown && (
                      <button type="button" className="btn btn-sm" onClick={showAnswer}>
                        <Eye size={14} strokeWidth={1.5} />
                        <span>{t('repertoire.showAnswer')}</span>
                      </button>
                    )}
                    {(outcome.kind === 'correct' || answerShown) && (
                      <button type="button" className="btn btn-sm btn-primary" onClick={next}>
                        <span>{t('repertoire.next')}</span>
                        <ArrowRight size={14} strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="repertoire-done">
                  <p className="coach-bubble__serif">{all ? t('repertoire.allDone') : t('openings.drill.thinking')}</p>
                  {all && all.length > 0 && (
                    <button type="button" className="btn btn-primary" onClick={practiceAll}>
                      {t('repertoire.practiceAll', { n: all.length })}
                    </button>
                  )}
                </div>
              )}
            </section>

            {all && all.length > 0 && (
              <section className="trainer-moves-card repertoire-list">
                <table className="repertoire-table">
                  <thead>
                    <tr>
                      <th>{t('repertoire.col.opening')}</th>
                      <th>{t('repertoire.col.youPlayed')}</th>
                      <th>{t('repertoire.col.better')}</th>
                      <th>{t('repertoire.col.games')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {all.slice(0, 12).map((p) => (
                      <tr key={p.id}>
                        <td>
                          <span className="repertoire-table__opening">{p.openingName ?? '—'}</span>
                          <span className="repertoire-table__move font-mono"> · {p.moveNumber}</span>
                        </td>
                        <td className="font-mono">{p.played[0]?.san}</td>
                        <td className="font-mono">{recordedAnswerVisible(p, current, answerShown || outcome.kind === 'correct') ? p.bestSan : '?'}</td>
                        <td className="font-mono">{p.gameIds.length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

/** Do not spoil the answer of the card being solved. */
function recordedAnswerVisible(p: RepertoirePosition, current: RepertoirePosition | null, recorded: boolean): boolean {
  return !current || p.id !== current.id || recorded;
}
