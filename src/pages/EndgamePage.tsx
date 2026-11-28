import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ArrowLeft, Lightbulb, RotateCcw } from 'lucide-react';
import { Board, type PromotionPiece, type Square } from '../components/Board';
import { CoachBubble, type CoachBubbleTone } from '../components/CoachBubble';
import { BOT_LEVELS, chooseBotMove } from '../engine/bot';
import { quickCheckEngine } from '../engine/stockfish';
import { forColor, positionWinWhite } from '../engine/winprob';
import { playSound } from '../audio/sounds';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { findCheckedKingSquare, getLegalMovesForFen, playMoveFeedbackSound } from '../training/chessHelpers';
import { findEndgame, markEndgameDone } from '../training/lessons';
import '../components/Openings/OpeningTrainer.css';
import './LessonsPage.css';

// The defender plays (almost) perfectly, but a bit faster than the full Max bot.
const DEFENDER = { ...BOT_LEVELS[BOT_LEVELS.length - 1]!, depth: 16 };
const evaluate = (fen: string, opts: { depth: number; multiPv: number }) =>
  quickCheckEngine.evaluate(fen, { depth: opts.depth, multiPv: opts.multiPv, threads: 1, useCache: true });

type Status = 'playing' | 'thinking' | 'won' | 'failed';

/** Endgame drill: reach the goal against a strong defender. */
export function EndgamePage() {
  const { id = '' } = useParams<{ id: string }>();
  const drill = findEndgame(id);
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const [fen, setFen] = useState(drill?.fen ?? new Chess().fen());
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [moves, setMoves] = useState(0);
  const [status, setStatus] = useState<Status>('playing');
  const [reason, setReason] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const runRef = useRef(0);

  const learner = useMemo(() => (drill ? new Chess(drill.fen).turn() : 'w'), [drill]);
  const orientation = learner === 'w' ? 'white' : 'black';

  useEffect(() => () => void runRef.current++, []);

  const restart = useCallback(() => {
    runRef.current++;
    if (!drill) return;
    setFen(drill.fen);
    setLastMove(null);
    setMoves(0);
    setStatus('playing');
    setReason(null);
    setHint(false);
  }, [drill]);

  const succeed = useCallback(
    (why: string) => {
      setStatus('won');
      setReason(why);
      playSound('success');
      if (drill) void markEndgameDone(drill.id);
    },
    [drill],
  );
  const fail = useCallback((why: string) => {
    setStatus('failed');
    setReason(why);
    playSound('fail');
  }, []);

  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!drill || status !== 'playing') return;
      const c = new Chess(fen);
      let m;
      try {
        m = c.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return;
      }
      playMoveFeedbackSound(m.san);
      const n = moves + 1;
      setFen(c.fen());
      setLastMove({ from, to });
      setMoves(n);
      setHint(false);

      // Goal checks after the learner's move.
      if (c.isCheckmate()) return succeed(t('lessons.eg.mated'));
      if (drill.goal === 'promote' && m.promotion) return succeed(t('lessons.eg.promoted'));
      if (c.isDraw() || c.isStalemate()) {
        return drill.goal === 'draw' ? succeed(t('lessons.eg.drawn')) : fail(t('lessons.eg.stalemateFail'));
      }
      if (drill.goal !== 'draw' && n >= drill.maxMoves) return fail(t('lessons.eg.tooSlow', { n: drill.maxMoves }));

      // Defender replies.
      const run = ++runRef.current;
      setStatus('thinking');
      void (async () => {
        const reply = await chooseBotMove(c.fen(), DEFENDER, evaluate);
        if (runRef.current !== run) return;
        const r = new Chess(c.fen());
        const rm = r.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
        playMoveFeedbackSound(rm.san);
        setFen(r.fen());
        setLastMove({ from: rm.from as Square, to: rm.to as Square });
        if (r.isCheckmate()) return fail(t('lessons.eg.gotMated'));
        if (r.isDraw() || r.isStalemate()) {
          return drill.goal === 'draw' ? succeed(t('lessons.eg.drawn')) : fail(t('lessons.eg.drawFail'));
        }
        // 'win': accept a decisive engine evaluation after a promotion or big material swing.
        if (drill.goal === 'win' || drill.goal === 'draw') {
          const pe = await evaluate(r.fen(), { depth: 12, multiPv: 1 });
          if (runRef.current !== run) return;
          const win = forColor(positionWinWhite(pe), learner);
          if (drill.goal === 'win' && win >= 97 && n >= 3) return succeed(t('lessons.eg.decisive'));
          if (drill.goal === 'draw' && win < 10) return fail(t('lessons.eg.losing'));
          if (drill.goal === 'draw' && n >= drill.maxMoves) return succeed(t('lessons.eg.held', { n: drill.maxMoves }));
        }
        setStatus('playing');
      })();
    },
    [drill, fail, fen, learner, moves, status, succeed, t],
  );

  const showHint = useCallback(async () => {
    setHint(true);
  }, []);

  const checkSquare = useMemo(() => findCheckedKingSquare(fen), [fen]);
  const interactive = status === 'playing' && new Chess(fen).turn() === learner;
  const getLegal = useCallback((sq: Square) => (interactive ? getLegalMovesForFen(fen, sq) : []), [fen, interactive]);

  if (!drill) {
    return (
      <div className="lessons-page">
        <p>{t('lessons.notFound')}</p>
        <Link to="/lessons">{t('lessons.back')}</Link>
      </div>
    );
  }

  const tone: CoachBubbleTone = status === 'won' ? 'success' : status === 'failed' ? 'blunder' : 'neutral';

  return (
    <div className="trainer-page">
      <div className="trainer-topbar">
        <div className="trainer-topbar__left">
          <button type="button" className="trainer-back-link" onClick={() => navigate('/lessons')}>
            <ArrowLeft size={15} strokeWidth={1.5} />
            <span>{t('lessons.back')}</span>
          </button>
          <span className="trainer-topbar__crumb">{drill.title[lang]}</span>
        </div>
      </div>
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
              boardTheme={boardTheme}
              onMove={handleMove}
            />
          </div>
        </div>
        <aside className="trainer-panel">
          <section className="trainer-card" aria-live="polite">
            <div className="trainer-card__head">
              <div className="trainer-card__titles">
                <h2 className="trainer-card__title">{t(`lessons.goal.${drill.goal}`)}</h2>
              </div>
              <span className="trainer-card__meta font-mono">
                {drill.goal === 'draw'
                  ? t('lessons.eg.surviveCount', { n: moves, max: drill.maxMoves })
                  : t('lessons.eg.moveCount', { n: moves, max: drill.maxMoves })}
              </span>
            </div>
            <CoachBubble tone={tone}>
              <p className="coach-bubble__serif">
                {status === 'won'
                  ? t('lessons.eg.success')
                  : status === 'failed'
                    ? t('lessons.eg.failed')
                    : status === 'thinking'
                      ? t('openings.drill.opponentMoving')
                      : learner === 'w'
                        ? t('lessons.whiteToMove')
                        : t('lessons.blackToMove')}
              </p>
              {reason && <p className="coach-bubble__sub coach-bubble__sub--serif">{reason}</p>}
              <p className="coach-bubble__sub coach-bubble__sub--serif">{drill.explanation[lang]}</p>
              {hint && drill.hint && <p className="coach-bubble__sub coach-bubble__sub--serif">{drill.hint[lang]}</p>}
            </CoachBubble>
            <div className="trainer-drill-actions">
              <button type="button" className={status === 'playing' ? 'btn btn-sm' : 'btn btn-sm btn-primary'} onClick={restart}>
                <RotateCcw size={14} strokeWidth={1.75} />
                <span>{t('lessons.eg.restart')}</span>
              </button>
              {drill.hint && status === 'playing' && (
                <button type="button" className="btn btn-sm" onClick={() => void showHint()}>
                  <Lightbulb size={14} strokeWidth={1.5} />
                  <span>{t('openings.btn.hint')}</span>
                </button>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
