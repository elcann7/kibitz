/**
 * Pure analytics computation for the Progress screen (SPEC §6.6).
 * Computes only real numbers from stored Dexie games & analyses.
 */
import { gamePhase } from '../engine/classify';
import { detectMotifs } from '../coach/motifs';
import { resolveUserColorsForGame } from '../training/personalPuzzles';
import type {
  AnalysisRecord,
  GameRecord,
  GameResult,
  PlayerColor,
  TimeClass,
} from '../types/models';

export const TRACKED_MOTIF_KINDS = [
  'hangs',
  'allowsFork',
  'allowsMate',
  'allowsPin',
  'losesMaterial',
  'missedWin',
  'missedFork',
  'missedMate',
  'missedPin',
  'missedMaterial',
] as const;

export type TrackedMotifKind = (typeof TRACKED_MOTIF_KINDS)[number];

const TRACKED_MOTIF_SET = new Set<string>(TRACKED_MOTIF_KINDS);
const ERROR_CLASSES = new Set(['mistake', 'blunder']);
const MOTIF_ERROR_CLASSES = new Set(['mistake', 'blunder', 'miss']);

export type ChartTimeClass = Exclude<TimeClass, 'other'>;

export interface RatingPoint {
  gameId: string;
  endTime: number;
  rating: number;
  opponent: string;
  result: GameResult;
  timeClass: ChartTimeClass;
}

export interface PhaseErrorStats {
  phase: 'opening' | 'middlegame' | 'endgame';
  errors: number;
  perGame: number;
}

export interface AccuracyBucket {
  games: number;
  avgAccuracy: number | null;
}

export interface MotifStat {
  kind: TrackedMotifKind;
  count: number;
  perGame: number;
}

export interface OpeningResultRow {
  openingName: string | null;
  eco?: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  avgAccuracy: number | null;
  whiteGames: number;
  blackGames: number;
}

export type FocusSuggestion =
  | {
      id: string;
      kind: 'hangs' | 'forks' | 'mates' | 'pins' | 'openingPhase' | 'endgamePhase';
      count: number;
      perGame: number;
      linkTo: string;
      linkKind: 'puzzleTheme' | 'openingCourse';
      themeKey?: string;
      courseId?: string;
    }
  | {
      id: string;
      kind: 'weakOpening';
      openingName: string;
      games: number;
      scorePct: number;
      avgAccuracy: number | null;
      linkTo: string;
      linkKind: 'openingCourse';
      courseId: string;
    };

export interface ProgressProfile {
  analysedGames: number;
  analysedSides: number;
  phaseErrors: PhaseErrorStats[];
  whiteAccuracy: AccuracyBucket;
  blackAccuracy: AccuracyBucket;
  byTimeClass: Record<TimeClass, AccuracyBucket>;
  motifs: MotifStat[];
  hungPiecesTotal: number;
  hungPiecesPerGame: number;
  timeTroubleErrors: number;
  clockedErrors: number;
  gamesWithClocks: number;
  timeTroublePct: number | null;
  openings: OpeningResultRow[];
  focus: FocusSuggestion[];
}

/**
 * Parses the initial clock time (seconds) from a PGN/chess.com TimeControl string.
 * Returns null for daily ("1/86400") or unknown time controls.
 */
export function parseInitialClockSeconds(timeControl: string | undefined): number | null {
  if (!timeControl) return null;
  const tc = timeControl.trim();
  if (!tc || tc === '-' || tc === '?' || tc.includes('/')) return null;
  const match = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!match || !match[1]) return null;
  const base = Number(match[1]);
  return Number.isFinite(base) && base > 0 ? base : null;
}

function invertResult(result: GameResult): GameResult {
  if (result === 'win') return 'loss';
  if (result === 'loss') return 'win';
  return 'draw';
}

function resolveUserRatingForGame(game: GameRecord, settingsUsername: string): {
  rating: number;
  result: GameResult;
  opponent: string;
} | null {
  const norm = settingsUsername.trim().toLowerCase();
  if (norm) {
    if (game.whiteUsername.trim().toLowerCase() === norm) {
      return game.whiteRating > 0
        ? {
            rating: game.whiteRating,
            result: game.playerColor === 'white' ? game.result : invertResult(game.result),
            opponent: game.blackUsername,
          }
        : null;
    }
    if (game.blackUsername.trim().toLowerCase() === norm) {
      return game.blackRating > 0
        ? {
            rating: game.blackRating,
            result: game.playerColor === 'black' ? game.result : invertResult(game.result),
            opponent: game.whiteUsername,
          }
        : null;
    }
  }

  if (game.source === 'chess.com') {
    const rating = game.playerColor === 'white' ? game.whiteRating : game.blackRating;
    if (rating <= 0) return null;
    return {
      rating,
      result: game.result,
      opponent: game.opponentUsername,
    };
  }

  return null;
}

/**
 * Builds chronological rating history series per time class from imported games.
 */
export function buildRatingHistoryByTimeClass(
  games: readonly GameRecord[],
  settingsUsername: string,
): Record<ChartTimeClass, RatingPoint[]> {
  const series: Record<ChartTimeClass, RatingPoint[]> = {
    rapid: [],
    blitz: [],
    bullet: [],
    daily: [],
  };

  const sorted = [...games].sort((a, b) => a.endTime - b.endTime);

  for (const game of sorted) {
    if (
      game.timeClass !== 'rapid' &&
      game.timeClass !== 'blitz' &&
      game.timeClass !== 'bullet' &&
      game.timeClass !== 'daily'
    ) {
      continue;
    }
    const resolved = resolveUserRatingForGame(game, settingsUsername);
    if (!resolved) continue;

    series[game.timeClass].push({
      gameId: game.id,
      endTime: game.endTime,
      rating: resolved.rating,
      opponent: resolved.opponent,
      result: resolved.result,
      timeClass: game.timeClass,
    });
  }

  return series;
}

/**
 * Picks the best default time class for the rating chart:
 * prefers 'rapid' when it has games or all are empty, otherwise the class with the most games.
 */
export function pickDefaultChartTimeClass(
  series: Record<ChartTimeClass, readonly RatingPoint[]>,
): ChartTimeClass {
  if (series.rapid.length > 0) return 'rapid';
  const order: ChartTimeClass[] = ['rapid', 'blitz', 'bullet', 'daily'];
  let best: ChartTimeClass = 'rapid';
  let bestLen = 0;
  for (const tc of order) {
    if (series[tc].length > bestLen) {
      best = tc;
      bestLen = series[tc].length;
    }
  }
  return best;
}

/**
 * Maps an opening name + predominant side to the closest built-in Kibitz course ID.
 */
export function matchCourseIdForOpening(
  openingName: string | null | undefined,
  preferSide: PlayerColor,
): string {
  const name = (openingName ?? '').toLowerCase();
  if (
    name.includes('gambit') &&
    (name.includes('evans') ||
      name.includes('danish') ||
      name.includes('scotch') ||
      name.includes('smith-morra') ||
      name.includes('stafford') ||
      name.includes('englund') ||
      (name.includes("king's gambit") && preferSide === 'white'))
  ) {
    return 'gambits-white';
  }
  if (
    name.includes('italian') ||
    name.includes('giuoco') ||
    name.includes('two knights') ||
    name.includes('fried liver')
  ) {
    return preferSide === 'black' ? 'e5-black' : 'italian-white';
  }
  if (
    name.includes("queen's gambit") ||
    name.includes('london') ||
    name.includes('colle') ||
    name.includes("queen's pawn")
  ) {
    return 'qgd-black';
  }
  if (
    name.includes('scotch') ||
    name.includes('ruy lopez') ||
    name.includes("king's gambit") ||
    name.includes('wayward queen') ||
    name.includes("scholar's") ||
    name.includes("king's pawn")
  ) {
    return preferSide === 'black' ? 'e5-black' : 'italian-white';
  }
  return 'principles';
}

function makeAccuracyBucket(sum: number, count: number): AccuracyBucket {
  return {
    games: count,
    avgAccuracy: count > 0 ? sum / count : null,
  };
}

/**
 * Computes the complete style & weakness profile from all analysed games in Dexie.
 */
export function computeProgressProfile(
  games: readonly GameRecord[],
  analyses: readonly AnalysisRecord[],
  settingsUsername: string,
): ProgressProfile {
  const gamesById = new Map<string, GameRecord>();
  for (const g of games) gamesById.set(g.id, g);

  let analysedGames = 0;
  let analysedSides = 0;

  const phaseCounts: Record<'opening' | 'middlegame' | 'endgame', number> = {
    opening: 0,
    middlegame: 0,
    endgame: 0,
  };

  let whiteAccSum = 0;
  let whiteAccCount = 0;
  let blackAccSum = 0;
  let blackAccCount = 0;

  const tcAcc: Record<TimeClass, { sum: number; count: number }> = {
    rapid: { sum: 0, count: 0 },
    blitz: { sum: 0, count: 0 },
    bullet: { sum: 0, count: 0 },
    daily: { sum: 0, count: 0 },
    other: { sum: 0, count: 0 },
  };

  const motifCounts: Record<TrackedMotifKind, number> = {
    hangs: 0,
    allowsFork: 0,
    allowsMate: 0,
    allowsPin: 0,
    losesMaterial: 0,
    missedWin: 0,
    missedFork: 0,
    missedMate: 0,
    missedPin: 0,
    missedMaterial: 0,
  };

  let timeTroubleErrors = 0;
  let clockedErrors = 0;
  let gamesWithClocks = 0;

  interface OpeningAcc {
    openingName: string | null;
    eco?: string;
    games: number;
    wins: number;
    draws: number;
    losses: number;
    accSum: number;
    accCount: number;
    whiteGames: number;
    blackGames: number;
  }
  const openingMap = new Map<string, OpeningAcc>();

  for (const analysis of analyses) {
    const game = gamesById.get(analysis.gameId);
    if (!game) continue;

    const userColors = resolveUserColorsForGame(game, settingsUsername);
    if (userColors.length === 0) continue;

    analysedGames += 1;
    analysedSides += userColors.length;

    const initialClockSec = parseInitialClockSeconds(game.timeControl);
    const openingName = (analysis.openingName ?? game.openingName)?.trim() || null;
    const openingEco = analysis.openingEco ?? game.openingEco;
    const openingKey = openingName ?? '__unknown__';

    for (const color of userColors) {
      // Accuracy tracking
      const sideAcc =
        color === 'white'
          ? (analysis.whiteAccuracy ?? game.whiteAccuracy ?? null)
          : (analysis.blackAccuracy ?? game.blackAccuracy ?? null);

      if (typeof sideAcc === 'number' && Number.isFinite(sideAcc)) {
        if (color === 'white') {
          whiteAccSum += sideAcc;
          whiteAccCount += 1;
        } else {
          blackAccSum += sideAcc;
          blackAccCount += 1;
        }
        tcAcc[game.timeClass].sum += sideAcc;
        tcAcc[game.timeClass].count += 1;
      }

      // Opening result tracking
      const sideResult: GameResult =
        color === game.playerColor ? game.result : invertResult(game.result);

      let op = openingMap.get(openingKey);
      if (!op) {
        op = {
          openingName,
          eco: openingEco,
          games: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          accSum: 0,
          accCount: 0,
          whiteGames: 0,
          blackGames: 0,
        };
        openingMap.set(openingKey, op);
      }
      op.games += 1;
      if (sideResult === 'win') op.wins += 1;
      else if (sideResult === 'draw') op.draws += 1;
      else op.losses += 1;
      if (color === 'white') op.whiteGames += 1;
      else op.blackGames += 1;
      if (typeof sideAcc === 'number' && Number.isFinite(sideAcc)) {
        op.accSum += sideAcc;
        op.accCount += 1;
      }

      let sideHasClock = false;

      // Per-ply stats
      for (const move of analysis.moves) {
        if (move.color !== color) continue;

        if (initialClockSec !== null && typeof move.clockSeconds === 'number') {
          sideHasClock = true;
        }

        const isMistakeOrBlunder = ERROR_CLASSES.has(move.classification);
        const isMotifEligible = MOTIF_ERROR_CLASSES.has(move.classification);

        if (isMistakeOrBlunder) {
          // Explicitly call gamePhase() from src/engine/classify.ts
          const phase = gamePhase(move.fenBefore, move.moveNumber);
          phaseCounts[phase] += 1;

          if (initialClockSec !== null && typeof move.clockSeconds === 'number') {
            clockedErrors += 1;
            if (move.clockSeconds < initialClockSec * 0.1) {
              timeTroubleErrors += 1;
            }
          }
        }

        if (isMotifEligible) {
          try {
            const detected = detectMotifs(move.input, move.result);
            const seenInPly = new Set<TrackedMotifKind>();
            for (const m of detected) {
              if (TRACKED_MOTIF_SET.has(m.kind)) {
                seenInPly.add(m.kind as TrackedMotifKind);
              }
            }
            for (const kind of seenInPly) {
              motifCounts[kind] += 1;
            }
          } catch {
            // Skip malformed stored ply gracefully
          }
        }
      }

      if (sideHasClock) {
        gamesWithClocks += 1;
      }
    }
  }

  const denom = Math.max(1, analysedSides);

  const phaseErrors: PhaseErrorStats[] = (['opening', 'middlegame', 'endgame'] as const).map(
    (phase) => ({
      phase,
      errors: phaseCounts[phase],
      perGame: analysedSides > 0 ? phaseCounts[phase] / denom : 0,
    }),
  );

  const motifs: MotifStat[] = TRACKED_MOTIF_KINDS.map((kind) => ({
    kind,
    count: motifCounts[kind],
    perGame: analysedSides > 0 ? motifCounts[kind] / denom : 0,
  }))
    .filter((m) => m.count > 0)
    .sort((a, b) => b.count - a.count);

  const openings: OpeningResultRow[] = [...openingMap.values()]
    .map((op) => ({
      openingName: op.openingName,
      eco: op.eco,
      games: op.games,
      wins: op.wins,
      draws: op.draws,
      losses: op.losses,
      scorePct: op.games > 0 ? ((op.wins + op.draws * 0.5) / op.games) * 100 : 0,
      avgAccuracy: op.accCount > 0 ? op.accSum / op.accCount : null,
      whiteGames: op.whiteGames,
      blackGames: op.blackGames,
    }))
    .sort((a, b) => {
      if (b.games !== a.games) return b.games - a.games;
      return a.scorePct - b.scorePct;
    });

  const hungPiecesTotal = motifCounts.hangs;
  const hungPiecesPerGame = analysedSides > 0 ? hungPiecesTotal / denom : 0;

  const focus = buildFocusSuggestions({
    analysedSides,
    motifCounts,
    phaseCounts,
    openings,
  });

  return {
    analysedGames,
    analysedSides,
    phaseErrors,
    whiteAccuracy: makeAccuracyBucket(whiteAccSum, whiteAccCount),
    blackAccuracy: makeAccuracyBucket(blackAccSum, blackAccCount),
    byTimeClass: {
      rapid: makeAccuracyBucket(tcAcc.rapid.sum, tcAcc.rapid.count),
      blitz: makeAccuracyBucket(tcAcc.blitz.sum, tcAcc.blitz.count),
      bullet: makeAccuracyBucket(tcAcc.bullet.sum, tcAcc.bullet.count),
      daily: makeAccuracyBucket(tcAcc.daily.sum, tcAcc.daily.count),
      other: makeAccuracyBucket(tcAcc.other.sum, tcAcc.other.count),
    },
    motifs,
    hungPiecesTotal,
    hungPiecesPerGame,
    timeTroubleErrors,
    clockedErrors,
    gamesWithClocks,
    timeTroublePct: clockedErrors > 0 ? (timeTroubleErrors / clockedErrors) * 100 : null,
    openings,
    focus,
  };
}

function buildFocusSuggestions(params: {
  analysedSides: number;
  motifCounts: Record<TrackedMotifKind, number>;
  phaseCounts: Record<'opening' | 'middlegame' | 'endgame', number>;
  openings: readonly OpeningResultRow[];
}): FocusSuggestion[] {
  const { analysedSides, motifCounts, phaseCounts, openings } = params;
  if (analysedSides === 0) return [];

  const candidates: Array<{ score: number; item: FocusSuggestion }> = [];

  const hangsCount = motifCounts.hangs + motifCounts.missedWin;
  if (hangsCount > 0) {
    candidates.push({
      score: motifCounts.hangs * 1.4 + motifCounts.missedWin,
      item: {
        id: 'focus-hangs',
        kind: 'hangs',
        count: hangsCount,
        perGame: hangsCount / analysedSides,
        linkTo: '/puzzles?tab=themes&theme=hangingPiece',
        linkKind: 'puzzleTheme',
        themeKey: 'hangingPiece',
      },
    });
  }

  const forksCount = motifCounts.allowsFork + motifCounts.missedFork;
  if (forksCount > 0) {
    candidates.push({
      score: forksCount * 1.25,
      item: {
        id: 'focus-forks',
        kind: 'forks',
        count: forksCount,
        perGame: forksCount / analysedSides,
        linkTo: '/puzzles?tab=themes&theme=fork',
        linkKind: 'puzzleTheme',
        themeKey: 'fork',
      },
    });
  }

  const matesCount = motifCounts.allowsMate + motifCounts.missedMate;
  if (matesCount > 0) {
    const themeKey =
      motifCounts.allowsMate > motifCounts.missedMate ? 'backRankMate' : 'mateIn2';
    candidates.push({
      score: matesCount * 1.35,
      item: {
        id: 'focus-mates',
        kind: 'mates',
        count: matesCount,
        perGame: matesCount / analysedSides,
        linkTo: `/puzzles?tab=themes&theme=${themeKey}`,
        linkKind: 'puzzleTheme',
        themeKey,
      },
    });
  }

  const pinsCount = motifCounts.allowsPin + motifCounts.missedPin;
  if (pinsCount > 0) {
    candidates.push({
      score: pinsCount * 1.15,
      item: {
        id: 'focus-pins',
        kind: 'pins',
        count: pinsCount,
        perGame: pinsCount / analysedSides,
        linkTo: '/puzzles?tab=themes&theme=pin',
        linkKind: 'puzzleTheme',
        themeKey: 'pin',
      },
    });
  }

  // Poorly performing opening with at least 2 games
  const weakOpening = openings
    .filter(
      (op) =>
        op.openingName !== null &&
        op.games >= 2 &&
        (op.scorePct < 45 || (op.avgAccuracy !== null && op.avgAccuracy < 72)),
    )
    .sort((a, b) => a.scorePct - b.scorePct)[0];

  if (weakOpening && weakOpening.openingName) {
    const preferSide: PlayerColor =
      weakOpening.blackGames > weakOpening.whiteGames ? 'black' : 'white';
    const courseId = matchCourseIdForOpening(weakOpening.openingName, preferSide);
    candidates.push({
      score: Math.max(1.5, ((50 - Math.min(50, weakOpening.scorePct)) / 15) * weakOpening.games),
      item: {
        id: `focus-opening-${courseId}`,
        kind: 'weakOpening',
        openingName: weakOpening.openingName,
        games: weakOpening.games,
        scorePct: weakOpening.scorePct,
        avgAccuracy: weakOpening.avgAccuracy,
        linkTo: `/openings/${encodeURIComponent(courseId)}`,
        linkKind: 'openingCourse',
        courseId,
      },
    });
  } else if (phaseCounts.opening > 0) {
    candidates.push({
      score: phaseCounts.opening * 0.9,
      item: {
        id: 'focus-opening-phase',
        kind: 'openingPhase',
        count: phaseCounts.opening,
        perGame: phaseCounts.opening / analysedSides,
        linkTo: '/openings/principles',
        linkKind: 'openingCourse',
        courseId: 'principles',
      },
    });
  }

  if (phaseCounts.endgame > 0) {
    candidates.push({
      score: phaseCounts.endgame * 0.85,
      item: {
        id: 'focus-endgame-phase',
        kind: 'endgamePhase',
        count: phaseCounts.endgame,
        perGame: phaseCounts.endgame / analysedSides,
        linkTo: '/puzzles?tab=themes&theme=endgame',
        linkKind: 'puzzleTheme',
        themeKey: 'endgame',
      },
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 2).map((c) => c.item);
}
