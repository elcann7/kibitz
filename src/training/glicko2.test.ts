import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PUZZLE_RATING,
  DEFAULT_PUZZLE_RD,
  DEFAULT_PUZZLE_VOL,
  updatePuzzleRating,
  type GlickoPlayer,
} from './glicko2';

const starter: GlickoPlayer = {
  rating: DEFAULT_PUZZLE_RATING,
  rd: DEFAULT_PUZZLE_RD,
  vol: DEFAULT_PUZZLE_VOL,
};

describe('Glicko-2 puzzle rating', () => {
  it('increases rating and lowers RD on a win', () => {
    const res = updatePuzzleRating(starter, 1200, true);
    expect(res.rating).toBeGreaterThan(starter.rating);
    expect(res.delta).toBeGreaterThan(0);
    expect(res.rd).toBeLessThan(starter.rd);
    expect(res.vol).toBeGreaterThan(0);
    expect(Number.isFinite(res.vol)).toBe(true);
  });

  it('decreases rating and lowers RD on a loss', () => {
    const res = updatePuzzleRating(starter, 1200, false);
    expect(res.rating).toBeLessThan(starter.rating);
    expect(res.delta).toBeLessThan(0);
    expect(res.rd).toBeLessThan(starter.rd);
  });

  it('rewards solving a harder puzzle more than an easier puzzle', () => {
    const established: GlickoPlayer = { rating: 1000, rd: 120, vol: 0.06 };
    const vsEasy = updatePuzzleRating(established, 800, true);
    const vsHard = updatePuzzleRating(established, 1300, true);
    expect(vsHard.delta).toBeGreaterThan(vsEasy.delta);
  });

  it('penalises failing an easier puzzle more than failing a harder puzzle', () => {
    const established: GlickoPlayer = { rating: 1000, rd: 120, vol: 0.06 };
    const vsEasy = updatePuzzleRating(established, 800, false);
    const vsHard = updatePuzzleRating(established, 1300, false);
    expect(vsEasy.delta).toBeLessThan(vsHard.delta);
  });

  it('treats an assisted (hinted) puzzle as a 0.5 Glicko-2 result', () => {
    const player: GlickoPlayer = { rating: 1000, rd: 150, vol: 0.06 };
    const win = updatePuzzleRating(player, 1000, 'solved');
    const assisted = updatePuzzleRating(player, 1000, 'assisted');
    const halfScore = updatePuzzleRating(player, 1000, 0.5);
    const loss = updatePuzzleRating(player, 1000, 'failed');

    expect(assisted.rating).toBe(halfScore.rating);
    expect(assisted.delta).toBe(0);
    expect(assisted.rating).toBeLessThan(win.rating);
    expect(assisted.rating).toBeGreaterThan(loss.rating);

    // Against a much easier puzzle, assisted (0.5) drops rating slightly
    const vsEasy = updatePuzzleRating(player, 700, 'assisted');
    expect(vsEasy.delta).toBeLessThan(0);
    // Against a much harder puzzle, assisted (0.5) gains slightly but less than a win
    const vsHardWin = updatePuzzleRating(player, 1300, 'solved');
    const vsHardAssisted = updatePuzzleRating(player, 1300, 'assisted');
    expect(vsHardAssisted.delta).toBeGreaterThan(0);
    expect(vsHardAssisted.delta).toBeLessThan(vsHardWin.delta);
  });

  it('stays numerically stable across long winning and losing streaks', () => {
    let player: GlickoPlayer = { ...starter };
    for (let i = 0; i < 30; i += 1) {
      player = updatePuzzleRating(player, player.rating + 50, i % 3 !== 0);
      expect(Number.isFinite(player.rating)).toBe(true);
      expect(Number.isFinite(player.rd)).toBe(true);
      expect(Number.isFinite(player.vol)).toBe(true);
      expect(player.rd).toBeGreaterThanOrEqual(30);
      expect(player.rd).toBeLessThanOrEqual(350);
      expect(player.vol).toBeGreaterThan(0);
    }
    expect(player.rd).toBeLessThan(120);
  });
});
