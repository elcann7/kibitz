/**
 * Personal repertoire: opening positions from the user's own analysed games where
 * they went wrong in the first 15 moves. Each position becomes a card whose answer
 * is the engine's best move; the same position seen in several games is merged.
 * chess.com has nothing like this: the course is written by your own games.
 */
import { db } from '../db';
import { isGameForCurrentAccount } from '../services/accountGames';
import { sanOf } from '../coach/board-utils';
import type { AnalysisRecord, GameRecord, SrsCardRecord } from '../types/models';
import { createSrsCard, reviewSrsCard } from './srs';

export const REPERTOIRE_MAX_MOVE = 15;
const BAD = new Set(['inaccuracy', 'mistake', 'blunder', 'miss']);

export interface RepertoirePosition {
  /** FEN without move counters: the same position from different games merges. */
  id: string;
  fen: string;
  userColor: 'w' | 'b';
  bestUci: string;
  bestSan: string;
  /** Moves the user actually played here, most frequent first. */
  played: Array<{ uci: string; san: string; count: number }>;
  gameIds: string[];
  openingName?: string;
  moveNumber: number;
  /** Worst classification seen here. */
  worst: 'inaccuracy' | 'mistake' | 'blunder' | 'miss';
  updatedAt: number;
}

const SEVERITY = { inaccuracy: 1, miss: 2, mistake: 3, blunder: 4 } as const;

export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function repertoireCardId(positionId: string): string {
  return `repertoire:${positionId}`;
}

/**
 * Pure extraction: positions where the account's player erred in the opening.
 * `isUserMove(game, color)` decides which side is the learner (both sides for pasted PGNs).
 */
export function extractRepertoire(
  pairs: Array<{ game: GameRecord; analysis: AnalysisRecord }>,
  isUserSide: (game: GameRecord, color: 'white' | 'black') => boolean,
  now = Date.now(),
): RepertoirePosition[] {
  const map = new Map<string, RepertoirePosition>();
  for (const { game, analysis } of pairs) {
    for (const mv of analysis.moves) {
      if (mv.moveNumber > REPERTOIRE_MAX_MOVE) break;
      if (!BAD.has(mv.classification)) continue;
      if (!isUserSide(game, mv.color)) continue;
      const bestUci = mv.result.bestUci;
      if (!bestUci) continue;
      const id = positionKey(mv.fenBefore);
      const worst = mv.classification as RepertoirePosition['worst'];
      const existing = map.get(id);
      if (existing) {
        if (!existing.gameIds.includes(game.id)) existing.gameIds.push(game.id);
        const p = existing.played.find((x) => x.uci === mv.uci);
        if (p) p.count++;
        else existing.played.push({ uci: mv.uci, san: mv.san, count: 1 });
        if (SEVERITY[worst] > SEVERITY[existing.worst]) existing.worst = worst;
      } else {
        map.set(id, {
          id,
          fen: mv.fenBefore,
          userColor: mv.color === 'white' ? 'w' : 'b',
          bestUci,
          bestSan: sanOf(mv.fenBefore, bestUci),
          played: [{ uci: mv.uci, san: mv.san, count: 1 }],
          gameIds: [game.id],
          openingName: mv.openingName ?? analysis.openingName ?? game.openingName,
          moveNumber: mv.moveNumber,
          worst,
          updatedAt: now,
        });
      }
    }
  }
  for (const p of map.values()) p.played.sort((a, b) => b.count - a.count);
  // Most repeated, then most severe, then earliest in the game.
  return [...map.values()].sort(
    (a, b) => b.gameIds.length - a.gameIds.length || SEVERITY[b.worst] - SEVERITY[a.worst] || a.moveNumber - b.moveNumber,
  );
}

/** Rebuilds repertoire positions for the current account and creates SRS cards for new ones. */
export async function syncRepertoire(username: string): Promise<RepertoirePosition[]> {
  const [games, analyses] = await Promise.all([db.games.toArray(), db.analyses.toArray()]);
  const byId = new Map(analyses.map((a) => [a.gameId, a]));
  const pairs = games
    .filter((g) => isGameForCurrentAccount(g, username) && byId.has(g.id))
    .map((g) => ({ game: g, analysis: byId.get(g.id)! }));
  const positions = extractRepertoire(pairs, (game, color) => game.source === 'pgn' || game.playerColor === color);
  await db.transaction('rw', [db.repertoire, db.srsCards], async () => {
    await db.repertoire.clear();
    if (positions.length) await db.repertoire.bulkPut(positions);
    for (const p of positions) {
      const id = repertoireCardId(p.id);
      if (!(await db.srsCards.get(id))) {
        await db.srsCards.put(createSrsCard({ id, kind: 'repertoire', refId: p.id }));
      }
    }
  });
  return positions;
}

export async function recordRepertoireReview(positionId: string, correct: boolean): Promise<SrsCardRecord> {
  const id = repertoireCardId(positionId);
  const card = (await db.srsCards.get(id)) ?? createSrsCard({ id, kind: 'repertoire', refId: positionId });
  const next = reviewSrsCard(card, correct);
  await db.srsCards.put(next);
  return next;
}

/** Positions due now, most urgent first. */
export async function dueRepertoire(now = Date.now()): Promise<RepertoirePosition[]> {
  const cards = await db.srsCards.where('kind').equals('repertoire').toArray();
  const due = new Set(cards.filter((c) => c.dueAt <= now).map((c) => c.refId));
  const all = await db.repertoire.toArray();
  return all.filter((p) => due.has(p.id));
}
