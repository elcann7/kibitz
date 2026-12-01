/**
 * Keeps game analysis polite to the user's machine (lead-owned).
 *
 * Stockfish runs in every visitor's browser, so the cost lands on their CPU.
 * - Analysis waits while the Kibitz tab is hidden (e.g. the user is playing on
 *   chess.com in another tab) and resumes when the tab is shown again.
 * - Phones and small CPUs get one thread and a shorter time per position.
 * - Positions already analysed deeply on the Lichess cloud (mostly openings)
 *   are fetched instead of computed.
 */
import { Chess } from 'chess.js';
import type { EngineLine, PositionEval, Score } from './types';
import type { EngineVariant } from '../types/models';

function isSmallDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  if (nav.userAgentData?.mobile) return true;
  if (/Mobi|Android|iPhone|iPad/i.test(nav.userAgent)) return true;
  return (nav.hardwareConcurrency ?? 4) <= 4;
}

/** Threads actually used: the setting, but always leaving cores free for the rest of the machine. */
export function effectiveThreads(setting: number): number {
  if (isSmallDevice()) return 1;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
  return Math.max(1, Math.min(setting, cores - 2));
}

/**
 * Time cap for one position during game analysis (ms), scaled by target depth and
 * engine variant so choosing Depth 18/20 or Full Stockfish 19 actually reaches the
 * requested depth instead of cutting off prematurely at 500 ms.
 */
export function positionTimeCapMs(depth = 16, variant: EngineVariant = 'lite'): number {
  const small = isSmallDevice();
  if (variant === 'full') {
    if (depth >= 22) return small ? 7000 : 11000;
    if (depth >= 20) return small ? 5500 : 8000;
    if (depth >= 18) return small ? 3200 : 4800;
    return small ? 1800 : 2600;
  }
  if (depth >= 22) return small ? 3000 : 4500;
  if (depth >= 20) return small ? 2400 : 3800;
  if (depth >= 18) return small ? 1400 : 2000;
  if (depth >= 16) return small ? 650 : 950;
  return small ? 350 : 500;
}

/** Resolves when the page is visible; rejects with AbortError if the signal fires while waiting. */
export function waitUntilVisible(signal?: AbortSignal): Promise<void> {
  if (typeof document === 'undefined' || document.visibilityState === 'visible') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      document.removeEventListener('visibilitychange', onChange);
      signal?.removeEventListener('abort', onAbort);
    };
    const onChange = () => {
      if (document.visibilityState === 'visible') {
        done();
        resolve();
      }
    };
    const onAbort = () => {
      done();
      reject(new DOMException('Analysis cancelled', 'AbortError'));
    };
    document.addEventListener('visibilitychange', onChange);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

interface CloudPv {
  moves: string;
  cp?: number;
  mate?: number;
}

/** Only ask the cloud for early positions; deep middlegames are almost never stored. */
export const CLOUD_MAX_PLY = 24;
const CLOUD_MIN_DEPTH = 18;

/**
 * Lichess cloud evaluation (https://lichess.org/api#tag/Analysis). Returns null when the
 * position is not in the cloud, on any error, or when the stored search is too shallow.
 * Lichess scores are from White's point of view, which matches our Score type.
 */
export async function cloudEval(fen: string, multiPv: number, signal?: AbortSignal): Promise<PositionEval | null> {
  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
    const res = await fetch(url, { signal, mode: 'cors', headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as { depth?: number; pvs?: CloudPv[] };
    if (!data.pvs?.length || (data.depth ?? 0) < CLOUD_MIN_DEPTH) return null;
    const lines: EngineLine[] = [];
    for (const pv of data.pvs) {
      const moves = pv.moves.split(' ').filter(Boolean);
      if (!moves[0]) continue;
      const score: Score = pv.mate !== undefined ? { type: 'mate', value: pv.mate } : { type: 'cp', value: pv.cp ?? 0 };
      lines.push({ uci: moves[0], score, pv: moves });
    }
    if (lines.length === 0) return null;
    if (multiPv > 1 && lines.length < multiPv) {
      try {
        if (new Chess(fen).moves().length >= multiPv) return null;
      } catch {
        // Ignore invalid FEN check and fall through
      }
    }
    return { fen, depth: data.depth ?? CLOUD_MIN_DEPTH, lines };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return null;
  }
}
