/**
 * Accuracy, following Lichess (lila: `AccuracyPercent`).
 *
 * Move accuracy from the mover's win% drop:
 *   acc = 103.1668 * exp(-0.04354 * (winBefore - winAfter)) - 3.1669 (+1 uncertainty bonus)
 * Game accuracy per side = mean of
 *   - a volatility-weighted mean (windows of the win% curve; calm positions weigh less), and
 *   - the harmonic mean (punishes single disasters).
 */
import type { Color } from './types';

export function moveAccuracy(winBefore: number, winAfter: number): number {
  const diff = Math.max(0, winBefore - winAfter);
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * diff) - 3.166924740191411;
  // Lichess adds +1 as an uncertainty bonus for imperfect analysis.
  return clamp(raw + 1, 0, 100);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function stdDev(xs: number[]): number {
  if (xs.length === 0) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length;
  return Math.sqrt(v);
}

function weightedMean(pairs: Array<[number, number]>): number {
  const w = pairs.reduce((a, [, wt]) => a + wt, 0);
  if (w === 0) return 0;
  return pairs.reduce((a, [x, wt]) => a + x * wt, 0) / w;
}

function harmonicMean(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = xs.reduce((a, x) => a + 1 / Math.max(x, 1e-3), 0);
  return xs.length / s;
}

export interface GameAccuracy {
  white: number | null;
  black: number | null;
  /** Per-ply accuracy (0..100) for the side that made the ply. */
  perPly: number[];
}

/**
 * @param winsWhite win% for White of every position in the game, starting with the
 *   initial position: length = plies + 1.
 * @param firstMover colour that made the first ply (usually 'w'; differs for games
 *   starting from a custom FEN).
 */
export function gameAccuracy(winsWhite: number[], firstMover: Color = 'w'): GameAccuracy {
  const plies = winsWhite.length - 1;
  if (plies < 1) return { white: null, black: null, perPly: [] };

  const windowSize = clamp(Math.floor(plies / 10), 2, 8);
  // Sliding windows over the win% curve; the first windows are padded so that
  // every ply gets one window.
  const windows: number[][] = [];
  const head = winsWhite.slice(0, windowSize);
  for (let i = 0; i < Math.min(windowSize, winsWhite.length) - 2; i++) windows.push(head);
  for (let i = 0; i + windowSize <= winsWhite.length; i++) windows.push(winsWhite.slice(i, i + windowSize));
  while (windows.length < plies) windows.push(winsWhite.slice(-windowSize));
  const weights = windows.slice(0, plies).map((w) => clamp(stdDev(w), 0.5, 12));

  const perPly: number[] = [];
  const byColor: Record<Color, { pairs: Array<[number, number]>; accs: number[] }> = {
    w: { pairs: [], accs: [] },
    b: { pairs: [], accs: [] },
  };
  for (let i = 0; i < plies; i++) {
    const mover: Color = (i % 2 === 0) === (firstMover === 'w') ? 'w' : 'b';
    const before = winsWhite[i] ?? 50;
    const after = winsWhite[i + 1] ?? 50;
    const wb = mover === 'w' ? before : 100 - before;
    const wa = mover === 'w' ? after : 100 - after;
    const acc = moveAccuracy(wb, wa);
    perPly.push(acc);
    byColor[mover].pairs.push([acc, weights[i] ?? 1]);
    byColor[mover].accs.push(acc);
  }

  const side = (c: Color): number | null => {
    const d = byColor[c];
    if (d.accs.length === 0) return null;
    return (weightedMean(d.pairs) + harmonicMean(d.accs)) / 2;
  };
  return { white: side('w'), black: side('b'), perPly };
}
