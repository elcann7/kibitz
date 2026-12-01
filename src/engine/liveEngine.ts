import { Chess } from 'chess.js';
import {
  detectTerminalPosition,
  getStockfishScriptUrl,
  isMultiThreadSupported,
  parseUciInfoLine,
} from './stockfish';
import { formatScore, positionWinWhite, sideToMove } from './winprob';
import { effectiveThreads } from './resources';
import { fullEngineStore, getFullStockfishScriptUrl } from './fullEngineStore';
import type { Color, EngineLine, PositionEval, Score } from './types';
import type { EngineVariant } from '../types/models';

export const LIVE_MULTI_PV = 3;
export const LIVE_MAX_DEPTH = 22;
export const LIVE_MAX_TIME_MS = 8_000;
export const LIVE_THROTTLE_MS = 200; // ~5 updates per second
const LIVE_HASH_MB_LITE = 64;
const LIVE_HASH_MB_FULL = 128;

export interface LiveStartOptions {
  threads?: number;
  multiPv?: number;
  maxDepth?: number;
  maxTimeMs?: number;
  variant?: EngineVariant;
  onUpdate: (evalSnap: PositionEval, isFinal: boolean) => void;
}

export interface PvSanMove {
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  showNumber: boolean;
}

/**
 * Converts up to `maxMoves` UCI moves from a PV starting at `fen` into
 * structured SAN tokens with move numbers for figurine display.
 */
export function pvUciToSanList(
  fen: string,
  pv: readonly string[],
  maxMoves = 6,
): PvSanMove[] {
  const out: PvSanMove[] = [];
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return out;
  }

  for (let i = 0; i < Math.min(pv.length, maxMoves); i += 1) {
    const uci = pv[i];
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? uci[4] : undefined;
    const moveNumber = chess.moveNumber();
    const color = chess.turn();
    let applied;
    try {
      applied = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
    } catch {
      break;
    }
    if (!applied) break;
    out.push({
      moveNumber,
      color,
      san: applied.san,
      uci: `${applied.from}${applied.to}${applied.promotion ?? ''}`,
      showNumber: i === 0 || color === 'w',
    });
  }

  return out;
}

export interface EvalChipDisplay {
  text: string;
  side: 'white' | 'black' | 'equal';
}

/** Formats a single Score (White POV) for an eval chip. */
export function formatScoreChip(score: Score): EvalChipDisplay {
  const text = formatScore(score);
  if (score.type === 'mate') {
    return {
      text,
      side: score.value > 0 ? 'white' : score.value < 0 ? 'black' : 'equal',
    };
  }
  const side = score.value >= 15 ? 'white' : score.value <= -15 ? 'black' : 'equal';
  return { text, side };
}

/** Formats a PositionEval for the coach/eval chip. */
export function formatPositionEvalChip(pe: PositionEval | null): EvalChipDisplay {
  if (!pe) return { text: '0.00', side: 'equal' };
  if (pe.terminal === 'checkmate') {
    const winW = positionWinWhite(pe);
    return { text: '#', side: winW >= 50 ? 'white' : 'black' };
  }
  if (pe.terminal === 'stalemate' || pe.terminal === 'draw') {
    return { text: '0.00', side: 'equal' };
  }
  const best = pe.lines[0];
  if (!best) return { text: '0.00', side: 'equal' };
  return formatScoreChip(best.score);
}

/**
 * Builds a clean PositionEval snapshot from accumulated per-depth MultiPV maps.
 * Prefers the highest depth that has MultiPV 1 exact; fills missing secondary
 * lines from the highest earlier depth so MultiPV 3 lines stay stable while deepening.
 */
export function buildStreamingPositionEval(
  fen: string,
  multiPv: number,
  exactByDepth: Map<number, Map<number, EngineLine>>,
  anyByDepth: Map<number, Map<number, EngineLine>>,
): PositionEval | null {
  const pickBest = (
    source: Map<number, Map<number, EngineLine>>,
  ): { depth: number; map: Map<number, EngineLine> } | null => {
    const depths = [...source.keys()].sort((a, b) => b - a);
    for (const d of depths) {
      const m = source.get(d)!;
      if (m.has(1)) return { depth: d, map: m };
    }
    return null;
  };

  const chosen = pickBest(exactByDepth) ?? pickBest(anyByDepth);
  if (!chosen) return null;

  const lines: EngineLine[] = [];
  const seenUci = new Set<string>();

  const indices = [...chosen.map.keys()].sort((a, b) => a - b).slice(0, multiPv);
  for (const idx of indices) {
    const item = chosen.map.get(idx);
    if (item && !seenUci.has(item.uci)) {
      lines.push(item);
      seenUci.add(item.uci);
    }
  }

  // Borrow missing MultiPV slots from the closest completed earlier depth to avoid flickering
  if (lines.length < multiPv) {
    const depths = [...exactByDepth.keys()].sort((a, b) => b - a);
    for (const d of depths) {
      if (d >= chosen.depth) continue;
      const prevMap = exactByDepth.get(d);
      if (!prevMap) continue;
      for (let pvIdx = 1; pvIdx <= multiPv && lines.length < multiPv; pvIdx += 1) {
        const candidate = prevMap.get(pvIdx);
        if (candidate && !seenUci.has(candidate.uci)) {
          lines.push(candidate);
          seenUci.add(candidate.uci);
        }
      }
      if (lines.length >= multiPv) break;
    }
  }

  return {
    fen,
    depth: chosen.depth,
    lines,
  };
}

interface ActiveSearch {
  requestId: number;
  fen: string;
  turn: Color;
  multiPv: number;
  maxDepth: number;
  maxTimeMs: number;
  expectedLines: number;
  onUpdate: (evalSnap: PositionEval, isFinal: boolean) => void;
  exactByDepth: Map<number, Map<number, EngineLine>>;
  anyByDepth: Map<number, Map<number, EngineLine>>;
  lastEmitAt: number;
  throttleTimer: ReturnType<typeof setTimeout> | null;
  stopTimer: ReturnType<typeof setTimeout> | null;
  stopSent: boolean;
}

interface PendingStart {
  requestId: number;
  fen: string;
  threads: number;
  multiPv: number;
  maxDepth: number;
  maxTimeMs: number;
  variant: EngineVariant;
  expectedLines: number;
  onUpdate: (evalSnap: PositionEval, isFinal: boolean) => void;
}

/**
 * Separate live-analysis Stockfish Web Worker for Review free variations and
 * optional Engine lines toggle. Never shares a worker with the background analysisQueue.
 *
 * Streams `go infinite` with MultiPV 3, throttled to ~5 updates/sec, stopping
 * automatically at depth 22 or after 8 s, and restarting cleanly on every new position.
 */
export class LiveStockfishEngine {
  private worker: Worker | null = null;
  private state: 'idle' | 'booting' | 'searching' | 'stopping' = 'idle';
  private configuredThreads = 1;
  private configuredMultiPv = LIVE_MULTI_PV;
  private configuredVariant: EngineVariant = 'lite';
  private activeBlobUrl: string | null = null;
  private bootGeneration = 0;
  private requestCounter = 0;
  private active: ActiveSearch | null = null;
  private pending: PendingStart | null = null;
  private initStage: 'none' | 'uci' | 'ready' = 'none';

  public start(fen: string, options: LiveStartOptions): void {
    const requestId = ++this.requestCounter;
    const multiPv = Math.max(1, options.multiPv ?? LIVE_MULTI_PV);
    const maxDepth = options.maxDepth ?? LIVE_MAX_DEPTH;
    const maxTimeMs = options.maxTimeMs ?? LIVE_MAX_TIME_MS;
    const threads = Math.max(1, options.threads ?? 1);
    const variant: EngineVariant = options.variant ?? 'lite';

    // Terminal positions resolve immediately without sending to Stockfish
    const terminal = detectTerminalPosition(fen);
    if (terminal) {
      this.stop();
      queueMicrotask(() => {
        if (requestId === this.requestCounter) {
          options.onUpdate(terminal, true);
        }
      });
      return;
    }

    let legalCount = 0;
    try {
      legalCount = new Chess(fen).moves().length;
    } catch {
      return;
    }

    const nextPending: PendingStart = {
      requestId,
      fen,
      threads,
      multiPv,
      maxDepth,
      maxTimeMs,
      variant,
      expectedLines: Math.max(1, Math.min(multiPv, legalCount)),
      onUpdate: options.onUpdate,
    };

    // If switching between Lite and Full Stockfish, reboot the worker cleanly.
    if (this.worker && this.configuredVariant !== variant) {
      this.terminate();
    }

    if (!this.worker && this.state !== 'booting') {
      this.pending = nextPending;
      void this.bootWorker(threads, multiPv, variant);
      return;
    }

    if (this.state === 'booting') {
      this.pending = nextPending;
      return;
    }

    if (this.state === 'searching') {
      this.clearSearchTimers(this.active);
      this.active = null;
      this.pending = nextPending;
      this.state = 'stopping';
      this.send('stop');
      return;
    }

    if (this.state === 'stopping') {
      this.pending = nextPending;
      return;
    }

    // Idle and ready
    this.launchSearch(nextPending);
  }

  public stop(): void {
    this.pending = null;
    if (this.active) {
      this.clearSearchTimers(this.active);
      this.active = null;
    }
    if (this.state === 'searching' && this.worker) {
      this.state = 'stopping';
      this.send('stop');
    }
  }

  public terminate(): void {
    this.bootGeneration += 1;
    this.pending = null;
    if (this.active) {
      this.clearSearchTimers(this.active);
      this.active = null;
    }
    this.state = 'idle';
    this.initStage = 'none';
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.activeBlobUrl) {
      try {
        URL.revokeObjectURL(this.activeBlobUrl);
      } catch {
        // Ignore
      }
      this.activeBlobUrl = null;
    }
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private clearSearchTimers(search: ActiveSearch | null): void {
    if (!search) return;
    if (search.throttleTimer !== null) {
      clearTimeout(search.throttleTimer);
      search.throttleTimer = null;
    }
    if (search.stopTimer !== null) {
      clearTimeout(search.stopTimer);
      search.stopTimer = null;
    }
  }

  private async bootWorker(
    threads: number,
    multiPv: number,
    requestedVariant: EngineVariant,
  ): Promise<void> {
    const gen = ++this.bootGeneration;
    this.state = 'booting';
    this.initStage = 'uci';

    let blobUrl: string | null = null;
    let effectiveVariant: EngineVariant = requestedVariant;
    if (requestedVariant === 'full') {
      blobUrl = await fullEngineStore.createWasmBlobUrl();
      if (!blobUrl) effectiveVariant = 'lite';
    }

    if (gen !== this.bootGeneration) {
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore
        }
      }
      return;
    }

    const targetThreads = isMultiThreadSupported() ? effectiveThreads(Math.max(1, threads)) : 1;
    const scriptUrl =
      effectiveVariant === 'full' && blobUrl
        ? `${getFullStockfishScriptUrl()}#${encodeURIComponent(blobUrl)}`
        : getStockfishScriptUrl();
    const worker = new Worker(scriptUrl);
    this.worker = worker;
    this.activeBlobUrl = effectiveVariant === 'full' ? blobUrl : null;
    this.configuredThreads = targetThreads;
    this.configuredMultiPv = multiPv;
    this.configuredVariant = effectiveVariant;

    worker.onmessage = (event: MessageEvent<unknown>) => {
      if (this.worker !== worker) return;
      const raw = typeof event.data === 'string' ? event.data : String(event.data ?? '');
      const lines = raw.split(/\r?\n/);
      for (const l of lines) {
        const trimmed = l.trim();
        if (trimmed) this.handleLine(trimmed);
      }
    };

    worker.onerror = () => {
      if (this.worker !== worker) return;
      this.terminate();
    };

    this.send('uci');
  }

  private handleLine(line: string): void {
    if (this.state === 'booting') {
      if (this.initStage === 'uci' && line === 'uciok') {
        if (isMultiThreadSupported()) {
          this.send(`setoption name Threads value ${this.configuredThreads}`);
        }
        const hashMb =
          this.configuredVariant === 'full' ? LIVE_HASH_MB_FULL : LIVE_HASH_MB_LITE;
        this.send(`setoption name Hash value ${hashMb}`);
        this.send(`setoption name MultiPV value ${this.configuredMultiPv}`);
        this.initStage = 'ready';
        this.send('isready');
        return;
      }
      if (this.initStage === 'ready' && line === 'readyok') {
        this.initStage = 'none';
        this.state = 'idle';
        const next = this.pending;
        this.pending = null;
        if (next) {
          this.launchSearch(next);
        }
      }
      return;
    }

    if (this.state === 'stopping') {
      if (line.startsWith('bestmove ')) {
        this.state = 'idle';
        const next = this.pending;
        this.pending = null;
        if (next) {
          this.launchSearch(next);
        }
      }
      return;
    }

    if (this.state === 'searching' && this.active) {
      const search = this.active;

      if (line.startsWith('info ')) {
        const parsed = parseUciInfoLine(line, search.turn);
        if (!parsed) return;

        const engineLine: EngineLine = {
          uci: parsed.pv[0]!,
          score: parsed.score,
          pv: parsed.pv,
        };

        let anyMap = search.anyByDepth.get(parsed.depth);
        if (!anyMap) {
          anyMap = new Map();
          search.anyByDepth.set(parsed.depth, anyMap);
        }
        anyMap.set(parsed.multipv, engineLine);

        if (!parsed.isBound) {
          let exactMap = search.exactByDepth.get(parsed.depth);
          if (!exactMap) {
            exactMap = new Map();
            search.exactByDepth.set(parsed.depth, exactMap);
          }
          exactMap.set(parsed.multipv, engineLine);
        }

        // Stop automatically when reaching maxDepth with all MultiPV lines (or exceeding maxDepth)
        const exactAtMax = search.exactByDepth.get(search.maxDepth);
        const reachedDepth =
          parsed.depth > search.maxDepth ||
          (parsed.depth === search.maxDepth &&
            !parsed.isBound &&
            (exactAtMax?.size ?? 0) >= search.expectedLines);

        if (reachedDepth && !search.stopSent) {
          search.stopSent = true;
          this.send('stop');
          return;
        }

        this.scheduleThrottledEmit(search);
        return;
      }

      if (line.startsWith('bestmove ')) {
        this.clearSearchTimers(search);
        this.active = null;
        this.state = 'idle';

        const finalSnap = buildStreamingPositionEval(
          search.fen,
          search.multiPv,
          search.exactByDepth,
          search.anyByDepth,
        );
        if (finalSnap && search.requestId === this.requestCounter) {
          search.onUpdate(finalSnap, true);
        }

        const next = this.pending;
        this.pending = null;
        if (next) {
          this.launchSearch(next);
        }
      }
    }
  }

  private scheduleThrottledEmit(search: ActiveSearch): void {
    const now = Date.now();
    const elapsed = now - search.lastEmitAt;

    const emitNow = () => {
      if (this.active !== search || search.requestId !== this.requestCounter) return;
      search.lastEmitAt = Date.now();
      const snap = buildStreamingPositionEval(
        search.fen,
        search.multiPv,
        search.exactByDepth,
        search.anyByDepth,
      );
      if (snap) {
        search.onUpdate(snap, false);
      }
    };

    if (search.lastEmitAt === 0 || elapsed >= LIVE_THROTTLE_MS) {
      if (search.throttleTimer !== null) {
        clearTimeout(search.throttleTimer);
        search.throttleTimer = null;
      }
      emitNow();
    } else if (search.throttleTimer === null) {
      search.throttleTimer = setTimeout(() => {
        search.throttleTimer = null;
        emitNow();
      }, LIVE_THROTTLE_MS - elapsed);
    }
  }

  private launchSearch(req: PendingStart): void {
    if (!this.worker) return;

    const targetThreads = isMultiThreadSupported() ? effectiveThreads(Math.max(1, req.threads)) : 1;
    let optionsChanged = false;
    if (isMultiThreadSupported() && this.configuredThreads !== targetThreads) {
      this.send(`setoption name Threads value ${targetThreads}`);
      this.configuredThreads = targetThreads;
      optionsChanged = true;
    }
    if (this.configuredMultiPv !== req.multiPv) {
      this.send(`setoption name MultiPV value ${req.multiPv}`);
      this.configuredMultiPv = req.multiPv;
      optionsChanged = true;
    }

    if (optionsChanged) {
      this.pending = req;
      this.state = 'booting';
      this.initStage = 'ready';
      this.send('isready');
      return;
    }

    const search: ActiveSearch = {
      requestId: req.requestId,
      fen: req.fen,
      turn: sideToMove(req.fen),
      multiPv: req.multiPv,
      maxDepth: req.maxDepth,
      maxTimeMs: req.maxTimeMs,
      expectedLines: req.expectedLines,
      onUpdate: req.onUpdate,
      exactByDepth: new Map(),
      anyByDepth: new Map(),
      lastEmitAt: 0,
      throttleTimer: null,
      stopTimer: null,
      stopSent: false,
    };

    search.stopTimer = setTimeout(() => {
      if (this.active === search && !search.stopSent) {
        search.stopSent = true;
        this.send('stop');
      }
    }, search.maxTimeMs);

    this.active = search;
    this.state = 'searching';
    this.send(`position fen ${search.fen}`);
    this.send('go infinite');
  }
}
