/**
 * Coach text (AZ + EN). Chess terms (class names, Fork, Pin, Skewer, Mate,
 * Sacrifice) stay English in both languages, as the user asked.
 */
import type { PieceSymbol } from 'chess.js';
import type { Classification, PlyInput, PlyResult } from '../engine/types';
import { formatScore } from '../engine/winprob';
import { sanOf, tryMove } from './board-utils';
import { Chess } from 'chess.js';
import { detectMotifs, type Motif } from './motifs';
import { FOLLOW_AZ, FOLLOW_EN, moveReasons, reasonSentence } from './describe';

export type Lang = 'az' | 'en';

export const CLASS_LABEL: Record<Classification, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
};

const PIECE: Record<Lang, Record<PieceSymbol, string>> = {
  en: { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' },
  az: { p: 'piyada', n: 'at', b: 'fil', r: 'top', q: 'vəzir', k: 'şah' },
};

function list(lang: Lang, items: string[]): string {
  if (items.length <= 1) return items.join('');
  const and = lang === 'az' ? ' və ' : ' and ';
  return items.slice(0, -1).join(', ') + and + items[items.length - 1];
}

/** "Nf5 is a Blunder" / "Nf5 — Blunder" */
export function headline(san: string, cls: Classification, lang: Lang): string {
  const label = CLASS_LABEL[cls];
  if (lang === 'az') return `${san} — ${label}`;
  if (cls === 'best') return `${san} is the best move`;
  if (cls === 'book') return `${san} is a Book move`;
  if (cls === 'inaccuracy') return `${san} is an Inaccuracy`;
  if (cls === 'mistake' || cls === 'blunder' || cls === 'miss') return `${san} is a ${label}`;
  return `${san} is ${label}`;
}

function sentence(m: Motif, lang: Lang): string | null {
  const P = PIECE[lang];
  const az = lang === 'az';
  switch (m.kind) {
    case 'deliversMate':
      return az ? 'Mate. Oyun bitdi.' : 'Mate. Game over.';
    case 'sacrifice':
      if (m.leadsToMate !== null)
        return az
          ? `${cap(P[m.piece])} qurban verilir (Sacrifice) və bu, ${m.leadsToMate} gedişdə Mate-ə aparır.`
          : `You sacrifice the ${P[m.piece]} and it leads to Mate in ${m.leadsToMate}.`;
      return az
        ? `${cap(P[m.piece])} qurban verilir (Sacrifice), amma mühərrik bunun işlədiyini təsdiqləyir: rəqib onu alsa, mövqe sənin xeyrinə açılır.`
        : `You offer the ${P[m.piece]} as a Sacrifice, and the engine confirms it works: taking it opens the position in your favour.`;
    case 'onlyMove':
      return az
        ? 'Bu mövqedə yeganə yaxşı gediş bu idi; digər gedişlər üstünlüyü itirirdi.'
        : 'This was the only good move here; everything else gave the advantage away.';
    case 'allowsMate':
      return az
        ? `Bu gediş rəqibə ${m.n} gedişdə Mate imkanı verir${m.line.length ? ` (${m.line.join(' ')})` : ''}.`
        : `This allows Mate in ${m.n}${m.line.length ? ` (${m.line.join(' ')})` : ''}.`;
    case 'hangs':
      return m.byMove
        ? az
          ? `${cap(P[m.piece])} ${m.square} xanasına müdafiəsiz gedir; rəqib onu pulsuz ala bilər.`
          : `The ${P[m.piece]} goes to ${m.square} where it can simply be taken.`
        : az
          ? `${m.square} xanasındakı ${P[m.piece]} müdafiəsiz qalır; rəqib onu ala bilər.`
          : `This leaves your ${P[m.piece]} on ${m.square} undefended.`;
    case 'allowsFork':
      return az
        ? `Rəqib ${m.replySan} ilə Fork edir: ${list(lang, m.targets.map((t) => P[t]))} eyni anda hücum altında qalır.`
        : `${m.replySan} is a Fork, attacking your ${list(lang, m.targets.map((t) => P[t]))} at once.`;
    case 'allowsPin':
      return m.pinned === 'k'
        ? az
          ? `Rəqib ${m.replySan} ilə Skewer edir: şah çəkilməlidir, arxadakı ${P[m.behind]} itir.`
          : `${m.replySan} is a Skewer: your king must move and the ${P[m.behind]} behind it falls.`
        : az
          ? `Rəqib ${m.replySan} ilə Pin edir: ${P[m.pinned]} arxasındakı ${P[m.behind]} üzündən tərpənə bilmir.`
          : `${m.replySan} creates a Pin: your ${P[m.pinned]} can't move because of the ${P[m.behind]} behind it.`;
    case 'losesMaterial':
      return az
        ? `${m.replySan}-dan sonra təxminən ${m.amount} xal material itirirsən.`
        : `After ${m.replySan} you lose about ${m.amount} points of material.`;
    case 'missedMate':
      return az
        ? `${m.bestSan} ilə ${m.n} gedişdə Mate var idi.`
        : `${m.bestSan} was Mate in ${m.n}.`;
    case 'missedWin':
      return az
        ? `${m.bestSan} rəqibin müdafiəsiz ${AZ_ACC[m.piece]} udurdu.`
        : `${m.bestSan} wins the undefended ${P[m.piece]}.`;
    case 'missedFork':
      return az
        ? `${m.bestSan} Fork idi: ${list(lang, m.targets.map((t) => P[t]))} eyni anda hücum altına düşürdü.`
        : `${m.bestSan} was a Fork on the ${list(lang, m.targets.map((t) => P[t]))}.`;
    case 'missedPin':
      return m.pinned === 'k'
        ? az
          ? `${m.bestSan} Skewer idi: şah çəkiləndən sonra ${P[m.behind]} alınırdı.`
          : `${m.bestSan} was a Skewer winning the ${P[m.behind]} behind the king.`
        : az
          ? `${m.bestSan} Pin edirdi: ${P[m.pinned]} ${P[m.behind]} üzündən bağlanırdı.`
          : `${m.bestSan} pinned the ${P[m.pinned]} to the ${P[m.behind]}.`;
    case 'missedMaterial':
      return az
        ? `${m.bestSan} ilə təxminən ${m.amount} xal material qazanmaq olardı.`
        : `${m.bestSan} would have won about ${m.amount} points of material.`;
  }
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "rəqibin atını": possessive + accusative forms. */
const AZ_ACC: Record<PieceSymbol, string> = {
  p: 'piyadasını',
  n: 'atını',
  b: 'filini',
  r: 'topunu',
  q: 'vəzirini',
  k: 'şahını',
};

export interface Explanation {
  headline: string;
  sentences: string[];
  motifs: Motif[];
}

/**
 * Builds the coach comment for one ply.
 * @param openingName optional opening name for Book moves.
 */
export function explain(input: PlyInput, res: PlyResult, lang: Lang, openingName?: string): Explanation {
  const san = sanOf(input.fenBefore, input.playedUci);
  const motifs = detectMotifs(input, res);
  const az = lang === 'az';
  const sentences: string[] = [];

  for (const m of motifs) {
    const s = sentence(m, lang);
    if (s) sentences.push(s);
    if (sentences.length >= 2) break;
  }

  if (res.cls === 'book') {
    sentences.unshift(
      openingName
        ? az
          ? `Nəzəriyyə gedişidir: ${openingName}.`
          : `A known opening move: ${openingName}.`
        : az
          ? 'Açılış nəzəriyyəsində olan gedişdir.'
          : 'A known opening move.',
    );
  }

  const bad = res.cls === 'inaccuracy' || res.cls === 'mistake' || res.cls === 'miss' || res.cls === 'blunder';
  const bestLine = input.before.lines[0];
  if (bad && res.bestUci && bestLine) {
    const bestSan = sanOf(input.fenBefore, res.bestUci);
    const mentioned = motifs.some((m) => 'bestSan' in m);
    const evalBefore = formatScore(bestLine.score);
    const afterScore = input.after.lines[0]?.score;
    const evalAfter = afterScore ? formatScore(afterScore) : null;
    if (!mentioned) {
      // Say WHY the better move is better, not only which move it was.
      const why = moveReasons(input.fenBefore, res.bestUci, lang, {
        pv: bestLine.pv,
        moveNumber: input.moveNumber,
        prevMove: input.prevMove,
      })[0];
      const evalPart = evalAfter ? (az ? ` (${evalBefore} əvəzinə ${evalAfter} oldu)` : ` (${evalBefore}; after your move ${evalAfter})`) : '';
      const plan = why?.startsWith(FOLLOW_AZ) || why?.startsWith(FOLLOW_EN) ? why.split(az ? FOLLOW_AZ : FOLLOW_EN)[1] : null;
      sentences.push(
        plan
          ? az
            ? `Daha yaxşısı ${bestSan} idi, ardınca ${plan} planı ilə${evalPart}.`
            : `Better was ${bestSan}, planning ${plan}${evalPart}.`
          : az
            ? `Daha yaxşısı ${bestSan} idi: ${why ?? ''}${evalPart}.`.replace(': (', ' (').replace(': .', '.')
            : `Better was ${bestSan}${why ? `, which ${why}` : ''}${evalPart}.`,
      );
    }
    // What the opponent can do now: the concrete refutation of the mistake.
    const reply = input.after.lines[0];
    const explainedReply = motifs.some((m) => m.kind === 'allowsMate' || m.kind === 'allowsFork' || m.kind === 'allowsPin' || m.kind === 'losesMaterial' || m.kind === 'hangs');
    if (reply && !explainedReply && sentences.length < 3) {
      const fenAfter = afterFen(input);
      if (fenAfter) {
        const replySan = sanOf(fenAfter, reply.uci);
        const played = new Chess(input.fenBefore).move({ from: input.playedUci.slice(0, 2), to: input.playedUci.slice(2, 4), promotion: input.playedUci[4] });
        const why = moveReasons(fenAfter, reply.uci, lang, {
          pv: reply.pv,
          moveNumber: input.moveNumber,
          prevMove: { to: played.to, captured: Boolean(played.captured) },
        })[0];
        if (why && !why.startsWith(FOLLOW_AZ) && !why.startsWith(FOLLOW_EN)) {
          sentences.push(az ? `İndi rəqib ${replySan} oynaya bilər: ${why}.` : `Now your opponent can play ${replySan}, which ${why}.`);
        } else {
          sentences.push(az ? `İndi rəqib ${replySan} ilə üstünlüyü ələ alır.` : `Now ${replySan} gives your opponent the upper hand.`);
        }
      }
    }
    if (res.cls === 'miss' && sentences.length < 3) {
      sentences.push(az ? 'Rəqib səhv etmişdi, amma bu fürsətdən istifadə olunmadı.' : 'Your opponent had just erred, and the chance slipped by.');
    }
  }

  // What the played move does, for every move that was not a mistake.
  if (!bad && sentences.length < 3 && !motifs.some((m) => m.kind === 'deliversMate')) {
    const playedIsBest = res.bestUci !== null && res.bestUci.slice(0, 4) === input.playedUci.slice(0, 4);
    const pv = playedIsBest ? bestLine?.pv : [input.playedUci, ...(input.after.lines[0]?.pv ?? [])];
    const reasons = moveReasons(input.fenBefore, input.playedUci, lang, {
      pv,
      moveNumber: input.moveNumber,
      prevMove: input.prevMove,
    });
    const text = reasonSentence(reasons, lang);
    if (text) sentences.push(text);
  }

  if (sentences.length === 0) {
    sentences.push(
      res.cls === 'best' || res.cls === 'great' || res.cls === 'brilliant'
        ? az
          ? 'Mühərrikin də seçdiyi gediş.'
          : 'The engine agrees.'
        : res.cls === 'excellent' || res.cls === 'good'
          ? az
            ? 'Yaxşı gediş; mövqe demək olar ki dəyişmədi.'
            : 'A solid move; the evaluation barely changed.'
          : az
            ? 'Mövqe pisləşdi.'
            : 'The position got worse.',
    );
  }

  return { headline: headline(san, res.cls, lang), sentences: sentences.slice(0, 3), motifs };
}

function afterFen(input: PlyInput): string | null {
  const c = new Chess(input.fenBefore);
  return tryMove(c, input.playedUci) ? c.fen() : null;
}
