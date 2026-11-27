import { describe, expect, it } from 'vitest';
import {
  buildPersonalPuzzlesFromAnalysis,
  extractForcingSolution,
  resolveUserColorsForGame,
} from './personalPuzzles';
import type { AnalysisRecord, GameRecord } from '../types/models';

const BASE_GAME: GameRecord = {
  id: 'game-1',
  pgn: '[White "Elcan"]\n[Black "Opponent"]\n1. e4 e5',
  endTime: 1_700_000_000_000,
  timeClass: 'rapid',
  timeControl: '600',
  rated: true,
  playerColor: 'white',
  whiteUsername: 'Elcan',
  whiteRating: 720,
  blackUsername: 'Opponent',
  blackRating: 710,
  opponentUsername: 'Opponent',
  opponentRating: 710,
  result: 'loss',
  status: 'ready',
  analysisProgress: 100,
  importedAt: 1_700_000_000_000,
  source: 'chess.com',
};

describe('personal puzzles generation', () => {
  it('resolves user side case-insensitively for chess.com games and both sides for pasted PGNs', () => {
    expect(resolveUserColorsForGame(BASE_GAME, 'elcan')).toEqual(['white']);
    expect(resolveUserColorsForGame(BASE_GAME, 'OPPONENT')).toEqual(['black']);
    expect(resolveUserColorsForGame({ ...BASE_GAME, source: 'pgn' }, 'elcan')).toEqual([
      'white',
      'black',
    ]);
  });

  it('extracts 1 to 3 user moves (odd number of plies) while forcing', () => {
    // Simple mate in 1: White Queen on h5, Bishop on c4, Black just blundered -> Qxf7#
    const mate1Fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const mate1 = extractForcingSolution(mate1Fen, ['h5f7'], true);
    expect(mate1).toEqual(['h5f7']);
    expect(mate1.length % 2).toBe(1);

    // Capturing sequence: 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. Nxe5 -> 3 plies (2 user moves)
    const capFen = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4';
    const capLine = extractForcingSolution(capFen, ['b5c6', 'd7c6', 'f3e5', 'd8d4', 'e5f3']);
    expect(capLine.length % 2).toBe(1);
    expect(capLine.length).toBeGreaterThanOrEqual(3);
    expect(capLine.length).toBeLessThanOrEqual(5);
    expect(capLine.slice(0, 3)).toEqual(['b5c6', 'd7c6', 'f3e5']);

    // Quiet continuation stops at 1 move
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const quiet = extractForcingSolution(startFen, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']);
    expect(quiet).toEqual(['e2e4']);
  });

  it('only builds personal puzzles for mistake, blunder, and miss plies of the user', () => {
    const mate1Fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    const analysis: AnalysisRecord = {
      gameId: 'game-1',
      depth: 16,
      initialFen: mate1Fen,
      firstMover: 'w',
      initialEval: { fen: mate1Fen, depth: 16, lines: [] },
      winsWhite: [99, 50, 50],
      whiteAccuracy: 60,
      blackAccuracy: 70,
      whiteCounts: {
        brilliant: 0,
        great: 0,
        best: 0,
        excellent: 0,
        good: 0,
        book: 0,
        inaccuracy: 0,
        mistake: 0,
        miss: 0,
        blunder: 1,
      },
      blackCounts: {
        brilliant: 0,
        great: 0,
        best: 0,
        excellent: 0,
        good: 0,
        book: 0,
        inaccuracy: 0,
        mistake: 0,
        miss: 0,
        blunder: 1,
      },
      moves: [
        {
          ply: 0,
          moveNumber: 4,
          color: 'white',
          san: 'Qe2',
          uci: 'h5e2',
          fenBefore: mate1Fen,
          fenAfter: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/8/PPPPQPPP/RNB1K1NR b KQkq - 5 4',
          input: {
            fenBefore: mate1Fen,
            playedUci: 'h5e2',
            before: {
              fen: mate1Fen,
              depth: 16,
              lines: [{ uci: 'h5f7', score: { type: 'mate', value: 1 }, pv: ['h5f7'] }],
            },
            after: { fen: '', depth: 16, lines: [{ uci: 'f8c5', score: { type: 'cp', value: 0 }, pv: ['f8c5'] }] },
            isBook: false,
            moveNumber: 4,
          },
          result: {
            cls: 'blunder',
            winBefore: 100,
            winAfter: 50,
            loss: 50,
            bestUci: 'h5f7',
            isSacrifice: false,
            onlyMove: true,
          },
          accuracy: 10,
          classification: 'blunder',
          phase: 'opening',
        },
        {
          ply: 1,
          moveNumber: 4,
          color: 'black',
          san: 'Bc5',
          uci: 'f8c5',
          fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/8/PPPPQPPP/RNB1K1NR b KQkq - 5 4',
          fenAfter: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/8/PPPPQPPP/RNB1K1NR w KQkq - 6 5',
          input: {
            fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/8/PPPPQPPP/RNB1K1NR b KQkq - 5 4',
            playedUci: 'f8c5',
            before: {
              fen: '',
              depth: 16,
              lines: [{ uci: 'f8e7', score: { type: 'cp', value: 0 }, pv: ['f8e7'] }],
            },
            after: { fen: '', depth: 16, lines: [] },
            isBook: false,
            moveNumber: 4,
          },
          result: {
            cls: 'blunder',
            winBefore: 50,
            winAfter: 20,
            loss: 30,
            bestUci: 'f8e7',
            isSacrifice: false,
            onlyMove: false,
          },
          accuracy: 20,
          classification: 'blunder',
          phase: 'opening',
        },
      ],
      createdAt: 1_700_000_000_000,
    };

    // For chess.com user "elcan" (White), only White's blunder becomes a puzzle
    const whiteOnly = buildPersonalPuzzlesFromAnalysis(analysis, BASE_GAME, 'elcan');
    expect(whiteOnly).toHaveLength(1);
    expect(whiteOnly[0]?.fen).toBe(mate1Fen);
    expect(whiteOnly[0]?.moves).toEqual(['h5f7']);
    expect(whiteOnly[0]?.playedSan).toBe('Qe2');

    // For pasted PGN, both White and Black blunders become puzzles
    const bothSides = buildPersonalPuzzlesFromAnalysis(
      analysis,
      { ...BASE_GAME, source: 'pgn' },
      'elcan',
    );
    expect(bothSides).toHaveLength(2);
  });
});
