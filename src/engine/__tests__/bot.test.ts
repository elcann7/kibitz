import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, chooseBotMove, type BotEvaluate } from '../bot';

const byRating = (r: number) => BOT_LEVELS.find((l) => l.rating === r)!;

// Fake engine: best line e7e5 (+20 for White), second d7d5 (+60), third a7a6 (+200).
const fakeEval: BotEvaluate = async (fen) => ({
  fen,
  depth: 10,
  lines: [
    { uci: 'e7e5', score: { type: 'cp', value: 20 }, pv: ['e7e5'] },
    { uci: 'd7d5', score: { type: 'cp', value: 60 }, pv: ['d7d5'] },
    { uci: 'a7a6', score: { type: 'cp', value: 200 }, pv: ['a7a6'] },
  ],
});

const afterE4 = (() => {
  const c = new Chess();
  c.move('e4');
  return c.fen();
})();

describe('bots', () => {
  it('max level always plays the engine move', async () => {
    for (let i = 0; i < 5; i++) expect(await chooseBotMove(afterE4, byRating(3500), fakeEval)).toBe('e7e5');
  });

  it('weak bots spread their choices, strong bots mostly play the best move', async () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const count = async (rating: number) => {
      let best = 0;
      for (let i = 0; i < 300; i++) if ((await chooseBotMove(afterE4, byRating(rating), fakeEval, rnd)) === 'e7e5') best++;
      return best / 300;
    };
    const weak = await count(400);
    const strong = await count(2000);
    expect(strong).toBeGreaterThan(0.9);
    expect(weak).toBeLessThan(0.75);
  });

  it('takes a mate in one above beginner level', async () => {
    // Black to move: Qh4# after 1.f3 e5 2.g4
    const c = new Chess();
    c.move('f3');
    c.move('e5');
    c.move('g4');
    const mv = await chooseBotMove(c.fen(), byRating(600), fakeEval, () => 0.99);
    expect(mv).toBe('d8h4');
  });

  it('always returns a legal move', async () => {
    const mv = await chooseBotMove(afterE4, byRating(250), fakeEval, () => 0.01);
    const c = new Chess(afterE4);
    expect(() => c.move({ from: mv.slice(0, 2), to: mv.slice(2, 4) })).not.toThrow();
  });
});
