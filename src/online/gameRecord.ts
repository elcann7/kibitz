/**
 * Turns a finished online game into a local GameRecord, so it shows up in Games and can be
 * reviewed like any other game. Custom start positions are kept with the PGN SetUp/FEN tags.
 */
import { Chess } from 'chess.js';
import { detectGameOpening } from '../data/openings';
import { inferTimeClass } from '../services/pgn';
import type { GameRecord, GameResult, PlayerColor } from '../types/models';
import { isStandardStart } from './position';

export interface ReplayedMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  color: 'w' | 'b';
  moveNumber: number;
  fenBefore: string;
  fenAfter: string;
}

export interface Replay {
  moves: ReplayedMove[];
  fen: string;
  /** Index of the first move that is not legal (a broken or tampered game), else null. */
  illegalAt: number | null;
}

export function replayMoves(startFen: string, ucis: readonly string[]): Replay {
  const chess = new Chess(startFen);
  const moves: ReplayedMove[] = [];
  for (const [i, uci] of ucis.entries()) {
    const fenBefore = chess.fen();
    const moveNumber = chess.moveNumber();
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      moves.push({
        san: m.san,
        uci,
        from: m.from,
        to: m.to,
        color: m.color,
        moveNumber,
        fenBefore,
        fenAfter: chess.fen(),
      });
    } catch {
      return { moves, fen: fenBefore, illegalAt: i };
    }
  }
  return { moves, fen: chess.fen(), illegalAt: null };
}

export interface OnlineGameLike {
  id: string;
  start_fen: string;
  initial_sec: number;
  increment_sec: number;
  moves: readonly string[];
  result: '1-0' | '0-1' | '1/2-1/2' | null;
  updated_at: string;
}

export interface BuildOnlineRecordParams {
  game: OnlineGameLike;
  myColor: PlayerColor;
  whiteName: string;
  blackName: string;
  /** Translated reason, e.g. "Checkmate". */
  termination: string;
}

export function onlineRecordId(gameId: string): string {
  return `online-${gameId}`;
}

export function buildOnlineGameRecord(p: BuildOnlineRecordParams): GameRecord {
  const { game } = p;
  const endTime = Date.parse(game.updated_at) || Date.now();
  const d = new Date(endTime);
  const pgnDate = `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
  const pgnResult = game.result ?? '*';
  const result: GameResult =
    pgnResult === '1/2-1/2' || pgnResult === '*'
      ? 'draw'
      : (pgnResult === '1-0') === (p.myColor === 'white')
        ? 'win'
        : 'loss';
  const timeControl = game.initial_sec > 0 ? `${game.initial_sec}+${game.increment_sec}` : '-';
  const custom = !isStandardStart(game.start_fen);

  const replay = replayMoves(game.start_fen, game.moves);
  const tokens: string[] = [];
  for (const m of replay.moves) {
    if (m.color === 'w') tokens.push(`${m.moveNumber}.`);
    else if (tokens.length === 0) tokens.push(`${m.moveNumber}...`);
    tokens.push(m.san);
  }
  tokens.push(pgnResult);

  const headers = [
    `[Event "Kibitz friend game"]`,
    `[Site "Kibitz"]`,
    `[Date "${pgnDate}"]`,
    `[White "${p.whiteName}"]`,
    `[Black "${p.blackName}"]`,
    `[Result "${pgnResult}"]`,
    ...(custom ? ['[SetUp "1"]', `[FEN "${game.start_fen}"]`] : []),
    `[TimeControl "${timeControl}"]`,
    `[Termination "${p.termination}"]`,
  ];

  const opening = custom ? null : detectGameOpening(replay.moves.map((m) => m.fenAfter));
  const opponent = p.myColor === 'white' ? p.blackName : p.whiteName;

  return {
    id: onlineRecordId(game.id),
    pgn: `${headers.join('\n')}\n\n${tokens.join(' ')}`,
    endTime,
    timeClass: inferTimeClass(timeControl),
    timeControl,
    rated: false,
    playerColor: p.myColor,
    whiteUsername: p.whiteName,
    whiteRating: 0,
    blackUsername: p.blackName,
    blackRating: 0,
    opponentUsername: opponent,
    opponentRating: 0,
    result,
    termination: p.termination,
    openingEco: opening?.eco,
    openingName: opening?.name,
    status: 'idle',
    analysisProgress: 0,
    importedAt: Date.now(),
    source: 'pgn',
  };
}
