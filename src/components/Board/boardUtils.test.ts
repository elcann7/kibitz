import { describe, expect, it } from 'vitest';
import {
  canMovePiece,
  coordsToSquare,
  diffBoardPositions,
  getPieceImageUrl,
  isLightSquare,
  parseFenPieces,
  resolveAnnotationColor,
  squareToCoords,
  toggleAnnotationArrow,
  toggleAnnotationCircle,
} from './boardUtils';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('boardUtils', () => {
  it('parses the starting FEN into 32 pieces on exact squares', () => {
    const pieces = parseFenPieces(START_FEN);
    expect(pieces.size).toBe(32);
    expect(pieces.get('e1')).toBe('wK');
    expect(pieces.get('d1')).toBe('wQ');
    expect(pieces.get('e8')).toBe('bK');
    expect(pieces.get('a2')).toBe('wP');
    expect(pieces.get('e4')).toBeUndefined();
  });

  it('maps coordinates symmetrically for white and black orientations', () => {
    expect(squareToCoords('a8', 'white')).toEqual({ col: 0, row: 0 });
    expect(squareToCoords('h1', 'white')).toEqual({ col: 7, row: 7 });
    expect(squareToCoords('a8', 'black')).toEqual({ col: 7, row: 7 });
    expect(squareToCoords('h1', 'black')).toEqual({ col: 0, row: 0 });

    expect(coordsToSquare(0, 0, 'white')).toBe('a8');
    expect(coordsToSquare(7, 7, 'white')).toBe('h1');
    expect(coordsToSquare(0, 0, 'black')).toBe('h1');
    expect(coordsToSquare(7, 7, 'black')).toBe('a8');
    expect(coordsToSquare(-1, 0, 'white')).toBeNull();
  });

  it('computes square light/dark polarity correctly', () => {
    expect(isLightSquare('a1')).toBe(false);
    expect(isLightSquare('h1')).toBe(true);
    expect(isLightSquare('a8')).toBe(true);
    expect(isLightSquare('d1')).toBe(true);
    expect(isLightSquare('e4')).toBe(true);
  });

  it('diffs normal moves, captures, castling, en passant, promotions, and resets', () => {
    const start = parseFenPieces(START_FEN);
    const afterE4 = parseFenPieces(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    );
    expect(diffBoardPositions(start, afterE4)).toEqual({
      moved: [{ from: 'e2', to: 'e4', piece: 'wP' }],
      captured: [],
    });

    // Castling (king + rook move together)
    const beforeCastle = parseFenPieces('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
    const afterCastle = parseFenPieces('4k3/8/8/8/8/8/8/5RK1 b - - 1 1');
    const castleDiff = diffBoardPositions(beforeCastle, afterCastle);
    expect(castleDiff.moved).toHaveLength(2);
    expect(castleDiff.captured).toHaveLength(0);

    // En passant capture
    const beforeEp = parseFenPieces('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    const afterEp = parseFenPieces('4k3/8/3P4/8/8/8/8/4K3 b - - 0 1');
    expect(diffBoardPositions(beforeEp, afterEp)).toEqual({
      moved: [{ from: 'e5', to: 'd6', piece: 'wP' }],
      captured: [{ square: 'd5', piece: 'bP' }],
    });

    // Promotion
    const beforePromo = parseFenPieces('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const afterPromo = parseFenPieces('Q3k3/8/8/8/8/8/8/4K3 b - - 0 1');
    expect(diffBoardPositions(beforePromo, afterPromo)).toEqual({
      moved: [{ from: 'a7', to: 'a8', piece: 'wQ' }],
      captured: [],
    });

    // Bulk position reset returns empty diff
    const custom = parseFenPieces('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(diffBoardPositions(start, custom)).toEqual({ moved: [], captured: [] });
  });

  it('enforces movableColor rules', () => {
    expect(canMovePiece('wP', 'white')).toBe(true);
    expect(canMovePiece('bP', 'white')).toBe(false);
    expect(canMovePiece('bK', 'black')).toBe(true);
    expect(canMovePiece('wQ', 'both')).toBe(true);
    expect(canMovePiece('wQ', 'none')).toBe(false);
  });

  it('resolves piece image URLs across sets with staunty default', () => {
    expect(getPieceImageUrl('wK')).toBe('/pieces/staunty/wK.svg');
    expect(getPieceImageUrl('bQ', 'merida')).toBe('/pieces/merida/bQ.svg');
  });

  it('resolves board annotation colours and toggles circles and arrows', () => {
    expect(resolveAnnotationColor({})).toBe('green');
    expect(resolveAnnotationColor({ shiftKey: true })).toBe('red');
    expect(resolveAnnotationColor({ ctrlKey: true })).toBe('blue');
    expect(resolveAnnotationColor({ altKey: true })).toBe('orange');

    // Toggle circle add -> colour replace -> remove
    let circles = toggleAnnotationCircle([], 'e4', 'green');
    expect(circles).toEqual([{ square: 'e4', color: 'green' }]);
    circles = toggleAnnotationCircle(circles, 'e4', 'red');
    expect(circles).toEqual([{ square: 'e4', color: 'red' }]);
    circles = toggleAnnotationCircle(circles, 'e4', 'red');
    expect(circles).toEqual([]);

    // Toggle arrow add -> colour replace -> remove; ignore same square
    let arrows = toggleAnnotationArrow([], 'e2', 'e2', 'green');
    expect(arrows).toEqual([]);
    arrows = toggleAnnotationArrow([], 'e2', 'e4', 'green');
    expect(arrows).toEqual([{ from: 'e2', to: 'e4', color: 'green' }]);
    arrows = toggleAnnotationArrow(arrows, 'e2', 'e4', 'blue');
    expect(arrows).toEqual([{ from: 'e2', to: 'e4', color: 'blue' }]);
    arrows = toggleAnnotationArrow(arrows, 'e2', 'e4', 'blue');
    expect(arrows).toEqual([]);
  });
});
