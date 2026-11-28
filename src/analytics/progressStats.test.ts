import { describe, expect, it } from 'vitest';
import {
  buildRatingHistoryByTimeClass,
  computeProgressProfile,
  matchCourseIdForOpening,
  parseInitialClockSeconds,
} from './progressStats';
import type { AnalysisRecord, GameRecord } from '../types/models';
import { createEmptyClassCounts } from '../engine/analyseGame';

function makeGame(overrides: Partial<GameRecord>): GameRecord {
  return {
    id: 'g1',
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5',
    endTime: 1732000000000,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    playerColor: 'white',
    whiteUsername: 'Elcan',
    whiteRating: 1120,
    blackUsername: 'Opponent',
    blackRating: 1100,
    opponentUsername: 'Opponent',
    opponentRating: 1100,
    result: 'win',
    openingEco: 'C50',
    openingName: 'Italian Game',
    status: 'ready',
    analysisProgress: 100,
    accuracy: 82,
    whiteAccuracy: 82,
    blackAccuracy: 74,
    importedAt: 1732000005000,
    source: 'chess.com',
    ...overrides,
  };
}

describe('progressStats', () => {
  it('parses initial clock seconds for timed games and returns null for daily/unknown', () => {
    expect(parseInitialClockSeconds('600')).toBe(600);
    expect(parseInitialClockSeconds('180+2')).toBe(180);
    expect(parseInitialClockSeconds('60+1')).toBe(60);
    expect(parseInitialClockSeconds('1/86400')).toBeNull();
    expect(parseInitialClockSeconds('-')).toBeNull();
  });

  it('builds chronological rating history per time class with case-insensitive username match', () => {
    const games: GameRecord[] = [
      makeGame({
        id: 'g2',
        endTime: 2000,
        whiteUsername: 'Opp2',
        whiteRating: 1150,
        blackUsername: 'ELCAN',
        blackRating: 1140,
        playerColor: 'black',
        result: 'loss',
      }),
      makeGame({
        id: 'g1',
        endTime: 1000,
        whiteUsername: 'elcan',
        whiteRating: 1120,
        blackUsername: 'Opp1',
        blackRating: 1100,
        playerColor: 'white',
        result: 'win',
      }),
      makeGame({
        id: 'g3',
        endTime: 3000,
        timeClass: 'blitz',
        whiteUsername: 'elcan',
        whiteRating: 1010,
      }),
    ];

    const series = buildRatingHistoryByTimeClass(games, 'Elcan');
    expect(series.rapid.map((p) => [p.gameId, p.rating, p.result])).toEqual([
      ['g1', 1120, 'win'],
      ['g2', 1140, 'loss'],
    ]);
    expect(series.blitz.map((p) => p.rating)).toEqual([1010]);
  });

  it('computes phase errors, time trouble, hung pieces, opening results, and focus suggestions', () => {
    // Position where White hangs a knight on e5 to d6xe5? Let's use a real legal FEN where White hangs the queen on h5 to Nxh5.
    // Standard: 1. e4 e5 2. Nc3 Nf6 3. Qh5?? (Nxh5) -> queen hung on h5.
    const fenBefore = 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3';
    const fenAfter = 'rnbqkb1r/pppp1ppp/5n2/4p2Q/4P3/2N5/PPPP1PPP/R1B1KBNR b KQkq - 3 3';

    const game = makeGame({
      id: 'g-hang',
      timeControl: '600',
      result: 'loss',
      whiteAccuracy: 65,
      blackAccuracy: 88,
      openingName: 'Italian Game',
    });

    const analysis: AnalysisRecord = {
      gameId: 'g-hang',
      depth: 16,
      initialFen: fenBefore,
      firstMover: 'w',
      initialEval: { fen: fenBefore, depth: 16, lines: [{ uci: 'g1f3', score: { type: 'cp', value: 30 }, pv: ['g1f3'] }] },
      winsWhite: [52, 5],
      whiteAccuracy: 65,
      blackAccuracy: 88,
      whiteCounts: { ...createEmptyClassCounts(), blunder: 1 },
      blackCounts: createEmptyClassCounts(),
      openingName: 'Italian Game',
      openingEco: 'C50',
      createdAt: 1732000000000,
      moves: [
        {
          ply: 4,
          moveNumber: 3,
          color: 'white',
          san: 'Qh5',
          uci: 'd1h5',
          fenBefore,
          fenAfter,
          input: {
            fenBefore,
            playedUci: 'd1h5',
            before: {
              fen: fenBefore,
              depth: 16,
              lines: [{ uci: 'g1f3', score: { type: 'cp', value: 30 }, pv: ['g1f3', 'b8c6'] }],
            },
            after: {
              fen: fenAfter,
              depth: 16,
              lines: [{ uci: 'f6h5', score: { type: 'cp', value: -900 }, pv: ['f6h5'] }],
            },
            isBook: false,
            moveNumber: 3,
          },
          result: {
            cls: 'blunder',
            winBefore: 53,
            winAfter: 5,
            loss: 48,
            bestUci: 'g1f3',
            isSacrifice: false,
            onlyMove: false,
          },
          accuracy: 10,
          classification: 'blunder',
          phase: 'opening',
          clockSeconds: 45, // < 10% of 600s (60s) -> time trouble!
        },
      ],
    };

    const profile = computeProgressProfile([game], [analysis], 'elcan');
    expect(profile.analysedGames).toBe(1);
    expect(profile.analysedSides).toBe(1);
    expect(profile.phaseErrors.find((p) => p.phase === 'opening')?.errors).toBe(1);
    expect(profile.hungPiecesTotal).toBe(1);
    expect(profile.hungPiecesPerGame).toBe(1);
    expect(profile.timeTroubleErrors).toBe(1);
    expect(profile.clockedErrors).toBe(1);
    expect(profile.timeTroublePct).toBe(100);
    expect(profile.whiteAccuracy.avgAccuracy).toBe(65);
    expect(profile.blackAccuracy.games).toBe(0);
    expect(profile.openings[0]?.openingName).toBe('Italian Game');
    expect(profile.openings[0]?.scorePct).toBe(0);
    expect(profile.focus.length).toBeGreaterThanOrEqual(1);
    expect(profile.focus[0]?.linkTo).toBe('/puzzles?tab=themes&theme=hangingPiece');
  });

  it('counts both sides for pasted PGNs', () => {
    const pgnGame = makeGame({
      id: 'pgn-1',
      source: 'pgn',
      whiteUsername: 'Alice',
      blackUsername: 'Bob',
      whiteAccuracy: 90,
      blackAccuracy: 70,
    });
    const analysis: AnalysisRecord = {
      gameId: 'pgn-1',
      depth: 16,
      initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      firstMover: 'w',
      initialEval: { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 16, lines: [] },
      winsWhite: [50],
      whiteAccuracy: 90,
      blackAccuracy: 70,
      whiteCounts: createEmptyClassCounts(),
      blackCounts: createEmptyClassCounts(),
      moves: [],
      createdAt: 1732000000000,
    };

    const profile = computeProgressProfile([pgnGame], [analysis], 'someoneelse');
    expect(profile.analysedSides).toBe(2);
    expect(profile.whiteAccuracy.avgAccuracy).toBe(90);
    expect(profile.blackAccuracy.avgAccuracy).toBe(70);
  });

  it('maps openings to built-in course ids', () => {
    expect(matchCourseIdForOpening('Italian Game: Giuoco Piano', 'white')).toBe('italian-white');
    expect(matchCourseIdForOpening('Italian Game: Two Knights', 'black')).toBe('e5-black');
    expect(matchCourseIdForOpening("Queen's Gambit Declined", 'black')).toBe('qgd-black');
    expect(matchCourseIdForOpening('Evans Gambit', 'white')).toBe('gambits-white');
  });
});
