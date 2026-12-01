import { db, loadSettings } from '../db';
import type { EngineVariant } from '../types/models';
import { analyseGame } from './analyseGame';
import { fullEngineStore } from './fullEngineStore';
import { analysisEngine } from './stockfish';

export interface EnqueueOptions {
  bypassCache?: boolean;
  variant?: EngineVariant;
  depth?: number;
}

export interface QueueSnapshot {
  activeGameId: string | null;
  progressByGameId: Record<string, number>;
  queuedIds: string[];
}

type QueueListener = (snapshot: QueueSnapshot) => void;

class AnalysisQueueManager {
  private queue: string[] = [];
  private optionsByGameId = new Map<string, EnqueueOptions>();
  private activeGameId: string | null = null;
  private activeAbort: AbortController | null = null;
  private progressByGameId: Record<string, number> = {};
  private listeners = new Set<QueueListener>();
  private running = false;
  private bootstrapped = false;

  public getSnapshot(): QueueSnapshot {
    return {
      activeGameId: this.activeGameId,
      progressByGameId: { ...this.progressByGameId },
      queuedIds: [...this.queue],
    };
  }

  public subscribe(listener: QueueListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  /**
   * Restores any games left in 'queued' or interrupted 'analysing' status on app startup.
   */
  public async resumePending(): Promise<void> {
    if (this.bootstrapped) return;
    this.bootstrapped = true;

    const games = await db.games.toArray();
    const pending = games
      .filter((g) => g.status === 'queued' || g.status === 'analysing')
      .sort((a, b) => b.endTime - a.endTime);

    for (const game of pending) {
      if (game.status === 'analysing') {
        await db.games.update(game.id, { status: 'queued', analysisProgress: 0 });
      }
      if (!this.queue.includes(game.id) && this.activeGameId !== game.id) {
        this.queue.push(game.id);
      }
    }

    if (this.queue.length > 0) {
      this.emit();
      void this.processNext();
    }
  }

  public async enqueue(
    gameId: string,
    priority = false,
    options?: EnqueueOptions,
  ): Promise<void> {
    if (this.activeGameId === gameId) return;

    if (options) {
      this.optionsByGameId.set(gameId, options);
    }

    const existingIdx = this.queue.indexOf(gameId);
    if (existingIdx >= 0) {
      if (priority && existingIdx > 0) {
        this.queue.splice(existingIdx, 1);
        this.queue.unshift(gameId);
        this.emit();
      }
      return;
    }

    await db.games.update(gameId, {
      status: 'queued',
      analysisProgress: 0,
      analysisError: undefined,
    });

    if (priority) {
      this.queue.unshift(gameId);
    } else {
      this.queue.push(gameId);
    }

    this.emit();
    void this.processNext();
  }

  public async enqueueMany(gameIds: readonly string[]): Promise<void> {
    const toAdd: string[] = [];
    for (const gameId of gameIds) {
      if (this.activeGameId === gameId || this.queue.includes(gameId)) continue;
      toAdd.push(gameId);
    }
    if (toAdd.length === 0) return;

    await Promise.all(
      toAdd.map((id) =>
        db.games.update(id, {
          status: 'queued',
          analysisProgress: 0,
          analysisError: undefined,
        }),
      ),
    );

    this.queue.push(...toAdd);
    this.emit();
    void this.processNext();
  }

  public async cancel(gameId: string): Promise<void> {
    this.optionsByGameId.delete(gameId);
    const idx = this.queue.indexOf(gameId);
    if (idx >= 0) {
      this.queue.splice(idx, 1);
      delete this.progressByGameId[gameId];
      await db.games.update(gameId, { status: 'idle', analysisProgress: 0 });
      this.emit();
      return;
    }

    if (this.activeGameId === gameId && this.activeAbort) {
      this.activeAbort.abort();
      delete this.progressByGameId[gameId];
      await db.games.update(gameId, { status: 'idle', analysisProgress: 0 });
      this.emit();
    }
  }

  public async cancelAll(): Promise<void> {
    const affectedIds = new Set<string>(this.queue);
    if (this.activeGameId) affectedIds.add(this.activeGameId);

    this.queue = [];
    this.optionsByGameId.clear();
    if (this.activeAbort) {
      this.activeAbort.abort();
    }
    this.progressByGameId = {};
    analysisEngine.cancelAll();
    this.emit();

    // Ensure every queued or analysing game in Dexie returns to 'idle'
    const allGames = await db.games.toArray();
    for (const g of allGames) {
      if (g.status === 'queued' || g.status === 'analysing') {
        affectedIds.add(g.id);
      }
    }
    await Promise.all(
      [...affectedIds].map((id) =>
        db.games.update(id, { status: 'idle', analysisProgress: 0 }),
      ),
    );
  }

  public terminate(): void {
    void this.cancelAll();
    analysisEngine.terminate();
  }

  private async processNext(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      while (this.queue.length > 0) {
        const gameId = this.queue.shift()!;
        const itemOpts = this.optionsByGameId.get(gameId);
        this.optionsByGameId.delete(gameId);
        const game = await db.games.get(gameId);
        if (!game) continue;

        const controller = new AbortController();
        this.activeGameId = gameId;
        this.activeAbort = controller;
        this.progressByGameId[gameId] = 0;

        await db.games.update(gameId, {
          status: 'analysing',
          analysisProgress: 0,
          analysisError: undefined,
        });
        this.emit();

        try {
          const settings = await loadSettings();
          const requestedVariant: EngineVariant =
            itemOpts?.variant ?? settings.engineVariant ?? 'lite';
          const effectiveVariant: EngineVariant =
            requestedVariant === 'full' && (await fullEngineStore.isInstalled())
              ? 'full'
              : 'lite';
          const effectiveDepth =
            itemOpts?.depth ??
            (effectiveVariant === 'full'
              ? Math.max(settings.engineDepth, 18)
              : settings.engineDepth);
          let lastPersistedPct = -1;

          await analyseGame(game, {
            depth: effectiveDepth,
            threads: settings.engineThreads,
            variant: effectiveVariant,
            bypassCache: itemOpts?.bypassCache,
            signal: controller.signal,
            onProgress: (pct) => {
              this.progressByGameId[gameId] = pct;
              this.emit();
              if (pct === 100 || pct - lastPersistedPct >= 5) {
                lastPersistedPct = pct;
                void db.games.update(gameId, { analysisProgress: pct });
              }
            },
          });
        } catch (err) {
          const isAbort =
            controller.signal.aborted ||
            (err instanceof Error && err.name === 'AbortError');
          if (isAbort) {
            await db.games.update(gameId, { status: 'idle', analysisProgress: 0 });
          } else {
            const msg = err instanceof Error ? err.message : 'Analysis failed';
            await db.games.update(gameId, {
              status: 'error',
              analysisError: msg,
            });
          }
        } finally {
          delete this.progressByGameId[gameId];
          this.activeGameId = null;
          this.activeAbort = null;
          this.emit();
        }
      }
    } finally {
      this.running = false;
    }
  }
}

export const analysisQueue = new AnalysisQueueManager();
