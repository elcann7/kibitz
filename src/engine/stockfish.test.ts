import { describe, expect, it } from 'vitest';
import {
  buildPositionEvalFromInfos,
  detectTerminalPosition,
  parseUciInfoLine,
} from './stockfish';

describe('UCI info parsing (White POV conversion)', () => {
  it('keeps scores as-is when White is to move', () => {
    const line =
      'info depth 16 seldepth 22 multipv 1 score cp 135 nodes 12345 pv e2e4 e7e5 g1f3';
    const parsed = parseUciInfoLine(line, 'w');
    expect(parsed).toEqual({
      depth: 16,
      multipv: 1,
      score: { type: 'cp', value: 135 },
      pv: ['e2e4', 'e7e5', 'g1f3'],
      isBound: false,
    });
  });

  it('negates cp and mate scores when Black is to move', () => {
    const cpLine = 'info depth 16 multipv 2 score cp 210 pv g8f6 d2d4';
    const parsedCp = parseUciInfoLine(cpLine, 'b');
    expect(parsedCp?.score).toEqual({ type: 'cp', value: -210 });
    expect(parsedCp?.multipv).toBe(2);

    const mateForBlack = 'info depth 12 multipv 1 score mate 2 pv d8h4 g2g3 h4e4';
    expect(parseUciInfoLine(mateForBlack, 'b')?.score).toEqual({ type: 'mate', value: -2 });

    const blackGetsMated = 'info depth 12 multipv 1 score mate -1 pv g8f6 h5f7';
    expect(parseUciInfoLine(blackGetsMated, 'b')?.score).toEqual({ type: 'mate', value: 1 });
  });

  it('marks upperbound/lowerbound lines and builds final MultiPV from exact depth', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const lines = [
      parseUciInfoLine('info depth 15 multipv 1 score cp 25 pv e2e4 e7e5', 'w')!,
      parseUciInfoLine('info depth 15 multipv 2 score cp 20 pv d2d4 d7d5', 'w')!,
      parseUciInfoLine('info depth 16 multipv 1 score cp 40 lowerbound pv e2e4', 'w')!,
      parseUciInfoLine('info depth 16 multipv 1 score cp 32 pv e2e4 c7c5', 'w')!,
      parseUciInfoLine('info depth 16 multipv 2 score cp 28 pv d2d4 g8f6', 'w')!,
    ];

    const pe = buildPositionEvalFromInfos(fen, 16, 2, lines, 'e2e4');
    expect(pe.depth).toBe(16);
    expect(pe.lines).toHaveLength(2);
    expect(pe.lines[0]?.uci).toBe('e2e4');
    expect(pe.lines[0]?.score).toEqual({ type: 'cp', value: 32 });
    expect(pe.lines[1]?.uci).toBe('d2d4');
    expect(pe.lines[1]?.score).toEqual({ type: 'cp', value: 28 });
  });

  it('prefers the highest depth with all MultiPV lines complete over an incomplete deeper ply', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const lines = [
      parseUciInfoLine('info depth 14 multipv 1 score cp 25 pv e2e4 e7e5', 'w')!,
      parseUciInfoLine('info depth 14 multipv 2 score cp 20 pv d2d4 d7d5', 'w')!,
      // Depth 15 was interrupted by movetime after multipv 1 finished but before multipv 2
      parseUciInfoLine('info depth 15 multipv 1 score cp 40 pv e2e4 c7c5', 'w')!,
    ];

    const pe = buildPositionEvalFromInfos(fen, 16, 2, lines, 'e2e4');
    expect(pe.depth).toBe(14);
    expect(pe.lines).toHaveLength(2);
    expect(pe.lines[0]?.score).toEqual({ type: 'cp', value: 25 });
    expect(pe.lines[1]?.score).toEqual({ type: 'cp', value: 20 });
  });

  it('detects terminal positions without calling Stockfish', () => {
    // Fool's mate
    const mateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    expect(detectTerminalPosition(mateFen)?.terminal).toBe('checkmate');

    // Classic stalemate
    const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    expect(detectTerminalPosition(stalemateFen)?.terminal).toBe('stalemate');

    // Start position is not terminal
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(detectTerminalPosition(startFen)).toBeNull();
  });
});
