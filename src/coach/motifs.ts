/**
 * Tactical motif detection used by the coach. Only reports what it can prove on
 * the board with chess.js; the explanation layer never invents motifs.
 */
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { Color, PlyInput, PlyResult } from '../engine/types';
import { sacrificedPiece } from '../engine/classify';
import { VALUE, attackedTargets, hangingPieces, materialBalance, opposite, playLine, see, tryMove } from './board-utils';

export type Motif =
  | { kind: 'allowsMate'; n: number; line: string[] }
  | { kind: 'missedMate'; n: number; bestSan: string }
  | { kind: 'hangs'; piece: PieceSymbol; square: Square; byMove: boolean }
  | { kind: 'allowsFork'; replySan: string; targets: PieceSymbol[] }
  | { kind: 'allowsPin'; replySan: string; pinned: PieceSymbol; behind: PieceSymbol }
  | { kind: 'losesMaterial'; amount: number; replySan: string }
  | { kind: 'missedWin'; bestSan: string; piece: PieceSymbol }
  | { kind: 'missedFork'; bestSan: string; targets: PieceSymbol[] }
  | { kind: 'missedPin'; bestSan: string; pinned: PieceSymbol; behind: PieceSymbol }
  | { kind: 'missedMaterial'; bestSan: string; amount: number }
  | { kind: 'sacrifice'; piece: PieceSymbol; leadsToMate: number | null }
  | { kind: 'onlyMove' }
  | { kind: 'deliversMate' };

const DIRS: Record<'b' | 'r', Array<[number, number]>> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};

function sq(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${'abcdefgh'[file]}${rank + 1}` as Square;
}

/** Fork: the piece on `from` attacks two or more valuable enemy pieces (or king + piece). */
export function forkTargets(fen: string, from: Square): PieceSymbol[] {
  const chess = new Chess(fen);
  const me = chess.get(from);
  if (!me) return [];
  const targets = attackedTargets(fen, from).filter((t) => t.piece === 'k' || VALUE[t.piece] > VALUE[me.type] || (VALUE[t.piece] >= 3 && isLoose(fen, t.square)));
  const kings = targets.filter((t) => t.piece === 'k').length;
  const valuable = targets.filter((t) => t.piece !== 'k' && VALUE[t.piece] >= 3).length;
  if (valuable + kings >= 2 && valuable >= 1) return targets.map((t) => t.piece);
  return [];
}

function isLoose(fen: string, square: Square): boolean {
  const c = new Chess(fen);
  const p = c.get(square);
  if (!p) return false;
  return c.attackers(square, p.color).length === 0;
}

/** Pin or skewer created by the slider on `from` against `victimColor`. */
export function pinBy(fen: string, from: Square): { pinned: PieceSymbol; behind: PieceSymbol } | null {
  const c = new Chess(fen);
  const p = c.get(from);
  if (!p || (p.type !== 'b' && p.type !== 'r' && p.type !== 'q')) return null;
  const dirs = p.type === 'q' ? [...DIRS.b, ...DIRS.r] : DIRS[p.type];
  const f0 = from.charCodeAt(0) - 97;
  const r0 = Number(from[1]) - 1;
  for (const [df, dr] of dirs) {
    let first: { type: PieceSymbol } | null = null;
    for (let i = 1; i < 8; i++) {
      const s = sq(f0 + df * i, r0 + dr * i);
      if (!s) break;
      const x = c.get(s);
      if (!x) continue;
      if (x.color === p.color) break;
      if (!first) {
        first = x;
        continue;
      }
      const fv = first.type === 'k' ? 100 : VALUE[first.type];
      const bv = x.type === 'k' ? 100 : VALUE[x.type];
      // Absolute pin: a piece in front of the king.
      if (bv === 100 && first.type !== 'p') return { pinned: first.type, behind: x.type };
      // Skewer: the king in front, a valuable piece behind.
      if (fv === 100 && bv >= 3) return { pinned: first.type, behind: x.type };
      // Relative pin: something worth more than both the pinned piece and the pinner behind.
      if (first.type !== 'p' && bv > fv && bv > VALUE[p.type]) return { pinned: first.type, behind: x.type };
      break;
    }
  }
  return null;
}

function mateIn(score: { type: 'cp' | 'mate'; value: number } | undefined, color: Color): number | null {
  if (!score || score.type !== 'mate') return null;
  const forWhite = score.value > 0;
  if ((color === 'w') === forWhite) return Math.abs(score.value);
  return null;
}

export function detectMotifs(input: PlyInput, res: PlyResult): Motif[] {
  const mover = new Chess(input.fenBefore).turn();
  const opp = opposite(mover);
  const out: Motif[] = [];

  const chess = new Chess(input.fenBefore);
  const played = tryMove(chess, input.playedUci);
  if (!played) return out;
  const fenAfter = chess.fen();
  if (chess.isCheckmate()) return [{ kind: 'deliversMate' }];

  const good = res.cls !== 'inaccuracy' && res.cls !== 'mistake' && res.cls !== 'miss' && res.cls !== 'blunder';

  // "The engine confirms it works" is only true when the sacrifice keeps a good position.
  if (res.cls === 'brilliant' || (res.isSacrifice && good && res.winAfter >= 50)) {
    const m = mateIn(input.after.lines[0]?.score, mover);
    // Name the piece actually offered (a king move can leave a rook en prise; the king is never "sacrificed").
    const offered = sacrificedPiece(input.fenBefore, input.playedUci, input.after.lines[0]?.pv ?? []) ?? played.piece;
    out.push({ kind: 'sacrifice', piece: offered, leadsToMate: m });
  }
  if (res.cls === 'great' && res.onlyMove) out.push({ kind: 'onlyMove' });
  if (good) return out;

  // --- What the played move allows ---
  const reply = input.after.lines[0];
  const oppMate = mateIn(reply?.score, opp);
  if (oppMate !== null && reply) {
    const { moves } = playLine(fenAfter, reply.pv, Math.min(reply.pv.length, oppMate * 2 - 1));
    out.push({ kind: 'allowsMate', n: oppMate, line: moves.map((m) => m.san) });
  }

  // When the move allows mate, that is the whole story.
  if (oppMate === null) {
    // A piece that just captured something of equal value is a trade, not a hanging piece.
    const capturedValue = played.captured ? VALUE[played.captured] : 0;
    const hanging = hangingPieces(fenAfter, mover)
      .map((h) => (h.square === played.to ? { ...h, gain: h.gain - capturedValue } : h))
      .filter((h) => h.gain >= 2 || (h.gain >= 1 && h.piece === 'p' && res.loss > 10))
      .sort((a, b) => b.gain - a.gain);
    const top = hanging[0];
    if (top) out.push({ kind: 'hangs', piece: top.piece, square: top.square, byMove: top.square === played.to });

    if (reply && reply.pv[0]) {
      const r = playLine(fenAfter, reply.pv, 1);
      const rm = r.moves[0];
      if (rm) {
        const fenR = r.chess.fen();
        const fork = forkTargets(fenR, rm.to);
        if (fork.length >= 2 && !top) out.push({ kind: 'allowsFork', replySan: rm.san, targets: fork });
        const pin = pinBy(fenR, rm.to);
        if (pin && !top && fork.length < 2) out.push({ kind: 'allowsPin', replySan: rm.san, pinned: pin.pinned, behind: pin.behind });
        if (oppMate === null) {
          const base = materialBalance(new Chess(input.fenBefore), mover);
          const deep = playLine(fenAfter, reply.pv, 5);
          const delta = base - materialBalance(deep.chess, mover);
          if (delta >= 2 && !top) out.push({ kind: 'losesMaterial', amount: delta, replySan: rm.san });
        }
      }
    }
  }

  // --- What the best move would have done ---
  const best = input.before.lines[0];
  if (best && res.bestUci) {
    const bc = new Chess(input.fenBefore);
    const bm = tryMove(bc, best.uci);
    if (bm) {
      const myMate = mateIn(best.score, mover);
      if (myMate !== null) {
        out.push({ kind: 'missedMate', n: myMate, bestSan: bm.san });
      } else {
        if (bm.captured) {
          const pre = new Chess(input.fenBefore);
          const win = see(pre, bm.to);
          if (win >= 2) out.push({ kind: 'missedWin', bestSan: bm.san, piece: bm.captured });
        }
        const fenB = bc.fen();
        const fork = forkTargets(fenB, bm.to);
        if (fork.length >= 2) out.push({ kind: 'missedFork', bestSan: bm.san, targets: fork });
        const pin = pinBy(fenB, bm.to);
        if (pin && fork.length < 2) out.push({ kind: 'missedPin', bestSan: bm.san, pinned: pin.pinned, behind: pin.behind });
        if (!out.some((m) => m.kind === 'missedWin' || m.kind === 'missedFork')) {
          const base = materialBalance(new Chess(input.fenBefore), mover);
          const deep = playLine(input.fenBefore, best.pv, 6);
          const gain = materialBalance(deep.chess, mover) - base;
          if (gain >= 2) out.push({ kind: 'missedMaterial', bestSan: bm.san, amount: gain });
        }
      }
    }
  }
  return out;
}
