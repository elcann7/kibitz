import { loadSettings, saveSettingsPatch } from '../db';
import { useAppStore } from '../store/useAppStore';
import { addRecentUsername } from './accountGames';
import { ChessComApiError, syncChessComGames, type SyncResult } from './chesscom';

export interface AccountSyncOutcome {
  ok: boolean;
  result?: SyncResult;
  status?: number;
  notFound?: boolean;
  rateLimited?: boolean;
  retryAfterSec?: number;
  aborted?: boolean;
  error?: string;
}

let syncSeq = 0;
let activeController: AbortController | null = null;
let lastSuccess: { username: string; at: number } | null = null;

/**
 * Returns true if a sync for `username` already succeeded within `windowMs`.
 */
export function wasRecentlySynced(username: string, windowMs = 3_000): boolean {
  const norm = username.trim().toLowerCase();
  if (!norm || !lastSuccess) return false;
  return lastSuccess.username === norm && Date.now() - lastSuccess.at < windowMs;
}

/**
 * Cancels any in-flight sync request cleanly.
 */
export function abortActiveSync(): void {
  syncSeq += 1;
  activeController?.abort();
  activeController = null;
}

/**
 * Runs a chess.com sync for `usernameRaw`, aborting any previous in-flight request so
 * rapid username switches are never dropped by a stale lock.
 */
export async function syncAccountNow(
  usernameRaw: string,
  options?: { forceFullInitial?: boolean },
): Promise<AccountSyncOutcome> {
  const cleaned = usernameRaw.trim();
  const { setSyncStatus, hydrate } = useAppStore.getState();

  if (!cleaned) {
    abortActiveSync();
    setSyncStatus('idle', null, null);
    return { ok: true };
  }

  // Abort any prior request and claim the latest sequence number
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  const seq = ++syncSeq;

  setSyncStatus('checking', undefined, null);

  try {
    const res = await syncChessComGames(cleaned, {
      forceFullInitial: options?.forceFullInitial,
      signal: controller.signal,
    });

    if (seq !== syncSeq || controller.signal.aborted) {
      return { ok: false, aborted: true };
    }

    // Record valid username in recentUsernames
    const currentSettings = await loadSettings();
    const nextRecent = addRecentUsername(currentSettings.recentUsernames, cleaned);
    await saveSettingsPatch({ recentUsernames: nextRecent });

    lastSuccess = { username: cleaned.toLowerCase(), at: Date.now() };
    await hydrate();

    if (seq === syncSeq) {
      setSyncStatus('idle', Date.now(), null);
    }

    return { ok: true, result: res };
  } catch (err) {
    if (seq !== syncSeq || controller.signal.aborted) {
      return { ok: false, aborted: true };
    }

    if (err instanceof ChessComApiError) {
      if (err.status === 404) {
        setSyncStatus('error', undefined, '404');
        return {
          ok: false,
          status: 404,
          notFound: true,
          error: '404',
        };
      }
      if (err.status === 429) {
        setSyncStatus('error', undefined, '429');
        return {
          ok: false,
          status: 429,
          rateLimited: true,
          retryAfterSec: err.retryAfterSec,
          error: '429',
        };
      }
      setSyncStatus('error', undefined, String(err.status));
      return { ok: false, status: err.status, error: err.message };
    }

    const msg = err instanceof Error ? err.message : 'Sync failed';
    setSyncStatus('error', undefined, msg);
    return { ok: false, error: msg };
  } finally {
    if (activeController === controller) {
      activeController = null;
    }
  }
}

/**
 * Switches the active chess.com account (from Settings, Connect form, or quick-switcher)
 * and immediately triggers a full initial sync of the new account.
 */
export async function switchAndSyncAccount(
  usernameRaw: string,
): Promise<AccountSyncOutcome> {
  const cleaned = usernameRaw.trim();
  const store = useAppStore.getState();
  const prevNorm = store.settings.username.trim().toLowerCase();
  const nextNorm = cleaned.toLowerCase();
  const changedAccount = nextNorm !== prevNorm;

  if (!cleaned) {
    abortActiveSync();
    await store.updateSettings({
      username: '',
      chessComRapidRating: undefined,
      chessComBlitzRating: undefined,
      chessComStatsFetchedAt: undefined,
      chessComStatsUsername: undefined,
    });
    store.setSyncStatus('idle', null, null);
    return { ok: true };
  }

  // Persist username & clear stale cached ratings from the previous account immediately
  await store.updateSettings({
    username: cleaned,
    ...(changedAccount
      ? {
          accountConnectedAt: Date.now(),
          accountConnectedUsername: nextNorm,
          chessComRapidRating: undefined,
          chessComBlitzRating: undefined,
          chessComStatsFetchedAt: undefined,
          chessComStatsUsername: undefined,
        }
      : {}),
  });

  // Immediately sync the new account (forceFullInitial fetches current + previous month)
  return syncAccountNow(cleaned, { forceFullInitial: true });
}
