import { db } from '../db';
import { lookupOpeningByFen } from '../data/openings';
import { parsePgnGame } from '../services/pgn';
import { syncPersonalPuzzlesForAnalysis } from '../training/personalPuzzles';
import { gameAccuracy } from './accuracy';
import { classifyPly, gamePhase } from './classify';
import { analysisEngine, type StockfishEngine } from './stockfish';
import { positionWinWhite } from './winprob';
import type { Classification, PlyInput, PositionEval } from './types';
import { CLOUD_MAX_PLY, cloudEval, effectiveThreads, waitUntilVisible } from './resources';
import type {
  AnalysedMoveRecord,
  AnalysisRecord,
  ClassCountMap,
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
  engine?: StockfishEngine;
  signal?: AbortSignal;
  onProgress?: (percent: number, donePositions: number, totalPositions: number) => void;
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
  const parsed = parsePgnGame(game.pgn);

  const fens: string[] = [parsed.initialFen, ...parsed.plies.map((p) => p.fenAfter)];
  const totalPositions = fens.length;
  const evals: PositionEval[] = [];

  // Once a position is missing from the Lichess cloud, later ones almost never are.
  let cloudOpen = true;
  for (let i = 0; i < totalPositions; i += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('Analysis cancelled', 'AbortError');
    }
    // Never compete with the user's live game in another tab: wait while Kibitz is hidden.
    await waitUntilVisible(options.signal);
    const fen = fens[i]!;
    let pe: PositionEval | null = null;
    if (cloudOpen && i <= CLOUD_MAX_PLY) {
      pe = await cloudEval(fen, 2, options.signal);
      if (!pe) cloudOpen = false;
    }
    pe ??= await engine.evaluate(fen, {
      depth: options.depth,
      threads: effectiveThreads(options.threads ?? 1),
      multiPv: 2,
      useCache: true,
      signal: options.signal,
    });
    evals.push(pe);
    const pct = Math.min(99, Math.round(((i + 1) / totalPositions) * 100));
    options.onProgress?.(pct, i + 1, totalPositions);
  }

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

  const analysis: AnalysisRecord = {
    gameId: game.id,
    depth: options.depth,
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
