import { useCallback, useEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { analysisQueue } from '../engine/analysisQueue';
import { ChessComApiError, syncChessComGames, type SyncResult } from './chesscom';

const BASE_POLL_MS = 20_000;
const MAX_BACKOFF_MS = 300_000;

/**
 * Global coordinator mounted in App:
 * - Resumes any interrupted/queued game analyses on startup.
 * - Polls chess.com every 20s while document is visible (Page Visibility API).
 * - Uses serial requests and exponential backoff on HTTP 429.
 */
export function useChessComPoller() {
  const initialized = useAppStore((s) => s.initialized);
  const username = useAppStore((s) => s.settings.username);
  const setSyncStatus = useAppStore((s) => s.setSyncStatus);
  const hydrate = useAppStore((s) => s.hydrate);

  const inFlightRef = useRef(false);
  const backoffMsRef = useRef(BASE_POLL_MS);
  const timerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const runSyncOnce = useCallback(
    async (user: string, forceFullInitial = false): Promise<SyncResult | null> => {
      const trimmed = user.trim();
      if (!trimmed || inFlightRef.current) return null;

      inFlightRef.current = true;
      const controller = new AbortController();
      abortRef.current = controller;
      setSyncStatus('checking', undefined, null);

      try {
        const res = await syncChessComGames(trimmed, {
          forceFullInitial,
          signal: controller.signal,
        });
        await hydrate();
        backoffMsRef.current = BASE_POLL_MS;
        setSyncStatus('idle', Date.now(), null);
        return res;
      } catch (err) {
        if (controller.signal.aborted) {
          setSyncStatus('idle', undefined, null);
          return null;
        }
        if (err instanceof ChessComApiError) {
          if (err.status === 429) {
            const nextDelay = err.retryAfterSec
              ? Math.min(MAX_BACKOFF_MS, Math.max(BASE_POLL_MS, err.retryAfterSec * 1000))
              : Math.min(MAX_BACKOFF_MS, backoffMsRef.current * 2);
            backoffMsRef.current = nextDelay;
            setSyncStatus('error', undefined, '429');
            return null;
          }
          if (err.status === 404) {
            // Stop aggressive polling for nonexistent usernames
            backoffMsRef.current = MAX_BACKOFF_MS;
            setSyncStatus('error', undefined, '404');
            return null;
          }
        }
        backoffMsRef.current = Math.min(MAX_BACKOFF_MS, backoffMsRef.current * 2);
        setSyncStatus(
          'error',
          undefined,
          err instanceof Error ? err.message : 'Sync failed',
        );
        return null;
      } finally {
        inFlightRef.current = false;
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [hydrate, setSyncStatus],
  );

  // Resume pending analyses on app boot
  useEffect(() => {
    if (!initialized) return;
    void analysisQueue.resumePending();
  }, [initialized]);

  // Poll every 20s while visible
  useEffect(() => {
    if (!initialized) return;
    const trimmed = username.trim();
    clearTimer();
    abortRef.current?.abort();
    backoffMsRef.current = BASE_POLL_MS;

    if (!trimmed) {
      setSyncStatus('idle', null, null);
      return;
    }

    let disposed = false;

    const scheduleNext = () => {
      clearTimer();
      if (disposed || document.hidden) return;
      timerRef.current = window.setTimeout(() => {
        void tick();
      }, backoffMsRef.current);
    };

    const tick = async () => {
      if (disposed || document.hidden) return;
      await runSyncOnce(trimmed);
      scheduleNext();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimer();
      } else if (!disposed) {
        void tick();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (!document.hidden) {
      void tick();
    }

    return () => {
      disposed = true;
      clearTimer();
      abortRef.current?.abort();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [initialized, username, clearTimer, runSyncOnce, setSyncStatus]);

  return { runSyncOnce };
}
