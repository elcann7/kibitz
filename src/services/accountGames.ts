import type { GameRecord, GameResult, PlayerColor } from '../types/models';
import { useAppStore } from '../store/useAppStore';

const MAX_RECENT_USERNAMES = 6;

function invertResult(result: GameResult): GameResult {
  if (result === 'win') return 'loss';
  if (result === 'loss') return 'win';
  return 'draw';
}

/**
 * Returns true if `game` belongs to the currently active chess.com username
 * (matching White or Black case-insensitively) or is a local PGN / bot game.
 */
export function isGameForCurrentAccount(
  game: Pick<GameRecord, 'source' | 'whiteUsername' | 'blackUsername'>,
  currentUsername: string,
): boolean {
  if (game.source === 'pgn') return true;
  if (game.source === 'lichess') {
    const lichess = useAppStore.getState().settings.lichessUsername?.trim().toLowerCase();
    if (!lichess) return false;
    return game.whiteUsername.trim().toLowerCase() === lichess || game.blackUsername.trim().toLowerCase() === lichess;
  }
  const norm = currentUsername.trim().toLowerCase();
  if (!norm) return false;
  return (
    game.whiteUsername.trim().toLowerCase() === norm ||
    game.blackUsername.trim().toLowerCase() === norm
  );
}

/**
 * Ensures `playerColor`, `opponentUsername`, `opponentRating`, `result`, and `accuracy`
 * match the currently active username (handles two switched accounts that played each other).
 */
export function projectGameForAccount(
  game: GameRecord,
  currentUsername: string,
): GameRecord {
  if (game.source !== 'chess.com') return game;
  const norm = currentUsername.trim().toLowerCase();
  if (!norm) return game;

  const isWhite = game.whiteUsername.trim().toLowerCase() === norm;
  const isBlack = game.blackUsername.trim().toLowerCase() === norm;
  if (!isWhite && !isBlack) return game;

  const expectedColor: PlayerColor = isWhite ? 'white' : 'black';
  if (expectedColor === game.playerColor) return game;

  return {
    ...game,
    playerColor: expectedColor,
    opponentUsername: expectedColor === 'white' ? game.blackUsername : game.whiteUsername,
    opponentRating: expectedColor === 'white' ? game.blackRating : game.whiteRating,
    opponentRatingLabel:
      expectedColor === 'white' ? game.blackRatingLabel : game.whiteRatingLabel,
    result: invertResult(game.result),
    accuracy: expectedColor === 'white' ? game.whiteAccuracy : game.blackAccuracy,
  };
}

/**
 * Filters a games list to only games belonging to the active account (plus PGN & bot games)
 * and projects each chess.com game to the active account's perspective.
 */
export function filterGamesForAccount(
  games: readonly GameRecord[],
  currentUsername: string,
): GameRecord[] {
  const out: GameRecord[] = [];
  for (const game of games) {
    if (!isGameForCurrentAccount(game, currentUsername)) continue;
    out.push(projectGameForAccount(game, currentUsername));
  }
  return out;
}

/**
 * Adds a validated username to the front of the recent usernames list (case-insensitive dedupe).
 */
export function addRecentUsername(
  recent: readonly string[] | undefined,
  username: string,
  max = MAX_RECENT_USERNAMES,
): string[] {
  const cleaned = username.trim();
  if (!cleaned) return [...(recent ?? [])];
  const norm = cleaned.toLowerCase();
  const filtered = (recent ?? []).filter((u) => u.trim().toLowerCase() !== norm);
  return [cleaned, ...filtered].slice(0, max);
}
