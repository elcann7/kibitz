/**
 * Lichess import (public API, no token): finished games of a user as NDJSON.
 * https://lichess.org/api#tag/Games/operation/apiGamesUser
 * Post-game only, like chess.com: the export endpoint returns finished games.
 */
import { db, loadSettings, saveSettingsPatch } from '../db';
import { analysisQueue } from '../engine/analysisQueue';
import type { GameRecord, GameResult, PlayerColor, TimeClass } from '../types/models';
import { parsePgnGame } from './pgn';

const MAX_GAMES = 50;

interface LichessPlayer {
  user?: { name?: string; id?: string };
  rating?: number;
  aiLevel?: number;
}

interface LichessGame {
  id: string;
  rated?: boolean;
  variant?: string;
  speed?: string;
  createdAt?: number;
  lastMoveAt?: number;
  status?: string;
  winner?: 'white' | 'black';
  players?: { white?: LichessPlayer; black?: LichessPlayer };
  clock?: { initial?: number; increment?: number };
  pgn?: string;
}

export class LichessApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function playerName(p: LichessPlayer | undefined, fallback: string): string {
  if (p?.user?.name) return p.user.name;
  if (p?.aiLevel) return `Stockfish level ${p.aiLevel}`;
  return fallback;
}

function mapSpeed(speed: string | undefined): TimeClass {
  if (speed === 'bullet' || speed === 'ultraBullet') return 'bullet';
  if (speed === 'blitz') return 'blitz';
  if (speed === 'rapid' || speed === 'classical') return 'rapid';
  if (speed === 'correspondence') return 'daily';
  return 'other';
}

export function mapLichessGameToRecord(raw: LichessGame, username: string, queue: boolean): GameRecord | null {
  if (raw.variant && raw.variant !== 'standard') return null;
  if (!raw.pgn) return null;
  let parsed;
  try {
    parsed = parsePgnGame(raw.pgn);
  } catch {
    return null;
  }
  if (parsed.plies.length === 0) return null;

  const white = playerName(raw.players?.white, 'White');
  const black = playerName(raw.players?.black, 'Black');
  const norm = username.trim().toLowerCase();
  const playerColor: PlayerColor = black.toLowerCase() === norm ? 'black' : 'white';
  const whiteRating = raw.players?.white?.rating ?? 0;
  const blackRating = raw.players?.black?.rating ?? 0;
  let result: GameResult = 'draw';
  if (raw.winner) result = raw.winner === playerColor ? 'win' : 'loss';
  const timeControl = raw.clock ? `${raw.clock.initial ?? 0}+${raw.clock.increment ?? 0}` : '-';

  return {
    id: `lichess-${raw.id}`,
    url: `https://lichess.org/${raw.id}`,
    pgn: raw.pgn,
    endTime: raw.lastMoveAt ?? raw.createdAt ?? Date.now(),
    timeClass: mapSpeed(raw.speed),
    timeControl,
    rated: Boolean(raw.rated),
    playerColor,
    whiteUsername: white,
    whiteRating,
    blackUsername: black,
    blackRating,
    opponentUsername: playerColor === 'white' ? black : white,
    opponentRating: playerColor === 'white' ? blackRating : whiteRating,
    result,
    termination: raw.status,
    openingEco: parsed.opening?.eco ?? parsed.headers.ECO,
    openingName: parsed.opening?.name ?? parsed.headers.Opening,
    status: queue ? 'queued' : 'idle',
    analysisProgress: 0,
    importedAt: Date.now(),
    source: 'lichess',
  };
}

/** Parses an NDJSON body into games, skipping malformed lines. */
export function parseNdjson(text: string): LichessGame[] {
  const out: LichessGame[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      out.push(JSON.parse(trimmed) as LichessGame);
    } catch {
      // ignore a broken line
    }
  }
  return out;
}

export interface LichessSyncResult {
  imported: number;
  queued: number;
}

/**
 * Imports the user's latest finished games. The first import takes the last 50 games
 * without analysing them; later syncs only fetch games since the last sync, and those
 * are queued for analysis when auto-analyse is on.
 */
export async function syncLichessGames(usernameRaw: string, signal?: AbortSignal): Promise<LichessSyncResult> {
  const username = usernameRaw.trim();
  if (!username) return { imported: 0, queued: 0 };
  const settings = await loadSettings();
  const isFirst = settings.lichessConnectedUsername?.toLowerCase() !== username.toLowerCase();
  const since = !isFirst && settings.lichessLastSyncAt ? settings.lichessLastSyncAt - 60_000 : undefined;
  const params = new URLSearchParams({ max: String(MAX_GAMES), pgnInJson: 'true', clocks: 'true', opening: 'true', finished: 'true' });
  if (since) params.set('since', String(since));

  const res = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(username)}?${params}`, {
    headers: { Accept: 'application/x-ndjson' },
    signal,
  });
  if (!res.ok) throw new LichessApiError(res.status, `Lichess ${res.status}`);
  const games = parseNdjson(await res.text());

  const existing = new Set(await db.games.toCollection().primaryKeys());
  const records: GameRecord[] = [];
  const queueIds: string[] = [];
  for (const raw of games) {
    const queue = !isFirst && settings.autoAnalyse;
    const rec = mapLichessGameToRecord(raw, username, queue);
    if (!rec || existing.has(rec.id)) continue;
    records.push(rec);
    if (queue) queueIds.push(rec.id);
  }
  if (records.length) await db.games.bulkPut(records);
  await saveSettingsPatch({
    lichessConnectedUsername: username.toLowerCase(),
    lichessLastSyncAt: Date.now(),
  });
  if (queueIds.length) await analysisQueue.enqueueMany(queueIds);
  return { imported: records.length, queued: queueIds.length };
}
