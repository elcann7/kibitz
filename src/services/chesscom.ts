import { DB_STEP_MS, fetchWithTimeout, withTimeout } from './timeouts';
import { db, loadSettings, saveSettingsPatch } from '../db';
import { analysisQueue } from '../engine/analysisQueue';
import { parsePgnGame, inferTimeClass } from './pgn';
import type { GameRecord, GameResult, PlayerColor, TimeClass } from '../types/models';

const CHESS_COM_BASE = 'https://api.chess.com/pub';
const MAX_GAMES_PER_IMPORT = 50;

export interface ChessComPlayerSide {
  rating?: number;
  result?: string;
  username?: string;
}

export interface ChessComApiGame {
  url?: string;
  uuid?: string;
  pgn?: string;
  time_control?: string;
  end_time?: number;
  rated?: boolean;
  time_class?: string;
  rules?: string;
  eco?: string;
  white?: ChessComPlayerSide;
  black?: ChessComPlayerSide;
}

interface ChessComArchivesResponse {
  archives?: string[];
}

interface ChessComMonthResponse {
  games?: ChessComApiGame[];
}

export class ChessComApiError extends Error {
  public readonly status: number;
  public readonly retryAfterSec?: number;

  constructor(message: string, status: number, retryAfterSec?: number) {
    super(message);
    this.name = 'ChessComApiError';
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export interface SyncResult {
  importedCount: number;
  queuedIds: string[];
  totalChecked: number;
  notModified: boolean;
}

export interface ChessComStatsResponse {
  chess_rapid?: { last?: { rating?: number } };
  chess_blitz?: { last?: { rating?: number } };
  chess_bullet?: { last?: { rating?: number } };
  chess_daily?: { last?: { rating?: number } };
}

export interface ChessComPlayerRatings {
  rapid: number | null;
  blitz: number | null;
}

/**
 * Default Target rating: rapid rating rounded up to the next 100 plus 200,
 * or 1200 when unknown.
 */
export function computeDefaultTargetRating(rapidRating: number | null | undefined): number {
  if (typeof rapidRating !== 'number' || !Number.isFinite(rapidRating) || rapidRating <= 0) {
    return 1200;
  }
  const roundedUp = Math.ceil(rapidRating / 100) * 100;
  return Math.max(400, Math.min(3000, roundedUp + 200));
}

/**
 * Initial puzzle Glicko rating on first connect:
 * chess.com rapid, else blitz, else 1200; clamped to 400..2600.
 */
export function computeInitialPuzzleRating(ratings: {
  rapid?: number | null;
  blitz?: number | null;
}): number {
  const raw =
    typeof ratings.rapid === 'number' && Number.isFinite(ratings.rapid) && ratings.rapid > 0
      ? ratings.rapid
      : typeof ratings.blitz === 'number' && Number.isFinite(ratings.blitz) && ratings.blitz > 0
        ? ratings.blitz
        : 1200;
  return Math.round(Math.max(400, Math.min(2600, raw)));
}

/**
 * Fetches current rapid and blitz ratings from GET /pub/player/{u}/stats.
 */
export async function fetchChessComStats(
  usernameRaw: string,
  signal?: AbortSignal,
): Promise<ChessComPlayerRatings> {
  const username = usernameRaw.trim().toLowerCase();
  if (!username) return { rapid: null, blitz: null };

  const url = `${CHESS_COM_BASE}/player/${encodeURIComponent(username)}/stats`;
  const res = await fetchJsonConditional<ChessComStatsResponse>(url, undefined, signal);
  const rapidRaw = res.data?.chess_rapid?.last?.rating;
  const blitzRaw = res.data?.chess_blitz?.last?.rating;
  return {
    rapid: typeof rapidRaw === 'number' && Number.isFinite(rapidRaw) && rapidRaw > 0 ? rapidRaw : null,
    blitz: typeof blitzRaw === 'number' && Number.isFinite(blitzRaw) && blitzRaw > 0 ? blitzRaw : null,
  };
}

export const STATS_CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Returns true if cached chess.com stats are still fresh (< maxAgeMs old) for `usernameRaw`.
 */
export function isStatsCacheFresh(
  settings: { chessComStatsFetchedAt?: number; chessComStatsUsername?: string },
  usernameRaw: string,
  now = Date.now(),
  maxAgeMs = STATS_CACHE_TTL_MS,
): boolean {
  const norm = usernameRaw.trim().toLowerCase();
  if (!norm) return true;
  if (!settings.chessComStatsFetchedAt) return false;
  if (settings.chessComStatsUsername?.trim().toLowerCase() !== norm) return false;
  return now - settings.chessComStatsFetchedAt < maxAgeMs;
}

/**
 * Fetches player ratings from chess.com and persists:
 * - latest rapid/blitz ratings + cache timestamp
 * - default targetRating (unless user explicitly set one)
 * - initial puzzle Glicko rating (rapid, else blitz, else 1200; RD 350; clamp 400-2600)
 *   on first connect when no puzzle rating has been initialised yet.
 */
export async function syncChessComProfileRatings(
  usernameRaw: string,
  signal?: AbortSignal,
): Promise<ChessComPlayerRatings | null> {
  const username = usernameRaw.trim().toLowerCase();
  if (!username) return null;

  let ratings: ChessComPlayerRatings;
  try {
    ratings = await fetchChessComStats(username, signal);
  } catch {
    return null;
  }

  const settings = await loadSettings();
  const patch: Record<string, unknown> = {
    chessComStatsFetchedAt: Date.now(),
    chessComStatsUsername: username,
  };

  if (ratings.rapid !== null) {
    patch.chessComRapidRating = Math.round(ratings.rapid);
  }
  if (ratings.blitz !== null) {
    patch.chessComBlitzRating = Math.round(ratings.blitz);
  }
  if (!settings.targetRatingExplicit) {
    patch.targetRating = computeDefaultTargetRating(ratings.rapid);
  }

  if (!settings.puzzleRatingInitializedFor) {
    const solvedAny = await db.puzzleProgress.filter((p) => p.attempts > 0).count();
    if (solvedAny === 0) {
      patch.puzzleRating = computeInitialPuzzleRating(ratings);
      patch.puzzleRd = 350;
      patch.puzzleVol = 0.06;
    }
    patch.puzzleRatingInitializedFor = username;
  }

  if (Object.keys(patch).length > 0) {
    await saveSettingsPatch(patch);
  }

  return ratings;
}

/**
 * Refreshes GET /pub/player/{u}/stats at most once per `maxAgeMs` (default 10 min).
 * Returns true if a network refresh ran, false if served from cache.
 */
export async function refreshChessComStatsIfStale(
  usernameRaw: string,
  options?: { signal?: AbortSignal; maxAgeMs?: number },
): Promise<boolean> {
  const username = usernameRaw.trim().toLowerCase();
  if (!username) return false;

  const settings = await loadSettings();
  if (isStatsCacheFresh(settings, username, Date.now(), options?.maxAgeMs)) {
    return false;
  }

  const res = await syncChessComProfileRatings(username, options?.signal);
  return res !== null;
}

function mapTimeClass(raw: string | undefined, timeControl: string): TimeClass {
  if (raw === 'bullet' || raw === 'blitz' || raw === 'rapid' || raw === 'daily') {
    return raw;
  }
  return inferTimeClass(timeControl);
}

const WIN_RESULTS = new Set(['win']);
const DRAW_RESULTS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
]);

function mapPlayerResult(sideResult: string | undefined): GameResult {
  if (!sideResult) return 'draw';
  const r = sideResult.toLowerCase();
  if (WIN_RESULTS.has(r)) return 'win';
  if (DRAW_RESULTS.has(r)) return 'draw';
  return 'loss';
}

export function shouldAutoAnalyseGame(params: {
  autoAnalyse: boolean;
  isFirstImport: boolean;
  endTimeMs: number;
  connectedAtMs: number;
}): boolean {
  if (!params.autoAnalyse) return false;
  if (params.isFirstImport) return false;
  return params.endTimeMs > params.connectedAtMs;
}

/**
 * Converts a finished chess.com archive game JSON object into a local GameRecord.
 * Returns null for non-standard chess variants, missing PGNs, or games with no moves.
 */
export function mapChessComGameToRecord(
  raw: ChessComApiGame,
  username: string,
  queueForAnalysis = false,
): GameRecord | null {
  if (raw.rules && raw.rules !== 'chess') return null;
  if (!raw.pgn || !raw.end_time) return null;

  const whiteUser = raw.white?.username ?? 'White';
  const blackUser = raw.black?.username ?? 'Black';
  const norm = username.trim().toLowerCase();

  let playerColor: PlayerColor;
  if (whiteUser.toLowerCase() === norm) {
    playerColor = 'white';
  } else if (blackUser.toLowerCase() === norm) {
    playerColor = 'black';
  } else {
    playerColor = 'white';
  }

  let parsed;
  try {
    parsed = parsePgnGame(raw.pgn);
  } catch {
    return null;
  }
  if (parsed.plies.length === 0) return null;

  const id = raw.uuid?.trim() || raw.url?.trim() || `cc-${raw.end_time}-${whiteUser}-${blackUser}`;
  const whiteRating = Number(raw.white?.rating) || Number(parsed.headers.WhiteElo) || 0;
  const blackRating = Number(raw.black?.rating) || Number(parsed.headers.BlackElo) || 0;
  const playerSide = playerColor === 'white' ? raw.white : raw.black;
  const oppSide = playerColor === 'white' ? raw.black : raw.white;
  const timeControl = raw.time_control ?? parsed.headers.TimeControl ?? '-';

  return {
    id,
    url: raw.url,
    pgn: raw.pgn,
    endTime: raw.end_time * 1000,
    timeClass: mapTimeClass(raw.time_class, timeControl),
    timeControl,
    rated: Boolean(raw.rated),
    playerColor,
    whiteUsername: whiteUser,
    whiteRating,
    blackUsername: blackUser,
    blackRating,
    opponentUsername: oppSide?.username ?? (playerColor === 'white' ? blackUser : whiteUser),
    opponentRating: playerColor === 'white' ? blackRating : whiteRating,
    result: mapPlayerResult(playerSide?.result),
    termination: playerSide?.result ?? parsed.headers.Termination,
    openingEco: parsed.opening?.eco ?? parsed.headers.ECO,
    openingName: parsed.opening?.name,
    status: queueForAnalysis ? 'queued' : 'idle',
    analysisProgress: 0,
    importedAt: Date.now(),
    source: 'chess.com',
  };
}

interface ConditionalJsonResult<T> {
  notModified: boolean;
  data: T | null;
  etag?: string;
}

let corsBlocksIfNoneMatch = false;

async function fetchJsonConditional<T>(
  url: string,
  etag?: string,
  signal?: AbortSignal,
): Promise<ConditionalJsonResult<T>> {
  const sendWithConditional = Boolean(etag) && !corsBlocksIfNoneMatch;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (sendWithConditional && etag) {
    headers['If-None-Match'] = etag;
  }

  let res: Response;
  try {
    res = await fetchWithTimeout(url, {
      method: 'GET',
      headers,
      signal,
    });
  } catch (err) {
    // Some browsers reject If-None-Match preflight against api.chess.com because
    // Access-Control-Allow-Headers only lists Origin. Retry once as a simple CORS request.
    if (sendWithConditional && !signal?.aborted) {
      corsBlocksIfNoneMatch = true;
      res = await fetchWithTimeout(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
    } else {
      throw err;
    }
  }

  if (res.status === 304) {
    return { notModified: true, data: null, etag };
  }

  if (res.status === 429) {
    const retryHeader = res.headers.get('Retry-After');
    const retryAfterSec = retryHeader ? Number(retryHeader) : undefined;
    throw new ChessComApiError(
      'Rate limited by chess.com API (429)',
      429,
      Number.isFinite(retryAfterSec) ? retryAfterSec : undefined,
    );
  }

  if (res.status === 404) {
    throw new ChessComApiError('Player not found on chess.com', 404);
  }

  if (!res.ok) {
    throw new ChessComApiError(`chess.com API error (${res.status})`, res.status);
  }

  const nextEtag = res.headers.get('ETag') ?? undefined;
  const data = (await res.json()) as T;
  return { notModified: false, data, etag: nextEtag };
}

/**
 * Syncs finished games for a chess.com username using serial requests only:
 * 1) GET /pub/player/{u}/games/archives
 * 2) GET latest month archive (and previous month on first import for this username)
 * Max 50 games per import, deduped by `uuid`, respecting ETag/If-None-Match.
 */
export async function syncChessComGames(
  usernameRaw: string,
  options?: { forceFullInitial?: boolean; signal?: AbortSignal },
): Promise<SyncResult> {
  const username = usernameRaw.trim().toLowerCase();
  if (!username) {
    return { importedCount: 0, queuedIds: [], totalChecked: 0, notModified: true };
  }

  const settings = await withTimeout(loadSettings(), DB_STEP_MS, 'db');
  const now = Date.now();
  const etags: Record<string, string> = { ...(settings.archiveEtags ?? {}) };
  const isFirstImport =
    Boolean(options?.forceFullInitial) || settings.initialImportUsername !== username;

  // Auto-analyse applies ONLY to games that finished after the account was connected (never the backlog).
  const hasConnectedTimestamp =
    settings.accountConnectedUsername?.trim().toLowerCase() === username &&
    typeof settings.accountConnectedAt === 'number';
  const connectedAtMs = hasConnectedTimestamp
    ? settings.accountConnectedAt!
    : isFirstImport
      ? now
      : (settings.lastSyncAt ?? now);

  const archivesUrl = `${CHESS_COM_BASE}/player/${encodeURIComponent(username)}/games/archives`;
  // Only send archives ETag when not doing first import (we need URLs to fetch previous month)
  const archivesRes = await fetchJsonConditional<ChessComArchivesResponse>(
    archivesUrl,
    undefined,
    options?.signal,
  );
  const archives = archivesRes.data?.archives ?? [];

  if (archives.length === 0) {
    await saveSettingsPatch({
      lastSyncAt: now,
      initialImportUsername: username,
      accountConnectedAt: connectedAtMs,
      accountConnectedUsername: username,
    });
    if (isFirstImport || !settings.puzzleRatingInitializedFor || settings.chessComRapidRating === undefined) {
      await syncChessComProfileRatings(username, options?.signal);
    }
    return { importedCount: 0, queuedIds: [], totalChecked: 0, notModified: false };
  }

  // Serial requests: newest month first, plus previous month on first import.
  const targetUrls: string[] = [];
  const latestUrl = archives[archives.length - 1];
  if (latestUrl) targetUrls.push(latestUrl);
  if (isFirstImport && archives.length >= 2) {
    const prevUrl = archives[archives.length - 2];
    if (prevUrl) targetUrls.push(prevUrl);
  }

  const rawGames: ChessComApiGame[] = [];
  let allNotModified = true;

  for (const url of targetUrls) {
    const knownEtag = isFirstImport ? undefined : etags[url];
    const monthRes = await fetchJsonConditional<ChessComMonthResponse>(
      url,
      knownEtag,
      options?.signal,
    );
    if (monthRes.etag) {
      etags[url] = monthRes.etag;
    }
    if (!monthRes.notModified && monthRes.data?.games) {
      allNotModified = false;
      rawGames.push(...monthRes.data.games);
    }
  }

  // Sort newest first and cap at MAX_GAMES_PER_IMPORT finished games.
  rawGames.sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0));
  const capped = rawGames.slice(0, MAX_GAMES_PER_IMPORT);

  const existingIds = new Set(await withTimeout(db.games.toCollection().primaryKeys(), DB_STEP_MS, 'db'));
  const newRecords: GameRecord[] = [];
  const autoQueueIds: string[] = [];

  for (const raw of capped) {
    const candidateId = raw.uuid?.trim() || raw.url?.trim();
    if (candidateId && existingIds.has(candidateId)) continue;

    const endTimeMs = (raw.end_time ?? 0) * 1000;
    const queueThisGame = shouldAutoAnalyseGame({
      autoAnalyse: settings.autoAnalyse,
      isFirstImport,
      endTimeMs,
      connectedAtMs,
    });

    const record = mapChessComGameToRecord(raw, username, queueThisGame);
    if (!record) continue;
    if (existingIds.has(record.id)) continue;

    existingIds.add(record.id);
    newRecords.push(record);
    if (queueThisGame) {
      autoQueueIds.push(record.id);
    }
  }

  if (newRecords.length > 0) {
    await withTimeout(db.games.bulkPut(newRecords), DB_STEP_MS, 'db');
  }

  await saveSettingsPatch({
    lastSyncAt: Date.now(),
    archiveEtags: etags,
    initialImportUsername: username,
    accountConnectedAt: connectedAtMs,
    accountConnectedUsername: username,
  });

  if (isFirstImport || !settings.puzzleRatingInitializedFor || settings.chessComRapidRating === undefined) {
    await syncChessComProfileRatings(username, options?.signal);
  }

  const queuedIds: string[] = [];
  for (const id of autoQueueIds) {
    queuedIds.push(id);
    await analysisQueue.enqueue(id);
  }

  return {
    importedCount: newRecords.length,
    queuedIds,
    totalChecked: capped.length,
    notModified: allNotModified,
  };
}
