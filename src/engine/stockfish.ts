import { Chess } from 'chess.js';
import { db } from '../db';
import { sideToMove } from './winprob';
import { positionTimeCapMs } from './resources';
import { fullEngineStore, getFullStockfishScriptUrl } from './fullEngineStore';
import type { Color, EngineLine, PositionEval, Score } from './types';
import type { EngineVariant } from '../types/models';

export interface ParsedUciInfo {
  depth: number;
  multipv: number;
  score: Score;
  pv: string[];
  isBound: boolean;
}

/**
 * Parses a single UCI `info` line, converting the score to WHITE's point of view
 * (negating when `turn === 'b'`). Returns null if the line lacks depth, score, or pv.
 */
export function parseUciInfoLine(line: string, turn: Color): ParsedUciInfo | null {
  if (!line.startsWith('info ')) return null;
  const depthMatch = line.match(/\bdepth\s+(\d+)\b/);
  const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)\b/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);
  if (!depthMatch || !scoreMatch || !pvMatch) return null;

  const depth = Number(depthMatch[1]);
  const scoreKind = scoreMatch[1] as 'cp' | 'mate';
  const rawVal = Number(scoreMatch[2]);
  if (!Number.isFinite(depth) || !Number.isFinite(rawVal)) return null;

  const multipvMatch = line.match(/\bmultipv\s+(\d+)\b/);
  const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
  const isBound = /\b(upperbound|lowerbound)\b/.test(line);

  // UCI reports scores from the side-to-move's perspective; convert to White POV.
  const sign = turn === 'b' ? -1 : 1;
  const score: Score = {
    type: scoreKind,
    value: rawVal === 0 ? 0 : rawVal * sign,
  };

  const pv = pvMatch[1]!
    .trim()
    .split(/\s+/)
    .filter((tok) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(tok));
  if (pv.length === 0) return null;

  return { depth, multipv, score, pv, isBound };
}

/**
 * Checks whether a FEN is terminal (checkmate, stalemate, or draw by rule).
 * Terminal positions must never be sent to Stockfish.
 */
export function detectTerminalPosition(fen: string): PositionEval | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    return { fen, depth: 0, lines: [], terminal: 'checkmate' };
  }
  if (chess.isStalemate()) {
    return { fen, depth: 0, lines: [], terminal: 'stalemate' };
  }
  if (chess.isDraw()) {
    return { fen, depth: 0, lines: [], terminal: 'draw' };
  }
  return null;
}

/**
 * Selects the final MultiPV lines from collected UCI info lines:
 * prefers exact scores at the highest completed depth that has MultiPV 1.
 */
export function buildPositionEvalFromInfos(
  fen: string,
  requestedDepth: number,
  multiPv: number,
  infos: readonly ParsedUciInfo[],
  bestMoveFallback: string | null,
): PositionEval {
  const exactByDepth = new Map<number, Map<number, EngineLine>>();
  const anyByDepth = new Map<number, Map<number, EngineLine>>();

  for (const info of infos) {
    const line: EngineLine = {
      uci: info.pv[0]!,
      score: info.score,
      pv: info.pv,
    };

    let anyMap = anyByDepth.get(info.depth);
    if (!anyMap) {
      anyMap = new Map();
      anyByDepth.set(info.depth, anyMap);
    }
    anyMap.set(info.multipv, line);

    if (!info.isBound) {
      let exactMap = exactByDepth.get(info.depth);
      if (!exactMap) {
        exactMap = new Map();
        exactByDepth.set(info.depth, exactMap);
      }
      exactMap.set(info.multipv, line);
    }
  }

  const pickBestDepthMap = (
    source: Map<number, Map<number, EngineLine>>,
    requireAllPvs: boolean,
  ): { depth: number; map: Map<number, EngineLine> } | null => {
    const depths = [...source.keys()].sort((a, b) => b - a);
    for (const d of depths) {
      const m = source.get(d)!;
      if (!m.has(1)) continue;
      if (requireAllPvs && m.size < multiPv) continue;
      return { depth: d, map: m };
    }
    return null;
  };

  // Prefer the highest depth where all requested MultiPV lines finished exact,
  // avoiding depth mismatches between lines[0] and lines[1] when cut by movetime.
  const chosen =
    (multiPv > 1 ? pickBestDepthMap(exactByDepth, true) : null) ??
    pickBestDepthMap(exactByDepth, false) ??
    (multiPv > 1 ? pickBestDepthMap(anyByDepth, true) : null) ??
    pickBestDepthMap(anyByDepth, false);

  let finalDepth = requestedDepth;
  const lines: EngineLine[] = [];

  if (chosen) {
    finalDepth = chosen.depth;
    const indices = [...chosen.map.keys()].sort((a, b) => a - b).slice(0, multiPv);
    for (const idx of indices) {
      const item = chosen.map.get(idx);
      if (item) lines.push(item);
    }

    // If MultiPV > 1 and the highest depth only emitted multipv 1 (e.g. early mate cutoff),
    // borrow multipv 2 from the highest earlier depth that had a distinct move.
    if (multiPv > 1 && lines.length < multiPv) {
      const depths = [...exactByDepth.keys()].sort((a, b) => b - a);
      for (const d of depths) {
        if (d >= chosen.depth) continue;
        const prevMap = exactByDepth.get(d);
        const second = prevMap?.get(2);
        if (second && second.uci !== lines[0]?.uci) {
          lines.push(second);
          break;
        }
      }
    }
  } else if (bestMoveFallback && bestMoveFallback !== '(none)') {
    lines.push({
      uci: bestMoveFallback,
      score: { type: 'cp', value: 0 },
      pv: [bestMoveFallback],
    });
  }

  return {
    fen,
    depth: finalDepth,
    lines,
  };
}

export function isMultiThreadSupported(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);
}

/** Extra time after the movetime cap before a silent search is treated as dead. */
const SEARCH_GRACE_MS = 8000;

/** Stockfish rejected the position (it only accepts material reachable in a real game). */
export class UnsupportedPositionError extends Error {
  constructor(line: string) {
    super(line.replace(/^info string\s*/, ''));
    this.name = 'UnsupportedPositionError';
  }
}

export function getStockfishScriptUrl(): string {
  return isMultiThreadSupported()
    ? '/stockfish/stockfish-19-lite.js'
    : '/stockfish/stockfish-19-lite-single.js';
}

export interface EvaluateOptions {
  depth: number;
  threads?: number;
  multiPv?: number;
  useCache?: boolean;
  timeCapMs?: number;
  variant?: EngineVariant;
  signal?: AbortSignal;
}

class AbortError extends Error {
  constructor(message = 'Engine evaluation aborted') {
    super(message);
    this.name = 'AbortError';
  }
}

interface QueuedTask {
  fen: string;
  depth: number;
  threads: number;
  multiPv: number;
  useCache: boolean;
  timeCapMs?: number;
  variant: EngineVariant;
  signal?: AbortSignal;
  resolve: (value: PositionEval) => void;
  reject: (err: unknown) => void;
}

const IDLE_TERMINATE_MS = 60_000;
const HASH_MB_LITE = 64;
const HASH_MB_FULL = 128;
/** Upper bound for one position during game analysis (ms). */
export const POSITION_TIME_CAP_MS = 500;

/**
 * Stockfish 19 Web Worker wrapper with UCI handshake, MultiPV 2, Dexie evalCache,
 * serial request queue, cancellation, and automatic idle termination.
 * Supports both built-in Lite (~1.7 MB) and optional user-downloaded Full (~99 MB) builds.
 */
export class StockfishEngine {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private configuredThreads = 1;
  private configuredMultiPv = 2;
  private configuredVariant: EngineVariant = 'lite';
  private activeBlobUrl: string | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private queue: QueuedTask[] = [];
  private activeTask: QueuedTask | null = null;
  private lineListener: ((line: string) => void) | null = null;
  private idleTimeoutMs: number;

  constructor(idleTimeoutMs = IDLE_TERMINATE_MS) {
    this.idleTimeoutMs = idleTimeoutMs;
  }

  public evaluate(fen: string, options: EvaluateOptions): Promise<PositionEval> {
    const {
      depth,
      threads = 1,
      multiPv = 2,
      useCache = true,
      timeCapMs,
      variant = 'lite',
      signal,
    } = options;

    if (signal?.aborted) {
      return Promise.reject(new AbortError());
    }

    const terminal = detectTerminalPosition(fen);
    if (terminal) {
      return Promise.resolve(terminal);
    }

    return new Promise<PositionEval>((resolve, reject) => {
      const task: QueuedTask = {
        fen,
        depth,
        threads: Math.max(1, threads),
        multiPv: Math.max(1, multiPv),
        useCache,
        timeCapMs,
        variant,
        signal,
        resolve,
        reject,
      };

      if (signal) {
        const onAbort = () => {
          const idx = this.queue.indexOf(task);
          if (idx >= 0) {
            this.queue.splice(idx, 1);
            reject(new AbortError());
          } else if (this.activeTask === task) {
            this.send('stop');
          }
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.queue.push(task);
      void this.pump();
    });
  }

  public cancelAll(): void {
    while (this.queue.length > 0) {
      const task = this.queue.shift()!;
      task.reject(new AbortError());
    }
    if (this.activeTask && this.worker) {
      this.send('stop');
    }
  }

  private releaseBlobUrl(): void {
    if (this.activeBlobUrl) {
      try {
        URL.revokeObjectURL(this.activeBlobUrl);
      } catch {
        // Ignore revoke failures
      }
      this.activeBlobUrl = null;
    }
  }

  /** Drops a broken worker without failing queued tasks; the next task boots a fresh one. */
  private restartWorker(): void {
    this.lineListener = null;
    this.readyPromise = null;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.releaseBlobUrl();
  }

  public terminate(): void {
    this.terminateWithReason(new AbortError('Engine terminated'));
  }

  private terminateWithReason(reason: Error): void {
    this.clearIdleTimer();
    const pending = [...this.queue];
    this.queue = [];
    for (const task of pending) {
      task.reject(reason);
    }
    if (this.activeTask) {
      const running = this.activeTask;
      this.activeTask = null;
      running.reject(reason);
    }
    this.lineListener = null;
    this.readyPromise = null;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.releaseBlobUrl();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleTerminate(): void {
    this.clearIdleTimer();
    if (this.idleTimeoutMs <= 0) return;
    this.idleTimer = setTimeout(() => {
      if (!this.activeTask && this.queue.length === 0) {
        this.terminate();
      }
    }, this.idleTimeoutMs);
  }

  private send(command: string): void {
    this.worker?.postMessage(command);
  }

  private async ensureWorker(
    threads: number,
    multiPv: number,
    requestedVariant: EngineVariant,
  ): Promise<EngineVariant> {
    this.clearIdleTimer();
    const targetThreads = isMultiThreadSupported() ? Math.max(1, threads) : 1;

    // Resolve actual variant: only use 'full' if its cached WASM binary is actually available.
    let blobUrlForFull: string | null = null;
    let effectiveVariant: EngineVariant = requestedVariant;
    if (requestedVariant === 'full') {
      if (this.worker && this.configuredVariant === 'full') {
        effectiveVariant = 'full';
      } else {
        blobUrlForFull = await fullEngineStore.createWasmBlobUrl();
        if (!blobUrlForFull) {
          effectiveVariant = 'lite';
        }
      }
    }

    // Switch worker cleanly when changing between Lite and Full builds.
    if (this.worker && this.configuredVariant !== effectiveVariant) {
      this.restartWorker();
    }

    if (!this.worker) {
      const scriptUrl =
        effectiveVariant === 'full' && blobUrlForFull
          ? `${getFullStockfishScriptUrl()}#${encodeURIComponent(blobUrlForFull)}`
          : getStockfishScriptUrl();
      const worker = new Worker(scriptUrl);
      this.worker = worker;
      this.activeBlobUrl = effectiveVariant === 'full' ? blobUrlForFull : null;
      this.configuredThreads = targetThreads;
      this.configuredMultiPv = multiPv;
      this.configuredVariant = effectiveVariant;

      worker.onmessage = (event: MessageEvent<unknown>) => {
        const raw = typeof event.data === 'string' ? event.data : String(event.data ?? '');
        const lines = raw.split(/\r?\n/);
        for (const l of lines) {
          const trimmed = l.trim();
          if (trimmed && this.lineListener) {
            this.lineListener(trimmed);
          }
        }
      };

      worker.onerror = (err) => {
        const message = err.message || 'Stockfish worker error';
        this.terminateWithReason(new Error(message));
      };

      const hashMb = effectiveVariant === 'full' ? HASH_MB_FULL : HASH_MB_LITE;
      this.readyPromise = (async () => {
        await this.sendAndWait('uci', (l) => l === 'uciok');
        if (isMultiThreadSupported()) {
          this.send(`setoption name Threads value ${targetThreads}`);
        }
        this.send(`setoption name Hash value ${hashMb}`);
        this.send(`setoption name MultiPV value ${multiPv}`);
        await this.sendAndWait('isready', (l) => l === 'readyok');
      })();

      await this.readyPromise;
      return effectiveVariant;
    }

    if (blobUrlForFull) {
      try {
        URL.revokeObjectURL(blobUrlForFull);
      } catch {
        // Ignore
      }
    }

    if (this.readyPromise) {
      await this.readyPromise;
    }

    let optionsChanged = false;
    if (isMultiThreadSupported() && this.configuredThreads !== targetThreads) {
      this.send(`setoption name Threads value ${targetThreads}`);
      this.configuredThreads = targetThreads;
      optionsChanged = true;
    }
    if (this.configuredMultiPv !== multiPv) {
      this.send(`setoption name MultiPV value ${multiPv}`);
      this.configuredMultiPv = multiPv;
      optionsChanged = true;
    }
    if (optionsChanged) {
      await this.sendAndWait('isready', (l) => l === 'readyok');
    }
    return this.configuredVariant;
  }

  private sendAndWait(command: string, predicate: (line: string) => boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('Stockfish worker is not running'));
        return;
      }
      this.lineListener = (line) => {
        if (predicate(line)) {
          this.lineListener = null;
          resolve();
        }
      };
      this.send(command);
    });
  }

  private async pump(): Promise<void> {
    if (this.activeTask) return;
    const task = this.queue.shift();
    if (!task) {
      this.scheduleIdleTerminate();
      return;
    }

    if (task.signal?.aborted) {
      task.reject(new AbortError());
      void this.pump();
      return;
    }

    this.activeTask = task;

    try {
      const result = await this.runTask(task);
      if (this.activeTask === task) {
        this.activeTask = null;
        if (task.signal?.aborted) {
          task.reject(new AbortError());
        } else {
          task.resolve(result);
        }
      }
    } catch (err) {
      if (this.activeTask === task) {
        this.activeTask = null;
        task.reject(err);
      }
    } finally {
      void this.pump();
    }
  }

  private async runTask(task: QueuedTask): Promise<PositionEval> {
    // 1. Check Dexie evalCache first (never satisfy a 'full' request from a 'lite' cache entry)
    if (task.useCache) {
      try {
        const cached = await db.evalCache.get(task.fen);
        const cachedVariant: EngineVariant = cached?.variant ?? 'lite';
        const variantOk = task.variant === 'lite' || cachedVariant === 'full';
        if (cached && variantOk && cached.depth >= task.depth) {
          const legalCount = new Chess(task.fen).moves().length;
          const expectedLines = Math.min(task.multiPv, legalCount);
          if (cached.eval.terminal || cached.eval.lines.length >= expectedLines) {
            return cached.eval;
          }
        }
      } catch {
        // Ignore IndexedDB cache read failure and compute directly
      }
    }

    if (task.signal?.aborted) {
      throw new AbortError();
    }

    // 2. Ensure worker is booted and configured
    const actualVariant = await this.ensureWorker(task.threads, task.multiPv, task.variant);

    if (task.signal?.aborted) {
      throw new AbortError();
    }

    // 3. Execute UCI search
    const turn = sideToMove(task.fen);
    const infos: ParsedUciInfo[] = [];

    const capMs = task.timeCapMs ?? positionTimeCapMs(task.depth, actualVariant);
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    const bestMove = await new Promise<string | null>((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('Stockfish worker terminated'));
        return;
      }
      // Never wait forever: a search that has not answered well after its time cap is dead.
      watchdog = setTimeout(() => {
        this.lineListener = null;
        reject(new Error('Stockfish did not answer'));
        this.restartWorker();
      }, capMs + SEARCH_GRACE_MS);
      this.lineListener = (line) => {
        // Stockfish refuses some positions (e.g. more promoted pieces than missing pawns:
        // "Unsupported position. Too many pieces for WHITE") and then never sends bestmove.
        if (line.includes('CRITICAL ERROR') || line.includes('Unsupported position')) {
          this.lineListener = null;
          if (watchdog) clearTimeout(watchdog);
          reject(new UnsupportedPositionError(line));
          this.restartWorker();
          return;
        }
        if (line.startsWith('info ')) {
          const parsed = parseUciInfoLine(line, turn);
          if (parsed) infos.push(parsed);
          return;
        }
        if (line.startsWith('bestmove ')) {
          this.lineListener = null;
          if (watchdog) clearTimeout(watchdog);
          const match = line.match(/^bestmove\s+(\S+)/);
          resolve(match?.[1] ?? null);
        }
      };

      this.send(`position fen ${task.fen}`);
      // Depth target with a depth-scaled per-position time cap: whichever comes first.
      this.send(`go depth ${task.depth} movetime ${capMs}`);
    });

    if (task.signal?.aborted) {
      throw new AbortError();
    }

    const positionEval = buildPositionEvalFromInfos(
      task.fen,
      task.depth,
      task.multiPv,
      infos,
      bestMove,
    );

    // 4. Write to Dexie evalCache (Full always outranks Lite; never let Lite overwrite Full)
    if (task.useCache) {
      try {
        const existing = await db.evalCache.get(task.fen);
        const existingVariant: EngineVariant = existing?.variant ?? 'lite';
        const upgradesVariant = actualVariant === 'full' && existingVariant === 'lite';
        const downgradesVariant = actualVariant === 'lite' && existingVariant === 'full';
        const shouldStore =
          !existing ||
          upgradesVariant ||
          (!downgradesVariant &&
            (positionEval.depth > existing.depth ||
              (positionEval.depth === existing.depth &&
                positionEval.lines.length > existing.eval.lines.length)));
        if (shouldStore) {
          await db.evalCache.put({
            fen: task.fen,
            depth: positionEval.depth,
            eval: positionEval,
            variant: actualVariant,
            updatedAt: Date.now(),
          });
        }
      } catch {
        // Ignore cache write errors
      }
    }

    return positionEval;
  }
}

/** Shared singleton engine for background game analysis. */
export const analysisEngine = new StockfishEngine(60_000);

/** Dedicated short-lived engine for interactive Retry checks in Review. */
export const quickCheckEngine = new StockfishEngine(15_000);

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    analysisEngine.terminate();
    quickCheckEngine.terminate();
  });
}
