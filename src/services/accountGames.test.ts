import { describe, expect, it } from 'vitest';
import {
  addRecentUsername,
  filterGamesForAccount,
  isGameForCurrentAccount,
  projectGameForAccount,
} from './accountGames';
import type { GameRecord } from '../types/models';

function makeGame(overrides: Partial<GameRecord>): GameRecord {
  return {
    id: 'g1',
    pgn: '1. e4 e5',
    endTime: 1_732_000_000_000,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    playerColor: 'white',
    whiteUsername: 'Alice',
    whiteRating: 1200,
    blackUsername: 'Bob',
    blackRating: 1180,
    opponentUsername: 'Bob',
    opponentRating: 1180,
    result: 'win',
    status: 'ready',
    analysisProgress: 100,
    accuracy: 84,
    whiteAccuracy: 84,
    blackAccuracy: 72,
    importedAt: 1_732_000_000_000,
    source: 'chess.com',
    ...overrides,
  };
}

describe('accountGames filtering & perspective projection', () => {
  it('shows only chess.com games of the active username (case-insensitive) plus PGN/bot games', () => {
    const aliceGame = makeGame({ id: 'cc-alice', whiteUsername: 'Alice', blackUsername: 'Other' });
    const bobGame = makeGame({ id: 'cc-bob', whiteUsername: 'Other', blackUsername: 'Bob' });
    const pgnGame = makeGame({ id: 'pgn-1', source: 'pgn', whiteUsername: 'X', blackUsername: 'Y' });
    const botGame = makeGame({ id: 'bot-1', source: 'pgn', whiteUsername: 'You', blackUsername: 'Orxan' });

    const all = [aliceGame, bobGame, pgnGame, botGame];

    expect(filterGamesForAccount(all, 'alice').map((g) => g.id)).toEqual([
      'cc-alice',
      'pgn-1',
      'bot-1',
    ]);
    expect(filterGamesForAccount(all, 'BOB').map((g) => g.id)).toEqual([
      'cc-bob',
      'pgn-1',
      'bot-1',
    ]);
    expect(filterGamesForAccount(all, '').map((g) => g.id)).toEqual(['pgn-1', 'bot-1']);
    expect(isGameForCurrentAccount(aliceGame, 'charlie')).toBe(false);
  });

  it('re-projects side, opponent, result, and accuracy when switching to the opposite player of a shared game', () => {
    const shared = makeGame({
      id: 'shared',
      whiteUsername: 'Alice',
      whiteRating: 1300,
      blackUsername: 'Bob',
      blackRating: 1250,
      playerColor: 'white',
      opponentUsername: 'Bob',
      opponentRating: 1250,
      result: 'win',
      accuracy: 88,
      whiteAccuracy: 88,
      blackAccuracy: 71,
    });

    const asBob = projectGameForAccount(shared, 'bob');
    expect(asBob.playerColor).toBe('black');
    expect(asBob.opponentUsername).toBe('Alice');
    expect(asBob.opponentRating).toBe(1300);
    expect(asBob.result).toBe('loss');
    expect(asBob.accuracy).toBe(71);
  });

  it('deduplicates recent usernames case-insensitively and caps list length', () => {
    let list = addRecentUsername(undefined, 'Hikaru');
    list = addRecentUsername(list, 'Magnus');
    list = addRecentUsername(list, 'hikaru');
    expect(list).toEqual(['hikaru', 'Magnus']);
  });
});
