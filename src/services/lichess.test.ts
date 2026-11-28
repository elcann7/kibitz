import { describe, expect, it } from 'vitest';
import { mapLichessGameToRecord, parseNdjson } from './lichess';

const line = JSON.stringify({
  id: 'abcd1234',
  rated: true,
  variant: 'standard',
  speed: 'blitz',
  lastMoveAt: 1764300000000,
  status: 'mate',
  winner: 'black',
  players: { white: { user: { name: 'Alice' }, rating: 1500 }, black: { user: { name: 'Bob' }, rating: 1520 } },
  clock: { initial: 180, increment: 2 },
  pgn: '[Event "Rated blitz game"]\n[White "Alice"]\n[Black "Bob"]\n\n1. f3 e5 2. g4 Qh4# 0-1',
});

describe('lichess import', () => {
  it('parses NDJSON and skips broken lines', () => {
    expect(parseNdjson(`${line}\n{broken\n\n`)).toHaveLength(1);
  });
  it('maps a game from the user perspective', () => {
    const rec = mapLichessGameToRecord(parseNdjson(line)[0]!, 'bob', false)!;
    expect(rec.id).toBe('lichess-abcd1234');
    expect(rec.source).toBe('lichess');
    expect(rec.playerColor).toBe('black');
    expect(rec.result).toBe('win');
    expect(rec.opponentUsername).toBe('Alice');
    expect(rec.timeClass).toBe('blitz');
    expect(rec.timeControl).toBe('180+2');
  });
  it('ignores variants', () => {
    const g = { ...parseNdjson(line)[0]!, variant: 'chess960' };
    expect(mapLichessGameToRecord(g, 'bob', false)).toBeNull();
  });
});
