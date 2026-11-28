import { Chess } from 'chess.js';
import type { Color } from '../engine/types';
import type { GameRecord, GameResult, PlayerColor, TimeClass } from '../types/models';
import { detectGameOpening, type OpeningEntry } from '../data/openings';

export interface ParsedPly {
  /** 0-based ply index. */
  ply: number;
  /** 1-based full-move number. */
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  captured: boolean;
  fenBefore: string;
  fenAfter: string;
  clockSeconds?: number;
}

export interface ParsedPgnGame {
  headers: Record<string, string>;
  initialFen: string;
  firstMover: Color;
  plies: ParsedPly[];
  opening: OpeningEntry | null;
}

/**
 * Parses a clock string like "0:09:58.9", "0:10:00", or "12:34" into seconds.
 */
export function parseClockString(raw: string): number | undefined {
  const parts = raw.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 3) {
    return (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0);
  }
  if (parts.length === 2) {
    return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
  }
  if (parts.length === 1) {
    return parts[0];
  }
  return undefined;
}

/**
 * Extracts per-ply `[%clk ...]` remaining seconds directly from PGN movetext in ply order,
 * skipping headers and recursive variation parentheses.
 */
export function extractClocksFromPgn(pgn: string): Array<number | undefined> {
  // Remove header lines like [Event "..."]
  const body = pgn.replace(/^\[[^\]]*\]\s*$/gm, ' ');
  const clocks: Array<number | undefined> = [];

  let i = 0;
  let parenDepth = 0;
  let plyIndex = -1;

  while (i < body.length) {
    const ch = body[i]!;

    // Skip whitespace
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Track recursive variations (...)
    if (ch === '(') {
      parenDepth += 1;
      i += 1;
      continue;
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      i += 1;
      continue;
    }

    // Brace comment { ... }
    if (ch === '{') {
      const end = body.indexOf('}', i + 1);
      const comment = end === -1 ? body.slice(i + 1) : body.slice(i + 1, end);
      if (parenDepth === 0 && plyIndex >= 0) {
        const match = comment.match(/\[%clk\s+([0-9:.]+)\]/);
        if (match && match[1]) {
          const secs = parseClockString(match[1]);
          if (secs !== undefined) {
            clocks[plyIndex] = secs;
          }
        }
      }
      i = end === -1 ? body.length : end + 1;
      continue;
    }

    // Line comment ; ...
    if (ch === ';') {
      const nl = body.indexOf('\n', i + 1);
      i = nl === -1 ? body.length : nl + 1;
      continue;
    }

    // Read token
    let j = i;
    while (j < body.length && !/[\s(){};]/.test(body[j]!)) {
      j += 1;
    }
    const token = body.slice(i, j);
    i = j;

    if (parenDepth > 0 || !token) continue;

    // Ignore NAGs ($1), move numbers (1., 12...), and game results
    if (
      token.startsWith('$') ||
      /^\d+\.+$/.test(token) ||
      token === '1-0' ||
      token === '0-1' ||
      token === '1/2-1/2' ||
      token === '*'
    ) {
      continue;
    }

    // Strip embedded move number prefix like "1.e4" or "12...Nf6"
    const stripped = token.replace(/^\d+\.+/, '');
    if (!stripped) continue;

    plyIndex += 1;
    clocks.push(undefined);
  }

  return clocks;
}

/**
 * Parses a PGN string into headers, starting FEN, replayed plies (with UCI, FENs, clocks),
 * and deepest matching opening from `src/data/openings.json`.
 */
export function parsePgnGame(pgn: string): ParsedPgnGame {
  const trimmed = pgn.trim();
  if (!trimmed) {
    throw new Error('PGN is empty');
  }

  const loaded = new Chess();
  loaded.loadPgn(trimmed);

  const rawHeaders = loaded.getHeaders();
  const headers: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawHeaders)) {
    if (typeof val === 'string') {
      headers[key] = val;
    }
  }

  const initialFen = headers.FEN ? headers.FEN : new Chess().fen();
  const replay = new Chess(initialFen);
  const firstMover: Color = replay.turn();
  const history = loaded.history({ verbose: true });
  const clocks = extractClocksFromPgn(trimmed);

  const plies: ParsedPly[] = [];
  for (let idx = 0; idx < history.length; idx += 1) {
    const move = history[idx]!;
    const fenBefore = replay.fen();
    const fullMoveNumber = Number(fenBefore.split(' ')[5] ?? '1') || 1;
    const applied = replay.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion,
    });
    const fenAfter = replay.fen();
    const uci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
    plies.push({
      ply: idx,
      moveNumber: fullMoveNumber,
      color: applied.color === 'w' ? 'white' : 'black',
      san: applied.san,
      uci,
      from: applied.from,
      to: applied.to,
      captured: Boolean(applied.captured),
      fenBefore,
      fenAfter,
      clockSeconds: clocks[idx],
    });
  }

  const opening = detectGameOpening(plies.map((p) => p.fenAfter));

  return {
    headers,
    initialFen,
    firstMover,
    plies,
    opening,
  };
}

export function inferTimeClass(timeControl: string): TimeClass {
  const tc = timeControl.trim();
  if (!tc || tc === '-' || tc === '?') return 'other';
  if (tc.includes('/')) return 'daily';
  const match = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!match || !match[1]) return 'other';
  const base = Number(match[1]);
  const inc = Number(match[2] ?? '0');
  const estimated = base + inc * 40;
  if (estimated < 180) return 'bullet';
  if (estimated < 600) return 'blitz';
  return 'rapid';
}

export function formatTimeControl(timeControl: string): string {
  const tc = timeControl.trim();
  if (!tc || tc === '-' || tc === '?') return '—';
  if (tc.includes('/')) {
    const parts = tc.split('/');
    const secs = Number(parts[1] ?? '0');
    if (secs >= 86400) {
      return `${Math.round(secs / 86400)}d`;
    }
    return tc;
  }
  const match = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!match || !match[1]) return tc;
  const base = Number(match[1]);
  const inc = Number(match[2] ?? '0');
  const mins = base >= 60 && base % 60 === 0 ? `${base / 60}` : `${Math.round((base / 60) * 10) / 10}`;
  return `${mins}+${inc}`;
}

/**
 * When the game was played, from the PGN headers. Partial dates ("1858.??.??") count;
 * a game without any date returns 0 so it sorts after every dated game instead of
 * pretending it was played at import time.
 */
export function parsePgnTimestampMs(headers: Record<string, string>): number {
  const dateStr = headers.UTCDate ?? headers.EndDate ?? headers.Date;
  const timeStr = (headers.EndTime ?? headers.UTCTime ?? '12:00:00').slice(0, 8);
  const m = dateStr?.match(/^(\d{4})\.(\d{2}|\?\?)\.(\d{2}|\?\?)$/);
  if (m) {
    const month = m[2] === '??' ? '01' : m[2];
    const day = m[3] === '??' ? '01' : m[3];
    const cleanTime = /^\d{2}:\d{2}:\d{2}$/.test(timeStr) ? timeStr : '12:00:00';
    const parsed = Date.parse(`${m[1]}-${month}-${day}T${cleanTime}Z`);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/** Same as parsePgnTimestampMs, reading the headers straight from PGN text. */
export function pgnTimestampFromText(pgn: string): number {
  const headers: Record<string, string> = {};
  for (const m of pgn.matchAll(/^\[(\w+)\s+"([^"]*)"\]/gm)) headers[m[1]!] = m[2]!;
  return parsePgnTimestampMs(headers);
}

function resultForPlayer(pgnResult: string | undefined, color: PlayerColor): GameResult {
  if (pgnResult === '1-0') return color === 'white' ? 'win' : 'loss';
  if (pgnResult === '0-1') return color === 'black' ? 'win' : 'loss';
  return 'draw';
}

function hashString(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export interface CreatePgnGameOptions {
  pgn: string;
  username?: string;
  playerColorOverride?: PlayerColor;
  autoAnalyse: boolean;
}

/**
 * Converts a pasted PGN string into a GameRecord ready for Dexie storage.
 */
export function buildGameRecordFromPgn(options: CreatePgnGameOptions): GameRecord {
  const parsed = parsePgnGame(options.pgn);
  if (parsed.plies.length === 0) {
    throw new Error('PGN contains no moves');
  }

  const h = parsed.headers;
  const whiteUsername = h.White && h.White !== '?' ? h.White : 'White';
  const blackUsername = h.Black && h.Black !== '?' ? h.Black : 'Black';
  const whiteRating = Number(h.WhiteElo) || 0;
  const blackRating = Number(h.BlackElo) || 0;
  const whiteRatingLabel = h.WhiteElo?.trim().toLowerCase() === 'max' ? 'Max' : undefined;
  const blackRatingLabel = h.BlackElo?.trim().toLowerCase() === 'max' ? 'Max' : undefined;

  let playerColor: PlayerColor = options.playerColorOverride ?? 'white';
  if (!options.playerColorOverride && options.username) {
    const u = options.username.trim().toLowerCase();
    if (u && blackUsername.toLowerCase() === u) {
      playerColor = 'black';
    } else if (u && whiteUsername.toLowerCase() === u) {
      playerColor = 'white';
    }
  }

  const opponentUsername = playerColor === 'white' ? blackUsername : whiteUsername;
  const opponentRating = playerColor === 'white' ? blackRating : whiteRating;
  const opponentRatingLabel = playerColor === 'white' ? blackRatingLabel : whiteRatingLabel;
  const timeControl = h.TimeControl ?? '-';
  const id = `pgn-${hashString(options.pgn.trim())}-${parsed.plies.length}`;

  return {
    id,
    url: h.Link,
    pgn: options.pgn.trim(),
    endTime: parsePgnTimestampMs(h),
    timeClass: inferTimeClass(timeControl),
    timeControl,
    rated: true,
    playerColor,
    whiteUsername,
    whiteRating,
    ...(whiteRatingLabel ? { whiteRatingLabel } : {}),
    blackUsername,
    blackRating,
    ...(blackRatingLabel ? { blackRatingLabel } : {}),
    opponentUsername,
    opponentRating,
    ...(opponentRatingLabel ? { opponentRatingLabel } : {}),
    result: resultForPlayer(h.Result, playerColor),
    termination: h.Termination,
    openingEco: parsed.opening?.eco ?? h.ECO,
    openingName: parsed.opening?.name,
    status: options.autoAnalyse ? 'queued' : 'idle',
    analysisProgress: 0,
    importedAt: Date.now(),
    source: 'pgn',
  };
}
