import { db } from '../db';
import { lookupOpeningByFen } from '../data/openings';
import { parsePgnGame } from '../services/pgn';
import { syncPersonalPuzzlesForAnalysis } from '../training/personalPuzzles';
import { gameAccuracy } from './accuracy';
import { T, classifyPly, gamePhase, sacrificedPiece } from './classify';
import { CLASSIFY_RULES_VERSION } from './reclassify';
import { analysisEngine, type StockfishEngine } from './stockfish';
import { positionWinWhite } from './winprob';
import type { Classification, PlyInput, PositionEval } from './types';
import {
  CLOUD_MAX_PLY,
  cloudEval,
  effectiveThreads,
  positionTimeCapMs,
  waitUntilVisible,
} from './resources';
import type {
  AnalysedMoveRecord,
  AnalysisRecord,
  ClassCountMap,
  EngineVariant,
  GameRecord,
} from '../types/models';

export function createEmptyClassCounts(): ClassCountMap {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export interface AnalyseGameOptions {
  depth: number;
  threads: number;
  variant?: EngineVariant;
  bypassCache?: boolean;
  engine?: StockfishEngine;
  signal?: AbortSignal;
  onProgress?: (percent: number, donePositions: number, totalPositions: number) => void;
}

/** Extra depth for re-checking sacrifices (depth 16 often cannot see why a sacrifice works yet). */
const SAC_RECHECK_EXTRA_DEPTH = 6;
const SAC_RECHECK_MAX_DEPTH = 24;

function medianDepth(values: readonly number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? fallback;
}

/**
 * A sacrifice that scores slightly below the engine move at the normal depth is often the
 * best move at a greater depth (chess.com's Brilliant moves are typically like this). Those
 * few positions are searched again, deeper, before the moves are classified.
 */
async function recheckSacrifices(
  plies: ReturnType<typeof parsePgnGame>['plies'],
  evals: PositionEval[],
  engine: StockfishEngine,
  options: AnalyseGameOptions,
): Promise<void> {
  const variant: EngineVariant = options.variant ?? 'lite';
  const depth = Math.min(SAC_RECHECK_MAX_DEPTH, options.depth + SAC_RECHECK_EXTRA_DEPTH);
  if (depth <= options.depth) return;
  const timeCapMs = positionTimeCapMs(depth, variant);
  for (let i = 0; i < plies.length; i += 1) {
    const ply = plies[i]!;
    const before = evals[i]!;
    const after = evals[i + 1]!;
    const quick = classifyPly({ fenBefore: ply.fenBefore, playedUci: ply.uci, before, after, isBook: false, moveNumber: ply.moveNumber });
    if (quick.cls === 'best' || quick.cls === 'brilliant' || quick.cls === 'great') continue;
    if (quick.loss <= T.BRILLIANT_MAX_LOSS || quick.loss > T.SAC_RECHECK_MAX_LOSS) continue;
    if (quick.winBefore >= T.BRILLIANT_MAX_WIN_BEFORE) continue;
    if (!sacrificedPiece(ply.fenBefore, ply.uci, after.lines[0]?.pv ?? [])) continue;
    if (options.signal?.aborted) throw new DOMException('Analysis cancelled', 'AbortError');
    const opts = {
      depth,
      threads: effectiveThreads(options.threads ?? 1),
      multiPv: 2,
      useCache: !options.bypassCache,
      timeCapMs,
      variant,
      signal: options.signal,
    };
    try {
      if (before.depth < depth) evals[i] = await engine.evaluate(before.fen, opts);
      if (after.depth < depth && !after.terminal) evals[i + 1] = await engine.evaluate(after.fen, opts);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      // A failed re-check keeps the normal-depth evaluation.
    }
  }
}

/**
 * Evaluates every position in a game once (reusing next position eval as `after`),
 * runs lead-owned classifyPly() and gameAccuracy(), and persists the full AnalysisRecord
 * with PlyInput + PlyResult so coach explain() can be re-rendered in any language.
 */
export async function analyseGame(
  game: GameRecord,
  options: AnalyseGameOptions,
): Promise<AnalysisRecord> {
  const engine = options.engine ?? analysisEngine;
  const variant: EngineVariant = options.variant ?? 'lite';
  const useCache = !options.bypassCache;
  const parsed = parsePgnGame(game.pgn);

  const fens: string[] = [parsed.initialFen, ...parsed.plies.map((p) => p.fenAfter)];
  const totalPositions = fens.length;
  const evals: PositionEval[] = [];
  const fromCloud: boolean[] = [];
  const localDepths: number[] = [];

  const evalLocal = (fen: string) =>
    engine.evaluate(fen, {
      depth: options.depth,
      threads: effectiveThreads(options.threads ?? 1),
      multiPv: 2,
      useCache,
      variant,
      signal: options.signal,
    });

  // In Deep (Full Stockfish 19) mode, keep the entire game on one consistent engine.
  // In Fast (Lite) mode, use Lichess cloud for early book positions and reconcile the
  // boundary ply when leaving the cloud so two different engines are never subtracted.
  let cloudOpen = variant === 'lite';
  for (let i = 0; i < totalPositions; i += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('Analysis cancelled', 'AbortError');
    }
    // Never compete with the user's live game in another tab: wait while Kibitz is hidden.
    await waitUntilVisible(options.signal);
    const fen = fens[i]!;
    let pe: PositionEval | null = null;
    let isCloud = false;
    if (cloudOpen && i <= CLOUD_MAX_PLY) {
      pe = await cloudEval(fen, 2, options.signal);
      if (pe) {
        isCloud = true;
      } else {
        cloudOpen = false;
      }
    }
    if (!pe) {
      // Leaving the cloud: re-evaluate the immediately preceding cloud position with the
      // local engine so `winBefore - winAfter` at the boundary compares the same engine.
      if (i > 0 && fromCloud[i - 1]) {
        const prevFen = fens[i - 1]!;
        const localPrev = await evalLocal(prevFen);
        evals[i - 1] = localPrev;
        fromCloud[i - 1] = false;
        if (!localPrev.terminal && localPrev.depth > 0) localDepths.push(localPrev.depth);
      }
      pe = await evalLocal(fen);
      if (!pe.terminal && pe.depth > 0) localDepths.push(pe.depth);
    }
    evals.push(pe);
    fromCloud.push(isCloud);
    const pct = Math.min(99, Math.round(((i + 1) / totalPositions) * 100));
    options.onProgress?.(pct, i + 1, totalPositions);
  }

  await recheckSacrifices(parsed.plies, evals, engine, options);

  const winsWhite = evals.map((pe) => positionWinWhite(pe));
  const acc = gameAccuracy(winsWhite, parsed.firstMover);

  const whiteCounts = createEmptyClassCounts();
  const blackCounts = createEmptyClassCounts();
  const moves: AnalysedMoveRecord[] = [];

  let prevClass: Classification | undefined;

  for (let i = 0; i < parsed.plies.length; i += 1) {
    const ply = parsed.plies[i]!;
    const prevPly = i > 0 ? parsed.plies[i - 1] : undefined;
    const before = evals[i]!;
    const after = evals[i + 1]!;

    const openingAtPly = lookupOpeningByFen(ply.fenAfter);
    const isBook = ply.moveNumber <= 15 && openingAtPly !== null;

    const input: PlyInput = {
      fenBefore: ply.fenBefore,
      playedUci: ply.uci,
      before,
      after,
      isBook,
      moveNumber: ply.moveNumber,
      ...(prevPly ? { prevMove: { to: prevPly.to, captured: prevPly.captured } } : {}),
      ...(prevClass ? { prevClass } : {}),
    };

    const result = classifyPly(input);
    prevClass = result.cls;

    if (ply.color === 'white') {
      whiteCounts[result.cls] += 1;
    } else {
      blackCounts[result.cls] += 1;
    }

    moves.push({
      ply: ply.ply,
      moveNumber: ply.moveNumber,
      color: ply.color,
      san: ply.san,
      uci: ply.uci,
      fenBefore: ply.fenBefore,
      fenAfter: ply.fenAfter,
      input,
      result,
      accuracy: acc.perPly[i] ?? 0,
      classification: result.cls,
      phase: gamePhase(ply.fenBefore, ply.moveNumber),
      openingName: openingAtPly?.name,
      clockSeconds: ply.clockSeconds,
    });
  }

  const actualDepth = medianDepth(localDepths, options.depth);

  const analysis: AnalysisRecord = {
    gameId: game.id,
    depth: actualDepth,
    initialFen: parsed.initialFen,
    firstMover: parsed.firstMover,
    initialEval: evals[0]!,
    winsWhite,
    whiteAccuracy: acc.white,
    blackAccuracy: acc.black,
    whiteCounts,
    blackCounts,
    openingEco: parsed.opening?.eco ?? game.openingEco,
    openingName: parsed.opening?.name ?? game.openingName,
    moves,
    createdAt: Date.now(),
    rulesVersion: CLASSIFY_RULES_VERSION,
    engineVariant: variant,
  };

  const playerAcc = game.playerColor === 'white' ? acc.white : acc.black;

  await db.transaction('rw', [db.analyses, db.games], async () => {
    await db.analyses.put(analysis);
    await db.games.update(game.id, {
      status: 'ready',
      analysisProgress: 100,
      analysisError: undefined,
      accuracy: playerAcc ?? undefined,
      whiteAccuracy: acc.white ?? undefined,
      blackAccuracy: acc.black ?? undefined,
      openingEco: analysis.openingEco,
      openingName: analysis.openingName,
    });
  });

  // Automatically generate personal mistake puzzles for this analysed game
  try {
    await syncPersonalPuzzlesForAnalysis(analysis, game);
  } catch {
    // Non-fatal: backfill on load can also regenerate personal puzzles
  }

  options.onProgress?.(100, totalPositions, totalPositions);
  return analysis;
}
