import { syncLichessGames } from './lichess';
import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { analysisQueue } from '../engine/analysisQueue';
import {
  abortActiveSync,
  syncAccountNow,
  wasRecentlySynced,
} from './syncCoordinator';

const BASE_POLL_MS = 20_000;
const MAX_BACKOFF_MS = 300_000;

/**
 * Global coordinator mounted in App:
 * - Resumes any interrupted/queued game analyses on startup.
 * - Polls chess.com every 20s while document is visible (Page Visibility API).
 * - Uses serial requests and exponential backoff on HTTP 429 / 404.
 */
export function useChessComPoller() {
  const initialized = useAppStore((s) => s.initialized);
  const username = useAppStore((s) => s.settings.username);
  const setSyncStatus = useAppStore((s) => s.setSyncStatus);

  const backoffMsRef = useRef(BASE_POLL_MS);
  const timerRef = useRef<number | null>(null);

  // Resume pending analyses on app boot
  useEffect(() => {
    if (!initialized) return;
    void analysisQueue.resumePending();
  }, [initialized]);

  // Poll every 20s while visible
  useEffect(() => {
    if (!initialized) return;
    const trimmed = username.trim();

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    clearTimer();
    backoffMsRef.current = BASE_POLL_MS;

    if (!trimmed) {
      abortActiveSync();
      setSyncStatus('idle', null, null);
      return;
    }

    let disposed = false;

    const scheduleNext = () => {
      clearTimer();
      if (disposed || document.hidden) return;
      timerRef.current = window.setTimeout(() => {
        void tick(false);
      }, backoffMsRef.current);
    };

    const tick = async (initialForEffect: boolean) => {
      if (disposed || document.hidden) return;

      // Avoid double-fetching if Settings/ConnectAccountForm just synced this exact username
      if (initialForEffect && wasRecentlySynced(trimmed, 3_000)) {
        backoffMsRef.current = BASE_POLL_MS;
        scheduleNext();
        return;
      }

      const outcome = await syncAccountNow(trimmed);
      if (disposed || outcome.aborted) return;

      if (outcome.ok) {
        backoffMsRef.current = BASE_POLL_MS;
      } else if (outcome.rateLimited) {
        backoffMsRef.current = outcome.retryAfterSec
          ? Math.min(MAX_BACKOFF_MS, Math.max(BASE_POLL_MS, outcome.retryAfterSec * 1000))
          : Math.min(MAX_BACKOFF_MS, backoffMsRef.current * 2);
      } else if (outcome.notFound) {
        // Stop aggressive polling for nonexistent usernames
        backoffMsRef.current = MAX_BACKOFF_MS;
      } else {
        backoffMsRef.current = Math.min(MAX_BACKOFF_MS, backoffMsRef.current * 2);
      }

      scheduleNext();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimer();
      } else if (!disposed) {
        void tick(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (!document.hidden) {
      void tick(true);
    }

    return () => {
      disposed = true;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [initialized, username, setSyncStatus]);
}

const LICHESS_POLL_MS = 60_000;

/** Polls the optional Lichess account every minute while the tab is visible. */
export function useLichessSync(): void {
  const lichessUsername = useAppStore((st) => st.settings.lichessUsername ?? '');
  const initialized = useAppStore((st) => st.initialized);
  const hydrate = useAppStore((st) => st.hydrate);
  useEffect(() => {
    const name = lichessUsername.trim();
    if (!initialized || !name) return;
    let disposed = false;
    let timer: number | null = null;
    const controller = new AbortController();
    const tick = async () => {
      if (disposed) return;
      if (!document.hidden) {
        try {
          const res = await syncLichessGames(name, controller.signal);
          if (res.imported > 0) await hydrate();
        } catch {
          // network or 404: try again on the next tick
        }
      }
      if (!disposed) timer = window.setTimeout(() => void tick(), LICHESS_POLL_MS);
    };
    void tick();
    return () => {
      disposed = true;
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [hydrate, initialized, lichessUsername]);
}
