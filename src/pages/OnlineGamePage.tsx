import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Flag,
  Handshake,
  Loader2,
  Plus,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import { db } from '../db';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n';
import { playSound } from '../audio/sounds';
import { analysisQueue } from '../engine/analysisQueue';
import { StockfishEngine } from '../engine/stockfish';
import type { Classification } from '../engine/types';
import { explainWrongMove } from '../coach/wrongMove';
import { isBookPosition } from '../data/openings';
import { formatClockMs } from '../services/botGameRecord';
import { findCheckedKingSquare, getLegalMovesForFen, playMoveFeedbackSound } from '../training/chessHelpers';
import {
  Board,
  getPieceImageUrl,
  type BoardSquareBadge,
  type LegalMoveTarget,
  type PromotionPiece,
  type Square,
} from '../components/Board';
import { ClassBadge } from '../components/ClassBadge';
import { FigurineSan } from '../components/FigurineSan';
import { onlineConfigured } from '../online/config';
import { supabase } from '../online/client';
import { OnlineError, useOnlineStore } from '../online/store';
import { formatTimeControl, liveClocks, serverOffset } from '../online/clock';
import { buildOnlineGameRecord, onlineRecordId, replayMoves, type ReplayedMove } from '../online/gameRecord';
import { isStandardStart } from '../online/position';
import { capturedMaterial, type SideMaterial } from '../online/material';
import type { GameEnd, OnlineGameRow } from '../online/types';
import type { PlayerColor } from '../types/models';
import '../components/Online/Online.css';
import './PlayPage.css';

const LABEL_DEPTH = 10;

function endOf(chess: Chess): GameEnd | null {
  if (chess.isCheckmate()) return 'checkmate';
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isThreefoldRepetition()) return 'repetition';
  if (chess.isInsufficientMaterial()) return 'insufficient';
  if (chess.isDraw()) return 'fiftyMove';
  return null;
}

function terminationKey(term: string | null): TranslationKey {
  switch (term) {
    case 'checkmate':
    case 'stalemate':
    case 'repetition':
    case 'insufficient':
    case 'fiftyMove':
    case 'timeout':
    case 'resignation':
    case 'agreement':
      return `play.term.${term}`;
    case 'aborted':
      return 'online.term.aborted';
    default:
      return 'online.term.unknown';
  }
}

export function OnlineGamePage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const status = useOnlineStore((s) => s.status);

  useEffect(() => {
    if (onlineConfigured) void useOnlineStore.getState().init();
  }, []);

  if (!onlineConfigured) return <p className="online-empty">{t('online.notConfigured')}</p>;
  if (status === 'signedOut') {
    return (
      <p className="online-empty">
        {t('online.game.signIn')} <Link to="/online">{t('online.title')}</Link>
      </p>
    );
  }
  if (status !== 'signedIn') {
    return (
      <p className="online-empty">
        <Loader2 size={16} className="games-spin" /> {t('online.loading')}
      </p>
    );
  }
  return <OnlineGame key={id} gameId={id} />;
}

function OnlineGame({ gameId }: { gameId: string }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const boardTheme = useAppStore((s) => s.settings.boardTheme);
  const pieceSet = useAppStore((s) => s.settings.pieceSet);
  const me = useOnlineStore((s) => s.me)!;
  const names = useOnlineStore((s) => s.names);
  const onlineIds = useOnlineStore((s) => s.onlineIds);

  const [game, setGame] = useState<OnlineGameRow | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [pendingUci, setPendingUci] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [flipped, setFlipped] = useState(false);
  const [labels, setLabels] = useState<Record<number, Classification | null>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(true);
  /** Position being looked at, as a number of moves played; null = follow the live game. */
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const movesListRef = useRef<HTMLDivElement | null>(null);

  // Newer rows win: realtime events and RPC replies can arrive in any order.
  const applyRow = useCallback((row: OnlineGameRow) => {
    setGame((prev) => {
      if (!prev) return row;
      if (row.moves.length < prev.moves.length) return prev;
      if (row.moves.length === prev.moves.length && Date.parse(row.updated_at) < Date.parse(prev.updated_at)) return prev;
      return row;
    });
  }, []);

  const fetchGame = useCallback(async () => {
    const { data } = await supabase().from('games').select('*').eq('id', gameId).maybeSingle();
    if (data) applyRow(data as OnlineGameRow);
    else setNotFound(true);
  }, [applyRow, gameId]);

  // Load, subscribe, and re-sync whenever the tab comes back.
  useEffect(() => {
    const first = window.setTimeout(() => void fetchGame(), 0);
    const sb = supabase();
    const channel = sb
      .channel(`game-${gameId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` }, (p) =>
        applyRow(p.new as OnlineGameRow),
      )
      .on('system', {}, (payload: { extension?: string; status?: string }) => {
        if (payload.extension === 'postgres_changes' && payload.status === 'ok') void fetchGame();
      })
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') void fetchGame();
      });
    const sentAt = Date.now();
    void sb.rpc('server_now').then(({ data }) => {
      if (typeof data === 'string') setOffset(serverOffset(sentAt, Date.now(), data));
    });
    const onVisible = () => document.visibilityState === 'visible' && void fetchGame();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener('visibilitychange', onVisible);
      void sb.removeChannel(channel);
    };
  }, [applyRow, fetchGame, gameId]);

  const myColor: PlayerColor = game?.white === me.id ? 'white' : 'black';
  const opponentId = game ? (game.white === me.id ? game.black : game.white) : '';
  const whiteId = game?.white;
  const blackId = game?.black;
  useEffect(() => {
    if (whiteId && blackId) void useOnlineStore.getState().rememberNames([whiteId, blackId]);
  }, [blackId, whiteId]);
  const orientation: PlayerColor = flipped ? (myColor === 'white' ? 'black' : 'white') : myColor;

  const confirmed = useMemo(
    () => (game ? replayMoves(game.start_fen, game.moves) : null),
    [game],
  );
  const shown = useMemo(() => {
    if (!game || !confirmed) return null;
    return pendingUci ? replayMoves(game.start_fen, [...game.moves, pendingUci]) : confirmed;
  }, [confirmed, game, pendingUci]);

  // Sound for the opponent's moves (mine already played a sound when I moved).
  const lastSoundPly = useRef<number>(-1);
  useEffect(() => {
    if (!confirmed) return;
    const n = confirmed.moves.length;
    if (lastSoundPly.current === -1) {
      lastSoundPly.current = n;
      return;
    }
    if (n > lastSoundPly.current) {
      const last = confirmed.moves[n - 1];
      if (last && last.color !== myColor[0]) playMoveFeedbackSound(last.san);
      lastSoundPly.current = n;
    }
  }, [confirmed, myColor]);

  const active = game?.status === 'active';
  const timed = game?.white_ms !== null && game?.white_ms !== undefined;

  // Safety net for a lost realtime event: re-read the game every few seconds while it runs.
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchGame();
    }, 8000);
    return () => window.clearInterval(id);
  }, [active, fetchGame]);

  // Clock ticker.
  useEffect(() => {
    if (!active || !timed) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [active, timed]);

  const clocks = game ? liveClocks(game, now + offset) : { white: null, black: null, running: null };

  // When the side to move runs out, ask the server to end the game (it re-checks the time).
  const lastClaim = useRef(0);
  useEffect(() => {
    if (!game || !active || !clocks.running) return;
    const left = clocks.running === 'w' ? clocks.white : clocks.black;
    if (left === 0 && Date.now() - lastClaim.current > 1500) {
      lastClaim.current = Date.now();
      void supabase()
        .rpc('claim_timeout', { p_game: game.id })
        .then(({ data }) => data && applyRow(data as OnlineGameRow));
    }
  }, [active, applyRow, clocks.black, clocks.running, clocks.white, game]);

  // ---- live labels (only when both players agreed to them in the challenge)
  const engineRef = useRef<StockfishEngine | null>(null);
  const labelBusy = useRef(false);
  useEffect(() => () => engineRef.current?.terminate(), []);
  // Opening moves that are still in the book are labelled without the engine.
  const bookPlies = useMemo(() => {
    const out = new Set<number>();
    if (!game || !confirmed || !isStandardStart(game.start_fen)) return out;
    for (const [i, m] of confirmed.moves.entries()) {
      if (!isBookPosition(m.fenAfter, m.moveNumber)) break;
      out.add(i);
    }
    return out;
  }, [confirmed, game]);
  const labelOf = (ply: number): Classification | undefined =>
    bookPlies.has(ply) ? 'book' : (labels[ply] ?? undefined);
  useEffect(() => {
    if (!game?.live_labels || !confirmed || labelBusy.current) return;
    const ply = confirmed.moves.findIndex((_, i) => !bookPlies.has(i) && labels[i] === undefined);
    const m = confirmed.moves[ply];
    if (ply < 0 || !m) return;
    labelBusy.current = true;
    engineRef.current ??= new StockfishEngine(30_000);
    const engine = engineRef.current;
    void explainWrongMove(
      m.fenBefore,
      m.uci,
      lang,
      (fen, opts) =>
        engine.evaluate(fen, { depth: opts.depth, multiPv: opts.multiPv, threads: 1, useCache: true, timeCapMs: 900 }),
      { depth: LABEL_DEPTH, moveNumber: m.moveNumber },
    )
      .then(
        (fb) => fb.result.cls,
        // No label rather than a wrong one when the engine cannot evaluate the move.
        (): null => null,
      )
      .then((cls) => {
        labelBusy.current = false;
        setLabels((prev) => ({ ...prev, [ply]: cls }));
      });
  }, [bookPlies, confirmed, game?.live_labels, labels, lang]);

  useEffect(() => {
    if (viewPly === null && movesListRef.current) movesListRef.current.scrollTop = movesListRef.current.scrollHeight;
  }, [shown?.moves.length, viewPly]);

  // Step through the moves (like chess.com): arrows, Home/End. Board input waits until live again.
  const totalPlies = shown?.moves.length ?? 0;
  const goTo = useCallback(
    (ply: number) => {
      const target = Math.max(0, Math.min(totalPlies, ply));
      const m = shown?.moves[target - 1];
      if (m && target > (viewPly ?? totalPlies)) playMoveFeedbackSound(m.san);
      setViewPly(target >= totalPlies ? null : target);
    },
    [shown, totalPlies, viewPly],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const cur = viewPly ?? totalPlies;
      if (e.key === 'ArrowLeft') goTo(cur - 1);
      else if (e.key === 'ArrowRight') goTo(cur + 1);
      else if (e.key === 'Home' || e.key === 'ArrowUp') goTo(0);
      else if (e.key === 'End' || e.key === 'ArrowDown') goTo(totalPlies);
      else if (e.key === 'f' || e.key === 'F') setFlipped((f) => !f);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, totalPlies, viewPly]);

  // Keep the finished game in the local Games list (not analysed until the player asks).
  const finished = game?.status === 'finished' && game.moves.length > 0;
  const whiteName = game ? (names[game.white] ?? 'White') : 'White';
  const blackName = game ? (names[game.black] ?? 'Black') : 'Black';
  const namesReady = game ? Boolean(names[game.white] && names[game.black]) : false;
  useEffect(() => {
    if (!game || !finished || !namesReady) return;
    const recordId = onlineRecordId(game.id);
    void db.games.get(recordId).then((existing) => {
      if (existing) return;
      return db.games.put(
        buildOnlineGameRecord({
          game,
          myColor,
          whiteName,
          blackName,
          termination: t(terminationKey(game.termination)),
        }),
      );
    });
  }, [blackName, finished, game, myColor, namesReady, t, whiteName]);

  // Play the end-of-game sound once.
  const endSoundFor = useRef<string | null>(null);
  useEffect(() => {
    if (!game || game.status === 'active' || endSoundFor.current === game.id) return;
    endSoundFor.current = game.id;
    if (game.status === 'aborted') return;
    const won = (game.result === '1-0') === (myColor === 'white') && game.result !== '1/2-1/2';
    playSound(game.result === '1/2-1/2' ? 'move' : won ? 'success' : 'fail');
  }, [game, myColor]);

  const callRpc = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      setActionError(null);
      const { data, error } = await supabase().rpc(fn, args);
      if (error) {
        setActionError(t('online.err.generic'));
        void fetchGame();
        return;
      }
      if (data) applyRow(data as OnlineGameRow);
    },
    [applyRow, fetchGame, t],
  );

  const isMyTurn =
    Boolean(game && shown) &&
    active &&
    !pendingUci &&
    shown!.illegalAt === null &&
    shown!.fen.split(' ')[1] === myColor[0];

  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!game || !isMyTurn) return false;
      const chess = new Chess(game.start_fen);
      for (const u of game.moves) chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      let applied;
      try {
        applied = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      } catch {
        return false;
      }
      const uci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
      setPendingUci(uci);
      playMoveFeedbackSound(applied.san);
      const ply = game.moves.length;
      void supabase()
        .rpc('make_move', { p_game: game.id, p_ply: ply, p_uci: uci, p_end: endOf(chess) })
        .then(({ data, error }) => {
          setPendingUci(null);
          if (error) {
            setActionError(t('online.err.moveFailed'));
            void fetchGame();
            return;
          }
          if (data) applyRow(data as OnlineGameRow);
        });
      return true;
    },
    [applyRow, fetchGame, game, isMyTurn, t],
  );

  const getLegalMoves = useCallback(
    (sq: Square): LegalMoveTarget[] => (isMyTurn && shown ? getLegalMovesForFen(shown.fen, sq) : []),
    [isMyTurn, shown],
  );

  const handleReview = async () => {
    if (!game || savingReview) return;
    setSavingReview(true);
    try {
      const recordId = onlineRecordId(game.id);
      if (!(await db.games.get(recordId))) {
        await db.games.put(
          buildOnlineGameRecord({ game, myColor, whiteName, blackName, termination: t(terminationKey(game.termination)) }),
        );
      }
      await analysisQueue.enqueue(recordId, true);
      navigate(`/review/${encodeURIComponent(recordId)}`);
    } finally {
      setSavingReview(false);
    }
  };

  const handleRematch = async () => {
    if (!game) return;
    try {
      await useOnlineStore.getState().createChallenge({
        to: names[opponentId] ?? '',
        fen: game.start_fen,
        custom: game.custom,
        initialSec: game.initial_sec,
        incrementSec: game.increment_sec,
        color: myColor === 'white' ? 'black' : 'white',
        liveLabels: game.live_labels,
      });
      navigate('/online');
    } catch (e) {
      setActionError(t(e instanceof OnlineError ? e.key : 'online.err.generic'));
    }
  };

  if (notFound) {
    return (
      <p className="online-empty">
        {t('online.game.notFound')} <Link to="/online">{t('online.title')}</Link>
      </p>
    );
  }
  if (!game || !shown) {
    return (
      <p className="online-empty">
        <Loader2 size={16} className="games-spin" /> {t('online.loading')}
      </p>
    );
  }

  const viewIndex = viewPly === null ? shown.moves.length : Math.min(viewPly, shown.moves.length);
  const viewing = viewIndex < shown.moves.length;
  const viewFen = viewing
    ? viewIndex === 0
      ? (shown.moves[0]?.fenBefore ?? shown.fen)
      : shown.moves[viewIndex - 1]!.fenAfter
    : shown.fen;
  const lastMove = shown.moves[viewIndex - 1];
  const lastPly = viewIndex - 1;
  const lastLabel = labelOf(lastPly);
  const mat = capturedMaterial(game.start_fen, viewFen);
  const badge: BoardSquareBadge | null =
    game.live_labels && lastMove && lastLabel
      ? { square: lastMove.to as Square, classification: lastLabel, animateKey: `${lastPly}-${lastLabel}` }
      : null;

  const topColor: PlayerColor = orientation === 'white' ? 'black' : 'white';
  const bottomColor: PlayerColor = orientation;
  const opponentOnline = onlineIds.includes(opponentId);
  const drawOfferedToMe = active && game.draw_offer !== null && game.draw_offer !== me.id;
  const drawOfferedByMe = active && game.draw_offer === me.id;
  const canAbort = active && game.moves.length < 2;

  const resultBadge: 'win' | 'loss' | 'draw' =
    game.status === 'aborted' || game.result === '1/2-1/2' || !game.result
      ? 'draw'
      : (game.result === '1-0') === (myColor === 'white')
        ? 'win'
        : 'loss';
  const resultText =
    game.status === 'aborted' ? t('online.result.aborted') : t(`play.result.${resultBadge}`);

  const renderBar = (color: PlayerColor) => {
    const isMe = color === myColor;
    const ms = color === 'white' ? clocks.white : clocks.black;
    const running = clocks.running === color[0];
    const name = color === 'white' ? whiteName : blackName;
    return (
      <div className="play-player-bar">
        <div className="play-player-bar__who">
          <span className={`side-swatch side-swatch--${color}`} aria-hidden="true" />
          <span className="play-player-bar__name">{name}</span>
          {!isMe && (
            <span
              className={opponentOnline ? 'online-dot online-dot--on' : 'online-dot'}
              title={t(opponentOnline ? 'online.friends.online' : 'online.friends.offline')}
            />
          )}
          <Captured side={color === 'white' ? mat.w : mat.b} pieceSet={pieceSet} />
        </div>
        {ms !== null && (
          <span
            className={[
              'play-clock font-mono',
              running ? 'play-clock--active' : '',
              ms < 30_000 ? 'play-clock--low' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {formatClockMs(ms)}
          </span>
        )}
      </div>
    );
  };

  const rows: Array<{ n: number; white?: [ReplayedMove, number]; black?: [ReplayedMove, number] }> = [];
  shown.moves.forEach((m, i) => {
    const last = rows[rows.length - 1];
    if (m.color === 'w') rows.push({ n: m.moveNumber, white: [m, i] });
    else if (last && last.n === m.moveNumber && !last.black) last.black = [m, i];
    else rows.push({ n: m.moveNumber, black: [m, i] });
  });
  const cell = (entry?: [ReplayedMove, number]) => {
    const cls = entry ? labelOf(entry[1]) : undefined;
    const current = entry !== undefined && entry[1] === viewIndex - 1;
    return entry ? (
      <button
        type="button"
        className={
          current
            ? 'play-move-cell font-mono online-move-cell online-move-cell--current'
            : 'play-move-cell font-mono online-move-cell'
        }
        aria-current={current ? 'step' : undefined}
        onClick={() => goTo(entry[1] + 1)}
      >
        <FigurineSan san={entry[0].san} color={entry[0].color} />
        {game.live_labels && cls && <ClassBadge classification={cls} size="list" />}
      </button>
    ) : (
      <span className="play-move-cell play-move-cell--empty" />
    );
  };

  const tcText = formatTimeControl(game.initial_sec, game.increment_sec) || t('online.tc.none');

  return (
    <div className="play-page online-game">
      <div className="play-topbar">
        <div className="play-topbar__left">
          <h1 className="play-topbar__title">
            {t('online.game.title', { white: whiteName, black: blackName })}
          </h1>
          <span className="online-muted font-mono">
            {tcText}
            {game.custom ? ` · ${t('online.terms.custom')}` : ''}
            {game.live_labels ? ` · ${t('online.terms.labelsLive')}` : ''}
          </span>
        </div>
        <div className="play-topbar__actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setFlipped((f) => !f)}
          >
            <Repeat size={14} strokeWidth={1.75} />
            <span>{t('common.flip')}</span>
          </button>
          <Link className="btn btn-sm" to="/online">
            <Plus size={14} strokeWidth={1.75} />
            <span>{t('online.title')}</span>
          </Link>
        </div>
      </div>

      <div className="play-workspace">
        <div className="play-board-col">
          {renderBar(topColor)}
          <div className="play-board-frame">
            <Board
              fen={viewFen}
              orientation={orientation}
              interactive={isMyTurn && !viewing}
              movableColor={isMyTurn && !viewing ? myColor : 'none'}
              getLegalMoves={getLegalMoves}
              lastMove={lastMove ? { from: lastMove.from as Square, to: lastMove.to as Square } : null}
              checkSquare={findCheckedKingSquare(viewFen)}
              badge={badge}
              boardTheme={boardTheme}
              onMove={handleMove}
            />
          </div>
          {renderBar(bottomColor)}
          <div className="online-nav" role="group" aria-label={t('online.nav.label')}>
            <button type="button" className="btn btn-sm" disabled={viewIndex === 0} onClick={() => goTo(0)} aria-label={t('online.nav.first')} title={t('online.nav.first')}>
              <ChevronsLeft size={16} />
            </button>
            <button type="button" className="btn btn-sm" disabled={viewIndex === 0} onClick={() => goTo(viewIndex - 1)} aria-label={t('online.nav.prev')} title={t('online.nav.prev')}>
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="btn btn-sm" disabled={!viewing} onClick={() => goTo(viewIndex + 1)} aria-label={t('online.nav.next')} title={t('online.nav.next')}>
              <ChevronRight size={16} />
            </button>
            <button type="button" className="btn btn-sm" disabled={!viewing} onClick={() => goTo(shown.moves.length)} aria-label={t('online.nav.last')} title={t('online.nav.last')}>
              <ChevronsRight size={16} />
            </button>
            {viewing && (
              <button type="button" className="btn btn-sm btn-primary online-nav__live" onClick={() => goTo(shown.moves.length)}>
                {isMyTurn ? t('online.nav.backYourMove') : t('online.nav.back')}
              </button>
            )}
          </div>
        </div>

        <aside className="play-panel">
          <section className="play-controls-card">
            <p className="online-turn" role="status">
              {!active
                ? `${resultText} — ${t(terminationKey(game.termination))}`
                : pendingUci
                  ? t('online.game.sending')
                  : isMyTurn
                    ? t('online.game.yourMove')
                    : t('online.game.theirMove', { name: names[opponentId] ?? '…' })}
            </p>

            {shown.illegalAt !== null && <p className="online-error">{t('online.game.broken')}</p>}
            {actionError && <p className="online-error">{actionError}</p>}

            {drawOfferedToMe && (
              <div className="online-draw-offer">
                <span>{t('online.game.drawOffered', { name: names[opponentId] ?? '…' })}</span>
                <span className="online-row__actions">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => void callRpc('offer_draw', { p_game: game.id })}>
                    {t('online.challenges.accept')}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => void callRpc('decline_draw', { p_game: game.id })}>
                    {t('online.challenges.decline')}
                  </button>
                </span>
              </div>
            )}

            {active && (
              <div className="play-actions-grid">
                {canAbort ? (
                  <button type="button" className="btn btn-sm" onClick={() => void callRpc('abort_game', { p_game: game.id })}>
                    <X size={14} strokeWidth={1.75} />
                    <span>{t('online.game.abort')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={drawOfferedByMe || drawOfferedToMe}
                    onClick={() => void callRpc('offer_draw', { p_game: game.id })}
                  >
                    <Handshake size={14} strokeWidth={1.75} />
                    <span>{drawOfferedByMe ? t('online.game.drawSent') : t('play.btn.offerDraw')}</span>
                  </button>
                )}
                {confirmResign ? (
                  <button
                    type="button"
                    className="btn btn-sm play-btn--danger"
                    onClick={() => {
                      setConfirmResign(false);
                      void callRpc('resign_game', { p_game: game.id });
                    }}
                    onBlur={() => setConfirmResign(false)}
                  >
                    <Flag size={14} strokeWidth={1.75} />
                    <span>{t('online.game.confirmResign')}</span>
                  </button>
                ) : (
                  <button type="button" className="btn btn-sm play-btn--danger" disabled={canAbort} onClick={() => setConfirmResign(true)}>
                    <Flag size={14} strokeWidth={1.75} />
                    <span>{t('play.btn.resign')}</span>
                  </button>
                )}
              </div>
            )}
            {!active && !dialogOpen && (
              <div className="play-actions-grid">
                {finished && (
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleReview()}>
                    {t('play.btn.reviewGame')}
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={() => void handleRematch()}>
                  <RotateCcw size={14} strokeWidth={1.75} />
                  <span>{t('play.btn.rematch')}</span>
                </button>
              </div>
            )}
            {game.live_labels && <p className="online-muted">{t('online.game.labelsNote')}</p>}
          </section>

          <section className="play-moves-card" aria-label={t('review.moves.label')}>
            <div ref={movesListRef} className="play-moves-list">
              {rows.length === 0 ? (
                <p className="play-moves-empty">{t('play.noMoves')}</p>
              ) : (
                rows.map((row) => (
                  <div key={`${row.n}-${row.white?.[1] ?? row.black?.[1]}`} className="move-row">
                    <span className="move-row__num font-mono">{row.n}.</span>
                    {row.white ? cell(row.white) : <span className="play-move-cell play-move-cell--empty font-mono">…</span>}
                    {cell(row.black)}
                  </div>
                ))
              )}
            </div>
          </section>
        </aside>
      </div>

      {!active && dialogOpen && (
        <div className="play-dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="online-result-title">
          <div className="play-dialog">
            <div className="play-dialog__head">
              <span className={`play-dialog__badge play-dialog__badge--${resultBadge}`}>{resultText}</span>
              <h2 id="online-result-title" className="play-dialog__title">
                {resultText}
              </h2>
              <p className="play-dialog__reason">{t(terminationKey(game.termination))}</p>
            </div>
            <div className="play-dialog__matchup">
              <div className="play-dialog__side">
                <span className="side-swatch side-swatch--white" />
                <span className="play-dialog__name">{whiteName}</span>
              </div>
              <span className="play-dialog__vs font-mono">vs</span>
              <div className="play-dialog__side">
                <span className="side-swatch side-swatch--black" />
                <span className="play-dialog__name">{blackName}</span>
              </div>
            </div>
            <div className="play-dialog__actions">
              {finished && (
                <button
                  type="button"
                  className="btn btn-primary play-dialog__primary"
                  disabled={savingReview}
                  onClick={() => void handleReview()}
                >
                  {savingReview && <Loader2 size={15} strokeWidth={2} className="games-spin" />}
                  <span>{t('play.btn.reviewGame')}</span>
                </button>
              )}
              <div className="play-dialog__secondary-row">
                <button type="button" className="btn" onClick={() => void handleRematch()}>
                  <RotateCcw size={15} strokeWidth={1.75} />
                  <span>{t('play.btn.rematch')}</span>
                </button>
                <button type="button" className="btn" onClick={() => setDialogOpen(false)}>
                  <span>{t('online.result.viewBoard')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Captured({ side, pieceSet }: { side: SideMaterial; pieceSet: Parameters<typeof getPieceImageUrl>[1] }) {
  if (side.captured.length === 0 && side.advantage === 0) return null;
  return (
    <span className="online-captured" aria-label={side.captured.join(' ')}>
      {side.captured.map((code, i) => (
        <img
          key={`${code}-${i}`}
          src={getPieceImageUrl(code, pieceSet)}
          alt=""
          className={
            i > 0 && side.captured[i - 1] === code
              ? 'online-captured__piece online-captured__piece--stack'
              : 'online-captured__piece'
          }
        />
      ))}
      {side.advantage > 0 && <span className="online-captured__lead font-mono">+{side.advantage}</span>}
    </span>
  );
}
