import { describe, expect, it } from 'vitest';
import {
  computeDefaultTargetRating,
  computeInitialPuzzleRating,
  isStatsCacheFresh,
  mapChessComGameToRecord,
  shouldAutoAnalyseGame,
  STATS_CACHE_TTL_MS,
  type ChessComApiGame,
} from './chesscom';

const SAMPLE_API_GAME: ChessComApiGame = {
  url: 'https://www.chess.com/game/live/123456',
  uuid: '9b8f2b10-0001-4000-8000-000000000001',
  pgn: `[Event "Live Chess"]
[White "Hikaru"]
[Black "OpponentOne"]
[Result "1-0"]
[WhiteElo "3200"]
[BlackElo "3100"]
[TimeControl "180"]

1. e4 {[%clk 0:02:59.5]} 1... e5 {[%clk 0:02:59.0]} 2. Nf3 {[%clk 0:02:58.2]} 2... Nc6 {[%clk 0:02:57.9]} 3. Bc4 {[%clk 0:02:57.0]} 3... Bc5 {[%clk 0:02:56.4]} 1-0`,
  time_control: '180',
  end_time: 1732100000,
  rated: true,
  time_class: 'blitz',
  rules: 'chess',
  white: { username: 'Hikaru', rating: 3200, result: 'win' },
  black: { username: 'OpponentOne', rating: 3100, result: 'resigned' },
};

describe('chess.com game mapper', () => {
  it('maps a finished standard chess game with uuid, opening, and player side', () => {
    const rec = mapChessComGameToRecord(SAMPLE_API_GAME, 'hikaru', true);
    expect(rec).not.toBeNull();
    expect(rec?.id).toBe('9b8f2b10-0001-4000-8000-000000000001');
    expect(rec?.playerColor).toBe('white');
    expect(rec?.opponentUsername).toBe('OpponentOne');
    expect(rec?.opponentRating).toBe(3100);
    expect(rec?.result).toBe('win');
    expect(rec?.endTime).toBe(1732100000 * 1000);
    expect(rec?.openingName).toContain('Italian');
    expect(rec?.status).toBe('queued');
  });

  it('skips non-standard chess variants like bughouse or chess960', () => {
    const variant = { ...SAMPLE_API_GAME, rules: 'chess960' };
    expect(mapChessComGameToRecord(variant, 'hikaru', true)).toBeNull();
  });

  it('leaves status idle when autoAnalyse is disabled', () => {
    const rec = mapChessComGameToRecord(SAMPLE_API_GAME, 'OpponentOne', false);
    expect(rec?.playerColor).toBe('black');
    expect(rec?.result).toBe('loss');
    expect(rec?.status).toBe('idle');
  });

  it('auto-analyses only new games finished after accountConnectedAt (never backlog)', () => {
    const connectedAtMs = 1_732_100_000_000;
    // Initial backlog import: never auto-analyse even if autoAnalyse is on
    expect(
      shouldAutoAnalyseGame({
        autoAnalyse: true,
        isFirstImport: true,
        endTimeMs: connectedAtMs + 60_000,
        connectedAtMs,
      }),
    ).toBe(false);
    // Game finished before account connection: never auto-analyse
    expect(
      shouldAutoAnalyseGame({
        autoAnalyse: true,
        isFirstImport: false,
        endTimeMs: connectedAtMs - 1_000,
        connectedAtMs,
      }),
    ).toBe(false);
    // New game finished after connection with autoAnalyse on: auto-analyse
    expect(
      shouldAutoAnalyseGame({
        autoAnalyse: true,
        isFirstImport: false,
        endTimeMs: connectedAtMs + 10_000,
        connectedAtMs,
      }),
    ).toBe(true);
    // New game finished after connection with autoAnalyse off: stay idle
    expect(
      shouldAutoAnalyseGame({
        autoAnalyse: false,
        isFirstImport: false,
        endTimeMs: connectedAtMs + 10_000,
        connectedAtMs,
      }),
    ).toBe(false);
  });
});

describe('chess.com rating defaults', () => {
  it('computes default Target rating as rapid rounded up to next 100 plus 200, or 1200 when unknown', () => {
    expect(computeDefaultTargetRating(null)).toBe(1200);
    expect(computeDefaultTargetRating(undefined)).toBe(1200);
    expect(computeDefaultTargetRating(640)).toBe(900);
    expect(computeDefaultTargetRating(1200)).toBe(1400);
    expect(computeDefaultTargetRating(1510)).toBe(1800);
    expect(computeDefaultTargetRating(2050)).toBe(2300);
  });

  it('seeds initial puzzle rating from rapid, else blitz, else 1200, clamped 400..2600', () => {
    expect(computeInitialPuzzleRating({ rapid: 1640, blitz: 1500 })).toBe(1640);
    expect(computeInitialPuzzleRating({ rapid: null, blitz: 1850 })).toBe(1850);
    expect(computeInitialPuzzleRating({ rapid: null, blitz: null })).toBe(1200);
    expect(computeInitialPuzzleRating({ rapid: 250 })).toBe(400);
    expect(computeInitialPuzzleRating({ rapid: 2950 })).toBe(2600);
  });

  it('respects the 10-minute stats cache TTL per username', () => {
    const now = 1_000_000;
    expect(isStatsCacheFresh({}, 'hikaru', now)).toBe(false);
    expect(
      isStatsCacheFresh(
        { chessComStatsFetchedAt: now - 60_000, chessComStatsUsername: 'hikaru' },
        'Hikaru',
        now,
      ),
    ).toBe(true);
    expect(
      isStatsCacheFresh(
        { chessComStatsFetchedAt: now - STATS_CACHE_TTL_MS - 1, chessComStatsUsername: 'hikaru' },
        'hikaru',
        now,
      ),
    ).toBe(false);
    expect(
      isStatsCacheFresh(
        { chessComStatsFetchedAt: now - 10_000, chessComStatsUsername: 'otheruser' },
        'hikaru',
        now,
      ),
    ).toBe(false);
  });
});
