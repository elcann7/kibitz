/**
 * "Why this move?" — short, board-proven reasons for a move (AZ + EN).
 * Every reason is computed from the position with chess.js; nothing is guessed.
 * Used by explain.ts for good moves (what the move does) and for the engine's
 * better move after a mistake (what you missed).
 */
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../engine/types';
import { VALUE, attackedTargets, hangingPieces, opposite, see, tryMove } from './board-utils';
import { forkTargets, pinBy } from './motifs';

type Lang = 'az' | 'en';

const EN: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const AZ: Record<PieceSymbol, string> = { p: 'piyada', n: 'at', b: 'fil', r: 'top', q: 'vəzir', k: 'şah' };
/** Definite accusative: "atı udur", "fili qoruyur". */
const AZ_ACC: Record<PieceSymbol, string> = { p: 'piyadanı', n: 'atı', b: 'fili', r: 'topu', q: 'vəziri', k: 'şahı' };
/** Dative: "vəzirə çevirir". */
const AZ_DAT: Record<PieceSymbol, string> = { p: 'piyadaya', n: 'ata', b: 'filə', r: 'topa', q: 'vəzirə', k: 'şaha' };

const CENTRE = new Set<Square>(['d4', 'e4', 'd5', 'e5']);
const BIG_CENTRE = new Set<Square>(['c4', 'c5', 'f4', 'f5', 'c3', 'c6', 'f3', 'f6']);

export const FOLLOW_AZ = 'növbəti fikir: ';
export const FOLLOW_EN = 'the follow-up idea is ';

export interface MoveContext {
  /** Engine line starting with this move (UCI), used for the follow-up idea. */
  pv?: string[];
  /** 1-based full-move number. */
  moveNumber?: number;
  /** Opponent's previous move, to recognise recaptures. */
  prevMove?: { to: string; captured: boolean };
}

function list(lang: Lang, items: string[]): string {
  if (items.length <= 1) return items.join('');
  return items.slice(0, -1).join(', ') + (lang === 'az' ? ' və ' : ' and ') + items[items.length - 1];
}

function isPassed(chess: Chess, sq: Square, color: Color): boolean {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]);
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.type !== 'p' || p.color === color) continue;
      const f = p.square.charCodeAt(0) - 97;
      const r = Number(p.square[1]);
      if (Math.abs(f - file) > 1) continue;
      if (color === 'w' ? r > rank : r < rank) return false;
    }
  }
  return true;
}

function fileHasOwnPawn(chess: Chess, file: string, color: Color): boolean {
  for (let r = 1; r <= 8; r++) {
    const p = chess.get(`${file}${r}` as Square);
    if (p && p.type === 'p' && p.color === color) return true;
  }
  return false;
}

function nonPawnCount(chess: Chess): number {
  let n = 0;
  for (const row of chess.board()) for (const p of row) if (p && p.type !== 'p' && p.type !== 'k') n++;
  return n;
}

/**
 * Up to two short reasons describing what `uci` does in `fenBefore`.
 * Returns sentence fragments without a trailing full stop, e.g. "develops the knight toward the centre".
 */
export function moveReasons(fenBefore: string, uci: string, lang: Lang, ctx: MoveContext = {}): string[] {
  const az = lang === 'az';
  const P = az ? AZ : EN;
  const before = new Chess(fenBefore);
  const mover = before.turn() as Color;
  const after = new Chess(fenBefore);
  const m: Move | null = tryMove(after, uci);
  if (!m) return [];
  const fenAfter = after.fen();
  const out: string[] = [];
  const push = (s: string) => {
    if (out.length < 2 && !out.includes(s)) out.push(s);
  };

  if (after.isCheckmate()) return [az ? 'Mate edir' : 'delivers Mate'];

  // Castling
  if (m.isKingsideCastle() || m.isQueensideCastle()) {
    push(az ? 'Castling: şah təhlükəsiz yerə keçir, top oyuna qoşulur' : 'castles: the king gets safe and the rook joins the game');
  }

  // Promotion
  if (m.promotion) push(az ? `piyadanı ${AZ_DAT[m.promotion]} çevirir` : `promotes the pawn to a ${P[m.promotion]}`);

  // Captures
  if (m.captured) {
    const cap = m.captured;
    const recapture = ctx.prevMove?.captured && ctx.prevMove.to === m.to;
    const opp = new Chess(fenAfter);
    const back = see(opp, m.to as Square); // what the opponent wins back on that square
    const net = VALUE[cap] - back;
    if (recapture) push(az ? `${AZ_ACC[cap]} geri alır və materialı bərpa edir` : `recaptures the ${P[cap]}, restoring material`);
    else if (net >= 2) push(az ? `${m.to} xanasındakı ${AZ_ACC[cap]} udur` : `wins the ${P[cap]} on ${m.to}`);
    else if (net >= 1) push(az ? `${m.to} xanasındakı ${AZ_ACC[cap]} alır və bir piyada qazanır` : `takes the ${P[cap]} on ${m.to} and comes out a pawn up`);
    else if (net < 0)
      push(
        az
          ? `${m.to} xanasındakı ${AZ_ACC[cap]} alır və aktivlik üçün material verir`
          : `takes on ${m.to}, giving up material for activity`,
      );
    else if (cap === 'p' && m.piece === 'p') push(az ? `${m.to} xanasındakı piyadanı alır` : `takes the pawn on ${m.to}`);
    else push(az ? `${AZ_ACC[cap]} alıb fiqurları dəyişir` : `trades by taking the ${P[cap]}`);
  }

  // Fork / pin / direct attack created by the moved piece
  const fork = forkTargets(fenAfter, m.to as Square);
  if (fork.length >= 2) {
    push(az ? `Fork: ${list(lang, fork.map((t) => P[t]))} eyni anda hücum altındadır` : `Fork: hits the ${list(lang, fork.map((t) => P[t]))} at once`);
  } else {
    const pin = pinBy(fenAfter, m.to as Square);
    if (pin) {
      push(
        pin.pinned === 'k'
          ? az
            ? `Skewer: şahın arxasındakı ${AZ_ACC[pin.behind]} hədəfə alır`
            : `Skewer: targets the ${P[pin.behind]} behind the king`
          : az
            ? `Pin: ${AZ_ACC[pin.pinned]} arxasındakı ${P[pin.behind]} üzündən bağlayır`
            : `Pin: ties the ${P[pin.pinned]} to the ${P[pin.behind]}`,
      );
    } else if (!m.captured) {
      const targets = attackedTargets(fenAfter, m.to as Square).filter(
        (t) => t.piece !== 'k' && (VALUE[t.piece] > VALUE[m.piece] || hangingPieces(fenAfter, opposite(mover)).some((h) => h.square === t.square)),
      );
      const top = targets.sort((a, b) => VALUE[b.piece] - VALUE[a.piece])[0];
      if (top) push(az ? `${top.square} xanasındakı ${AZ_ACC[top.piece]} hücum altına alır` : `attacks the ${P[top.piece]} on ${top.square}`);
    }
  }
  if (after.inCheck() && out.length === 0) push(az ? 'Check verir və rəqibi cavab verməyə məcbur edir' : 'gives check and forces a reply');

  // Saving / defending
  const hangBefore = hangingPieces(fenBefore, mover);
  const hangAfter = new Set(hangingPieces(fenAfter, mover).map((h) => h.square));
  const saved = hangBefore.find((h) => h.square === m.from);
  if (saved && !m.captured && !hangAfter.has(m.to as Square)) {
    push(az ? `hücum altındakı ${AZ_ACC[m.piece]} təhlükəsiz yerə çəkir` : `moves the attacked ${P[m.piece]} to safety`);
  } else {
    const defended = hangBefore.find((h) => h.square !== m.from && !hangAfter.has(h.square));
    if (defended) push(az ? `${defended.square} xanasındakı ${AZ_ACC[defended.piece]} qoruyur` : `defends the ${P[defended.piece]} on ${defended.square}`);
  }

  // Positional ideas
  const moveNo = ctx.moveNumber ?? 20;
  const backRank = mover === 'w' ? '1' : '8';
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === backRank && moveNo <= 15) {
    push(az ? `${AZ_ACC[m.piece]} inkişaf etdirir və mərkəzə nəzarəti artırır` : `develops the ${P[m.piece]} toward the centre`);
  }
  if (m.piece === 'p' && CENTRE.has(m.to as Square) && moveNo <= 15) {
    push(az ? 'mərkəzdə yer tutur' : 'claims space in the centre');
  } else if (m.piece === 'p' && BIG_CENTRE.has(m.to as Square) && moveNo <= 12) {
    push(az ? 'mərkəzi dəstəkləyir' : 'supports the fight for the centre');
  }
  if (m.piece === 'r' && !fileHasOwnPawn(after, m.to[0]!, mover) && m.from[0] !== m.to[0]) {
    push(az ? `topu açıq ${m.to[0]}-xəttinə çıxarır` : `puts the rook on the open ${m.to[0]}-file`);
  }
  if (m.piece === 'p' && isPassed(after, m.to as Square, mover)) {
    const rank = Number(m.to[1]);
    if ((mover === 'w' && rank >= 5) || (mover === 'b' && rank <= 4)) {
      push(az ? 'keçid piyadasını irəli aparır' : 'pushes the passed pawn');
    }
  }
  if (m.piece === 'k' && !m.isKingsideCastle() && !m.isQueensideCastle() && nonPawnCount(after) <= 6) {
    push(az ? 'şahı aktivləşdirir (endşpildə şah güclü fiqurdur)' : 'activates the king, a strong piece in the endgame');
  }

  // Follow-up idea from the engine line: our next move.
  if (out.length < 2 && ctx.pv && ctx.pv.length >= 3) {
    const c = new Chess(fenBefore);
    const a = tryMove(c, ctx.pv[0]!);
    const b = a ? tryMove(c, ctx.pv[1]!) : null;
    const next = b ? tryMove(c, ctx.pv[2]!) : null;
    if (next) push(az ? `${FOLLOW_AZ}${next.san}` : `${FOLLOW_EN}${next.san}`);
  }
  return out;
}

/** One sentence from the reasons, capitalised, with a full stop. */
export function reasonSentence(reasons: string[], _lang: Lang): string | null {
  if (reasons.length === 0) return null;
  const joined = reasons.join('; ');
  // Keep square names lower-case ("e5 ..."), capitalise everything else.
  const first = /^[a-h][1-8]\b/.test(joined) ? joined : joined.charAt(0).toUpperCase() + joined.slice(1);
  return first + '.';
}
