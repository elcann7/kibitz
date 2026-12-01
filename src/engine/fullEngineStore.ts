/**
 * On-demand downloader & persistent Cache Storage manager for the optional
 * Full NNUE Stockfish 19 WASM binary (~99 MB).
 *
 * Users on the default Fast mode never download this file. Users who opt into
 * Deep mode download only the binary matching their browser's threading capability
 * (multi-thread or single-thread) once, and it stays cached offline.
 */
function isMultiThreadSupported(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);
}

export const FULL_SF_CACHE_NAME = 'kibitz-stockfish-full-v1';
export const FULL_SF_VERSION = '19.0.1';

const MULTI_WASM_FILE = 'stockfish-19.wasm';
const SINGLE_WASM_FILE = 'stockfish-19-single.wasm';
const MULTI_WASM_SIZE = 99_076_105;
const SINGLE_WASM_SIZE = 99_169_054;

export type FullEngineInstallState =
  | 'checking'
  | 'not-installed'
  | 'downloading'
  | 'installed'
  | 'error';

export interface FullEngineSnapshot {
  state: FullEngineInstallState;
  /** Bytes downloaded so far during active download. */
  loadedBytes: number;
  /** Expected total bytes (~99 MB). */
  totalBytes: number;
  /** 0..100 integer progress while downloading, 100 when installed. */
  percent: number;
  /** Stored size in bytes once installed. */
  installedBytes: number | null;
  /** Error code or message when state === 'error'. */
  error: string | null;
  /** Whether the browser supports Cache Storage at all. */
  supported: boolean;
}

type SnapshotListener = (snapshot: FullEngineSnapshot) => void;

export function getFullWasmFileName(): string {
  return isMultiThreadSupported() ? MULTI_WASM_FILE : SINGLE_WASM_FILE;
}

export function getExpectedFullWasmSize(): number {
  return isMultiThreadSupported() ? MULTI_WASM_SIZE : SINGLE_WASM_SIZE;
}

export function getFullStockfishScriptUrl(): string {
  return isMultiThreadSupported()
    ? '/stockfish/stockfish-19.js'
    : '/stockfish/stockfish-19-single.js';
}

function getCacheKey(): string {
  return `/stockfish-cache/${FULL_SF_VERSION}/${getFullWasmFileName()}`;
}

function getCandidateUrls(): string[] {
  const file = getFullWasmFileName();
  // Try local origin first (works in dev/preview or self-hosted deployments),
  // then fall back to unpkg (which serves application/wasm with CORP: cross-origin).
  return [
    `/stockfish/${file}`,
    `https://unpkg.com/stockfish@${FULL_SF_VERSION}/bin/${file}`,
  ];
}

function isCacheStorageAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.caches !== 'undefined';
}

function hasWasmMagic(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x61 &&
    bytes[2] === 0x73 &&
    bytes[3] === 0x6d
  );
}

class FullEngineStore {
  private snapshot: FullEngineSnapshot = {
    state: isCacheStorageAvailable() ? 'checking' : 'not-installed',
    loadedBytes: 0,
    totalBytes: getExpectedFullWasmSize(),
    percent: 0,
    installedBytes: null,
    error: null,
    supported: isCacheStorageAvailable(),
  };

  private listeners = new Set<SnapshotListener>();
  private checkPromise: Promise<boolean> | null = null;
  private downloadAbort: AbortController | null = null;
  private downloadPromise: Promise<boolean> | null = null;

  public getSnapshot(): FullEngineSnapshot {
    return { ...this.snapshot };
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    if (this.snapshot.state === 'checking') {
      void this.checkInstalled();
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private update(patch: Partial<FullEngineSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public async checkInstalled(): Promise<boolean> {
    if (!isCacheStorageAvailable()) {
      this.update({ state: 'not-installed', supported: false, installedBytes: null, percent: 0 });
      return false;
    }
    if (this.snapshot.state === 'downloading') {
      return false;
    }
    if (this.checkPromise) return this.checkPromise;

    this.checkPromise = (async () => {
      try {
        const cache = await window.caches.open(FULL_SF_CACHE_NAME);
        const match = await cache.match(getCacheKey());
        if (match) {
          const lenHeader = Number(match.headers.get('Content-Length') ?? '0');
          const size = Number.isFinite(lenHeader) && lenHeader > 0 ? lenHeader : getExpectedFullWasmSize();
          this.update({
            state: 'installed',
            loadedBytes: size,
            totalBytes: size,
            percent: 100,
            installedBytes: size,
            error: null,
          });
          return true;
        }
        this.update({
          state: 'not-installed',
          loadedBytes: 0,
          totalBytes: getExpectedFullWasmSize(),
          percent: 0,
          installedBytes: null,
          error: null,
        });
        return false;
      } catch {
        this.update({
          state: 'not-installed',
          loadedBytes: 0,
          totalBytes: getExpectedFullWasmSize(),
          percent: 0,
          installedBytes: null,
        });
        return false;
      } finally {
        this.checkPromise = null;
      }
    })();

    return this.checkPromise;
  }

  public async isInstalled(): Promise<boolean> {
    if (this.snapshot.state === 'installed') return true;
    return this.checkInstalled();
  }

  /**
   * Returns a fresh same-origin `blob:` URL pointing to the cached Full Stockfish 19
   * WASM binary, or `null` if not installed. Caller should revoke the URL when the
   * worker using it is terminated.
   */
  public async createWasmBlobUrl(): Promise<string | null> {
    if (!isCacheStorageAvailable()) return null;
    try {
      const cache = await window.caches.open(FULL_SF_CACHE_NAME);
      const match = await cache.match(getCacheKey());
      if (!match) return null;
      const buf = await match.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (!hasWasmMagic(bytes)) {
        await cache.delete(getCacheKey());
        this.update({ state: 'not-installed', installedBytes: null, percent: 0 });
        return null;
      }
      const blob = new Blob([bytes], { type: 'application/wasm' });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }

  /**
   * Downloads the Full Stockfish 19 WASM binary with live byte progress and stores it
   * in Browser Cache Storage. Returns true on success, false if cancelled or failed.
   */
  public download(): Promise<boolean> {
    if (!isCacheStorageAvailable()) {
      this.update({ state: 'error', error: 'storage-unsupported' });
      return Promise.resolve(false);
    }
    if (this.snapshot.state === 'installed') {
      return Promise.resolve(true);
    }
    if (this.downloadPromise) {
      return this.downloadPromise;
    }

    const controller = new AbortController();
    this.downloadAbort = controller;
    const expectedTotal = getExpectedFullWasmSize();

    this.update({
      state: 'downloading',
      loadedBytes: 0,
      totalBytes: expectedTotal,
      percent: 0,
      error: null,
    });

    this.downloadPromise = (async () => {
      try {
        const urls = getCandidateUrls();
        let lastError: string | null = null;

        for (const url of urls) {
          if (controller.signal.aborted) {
            this.update({
              state: 'not-installed',
              loadedBytes: 0,
              totalBytes: expectedTotal,
              percent: 0,
              error: null,
            });
            return false;
          }

          try {
            const res = await fetch(url, {
              signal: controller.signal,
              mode: url.startsWith('http') ? 'cors' : 'same-origin',
            });
            if (!res.ok) {
              lastError = `HTTP ${res.status}`;
              continue;
            }
            const ct = (res.headers.get('Content-Type') ?? '').toLowerCase();
            // Reject SPA HTML rewrites when local static file does not exist
            if (ct.includes('text/html')) {
              lastError = 'Not hosted locally';
              continue;
            }

            const headerLen = Number(res.headers.get('Content-Length') ?? '0');
            const total =
              Number.isFinite(headerLen) && headerLen > 10_000_000
                ? headerLen
                : expectedTotal;

            const chunks: Uint8Array[] = [];
            let loaded = 0;
            let lastEmitAt = 0;

            if (res.body) {
              const reader = res.body.getReader();
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value) {
                  // Fail fast on the first chunk if it's not a real WASM module
                  if (chunks.length === 0 && value.byteLength >= 4 && !hasWasmMagic(value)) {
                    await reader.cancel();
                    throw new Error('Invalid WASM header');
                  }
                  chunks.push(value);
                  loaded += value.byteLength;
                  const now = Date.now();
                  if (now - lastEmitAt >= 120 || loaded >= total) {
                    lastEmitAt = now;
                    const pct = Math.min(99, Math.round((loaded / Math.max(total, 1)) * 100));
                    this.update({
                      state: 'downloading',
                      loadedBytes: loaded,
                      totalBytes: Math.max(total, loaded),
                      percent: pct,
                    });
                  }
                }
              }
            } else {
              const buf = new Uint8Array(await res.arrayBuffer());
              chunks.push(buf);
              loaded = buf.byteLength;
            }

            const fullBytes = new Uint8Array(loaded);
            let offset = 0;
            for (const c of chunks) {
              fullBytes.set(c, offset);
              offset += c.byteLength;
            }

            if (!hasWasmMagic(fullBytes) || fullBytes.byteLength < 10_000_000) {
              lastError = 'Invalid WASM payload';
              continue;
            }

            // Persist in Cache Storage
            const cache = await window.caches.open(FULL_SF_CACHE_NAME);
            const blob = new Blob([fullBytes], { type: 'application/wasm' });
            await cache.put(
              getCacheKey(),
              new Response(blob, {
                status: 200,
                headers: {
                  'Content-Type': 'application/wasm',
                  'Content-Length': String(fullBytes.byteLength),
                },
              }),
            );

            // Ask browser politely not to evict the downloaded engine under storage pressure
            try {
              if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
                await navigator.storage.persist();
              }
            } catch {
              // Optional best-effort
            }

            this.update({
              state: 'installed',
              loadedBytes: fullBytes.byteLength,
              totalBytes: fullBytes.byteLength,
              percent: 100,
              installedBytes: fullBytes.byteLength,
              error: null,
            });
            return true;
          } catch (err) {
            if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
              this.update({
                state: 'not-installed',
                loadedBytes: 0,
                totalBytes: expectedTotal,
                percent: 0,
                error: null,
              });
              return false;
            }
            lastError = err instanceof Error ? err.message : 'Download failed';
          }
        }

        this.update({
          state: 'error',
          loadedBytes: 0,
          totalBytes: expectedTotal,
          percent: 0,
          error: lastError ?? 'Download failed',
        });
        return false;
      } finally {
        this.downloadAbort = null;
        this.downloadPromise = null;
      }
    })();

    return this.downloadPromise;
  }

  public cancelDownload(): void {
    if (this.downloadAbort) {
      this.downloadAbort.abort();
    }
  }

  public async remove(): Promise<void> {
    this.cancelDownload();
    if (isCacheStorageAvailable()) {
      try {
        await window.caches.delete(FULL_SF_CACHE_NAME);
      } catch {
        // Ignore storage error
      }
    }
    this.update({
      state: 'not-installed',
      loadedBytes: 0,
      totalBytes: getExpectedFullWasmSize(),
      percent: 0,
      installedBytes: null,
      error: null,
    });
  }
}

export const fullEngineStore = new FullEngineStore();
