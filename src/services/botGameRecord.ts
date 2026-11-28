import { detectGameOpening } from '../data/openings';
import type { PositionEval } from '../engine/types';
import { inferTimeClass } from './pgn';
import type { GameRecord, GameResult, PlayerColor } from '../types/models';

export type PlayClockPreset = 'untimed' | '10+0' | '5+0';

export const DRAW_ACCEPT_CP = 30; // ±0.30 pawns

/**
 * Bot accepts a draw offer when the position evaluation is within ±0.30 pawns
 * (or already a terminal draw/stalemate).
 */
export function isDrawOfferAccepted(pe: PositionEval): boolean {
  if (pe.terminal === 'draw' || pe.terminal === 'stalemate') return true;
  if (pe.terminal === 'checkmate') return false;
  const best = pe.lines[0];
  if (!best) return false;
  if (best.score.type === 'mate') return false;
  return Math.abs(best.score.value) <= DRAW_ACCEPT_CP;
}

export function clockPresetToMs(preset: PlayClockPreset): number | null {
  if (preset === '10+0') return 10 * 60 * 1000;
  if (preset === '5+0') return 5 * 60 * 1000;
  return null;
}

export function clockPresetToPgnTimeControl(preset: PlayClockPreset): string {
  if (preset === '10+0') return '600';
  if (preset === '5+0') return '300';
  return '-';
}

/** Formats milliseconds into mm:ss (or 0:09.4 under 10 seconds). */
export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = clamped / 1000;
  if (totalSec < 10) {
    const secs = Math.floor(totalSec);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:0${secs}.${tenths}`;
  }
  const wholeSec = Math.ceil(totalSec);
  const mins = Math.floor(wholeSec / 60);
  const secs = wholeSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatPgnClkComment(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `{[%clk ${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}]}`;
}

export interface PlayedBotMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  color: 'w' | 'b';
  moveNumber: number;
  fenBefore: string;
  fenAfter: string;
  remainingClockMs?: number;
}

export interface BuildBotGameParams {
  userName: string;
  userRating: number;
  userColor: PlayerColor;
  botName: string;
  botRating: number;
  /** True for full-strength engine levels so stored rating displays as 'Max' instead of a number. */
  botIsMax?: boolean;
  result: GameResult;
  termination: string;
  clockPreset: PlayClockPreset;
  moves: readonly PlayedBotMove[];
  endTimeMs?: number;
}

/**
 * Builds a complete GameRecord (source: 'pgn') for a finished bot game
 * so it can be stored in Dexie, queued for Stockfish analysis, and opened in Review.
 */
export function buildBotGameRecord(params: BuildBotGameParams): GameRecord {
  const endTime = params.endTimeMs ?? Date.now();
  const dateObj = new Date(endTime);
  const pgnDate = `${dateObj.getUTCFullYear()}.${String(dateObj.getUTCMonth() + 1).padStart(2, '0')}.${String(dateObj.getUTCDate()).padStart(2, '0')}`;

  const cleanUser = params.userName.trim() || 'You';
  const botNumericRating = params.botIsMax ? 0 : params.botRating;
  const botRatingLabel = params.botIsMax ? 'Max' : undefined;

  const whiteUsername = params.userColor === 'white' ? cleanUser : params.botName;
  const blackUsername = params.userColor === 'black' ? cleanUser : params.botName;
  const whiteRating = params.userColor === 'white' ? params.userRating : botNumericRating;
  const blackRating = params.userColor === 'black' ? params.userRating : botNumericRating;
  const whiteRatingLabel = params.userColor === 'black' ? botRatingLabel : undefined;
  const blackRatingLabel = params.userColor === 'white' ? botRatingLabel : undefined;

  const pgnResult =
    params.result === 'draw'
      ? '1/2-1/2'
      : (params.result === 'win' && params.userColor === 'white') ||
          (params.result === 'loss' && params.userColor === 'black')
        ? '1-0'
        : '0-1';

  const timeControl = clockPresetToPgnTimeControl(params.clockPreset);

  const tokens: string[] = [];
  for (const m of params.moves) {
    if (m.color === 'w') {
      tokens.push(`${m.moveNumber}.`);
    } else if (tokens.length === 0) {
      tokens.push(`${m.moveNumber}...`);
    }
    tokens.push(m.san);
    if (typeof m.remainingClockMs === 'number') {
      tokens.push(formatPgnClkComment(m.remainingClockMs));
    }
  }
  tokens.push(pgnResult);

  const whiteEloHeader = whiteRatingLabel
    ? `[WhiteElo "${whiteRatingLabel}"]`
    : whiteRating > 0
      ? `[WhiteElo "${Math.round(whiteRating)}"]`
      : null;
  const blackEloHeader = blackRatingLabel
    ? `[BlackElo "${blackRatingLabel}"]`
    : blackRating > 0
      ? `[BlackElo "${Math.round(blackRating)}"]`
      : null;

  const headers = [
    `[Event "Kibitz vs ${params.botName}"]`,
    `[Site "Kibitz"]`,
    `[Date "${pgnDate}"]`,
    `[White "${whiteUsername}"]`,
    `[Black "${blackUsername}"]`,
    `[Result "${pgnResult}"]`,
    ...(whiteEloHeader ? [whiteEloHeader] : []),
    ...(blackEloHeader ? [blackEloHeader] : []),
    `[TimeControl "${timeControl}"]`,
    `[Termination "${params.termination}"]`,
  ];

  const pgn = `${headers.join('\n')}\n\n${tokens.join(' ')}`;
  const opening = detectGameOpening(params.moves.map((m) => m.fenAfter));
  const id = `bot-${endTime}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    pgn,
    endTime,
    timeClass: inferTimeClass(timeControl),
    timeControl,
    rated: false,
    playerColor: params.userColor,
    whiteUsername,
    whiteRating,
    ...(whiteRatingLabel ? { whiteRatingLabel } : {}),
    blackUsername,
    blackRating,
    ...(blackRatingLabel ? { blackRatingLabel } : {}),
    opponentUsername: params.botName,
    opponentRating: botNumericRating,
    ...(botRatingLabel ? { opponentRatingLabel: botRatingLabel } : {}),
    result: params.result,
    termination: params.termination,
    openingEco: opening?.eco,
    openingName: opening?.name,
    status: 'queued',
    analysisProgress: 0,
    importedAt: endTime,
    source: 'pgn',
  };
}
