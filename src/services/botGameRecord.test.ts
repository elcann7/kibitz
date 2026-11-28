import { describe, expect, it } from 'vitest';
import {
  buildBotGameRecord,
  formatClockMs,
  isDrawOfferAccepted,
  type PlayedBotMove,
} from './botGameRecord';
import {
  BOT_GROUPS,
  BOT_PROFILES,
  formatBotRating,
  formatPlayerRating,
  pickDefaultBotId,
} from '../data/bots';
import { BOT_LEVELS } from '../engine/bot';
import { buildGameRecordFromPgn, parsePgnGame } from './pgn';

describe('botGameRecord & bot profiles', () => {
  it('provides the full original international roster for every BOT_LEVELS entry', () => {
    expect(BOT_PROFILES.length).toBe(BOT_LEVELS.length);
    expect(BOT_PROFILES.map((b) => b.name)).toEqual([
      'Pip',
      'Mila',
      'Toby',
      'Nora',
      'Leo',
      'Ivy',
      'Felix',
      'Sasha',
      'Viktor',
      'Elena',
      'Kai',
      'Orion',
      'Stockfish 19',
    ]);

    for (const profile of BOT_PROFILES) {
      expect(profile.name.length).toBeGreaterThan(0);
      expect(profile.tagline.en.length).toBeGreaterThan(0);
      expect(profile.tagline.az.length).toBeGreaterThan(0);
      expect(profile.level.rating).toBeGreaterThan(0);
    }
  });

  it('groups bots into Beginner, Intermediate, Advanced, and Master', () => {
    expect(BOT_GROUPS.map((g) => g.group)).toEqual([
      'beginner',
      'intermediate',
      'advanced',
      'master',
    ]);
    const totalGrouped = BOT_GROUPS.reduce((sum, g) => sum + g.bots.length, 0);
    expect(totalGrouped).toBe(BOT_LEVELS.length);
  });

  it('formats Max rating for isMax levels and never picks isMax as default', () => {
    const maxBot = BOT_PROFILES.find((b) => b.level.isMax);
    expect(maxBot).toBeDefined();
    expect(maxBot?.name).toBe('Stockfish 19');
    expect(formatBotRating(maxBot!.level)).toBe('Max');
    expect(formatBotRating(BOT_PROFILES[0]!.level)).toBe('250');

    expect(formatPlayerRating(0, 'Max')).toBe('Max');
    expect(formatPlayerRating(3500, 'Max')).toBe('Max');
    expect(formatPlayerRating(1200)).toBe('1200');
    expect(formatPlayerRating(0)).toBeNull();

    expect(pickDefaultBotId(4000)).toBe('r2500');
  });

  it('accepts draw offers only when eval is within ±0.30 pawns or terminal draw', () => {
    expect(
      isDrawOfferAccepted({
        fen: '',
        depth: 10,
        lines: [{ uci: 'e2e4', score: { type: 'cp', value: 25 }, pv: ['e2e4'] }],
      }),
    ).toBe(true);
    expect(
      isDrawOfferAccepted({
        fen: '',
        depth: 10,
        lines: [{ uci: 'e2e4', score: { type: 'cp', value: -30 }, pv: ['e2e4'] }],
      }),
    ).toBe(true);
    expect(
      isDrawOfferAccepted({
        fen: '',
        depth: 10,
        lines: [{ uci: 'e2e4', score: { type: 'cp', value: 45 }, pv: ['e2e4'] }],
      }),
    ).toBe(false);
    expect(
      isDrawOfferAccepted({
        fen: '',
        depth: 10,
        lines: [{ uci: 'e2e4', score: { type: 'mate', value: 3 }, pv: ['e2e4'] }],
      }),
    ).toBe(false);
    expect(
      isDrawOfferAccepted({
        fen: '',
        depth: 0,
        lines: [],
        terminal: 'draw',
      }),
    ).toBe(true);
  });

  it('formats clocks cleanly including tenths under 10 seconds', () => {
    expect(formatClockMs(600_000)).toBe('10:00');
    expect(formatClockMs(65_000)).toBe('1:05');
    expect(formatClockMs(9_400)).toBe('0:09.4');
    expect(formatClockMs(0)).toBe('0:00.0');
  });

  it('builds a valid parseable PGN GameRecord with bot as opponent and source "pgn"', () => {
    const moves: PlayedBotMove[] = [
      {
        san: 'e4',
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        moveNumber: 1,
        fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
        remainingClockMs: 598_000,
      },
      {
        san: 'e5',
        uci: 'e7e5',
        from: 'e7',
        to: 'e5',
        color: 'b',
        moveNumber: 1,
        fenBefore: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
        fenAfter: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        remainingClockMs: 597_000,
      },
    ];

    const record = buildBotGameRecord({
      userName: 'Elcan',
      userRating: 1150,
      userColor: 'white',
      botName: 'Leo',
      botRating: 1000,
      result: 'win',
      termination: 'Checkmate',
      clockPreset: '10+0',
      moves,
      endTimeMs: 1_732_200_000_000,
    });

    expect(record.source).toBe('pgn');
    expect(record.opponentUsername).toBe('Leo');
    expect(record.opponentRating).toBe(1000);
    expect(record.opponentRatingLabel).toBeUndefined();
    expect(record.playerColor).toBe('white');
    expect(record.result).toBe('win');
    expect(record.status).toBe('queued');
    expect(record.timeControl).toBe('600');
    expect(record.timeClass).toBe('rapid');

    const parsed = parsePgnGame(record.pgn);
    expect(parsed.plies).toHaveLength(2);
    expect(parsed.plies[0]?.clockSeconds).toBe(598);
  });

  it('stores "Max" opponent rating label (not a number) for isMax bot games and preserves it on PGN import', () => {
    const moves: PlayedBotMove[] = [
      {
        san: 'e4',
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        moveNumber: 1,
        fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      },
    ];

    const record = buildBotGameRecord({
      userName: 'Elcan',
      userRating: 1200,
      userColor: 'white',
      botName: 'Stockfish 19',
      botRating: 3500,
      botIsMax: true,
      result: 'loss',
      termination: 'Resignation',
      clockPreset: 'untimed',
      moves,
      endTimeMs: 1_732_200_000_000,
    });

    expect(record.opponentUsername).toBe('Stockfish 19');
    expect(record.opponentRating).toBe(0);
    expect(record.opponentRatingLabel).toBe('Max');
    expect(record.blackRating).toBe(0);
    expect(record.blackRatingLabel).toBe('Max');
    expect(record.pgn).toContain('[BlackElo "Max"]');
    expect(record.pgn).not.toContain('3500');

    const reimported = buildGameRecordFromPgn({
      pgn: record.pgn,
      username: 'Elcan',
      autoAnalyse: false,
    });
    expect(reimported.opponentRatingLabel).toBe('Max');
    expect(reimported.blackRatingLabel).toBe('Max');
  });
});
