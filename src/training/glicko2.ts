/**
 * Glicko-2 rating system for Kibitz puzzle ratings.
 * Implements Mark Glickman's Glicko-2 specification (2013/2022) with
 * single-puzzle period updates against opponent RD = 75.
 */

import type { PuzzleAttemptResult } from '../types/models';

export const DEFAULT_PUZZLE_RATING = 1200;
export const DEFAULT_PUZZLE_RD = 350;
export const DEFAULT_PUZZLE_VOL = 0.06;
export const PUZZLE_OPPONENT_RD = 75;

const GLICKO2_SCALE = 173.7178;
const GLICKO2_BASE = 1500;
const SYSTEM_TAU = 0.5;
const CONVERGENCE_EPSILON = 0.000001;
const MIN_RATING = 100;
const MAX_RATING = 3200;
const MIN_RD = 30;
const MAX_RD = 350;
const MIN_VOL = 0.01;
const MAX_VOL = 0.5;

export interface GlickoPlayer {
  rating: number;
  rd: number;
  vol: number;
}

export interface GlickoUpdateOptions {
  /** Legacy flag: when true with a boolean solve, maps score to 0.5 ('assisted'). */
  hinted?: boolean;
  /** Opponent (puzzle) rating deviation; defaults to 75. */
  opponentRd?: number;
  /** System constant tau; defaults to 0.5. */
  tau?: number;
}

export type GlickoScoreInput = boolean | number | PuzzleAttemptResult;

function resolveGlickoScore(outcome: GlickoScoreInput, hinted?: boolean): number {
  if (typeof outcome === 'number') {
    return Math.max(0, Math.min(1, outcome));
  }
  if (typeof outcome === 'string') {
    if (outcome === 'solved') return 1;
    if (outcome === 'assisted') return 0.5;
    return 0;
  }
  if (!outcome) return 0;
  return hinted ? 0.5 : 1;
}

export interface GlickoUpdateResult extends GlickoPlayer {
  /** Signed rating change (rounded to integer on returned rating). */
  delta: number;
}

function toMu(rating: number): number {
  return (rating - GLICKO2_BASE) / GLICKO2_SCALE;
}

function fromMu(mu: number): number {
  return mu * GLICKO2_SCALE + GLICKO2_BASE;
}

function toPhi(rd: number): number {
  return rd / GLICKO2_SCALE;
}

function fromPhi(phi: number): number {
  return phi * GLICKO2_SCALE;
}

function g(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function expectedScore(mu: number, muOpp: number, phiOpp: number): number {
  return 1 / (1 + Math.exp(-g(phiOpp) * (mu - muOpp)));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Step 5 of Glicko-2: Illinois algorithm to find the new log-volatility `A`
 * solving f(x) = 0.
 */
function computeNewVolatility(
  sigma: number,
  phi: number,
  v: number,
  delta: number,
  tau: number,
): number {
  const a = Math.log(sigma * sigma);
  const deltaSq = delta * delta;
  const phiSq = phi * phi;
  const tauSq = tau * tau;

  const f = (x: number): number => {
    const ex = Math.exp(x);
    const denom = phiSq + v + ex;
    const term1 = (ex * (deltaSq - phiSq - v - ex)) / (2 * denom * denom);
    const term2 = (x - a) / tauSq;
    return term1 - term2;
  };

  let A = a;
  let B: number;
  if (deltaSq > phiSq + v) {
    B = Math.log(deltaSq - phiSq - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0 && k < 100) {
      k += 1;
    }
    B = a - k * tau;
  }

  let fA = f(A);
  let fB = f(B);

  let iterations = 0;
  while (Math.abs(B - A) > CONVERGENCE_EPSILON && iterations < 100) {
    iterations += 1;
    const denom = fB - fA;
    if (denom === 0 || !Number.isFinite(denom)) break;
    const C = A + ((A - B) * fA) / denom;
    const fC = f(C);

    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }

  const nextSigma = Math.exp(A / 2);
  if (!Number.isFinite(nextSigma)) return sigma;
  return clamp(nextSigma, MIN_VOL, MAX_VOL);
}

/**
 * Updates a player's Glicko-2 puzzle rating after one puzzle attempt.
 *
 * - Opponent is the puzzle at `puzzleRating` with RD = 75 (default).
 * - 'solved' / true -> score 1, 'assisted' / 0.5 / hinted -> score 0.5, 'failed' / false -> score 0.
 */
export function updatePuzzleRating(
  player: GlickoPlayer,
  puzzleRating: number,
  outcome: GlickoScoreInput,
  options: GlickoUpdateOptions = {},
): GlickoUpdateResult {
  const opponentRd = options.opponentRd ?? PUZZLE_OPPONENT_RD;
  const tau = options.tau ?? SYSTEM_TAU;

  const currentRating = Number.isFinite(player.rating) ? player.rating : DEFAULT_PUZZLE_RATING;
  const currentRd = clamp(
    Number.isFinite(player.rd) ? player.rd : DEFAULT_PUZZLE_RD,
    MIN_RD,
    MAX_RD,
  );
  const currentVol = clamp(
    Number.isFinite(player.vol) && player.vol > 0 ? player.vol : DEFAULT_PUZZLE_VOL,
    MIN_VOL,
    MAX_VOL,
  );

  // Step 2: Convert to Glicko-2 scale
  const mu = toMu(currentRating);
  const phi = toPhi(currentRd);
  const muOpp = toMu(puzzleRating);
  const phiOpp = toPhi(opponentRd);

  // Step 3: Estimated variance v
  const gOpp = g(phiOpp);
  const E = expectedScore(mu, muOpp, phiOpp);
  const v = 1 / (gOpp * gOpp * E * (1 - E));

  // Step 4: Estimated improvement delta
  const score = resolveGlickoScore(outcome, options.hinted);
  const delta = v * gOpp * (score - E);

  // Step 5: New volatility sigma'
  const sigmaPrime = computeNewVolatility(currentVol, phi, v, delta, tau);

  // Step 6: Pre-rating period RD phi*
  const phiStar = Math.sqrt(phi * phi + sigmaPrime * sigmaPrime);

  // Step 7: New RD phi' and rating mu'
  const phiPrime = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muPrime = mu + phiPrime * phiPrime * gOpp * (score - E);

  // Step 8: Convert back to original Glicko scale
  const rawNextRating = fromMu(muPrime);

  const nextRating = Math.round(clamp(rawNextRating, MIN_RATING, MAX_RATING));
  const nextRd = Math.round(clamp(fromPhi(phiPrime), MIN_RD, MAX_RD) * 10) / 10;

  return {
    rating: nextRating,
    rd: nextRd,
    vol: Math.round(sigmaPrime * 100000) / 100000,
    delta: nextRating - Math.round(currentRating),
  };
}
