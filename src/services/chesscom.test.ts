import { describe, expect, it } from 'vitest';
import { mapChessComGameToRecord, type ChessComApiGame } from './chesscom';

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
});
