/**
 * Personal puzzle generator & backfill from analysed games (SPEC §6.4, §9).
 *
 * For each of the USER's plies classified as mistake / blunder / miss:
 * - fen = move.input.fenBefore
 * - moves = engine best line from move.input.before.lines[0].pv,
 *   taking user moves while the line is forcing: min 1 user move, max 3 user moves
 *   (odd number of plies: 1, 3, or 5).
 *
 * User side resolution:
 * - For pasted PGNs (`game.source === 'pgn'`): treat BOTH sides as the user.
 * - For chess.com games: match settings username case-insensitively against White/Black
 *   (with fallback to `game.playerColor`).
 */
import { Chess } from 'chess.js';
import { db, loadSettings } from '../db';
import { detectMotifs } from '../coach/motifs';
import type {
  AnalysedMoveRecord,
  AnalysisRecord,
  GameRecord,
  PlayerColor,
  PuzzleProgressRecord,
} from '../types/models';
import type { PuzzleItem } from './puzzles';
import { ensurePersonalPuzzleSrsCard } from './srs';

const PERSONAL_MISTAKE_CLASSES = new Set(['mistake', 'blunder', 'miss']);

export function personalPuzzleId(gameId: string, ply: number): string {
  return `personal:${gameId}:${ply}`;
}

/**
 * Determines which color(s) belong to the user for a given game.
 * - Pasted PGNs: both sides (no extra prompt).
 * - chess.com games: case-insensitive username match against White/Black headers/usernames,
 *   falling back to game.playerColor.
 */
export function resolveUserColorsForGame(
  game: Pick<GameRecord, 'source' | 'whiteUsername' | 'blackUsername' | 'playerColor' | 'pgn'>,
  settingsUsername: string,
): PlayerColor[] {
  if (game.source === 'pgn') {
    return ['white', 'black'];
  }

  const normalized = settingsUsername.trim().toLowerCase();
  if (normalized) {
    const white = game.whiteUsername.trim().toLowerCase();
    const black = game.blackUsername.trim().toLowerCase();
    const matchesWhite = white === normalized;
    const matchesBlack = black === normalized;
    if (matchesWhite && matchesBlack) return ['white', 'black'];
    if (matchesWhite) return ['white'];
    if (matchesBlack) return ['black'];

    // Also inspect PGN White/Black headers as a fallback
    const whiteTag = game.pgn.match(/\[White\s+"([^"]*)"\]/i)?.[1]?.trim().toLowerCase();
    const blackTag = game.pgn.match(/\[Black\s+"([^"]*)"\]/i)?.[1]?.trim().toLowerCase();
    if (whiteTag === normalized && blackTag === normalized) return ['white', 'black'];
    if (whiteTag === normalized) return ['white'];
    if (blackTag === normalized) return ['black'];
  }

  // chess.com game that does not belong to the active account
  return [];
}

function tryPlayUci(chess: Chess, uci: string) {
  if (uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length >= 5 ? uci[4] : undefined;
  try {
    return chess.move({ from, to, ...(promotion ? { promotion } : {}) });
  } catch {
    return null;
  }
}

/**
 * Extracts a forcing solution line from `pv` starting at `fenBefore`:
 * - Always at least 1 user move (if pv[0] is legal).
 * - Up to 3 user moves max (total 1, 3, or 5 plies — always an odd number).
 * - Extends by (opponent reply, user follow-up) only while the sequence stays forcing:
 *   mate line, check, capture, promotion, or forced recapture.
 */
export function extractForcingSolution(
  fenBefore: string,
  pv: readonly string[],
  isWinningMate = false,
): string[] {
  if (pv.length === 0) return [];
  const chess = new Chess(fenBefore);
  const firstUci = pv[0]!;
  const firstMove = tryPlayUci(chess, firstUci);
  if (!firstMove) return [];

  const solution: string[] = [
    `${firstMove.from}${firstMove.to}${firstMove.promotion ?? ''}`,
  ];
  if (chess.isCheckmate() || chess.isDraw()) {
    return solution;
  }

  let prevUserForcing =
    isWinningMate ||
    chess.inCheck() ||
    Boolean(firstMove.captured) ||
    Boolean(firstMove.promotion);

  // Consider up to 2 more (opponent reply, user move) pairs -> max 3 user moves (5 plies)
  for (let pair = 0; pair < 2; pair += 1) {
    const oppIdx = 1 + pair * 2;
    const userIdx = oppIdx + 1;
    const oppUci = pv[oppIdx];
    const userUci = pv[userIdx];
    if (!oppUci || !userUci) break;

    const oppMove = tryPlayUci(chess, oppUci);
    if (!oppMove) break;
    const oppForcing = chess.inCheck() || Boolean(oppMove.captured);

    const nextUserMove = tryPlayUci(chess, userUci);
    if (!nextUserMove) break;
    const nextUserForcing =
      isWinningMate ||
      chess.isCheckmate() ||
      chess.inCheck() ||
      Boolean(nextUserMove.captured) ||
      Boolean(nextUserMove.promotion);

    if (!prevUserForcing && !oppForcing && !nextUserForcing) {
      break;
    }

    solution.push(
      `${oppMove.from}${oppMove.to}${oppMove.promotion ?? ''}`,
      `${nextUserMove.from}${nextUserMove.to}${nextUserMove.promotion ?? ''}`,
    );

    if (chess.isCheckmate() || chess.isDraw()) {
      break;
    }

    prevUserForcing = nextUserForcing;
  }

  return solution;
}

function deriveThemesForMove(move: AnalysedMoveRecord, solutionLength: number): string[] {
  const themes = new Set<string>();
  themes.add(move.phase);

  try {
    const motifs = detectMotifs(move.input, move.result);
    for (const motif of motifs) {
      switch (motif.kind) {
        case 'missedMate':
          themes.add('mate');
          if (motif.n === 1) themes.add('mateIn1');
          else if (motif.n === 2) themes.add('mateIn2');
          else if (motif.n === 3) themes.add('mateIn3');
          break;
        case 'missedFork':
        case 'allowsFork':
          themes.add('fork');
          break;
        case 'missedPin':
        case 'allowsPin':
          themes.add('pin');
          break;
        case 'hangs':
        case 'missedWin':
          themes.add('hangingPiece');
          break;
        case 'allowsMate':
        case 'losesMaterial':
          themes.add('defensiveMove');
          break;
        case 'sacrifice':
          themes.add('sacrifice');
          break;
        default:
          break;
      }
    }
  } catch {
    // Motif detection is best-effort for theme tagging
  }

  if (solutionLength === 1) {
    themes.add('oneMove');
  } else {
    themes.add('short');
  }

  return [...themes];
}

/**
 * Pure builder: produces personal PuzzleProgressRecord blueprints from an analysis + game.
 */
export function buildPersonalPuzzlesFromAnalysis(
  analysis: AnalysisRecord,
  game: GameRecord,
  settingsUsername: string,
  fallbackRating = 1200,
  now = Date.now(),
): PuzzleProgressRecord[] {
  const userColors = resolveUserColorsForGame(game, settingsUsername);
  const out: PuzzleProgressRecord[] = [];

  for (const move of analysis.moves) {
    if (!userColors.includes(move.color)) continue;
    if (!PERSONAL_MISTAKE_CLASSES.has(move.classification)) continue;

    const bestLine = move.input.before.lines[0];
    if (!bestLine || bestLine.pv.length === 0) continue;

    const moverIsWhite = move.color === 'white';
    const isWinningMate =
      bestLine.score.type === 'mate' &&
      (moverIsWhite ? bestLine.score.value > 0 : bestLine.score.value < 0);

    const solution = extractForcingSolution(move.input.fenBefore, bestLine.pv, isWinningMate);
    if (solution.length === 0) continue;

    const sideRating = move.color === 'white' ? game.whiteRating : game.blackRating;
    const puzzleRating =
      sideRating && sideRating >= 300
        ? Math.max(400, Math.min(2699, Math.round(sideRating)))
        : Math.max(400, Math.min(2699, Math.round(fallbackRating)));

    const opponentName =
      move.color === 'white' ? game.blackUsername : game.whiteUsername;

    out.push({
      id: personalPuzzleId(analysis.gameId, move.ply),
      source: 'personal',
      gameId: analysis.gameId,
      fen: move.input.fenBefore,
      moves: solution,
      rating: puzzleRating,
      themes: deriveThemesForMove(move, solution.length),
      attempts: 0,
      solvedCount: 0,
      failedCount: 0,
      nextDueAt: now,
      ply: move.ply,
      moveNumber: move.moveNumber,
      playedSan: move.san,
      playedUci: move.uci,
      classification: move.classification,
      opponentName,
      createdAt: game.endTime || analysis.createdAt || now,
    });
  }

  return out;
}

/**
 * Generates/syncs personal puzzles for a single analysed game into Dexie
 * (and registers due SRS cards for new puzzles). Idempotent: preserves existing
 * attempt stats when the puzzle FEN & solution are unchanged.
 */
export async function syncPersonalPuzzlesForAnalysis(
  analysis: AnalysisRecord,
  game: GameRecord,
  usernameOverride?: string,
): Promise<number> {
  const settings = await loadSettings();
  const username = usernameOverride ?? settings.username;
  const now = Date.now();
  const generated = buildPersonalPuzzlesFromAnalysis(
    analysis,
    game,
    username,
    settings.puzzleRating,
    now,
  );

  const existingForGame = await db.puzzleProgress
    .where('gameId')
    .equals(analysis.gameId)
    .toArray();
  const existingById = new Map<string, PuzzleProgressRecord>();
  for (const rec of existingForGame) {
    if (rec.source === 'personal') {
      existingById.set(rec.id, rec);
    }
  }

  const nextIds = new Set<string>();
  const toPut: PuzzleProgressRecord[] = [];
  let createdCount = 0;

  for (const candidate of generated) {
    nextIds.add(candidate.id);
    const prev = existingById.get(candidate.id);
    if (prev) {
      const sameLine =
        prev.fen === candidate.fen &&
        prev.moves.length === candidate.moves.length &&
        prev.moves.every((m, idx) => m === candidate.moves[idx]);
      if (sameLine) {
        // Keep user stats & schedule, refresh metadata if missing
        if (!prev.playedSan && candidate.playedSan) {
          toPut.push({
            ...prev,
            ply: candidate.ply,
            moveNumber: candidate.moveNumber,
            playedSan: candidate.playedSan,
            playedUci: candidate.playedUci,
            classification: candidate.classification,
            opponentName: candidate.opponentName,
            createdAt: prev.createdAt ?? candidate.createdAt,
          });
        }
        continue;
      }
    } else {
      createdCount += 1;
    }

    toPut.push(candidate);
  }

  // Remove stale personal puzzles for this game if user changed username or re-analysed
  const staleIds: string[] = [];
  for (const prev of existingById.values()) {
    if (!nextIds.has(prev.id)) {
      staleIds.push(prev.id);
    }
  }

  await db.transaction('rw', [db.puzzleProgress, db.srsCards], async () => {
    if (toPut.length > 0) {
      await db.puzzleProgress.bulkPut(toPut);
    }
    if (staleIds.length > 0) {
      await db.puzzleProgress.bulkDelete(staleIds);
      await db.srsCards.bulkDelete(staleIds.map((id) => `puzzle:${id}`));
    }
  });

  // Ensure every newly created personal puzzle has an immediately due SRS card
  for (const rec of toPut) {
    await ensurePersonalPuzzleSrsCard(rec.id, now);
  }

  return createdCount;
}

let backfillPromise: Promise<number> | null = null;

/**
 * Backfills personal puzzles across all existing analyses in Dexie.
 * Safe to call repeatedly on app load or when visiting Puzzles.
 */
export async function backfillPersonalPuzzles(usernameOverride?: string): Promise<number> {
  if (backfillPromise) return backfillPromise;

  backfillPromise = (async () => {
    try {
      const [analyses, games, settings] = await Promise.all([
        db.analyses.toArray(),
        db.games.toArray(),
        loadSettings(),
      ]);
      const username = usernameOverride ?? settings.username;
      const gamesById = new Map<string, GameRecord>();
      for (const g of games) gamesById.set(g.id, g);

      let totalCreated = 0;
      for (const analysis of analyses) {
        const game = gamesById.get(analysis.gameId);
        if (!game) continue;
        totalCreated += await syncPersonalPuzzlesForAnalysis(analysis, game, username);
      }
      return totalCreated;
    } finally {
      backfillPromise = null;
    }
  })();

  return backfillPromise;
}

export function personalRecordToPuzzleItem(record: PuzzleProgressRecord): PuzzleItem {
  return {
    id: record.id,
    source: 'personal',
    fen: record.fen,
    moves: record.moves,
    hasSetupMove: false,
    rating: record.rating,
    themes: record.themes,
    gameId: record.gameId,
    ply: record.ply,
    moveNumber: record.moveNumber,
    playedSan: record.playedSan,
    playedUci: record.playedUci,
    classification: record.classification,
    opponentName: record.opponentName,
  };
}
