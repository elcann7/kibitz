import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  Flag,
  GraduationCap,
  Handshake,
  Lightbulb,
  Loader2,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import { db } from '../db';
import { useAppStore } from '../store/useAppStore';
import { useI18n } from '../i18n/useI18n';
import { playSound } from '../audio/sounds';
import {
  BOT_GROUPS,
  formatBotRating,
  getBotById,
  pickDefaultBotId,
  type BotProfile,
} from '../data/bots';
import { botThinkMs, chooseBotMove, type BotEvaluate } from '../engine/bot';
import { explainWrongMove } from '../coach/wrongMove';
import { analysisQueue } from '../engine/analysisQueue';
import { StockfishEngine } from '../engine/stockfish';
import type { Classification } from '../engine/types';
import {
  buildBotGameRecord,
  clockPresetToMs,
  formatClockMs,
  isDrawOfferAccepted,
  type PlayClockPreset,
  type PlayedBotMove,
} from '../services/botGameRecord';
import {
  findCheckedKingSquare,
  getLegalMovesForFen,
  playMoveFeedbackSound,
  uciToSquares,
} from '../training/chessHelpers';
import {
  Board,
  type BoardArrow,
  type BoardSquareBadge,
  type LegalMoveTarget,
  type PromotionPiece,
  type Square,
} from '../components/Board';
import { BotAvatar } from '../components/Bots/BotAvatar';
import { CoachBubble, type CoachBubbleTone } from '../components/CoachBubble';
import { FigurineSan } from '../components/FigurineSan';
import type { GameResult, PlayerColor } from '../types/models';
import './PlayPage.css';

type ColorChoice = 'white' | 'black' | 'random';

type GameTerminationKey =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'insufficient'
  | 'fiftyMove'
  | 'timeout'
  | 'resignation'
  | 'agreement';

interface GameOutcome {
  result: GameResult;
  termination: GameTerminationKey;
}

interface CoachAlertState {
  kind: 'checking' | 'bad' | 'praise' | 'info';
  cls?: Classification;
  square?: Square;
  headline?: string;
  sentences?: string[];
  bestUci?: string | null;
  fenBefore?: string;
  moveIndex?: number;
}

const START_FEN = new Chess().fen();
const COACH_DEPTH = 10;
const BAD_CLASSES = new Set<Classification>(['mistake', 'blunder', 'miss']);
const PRAISE_CLASSES = new Set<Classification>(['brilliant', 'great']);

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const id = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function detectChessGameOver(chess: Chess, userColor: PlayerColor): GameOutcome | null {
  if (!chess.isGameOver()) return null;
  if (chess.isCheckmate()) {
    // The side whose turn it is has been checkmated
    const loser: PlayerColor = chess.turn() === 'w' ? 'white' : 'black';
    return {
      result: loser === userColor ? 'loss' : 'win',
      termination: 'checkmate',
    };
  }
  if (chess.isStalemate()) return { result: 'draw', termination: 'stalemate' };
  if (chess.isThreefoldRepetition()) return { result: 'draw', termination: 'repetition' };
  if (chess.isInsufficientMaterial()) return { result: 'draw', termination: 'insufficient' };
  return { result: 'draw', termination: 'fiftyMove' };
}

export function PlayPage() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();

  const settings = useAppStore((s) => s.settings);
  const boardTheme = settings.boardTheme;

  // --- Setup state ---
  const [selectedBotId, setSelectedBotId] = useState<string>(() =>
    pickDefaultBotId(settings.chessComRapidRating ?? settings.puzzleRating),
  );
  const [colorChoice, setColorChoice] = useState<ColorChoice>('white');
  const [clockPreset, setClockPreset] = useState<PlayClockPreset>('untimed');
  const [coachEnabled, setCoachEnabled] = useState<boolean>(true);

  // --- Active game state ---
  const [phase, setPhase] = useState<'setup' | 'playing'>('setup');
  const [activeBot, setActiveBot] = useState<BotProfile>(() => getBotById(selectedBotId));
  const [userColor, setUserColor] = useState<PlayerColor>('white');
  const [orientation, setOrientation] = useState<PlayerColor>('white');
  const [fen, setFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<PlayedBotMove[]>([]);
  const [outcome, setOutcome] = useState<GameOutcome | null>(null);
  const [coachState, setCoachState] = useState<CoachAlertState | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hintLoading, setHintLoading] = useState<boolean>(false);
  const [drawChecking, setDrawChecking] = useState<boolean>(false);
  const [drawNotice, setDrawNotice] = useState<string | null>(null);
  const [savingReview, setSavingReview] = useState<boolean>(false);

  // --- Clock state ---
  const [whiteMs, setWhiteMs] = useState<number | null>(null);
  const [blackMs, setBlackMs] = useState<number | null>(null);
  const whiteMsRef = useRef<number | null>(null);
  const blackMsRef = useRef<number | null>(null);

  // --- Dedicated Stockfish worker & abort refs ---
  const engineRef = useRef<StockfishEngine | null>(null);
  const botAbortRef = useRef<AbortController | null>(null);
  const coachAbortRef = useRef<AbortController | null>(null);
  const hintAbortRef = useRef<AbortController | null>(null);
  const movesListRef = useRef<HTMLDivElement | null>(null);
  const chessRef = useRef<Chess>(new Chess());

  const ensureEngine = useCallback((): StockfishEngine => {
    if (!engineRef.current) {
      engineRef.current = new StockfishEngine(30_000);
    }
    return engineRef.current;
  }, []);

  const abortAllWorkers = useCallback(() => {
    botAbortRef.current?.abort();
    botAbortRef.current = null;
    coachAbortRef.current?.abort();
    coachAbortRef.current = null;
    hintAbortRef.current?.abort();
    hintAbortRef.current = null;
  }, []);

  // Terminate dedicated worker cleanly on unmount / page unload
  useEffect(() => {
    const onBeforeUnload = () => {
      engineRef.current?.terminate();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      abortAllWorkers();
      engineRef.current?.terminate();
      engineRef.current = null;
    };
  }, [abortAllWorkers]);

  // Keep refs synced with clock state
  useEffect(() => {
    whiteMsRef.current = whiteMs;
  }, [whiteMs]);

  useEffect(() => {
    blackMsRef.current = blackMs;
  }, [blackMs]);

  // Auto-scroll move list
  useEffect(() => {
    if (moves.length > 0 && movesListRef.current) {
      movesListRef.current.scrollTop = movesListRef.current.scrollHeight;
    }
  }, [moves.length]);

  const currentTurn: PlayerColor = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const waitingForCoachDecision = coachState?.kind === 'bad' || coachState?.kind === 'checking';
  const isUserTurn =
    phase === 'playing' &&
    outcome === null &&
    currentTurn === userColor &&
    !waitingForCoachDecision;

  const isBotTurn =
    phase === 'playing' &&
    outcome === null &&
    currentTurn !== userColor &&
    !waitingForCoachDecision;

  const botThinking = isBotTurn;

  // Finish game helper with sound
  const finishGame = useCallback((nextOutcome: GameOutcome) => {
    abortAllWorkers();
    setHintLoading(false);
    setDrawChecking(false);
    setOutcome(nextOutcome);
    if (nextOutcome.result === 'win') {
      playSound('success');
    } else if (nextOutcome.result === 'loss') {
      playSound('fail');
    } else {
      playSound('move');
    }
  }, [abortAllWorkers]);

  // Clock ticker (runs only after first move, pauses during coach review or game end)
  useEffect(() => {
    if (
      phase !== 'playing' ||
      outcome !== null ||
      clockPreset === 'untimed' ||
      moves.length === 0 ||
      waitingForCoachDecision
    ) {
      return;
    }

    let lastTick = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = now - lastTick;
      lastTick = now;

      if (currentTurn === 'white') {
        setWhiteMs((prev) => {
          if (prev === null) return null;
          const next = Math.max(0, prev - dt);
          if (next === 0) {
            const timeoutResult: GameResult = userColor === 'white' ? 'loss' : 'win';
            finishGame({ result: timeoutResult, termination: 'timeout' });
          }
          return next;
        });
      } else {
        setBlackMs((prev) => {
          if (prev === null) return null;
          const next = Math.max(0, prev - dt);
          if (next === 0) {
            const timeoutResult: GameResult = userColor === 'black' ? 'loss' : 'win';
            finishGame({ result: timeoutResult, termination: 'timeout' });
          }
          return next;
        });
      }
    }, 100);

    return () => window.clearInterval(id);
  }, [clockPreset, currentTurn, finishGame, moves.length, outcome, phase, userColor, waitingForCoachDecision]);

  // Bot turn runner: calls lead-owned chooseBotMove(fen, level, evaluate) and waits botThinkMs
  useEffect(() => {
    if (!isBotTurn) return;

    botAbortRef.current?.abort();
    const controller = new AbortController();
    botAbortRef.current = controller;

    let cancelled = false;
    const fenAtStart = fen;
    const engine = ensureEngine();
    const targetWaitMs = botThinkMs(activeBot.level);
    const startedAt = performance.now();

    const evaluateForBot: BotEvaluate = (posFen, opts) =>
      engine.evaluate(posFen, {
        depth: opts.depth,
        multiPv: opts.multiPv,
        threads: 1,
        useCache: true,
        timeCapMs: 1400,
        signal: controller.signal,
      });

    void (async () => {
      try {
        const uci = await chooseBotMove(fenAtStart, activeBot.level, evaluateForBot);
        if (cancelled || controller.signal.aborted) return;

        const elapsed = performance.now() - startedAt;
        const remainingWait = Math.max(0, targetWaitMs - elapsed);
        if (remainingWait > 0) {
          await sleepWithAbort(remainingWait, controller.signal);
        }
        if (cancelled || controller.signal.aborted) return;

        // Verify game state hasn't changed while thinking
        if (chessRef.current.fen() !== fenAtStart) return;

        const moveNumber = chessRef.current.moveNumber();
        const turn = chessRef.current.turn();
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promotion = uci.length >= 5 ? (uci[4] as PromotionPiece) : undefined;

        const applied = chessRef.current.move({
          from,
          to,
          ...(promotion ? { promotion } : {}),
        });
        if (!applied) return;

        const nextFen = chessRef.current.fen();
        const remainingClockMs =
          turn === 'w' ? (whiteMsRef.current ?? undefined) : (blackMsRef.current ?? undefined);

        const record: PlayedBotMove = {
          san: applied.san,
          uci: `${applied.from}${applied.to}${applied.promotion ?? ''}`,
          from: applied.from,
          to: applied.to,
          color: turn,
          moveNumber,
          fenBefore: fenAtStart,
          fenAfter: nextFen,
          remainingClockMs,
        };

        playMoveFeedbackSound(applied.san);
        setFen(nextFen);
        setMoves((prev) => [...prev, record]);

        const gameOver = detectChessGameOver(chessRef.current, userColor);
        if (gameOver) {
          finishGame(gameOver);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeBot.level, ensureEngine, fen, finishGame, isBotTurn, userColor]);

  // Start a new game against selected bot
  const startGame = useCallback(
    (botOverride?: BotProfile) => {
      abortAllWorkers();
      const bot = botOverride ?? getBotById(selectedBotId);
      const resolvedColor: PlayerColor =
        colorChoice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : colorChoice;
      const initialClock = clockPresetToMs(clockPreset);

      chessRef.current = new Chess();
      setActiveBot(bot);
      setUserColor(resolvedColor);
      setOrientation(resolvedColor);
      setFen(START_FEN);
      setMoves([]);
      setOutcome(null);
      setCoachState(null);
      setHintArrow(null);
      setHintLoading(false);
      setDrawChecking(false);
      setDrawNotice(null);
      setWhiteMs(initialClock);
      setBlackMs(initialClock);
      whiteMsRef.current = initialClock;
      blackMsRef.current = initialClock;
      setPhase('playing');
    },
    [abortAllWorkers, clockPreset, colorChoice, selectedBotId],
  );

  // User plays a move on the board
  const handleUserMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece) => {
      if (!isUserTurn) return;

      const fenBefore = chessRef.current.fen();
      const moveNumber = chessRef.current.moveNumber();
      const turn = chessRef.current.turn();

      let applied;
      try {
        applied = chessRef.current.move({
          from,
          to,
          ...(promotion ? { promotion } : {}),
        });
      } catch {
        return;
      }
      if (!applied) return;

      hintAbortRef.current?.abort();
      setHintArrow(null);
      setHintLoading(false);
      setDrawNotice(null);

      const fenAfter = chessRef.current.fen();
      const playedUci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
      const remainingClockMs =
        turn === 'w' ? (whiteMsRef.current ?? undefined) : (blackMsRef.current ?? undefined);

      const moveRecord: PlayedBotMove = {
        san: applied.san,
        uci: playedUci,
        from: applied.from,
        to: applied.to,
        color: turn,
        moveNumber,
        fenBefore,
        fenAfter,
        remainingClockMs,
      };

      const nextIndex = moves.length;
      playMoveFeedbackSound(applied.san);
      setFen(fenAfter);
      setMoves((prev) => [...prev, moveRecord]);

      const gameOver = detectChessGameOver(chessRef.current, userColor);
      if (gameOver) {
        setCoachState(null);
        finishGame(gameOver);
        return;
      }

      if (!coachEnabled) {
        setCoachState(null);
        return;
      }

      // Play Coach: run depth-10 explainWrongMove() check
      coachAbortRef.current?.abort();
      const controller = new AbortController();
      coachAbortRef.current = controller;

      setCoachState({ kind: 'checking', moveIndex: nextIndex });
      const engine = ensureEngine();

      void explainWrongMove(
        fenBefore,
        playedUci,
        lang,
        (posFen, opts) =>
          engine.evaluate(posFen, {
            depth: opts.depth,
            multiPv: opts.multiPv,
            threads: 1,
            useCache: true,
            timeCapMs: 900,
            signal: controller.signal,
          }),
        { depth: COACH_DEPTH, moveNumber },
      )
        .then((feedback) => {
          if (controller.signal.aborted) return;
          const cls = feedback.result.cls;

          if (BAD_CLASSES.has(cls)) {
            playSound('fail');
            setCoachState({
              kind: 'bad',
              cls,
              square: applied.to as Square,
              headline: feedback.explanation.headline,
              sentences: feedback.explanation.sentences,
              bestUci: feedback.result.bestUci,
              fenBefore,
              moveIndex: nextIndex,
            });
            return;
          }

          if (PRAISE_CLASSES.has(cls)) {
            playSound('success');
            setCoachState({
              kind: 'praise',
              cls,
              square: applied.to as Square,
              headline: feedback.explanation.headline,
              sentences: feedback.explanation.sentences,
              moveIndex: nextIndex,
            });
            return;
          }

          setCoachState({
            kind: 'info',
            cls,
            headline: feedback.explanation.headline,
            sentences: feedback.explanation.sentences,
            moveIndex: nextIndex,
          });
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setCoachState(null);
          }
        });
    },
    [coachEnabled, ensureEngine, finishGame, isUserTurn, lang, moves.length, userColor],
  );

  // Coach intervention: Take back the mistaken move
  const handleTakeBack = useCallback(() => {
    if (coachState?.kind !== 'bad') return;
    coachAbortRef.current?.abort();
    botAbortRef.current?.abort();
    chessRef.current.undo();
    const revertedFen = chessRef.current.fen();
    setFen(revertedFen);
    setMoves((prev) => prev.slice(0, -1));
    setCoachState(null);
    setHintArrow(null);
  }, [coachState?.kind]);

  // Coach intervention: Continue with the move and let bot reply
  const handleContinueMove = useCallback(() => {
    if (coachState?.kind !== 'bad') return;
    setCoachState((prev) => (prev ? { ...prev, kind: 'info' } : null));
  }, [coachState?.kind]);

  // Hint button: show best-move arrow for current user position
  const handleHint = useCallback(() => {
    if (!isUserTurn || hintLoading) return;
    hintAbortRef.current?.abort();
    const controller = new AbortController();
    hintAbortRef.current = controller;

    setHintLoading(true);
    const engine = ensureEngine();
    const currentFen = fen;

    void engine
      .evaluate(currentFen, {
        depth: COACH_DEPTH,
        multiPv: 1,
        threads: 1,
        useCache: true,
        timeCapMs: 800,
        signal: controller.signal,
      })
      .then((pe) => {
        if (controller.signal.aborted) return;
        const bestUci = pe.lines[0]?.uci;
        const sq = uciToSquares(bestUci);
        if (sq) {
          setHintArrow({ from: sq.from, to: sq.to, variant: 'best' });
        }
      })
      .catch(() => {
        // Ignore aborted hint
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setHintLoading(false);
        }
      });
  }, [ensureEngine, fen, hintLoading, isUserTurn]);

  // Offer draw: bot accepts if eval is within ±0.30 pawns
  const handleOfferDraw = useCallback(() => {
    if (phase !== 'playing' || outcome !== null || drawChecking || moves.length < 2) return;
    setDrawChecking(true);
    setDrawNotice(null);

    const engine = ensureEngine();
    const currentFen = fen;

    void engine
      .evaluate(currentFen, {
        depth: COACH_DEPTH,
        multiPv: 1,
        threads: 1,
        useCache: true,
        timeCapMs: 800,
      })
      .then((pe) => {
        if (isDrawOfferAccepted(pe)) {
          finishGame({ result: 'draw', termination: 'agreement' });
        } else {
          setDrawNotice(t('play.drawDeclined', { bot: activeBot.name }));
        }
      })
      .catch(() => {
        setDrawNotice(t('play.drawDeclined', { bot: activeBot.name }));
      })
      .finally(() => {
        setDrawChecking(false);
      });
  }, [activeBot.name, drawChecking, ensureEngine, fen, finishGame, moves.length, outcome, phase, t]);

  // Resign
  const handleResign = useCallback(() => {
    if (phase !== 'playing' || outcome !== null) return;
    finishGame({ result: 'loss', termination: 'resignation' });
  }, [finishGame, outcome, phase]);

  // Return to bot picker
  const handleReturnToSetup = useCallback(() => {
    abortAllWorkers();
    setPhase('setup');
    setOutcome(null);
    setCoachState(null);
    setHintArrow(null);
  }, [abortAllWorkers]);

  // Save finished bot game as GameRecord (source: 'pgn'), queue analysis, open Review
  const handleReviewGame = useCallback(async () => {
    if (!outcome || moves.length === 0 || savingReview) return;
    setSavingReview(true);
    try {
      const record = buildBotGameRecord({
        userName: settings.username.trim() || t('play.you'),
        userRating: settings.chessComRapidRating ?? Math.round(settings.puzzleRating),
        userColor,
        botName: activeBot.name,
        botRating: activeBot.level.rating,
        botIsMax: Boolean(activeBot.level.isMax),
        result: outcome.result,
        termination: t(`play.term.${outcome.termination}`),
        clockPreset,
        moves,
      });

      await db.games.put(record);
      await analysisQueue.enqueue(record.id, true);
      navigate(`/review/${encodeURIComponent(record.id)}`);
    } finally {
      setSavingReview(false);
    }
  }, [
    activeBot.level.isMax,
    activeBot.level.rating,
    activeBot.name,
    clockPreset,
    moves,
    navigate,
    outcome,
    savingReview,
    settings.chessComRapidRating,
    settings.puzzleRating,
    settings.username,
    t,
    userColor,
  ]);

  // Keyboard shortcuts during play: H hint, F flip
  useEffect(() => {
    if (phase !== 'playing') return;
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

      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        setOrientation((prev) => (prev === 'white' ? 'black' : 'white'));
      } else if ((event.key === 'h' || event.key === 'H') && isUserTurn) {
        event.preventDefault();
        handleHint();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleHint, isUserTurn, phase]);

  const getBoardLegalMoves = useCallback(
    (square: Square): LegalMoveTarget[] => {
      if (!isUserTurn) return [];
      return getLegalMovesForFen(fen, square);
    },
    [fen, isUserTurn],
  );

  const checkSquare = useMemo(() => findCheckedKingSquare(fen), [fen]);
  const lastMove = useMemo(() => {
    const last = moves[moves.length - 1];
    return last ? { from: last.from as Square, to: last.to as Square } : null;
  }, [moves]);

  const boardArrows = useMemo<BoardArrow[]>(() => {
    const out: BoardArrow[] = [];
    if (hintArrow) out.push(hintArrow);
    if (coachState?.kind === 'bad' && coachState.bestUci) {
      const sq = uciToSquares(coachState.bestUci);
      if (sq) out.push({ from: sq.from, to: sq.to, variant: 'best' });
    }
    return out;
  }, [coachState, hintArrow]);

  const boardBadge = useMemo<BoardSquareBadge | null>(() => {
    if (
      coachState &&
      (coachState.kind === 'bad' || coachState.kind === 'praise') &&
      coachState.cls &&
      coachState.square
    ) {
      return {
        square: coachState.square,
        classification: coachState.cls,
        animateKey: `${coachState.moveIndex ?? 0}-${coachState.cls}`,
      };
    }
    return null;
  }, [coachState]);

  const moveRows = useMemo(() => {
    const rows: Array<{
      moveNumber: number;
      white?: PlayedBotMove;
      black?: PlayedBotMove;
    }> = [];
    for (const m of moves) {
      const last = rows[rows.length - 1];
      if (m.color === 'w') {
        rows.push({ moveNumber: m.moveNumber, white: m });
      } else if (last && last.moveNumber === m.moveNumber && !last.black) {
        last.black = m;
      } else {
        rows.push({ moveNumber: m.moveNumber, black: m });
      }
    }
    return rows;
  }, [moves]);

  // --- SETUP SCREEN ---
  if (phase === 'setup') {
    const previewBot = getBotById(selectedBotId);
    const previewRating = formatBotRating(previewBot.level);

    return (
      <div className="play-page">
        <header className="play-header">
          <h1 className="play-header__title">{t('play.title')}</h1>
          <p className="play-header__subtitle">{t('play.subtitle')}</p>
        </header>

        <div className="play-setup-layout">
          {/* Left: Strength-grouped bot roster list */}
          <section className="play-bot-list-wrap" aria-label={t('play.chooseBot')}>
            <div className="play-bot-list" role="radiogroup" aria-label={t('play.chooseBot')}>
              {BOT_GROUPS.map((section) => (
                <div key={section.group} className="play-bot-group">
                  <div className="play-bot-group__head">
                    <span className="play-bot-group__title">{t(section.labelKey)}</span>
                    <span className="play-bot-group__range font-mono">
                      {section.rangeLabel}
                    </span>
                  </div>
                  <ul className="play-bot-group__items">
                    {section.bots.map((bot) => {
                      const selected = bot.id === selectedBotId;
                      return (
                        <li key={bot.id} className="play-bot-item">
                          <button
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={
                              selected
                                ? 'play-bot-row play-bot-row--selected'
                                : 'play-bot-row'
                            }
                            onClick={() => setSelectedBotId(bot.id)}
                          >
                            <BotAvatar botId={bot.id} size={44} />
                            <div className="play-bot-row__info">
                              <div className="play-bot-row__top">
                                <div className="play-bot-row__title-group">
                                  <span className="play-bot-row__name">{bot.name}</span>
                                  <span className="play-bot-style-tag">
                                    {t(bot.styleKey)}
                                  </span>
                                </div>
                                <span className="play-bot-row__rating font-mono">
                                  {formatBotRating(bot.level)}
                                </span>
                              </div>
                              <p className="play-bot-row__tagline">{t(bot.taglineKey)}</p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          {/* Right: Selected bot preview with speech bubble, options & Start CTA */}
          <aside className="play-setup-panel">
            <div className="play-setup-card">
              <div className="play-selected-bot">
                <BotAvatar
                  botId={previewBot.id}
                  size={148}
                  className="play-selected-bot__avatar"
                  label={previewBot.name}
                />
                <div className="play-selected-bot__identity">
                  <div className="play-selected-bot__head">
                    <h2 className="play-selected-bot__name">{previewBot.name}</h2>
                    <span className="play-bot-row__rating font-mono">{previewRating}</span>
                  </div>
                  <span className="play-bot-style-tag play-bot-style-tag--preview">
                    {t(previewBot.styleKey)}
                  </span>
                </div>
                <div className="play-bot-bubble">
                  <span className="play-bot-bubble__tail" aria-hidden="true" />
                  <p className="play-bot-bubble__text">{t(previewBot.taglineKey)}</p>
                </div>
              </div>

              <div className="play-option-group">
                <span className="play-option-label">{t('play.sideLabel')}</span>
                <div className="play-segmented" role="group" aria-label={t('play.sideLabel')}>
                  <button
                    type="button"
                    className={
                      colorChoice === 'white'
                        ? 'play-seg-btn play-seg-btn--active'
                        : 'play-seg-btn'
                    }
                    onClick={() => setColorChoice('white')}
                  >
                    <span className="side-swatch side-swatch--white" aria-hidden="true" />
                    <span>{t('common.white')}</span>
                  </button>
                  <button
                    type="button"
                    className={
                      colorChoice === 'random'
                        ? 'play-seg-btn play-seg-btn--active'
                        : 'play-seg-btn'
                    }
                    onClick={() => setColorChoice('random')}
                  >
                    <Shuffle size={14} strokeWidth={1.75} />
                    <span>{t('play.sideRandom')}</span>
                  </button>
                  <button
                    type="button"
                    className={
                      colorChoice === 'black'
                        ? 'play-seg-btn play-seg-btn--active'
                        : 'play-seg-btn'
                    }
                    onClick={() => setColorChoice('black')}
                  >
                    <span className="side-swatch side-swatch--black" aria-hidden="true" />
                    <span>{t('common.black')}</span>
                  </button>
                </div>
              </div>

              <div className="play-option-group">
                <span className="play-option-label">{t('play.clockLabel')}</span>
                <div className="play-segmented" role="group" aria-label={t('play.clockLabel')}>
                  <button
                    type="button"
                    className={
                      clockPreset === 'untimed'
                        ? 'play-seg-btn play-seg-btn--active'
                        : 'play-seg-btn'
                    }
                    onClick={() => setClockPreset('untimed')}
                  >
                    {t('play.clockUntimed')}
                  </button>
                  <button
                    type="button"
                    className={
                      clockPreset === '10+0'
                        ? 'play-seg-btn play-seg-btn--active font-mono'
                        : 'play-seg-btn font-mono'
                    }
                    onClick={() => setClockPreset('10+0')}
                  >
                    10+0
                  </button>
                  <button
                    type="button"
                    className={
                      clockPreset === '5+0'
                        ? 'play-seg-btn play-seg-btn--active font-mono'
                        : 'play-seg-btn font-mono'
                    }
                    onClick={() => setClockPreset('5+0')}
                  >
                    5+0
                  </button>
                </div>
              </div>

              <div className="play-coach-row">
                <div className="play-coach-row__info">
                  <span className="play-option-label">{t('play.coachLabel')}</span>
                  <p className="play-coach-row__hint">{t('play.coachHint')}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={coachEnabled}
                  aria-label={t('play.coachLabel')}
                  className={coachEnabled ? 'switch switch--checked' : 'switch'}
                  onClick={() => setCoachEnabled((v) => !v)}
                >
                  <span className="switch__thumb" />
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary play-start-btn"
                onClick={() => startGame(previewBot)}
              >
                <Play size={16} strokeWidth={2.25} />
                <span>{t('play.startBtn')}</span>
              </button>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // --- ACTIVE GAME SCREEN ---
  const userNameDisplay = settings.username.trim() || t('play.you');
  const activeBotRatingText = formatBotRating(activeBot.level);
  const topIsBot = orientation === userColor;
  const topColor: PlayerColor = orientation === 'white' ? 'black' : 'white';
  const bottomColor: PlayerColor = orientation;
  const topClock = topColor === 'white' ? whiteMs : blackMs;
  const bottomClock = bottomColor === 'white' ? whiteMs : blackMs;

  const renderPlayerBar = (
    isBotSide: boolean,
    sideColor: PlayerColor,
    clockMsVal: number | null,
  ) => {
    const isTurn = outcome === null && currentTurn === sideColor;
    const isLowTime = clockMsVal !== null && clockMsVal < 30_000;
    return (
      <div className="play-player-bar">
        <div className="play-player-bar__who">
          {isBotSide ? (
            <BotAvatar botId={activeBot.id} size={32} />
          ) : (
            <span
              className={
                sideColor === 'white'
                  ? 'side-swatch side-swatch--white'
                  : 'side-swatch side-swatch--black'
              }
              aria-hidden="true"
            />
          )}
          <span className="play-player-bar__name">
            {isBotSide ? activeBot.name : userNameDisplay}
          </span>
          {isBotSide && (
            <span className="play-player-bar__rating font-mono">
              ({activeBotRatingText})
            </span>
          )}
          {isBotSide && botThinking && (
            <span className="play-thinking-pill">
              <Loader2 size={12} strokeWidth={2} className="games-spin" />
              <span>{t('play.botThinking')}</span>
            </span>
          )}
        </div>
        {clockMsVal !== null && (
          <span
            className={[
              'play-clock font-mono',
              isTurn ? 'play-clock--active' : '',
              isLowTime ? 'play-clock--low' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {formatClockMs(clockMsVal)}
          </span>
        )}
      </div>
    );
  };

  const coachBubbleTone: CoachBubbleTone = (() => {
    if (!coachState) return 'neutral';
    if (coachState.kind === 'bad') {
      return coachState.cls === 'mistake' ? 'mistake' : 'blunder';
    }
    if (coachState.kind === 'praise') return 'success';
    return 'neutral';
  })();

  const outcomeTitle = outcome
    ? outcome.result === 'win'
      ? t('play.result.win')
      : outcome.result === 'loss'
        ? t('play.result.loss')
        : t('play.result.draw')
    : '';

  return (
    <div className="play-page">
      <div className="play-topbar">
        <div className="play-topbar__left">
          <h1 className="play-topbar__title">
            {t('play.vsTitle', { bot: activeBot.name, rating: activeBotRatingText })}
          </h1>
        </div>
        <div className="play-topbar__actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
          >
            <Repeat size={14} strokeWidth={1.75} />
            <span>{t('common.flip')}</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleReturnToSetup}>
            <Plus size={14} strokeWidth={1.75} />
            <span>{t('play.btn.newGame')}</span>
          </button>
        </div>
      </div>

      <div className="play-workspace">
        {/* Left: Board + Player bars */}
        <div className="play-board-col">
          {renderPlayerBar(topIsBot, topColor, topClock)}

          <div className="play-board-frame">
            <Board
              fen={fen}
              orientation={orientation}
              interactive={isUserTurn}
              movableColor={isUserTurn ? userColor : 'none'}
              getLegalMoves={getBoardLegalMoves}
              lastMove={lastMove}
              checkSquare={checkSquare}
              arrows={boardArrows}
              badge={boardBadge}
              boardTheme={boardTheme}
              onMove={handleUserMove}
            />
          </div>

          {renderPlayerBar(!topIsBot, bottomColor, bottomClock)}
        </div>

        {/* Right: Coach bubble + Actions + Move list */}
        <aside className="play-panel">
          {/* Play Coach bubble */}
          {coachEnabled && (
            <CoachBubble
              classification={
                coachState?.kind === 'bad' || coachState?.kind === 'praise'
                  ? coachState.cls
                  : undefined
              }
              badgeKey={
                coachState?.cls
                  ? `play-coach-${coachState.moveIndex ?? 0}-${coachState.cls}`
                  : undefined
              }
              tone={coachBubbleTone}
              headline={
                coachState?.kind === 'checking'
                  ? t('play.coach.checking')
                  : coachState?.kind === 'praise'
                    ? t(
                        coachState.cls === 'brilliant'
                          ? 'play.coach.praiseBrilliant'
                          : 'play.coach.praiseGreat',
                      )
                    : coachState?.headline ?? t('play.coach.readyTitle')
              }
              actions={
                coachState?.kind === 'bad' ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={handleTakeBack}
                    >
                      <RotateCcw size={14} strokeWidth={2} />
                      <span>{t('play.btn.takeBack')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handleContinueMove}
                    >
                      <span>{t('play.btn.continue')}</span>
                    </button>
                  </>
                ) : undefined
              }
            >
              {coachState?.kind === 'checking' ? (
                <span className="coach-bubble__retry-row">
                  <Loader2 size={14} strokeWidth={1.75} className="games-spin" />
                  <span>{t('play.coach.checkingDesc')}</span>
                </span>
              ) : coachState?.sentences && coachState.sentences.length > 0 ? (
                coachState.sentences.map((s, idx) => (
                  <p key={idx} className="coach-bubble__serif">
                    {s}
                  </p>
                ))
              ) : (
                <p className="coach-bubble__serif">
                  {outcome
                    ? `${outcomeTitle} — ${t(`play.term.${outcome.termination}`)}`
                    : isUserTurn
                      ? t('play.coach.yourTurn')
                      : t('play.coach.watching')}
                </p>
              )}
            </CoachBubble>
          )}

          {/* Live controls card */}
          <section className="play-controls-card">
            <div className="play-coach-inline">
              <div className="play-coach-inline__label">
                <GraduationCap size={16} strokeWidth={1.75} />
                <span>{t('play.coachLabel')}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={coachEnabled}
                aria-label={t('play.coachLabel')}
                className={coachEnabled ? 'switch switch--checked' : 'switch'}
                onClick={() => {
                  setCoachEnabled((prev) => {
                    if (prev && coachState?.kind === 'bad') {
                      // Dismissing coach while paused lets the bot reply
                      setCoachState(null);
                    }
                    return !prev;
                  });
                }}
              >
                <span className="switch__thumb" />
              </button>
            </div>

            <div className="play-actions-grid">
              <button
                type="button"
                className={hintArrow ? 'btn btn-sm play-btn--active' : 'btn btn-sm'}
                disabled={!isUserTurn || hintLoading}
                onClick={handleHint}
              >
                {hintLoading ? (
                  <Loader2 size={14} strokeWidth={1.75} className="games-spin" />
                ) : (
                  <Lightbulb size={14} strokeWidth={1.75} />
                )}
                <span>{t('play.btn.hint')}</span>
              </button>

              <button
                type="button"
                className="btn btn-sm"
                disabled={outcome !== null || drawChecking || moves.length < 2}
                onClick={handleOfferDraw}
              >
                <Handshake size={14} strokeWidth={1.75} />
                <span>{t('play.btn.offerDraw')}</span>
              </button>

              <button
                type="button"
                className="btn btn-sm play-btn--danger"
                disabled={outcome !== null}
                onClick={handleResign}
              >
                <Flag size={14} strokeWidth={1.75} />
                <span>{t('play.btn.resign')}</span>
              </button>
            </div>

            {drawNotice && (
              <p className="play-draw-notice" role="status">
                {drawNotice}
              </p>
            )}
          </section>

          {/* Move list */}
          <section className="play-moves-card" aria-label={t('review.moves.label')}>
            <div ref={movesListRef} className="play-moves-list">
              {moveRows.length === 0 ? (
                <p className="play-moves-empty">{t('play.noMoves')}</p>
              ) : (
                moveRows.map((row) => (
                  <div key={row.moveNumber} className="move-row">
                    <span className="move-row__num font-mono">{row.moveNumber}.</span>
                    {row.white ? (
                      <span className="play-move-cell font-mono">
                        <FigurineSan san={row.white.san} color="w" />
                      </span>
                    ) : (
                      <span className="play-move-cell play-move-cell--empty font-mono">…</span>
                    )}
                    {row.black ? (
                      <span className="play-move-cell font-mono">
                        <FigurineSan san={row.black.san} color="b" />
                      </span>
                    ) : (
                      <span className="play-move-cell play-move-cell--empty" />
                    )}
                  </div>
                ))
              )}
            </div>
            <div className="play-shortcuts-footer">
              <p className="play-shortcuts font-mono">{t('play.shortcuts')}</p>
            </div>
          </section>
        </aside>
      </div>

      {/* Game-end Result Dialog */}
      {outcome && (
        <div
          className="play-dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="play-result-title"
        >
          <div className="play-dialog">
            <div className="play-dialog__head">
              <span
                className={`play-dialog__badge play-dialog__badge--${outcome.result}`}
              >
                {t(`games.result.${outcome.result}`)}
              </span>
              <h2 id="play-result-title" className="play-dialog__title">
                {outcomeTitle}
              </h2>
              <p className="play-dialog__reason">
                {t(`play.term.${outcome.termination}`)}
              </p>
            </div>

            <div className="play-dialog__matchup">
              <div className="play-dialog__side">
                <span
                  className={
                    userColor === 'white'
                      ? 'side-swatch side-swatch--white'
                      : 'side-swatch side-swatch--black'
                  }
                />
                <span className="play-dialog__name">{userNameDisplay}</span>
              </div>
              <span className="play-dialog__vs font-mono">vs</span>
              <div className="play-dialog__side">
                <BotAvatar botId={activeBot.id} size={36} />
                <span className="play-dialog__name">{activeBot.name}</span>
                <span className="play-dialog__rating font-mono">
                  ({activeBotRatingText})
                </span>
              </div>
            </div>

            <div className="play-dialog__actions">
              <button
                type="button"
                className="btn btn-primary play-dialog__primary"
                disabled={moves.length === 0 || savingReview}
                onClick={() => void handleReviewGame()}
              >
                {savingReview ? (
                  <Loader2 size={15} strokeWidth={2} className="games-spin" />
                ) : null}
                <span>{t('play.btn.reviewGame')}</span>
              </button>
              <div className="play-dialog__secondary-row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => startGame(activeBot)}
                >
                  <RotateCcw size={15} strokeWidth={1.75} />
                  <span>{t('play.btn.rematch')}</span>
                </button>
                <button type="button" className="btn" onClick={handleReturnToSetup}>
                  <Plus size={15} strokeWidth={1.75} />
                  <span>{t('play.btn.newGame')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
