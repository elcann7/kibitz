import { describe, expect, it } from 'vitest';
import { parsePgnGame as parsePgn } from '../services/pgn';
import { liveClocks, serverOffset } from './clock';
import { capturedMaterial } from './material';
import { buildOnlineGameRecord, replayMoves } from './gameRecord';
import {
  POSITION_PRESETS,
  STANDARD_FEN,
  buildFen,
  checkStartPosition,
  chess960Fen,
  isStandardStart,
  placementFromFen,
} from './position';

describe('custom start positions', () => {
  it('round-trips a FEN through the editor placement', () => {
    expect(buildFen(placementFromFen(STANDARD_FEN), 'w')).toBe(STANDARD_FEN);
  });

  it('gives castling rights only where king and rook are at home', () => {
    const p = placementFromFen(STANDARD_FEN);
    delete p.h1;
    delete p.a8;
    expect(buildFen(p, 'b').split(' ')[2]).toBe('Qk');
  });

  it('accepts every preset', () => {
    for (const preset of POSITION_PRESETS) {
      expect(checkStartPosition(preset.fen()), preset.id).toMatchObject({ ok: true });
    }
  });

  it('rejects missing or extra kings', () => {
    expect(checkStartPosition('8/8/8/8/8/8/8/4K3 w - - 0 1')).toEqual({ ok: false, problem: 'blackKing' });
    expect(checkStartPosition('4k3/8/8/8/8/8/8/2K1K3 w - - 0 1')).toEqual({ ok: false, problem: 'whiteKing' });
  });

  it('rejects material Stockfish refuses (more promoted pieces than missing pawns)', () => {
    // Verified against Stockfish 19: these two are refused with "Too many pieces for WHITE"…
    expect(checkStartPosition('rqqqkqqr/pppppppp/8/8/8/8/PPPPPPPP/RQQQKQQR w KQkq - 0 1')).toEqual({
      ok: false,
      problem: 'tooManyPieces',
    });
    expect(checkStartPosition('4k3/8/8/8/8/8/PPPPPPPP/RNBQKBNQ w - - 0 1')).toEqual({ ok: false, problem: 'tooManyPieces' });
    expect(checkStartPosition('4k3/8/8/8/8/8/1PPPPPP1/NNNNKNNN w - - 0 1')).toEqual({ ok: false, problem: 'tooManyPieces' });
    // …and these are accepted.
    expect(checkStartPosition('rqqqkqqr/pp4pp/8/8/8/8/PP4PP/RQQQKQQR w KQkq - 0 1')).toMatchObject({ ok: true });
    expect(checkStartPosition('4k3/8/8/8/8/8/PPPPPPP1/RNBQKBNQ w - - 0 1')).toMatchObject({ ok: true });
    expect(checkStartPosition('4k3/8/8/8/8/8/8/QQQQKQQQ w - - 0 1')).toMatchObject({ ok: true });
  });

  it('rejects pawns on the first or last rank', () => {
    expect(checkStartPosition('4k2P/8/8/8/8/8/8/4K3 w - - 0 1')).toEqual({ ok: false, problem: 'pawnOnEdge' });
  });

  it('rejects a position where the side that just moved is in check', () => {
    // White to move, but the black king is attacked by the white rook.
    expect(checkStartPosition('4k3/8/8/8/8/8/8/R3K2R w - - 0 1')).toMatchObject({ ok: true });
    expect(checkStartPosition('4k3/8/8/8/8/8/8/4R1K1 w - - 0 1')).toEqual({ ok: false, problem: 'opponentInCheck' });
  });

  it('rejects a start position with no legal move (mate or stalemate)', () => {
    expect(checkStartPosition('k7/2Q5/1K6/8/8/8/8/8 b - - 0 1')).toEqual({ ok: false, problem: 'noMoves' });
  });

  it('builds legal Chess960 back ranks', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 50; i++) {
      const fen = chess960Fen(rand);
      const back = fen.split(' ')[0]!.split('/')[7]!;
      const k = back.indexOf('K');
      const [r1, r2] = [back.indexOf('R'), back.lastIndexOf('R')];
      const [b1, b2] = [back.indexOf('B'), back.lastIndexOf('B')];
      expect(r1 < k && k < r2).toBe(true);
      expect((b1 + b2) % 2).toBe(1);
      expect(checkStartPosition(fen)).toMatchObject({ ok: true });
    }
  });

  it('recognises the standard start', () => {
    expect(isStandardStart(STANDARD_FEN)).toBe(true);
    expect(isStandardStart(POSITION_PRESETS[1]!.fen())).toBe(false);
  });
});

describe('online clocks', () => {
  const base = {
    white_ms: 300_000,
    black_ms: 300_000,
    turn: 'w' as const,
    last_move_at: '2026-11-29T10:00:00.000Z',
    moves: ['e2e4', 'e7e5'],
    status: 'active',
  };

  it('runs the clock of the side to move only', () => {
    const now = Date.parse(base.last_move_at) + 12_500;
    expect(liveClocks(base, now)).toEqual({ white: 287_500, black: 300_000, running: 'w' });
  });

  it('does not run before both sides have moved', () => {
    const now = Date.parse(base.last_move_at) + 60_000;
    expect(liveClocks({ ...base, moves: ['e2e4'], turn: 'b' }, now).running).toBeNull();
    expect(liveClocks({ ...base, moves: ['e2e4'], turn: 'b' }, now).black).toBe(300_000);
  });

  it('stops when the game is over and never goes negative', () => {
    const now = Date.parse(base.last_move_at) + 999_000;
    expect(liveClocks({ ...base, status: 'finished' }, now).white).toBe(300_000);
    expect(liveClocks(base, now).white).toBe(0);
  });

  it('has no clocks for untimed games', () => {
    expect(liveClocks({ ...base, white_ms: null, black_ms: null }, Date.now())).toEqual({
      white: null,
      black: null,
      running: null,
    });
  });

  it('estimates the server offset from the round-trip midpoint', () => {
    expect(serverOffset(1000, 1200, new Date(5100).toISOString())).toBe(4000);
  });
});

describe('online game record', () => {
  it('replays moves and stops at an illegal one', () => {
    expect(replayMoves(STANDARD_FEN, ['e2e4', 'e7e5', 'e1e3']).illegalAt).toBe(2);
    expect(replayMoves(STANDARD_FEN, ['e2e4', 'e7e5']).moves.map((m) => m.san)).toEqual(['e4', 'e5']);
  });

  it('stores a custom start with SetUp/FEN so Review replays it', () => {
    const start = POSITION_PRESETS[1]!.fen();
    const record = buildOnlineGameRecord({
      game: {
        id: 'abc',
        start_fen: start,
        initial_sec: 300,
        increment_sec: 0,
        moves: ['a2a3', 'h7h6', 'd1d5'],
        result: '0-1',
        updated_at: '2026-11-29T10:00:00.000Z',
      },
      myColor: 'black',
      whiteName: 'alice',
      blackName: 'bob',
      termination: 'Resignation',
    });
    expect(record.id).toBe('online-abc');
    expect(record.result).toBe('win');
    expect(record.opponentUsername).toBe('alice');
    const parsed = parsePgn(record.pgn);
    expect(parsed.initialFen).toBe(start);
    expect(parsed.plies.map((p) => p.san)).toEqual(['a3', 'h6', 'Qd5']);
  });
});

describe('captured material', () => {
  it('lists what each side took and who is ahead', () => {
    // 1.e4 d5 2.exd5 Qxd5 3.Nc3 Qxg2?? 4.Bxg2: White took a pawn and the queen, Black two pawns.
    const fen = 'rnb1kbnr/ppp1pppp/8/8/8/2N5/PPPP1PBP/R1BQK1NR b KQkq - 0 4';
    const m = capturedMaterial(STANDARD_FEN, fen);
    expect(m.w.captured).toEqual(['bP', 'bQ']);
    expect(m.b.captured).toEqual(['wP', 'wP']);
    expect(m.w.advantage).toBe(8);
    expect(m.b.advantage).toBe(0);
  });

  it('counts against a custom start and ignores promotions that add pieces', () => {
    const start = '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1';
    const promoted = '4k2Q/ppppppp1/8/8/8/8/PPPPPPP1/4K3 b - - 0 1';
    const m = capturedMaterial(start, promoted);
    expect(m.w.captured).toEqual(['bP']);
    expect(m.b.captured).toEqual([]);
    expect(m.w.advantage).toBe(9);
  });
});
