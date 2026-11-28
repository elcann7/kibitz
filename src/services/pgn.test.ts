import { describe, expect, it } from 'vitest';
import {
  buildGameRecordFromPgn,
  extractClocksFromPgn,
  parseClockString,
  parsePgnGame,
} from './pgn';

const SAMPLE_CHESSCOM_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.11.20"]
[White "alice"]
[Black "bob"]
[Result "1-0"]
[WhiteElo "820"]
[BlackElo "805"]
[TimeControl "600"]
[Termination "alice won by checkmate"]

1. e4 {[%clk 0:09:59.5]} 1... e5 {[%clk 0:09:58.2]} 2. Bc4 {[%clk 0:09:55.0]} 2... Nc6 {[%clk 0:09:52.4]} 3. Qh5 {[%clk 0:09:49.0]} 3... Nf6 {[%clk 0:09:45.1]} 4. Qxf7# {[%clk 0:09:44.0]} 1-0`;

describe('PGN parsing and clock extraction', () => {
  it('parses clock strings into seconds', () => {
    expect(parseClockString('0:09:58.9')).toBeCloseTo(598.9, 3);
    expect(parseClockString('0:10:00')).toBe(600);
    expect(parseClockString('1:00:00')).toBe(3600);
  });

  it('extracts per-ply %clk comments in exact ply order', () => {
    const clocks = extractClocksFromPgn(SAMPLE_CHESSCOM_PGN);
    expect(clocks).toHaveLength(7);
    expect(clocks[0]).toBeCloseTo(599.5, 2);
    expect(clocks[1]).toBeCloseTo(598.2, 2);
    expect(clocks[6]).toBeCloseTo(584.0, 2);
  });

  it('replays PGN with UCI moves, FENs, opening detection, and builds GameRecord', () => {
    const parsed = parsePgnGame(SAMPLE_CHESSCOM_PGN);
    expect(parsed.plies).toHaveLength(7);
    expect(parsed.plies[0]?.uci).toBe('e2e4');
    expect(parsed.plies[6]?.san).toBe('Qxf7#');
    expect(parsed.plies[6]?.clockSeconds).toBeCloseTo(584.0, 2);
    expect(parsed.opening?.name).toBeTruthy();

    const record = buildGameRecordFromPgn({
      pgn: SAMPLE_CHESSCOM_PGN,
      username: 'bob',
      autoAnalyse: true,
    });
    expect(record.playerColor).toBe('black');
    expect(record.result).toBe('loss');
    expect(record.opponentUsername).toBe('alice');
    expect(record.timeClass).toBe('rapid');
    expect(record.status).toBe('queued');
  });
});

describe('PGN dates', () => {
  it('uses the played date, partial dates, and 0 when unknown', async () => {
    const { pgnTimestampFromText } = await import('./pgn');
    expect(pgnTimestampFromText('[UTCDate "2026.11.20"]\n[UTCTime "18:30:00"]\n\n1. e4 e5')).toBe(Date.parse('2026-11-20T18:30:00Z'));
    expect(new Date(pgnTimestampFromText('[Date "1858.??.??"]\n\n1. e4')).getUTCFullYear()).toBe(1858);
    expect(pgnTimestampFromText('[Event "x"]\n\n1. e4')).toBe(0);
  });
});
