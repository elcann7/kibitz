/**
 * Lichess puzzle dataset loader, lazy bucket cache, and human theme names.
 *
 * Data format in public/puzzles/index.json and bucket JSON files:
 * - fen: position BEFORE the opponent's setup move
 * - moves: space-separated UCI; moves[0] = opponent's setup move (auto-played),
 *   moves[1], moves[3], ... = solver moves; moves[2], moves[4], ... = opponent replies.
 */
import type { MoveClass } from '../types/models';

export interface PuzzleBucketMeta {
  from: number;
  to: number;
  count: number;
  file: string;
}

export interface PuzzleIndex {
  source: string;
  format: string;
  buckets: PuzzleBucketMeta[];
  themes: Record<string, number>;
}

export interface RawLichessPuzzle {
  id: string;
  fen: string;
  moves: string;
  rating: number;
  themes: string[];
}

export interface PuzzleItem {
  id: string;
  source: 'lichess' | 'personal';
  fen: string;
  /** UCI move sequence. */
  moves: string[];
  /**
   * True for Lichess puzzles where moves[0] is the opponent's setup move
   * played automatically before the user's first move (moves[1]).
   * False for personal puzzles where fen = fenBefore and moves[0] is the user's move.
   */
  hasSetupMove: boolean;
  rating: number;
  themes: string[];
  /** Optional metadata for personal mistake puzzles. */
  gameId?: string;
  ply?: number;
  moveNumber?: number;
  playedSan?: string;
  playedUci?: string;
  classification?: MoveClass;
  opponentName?: string;
}

/**
 * Human-readable English chess theme names (used in both AZ and EN per SPEC §2).
 */
export const THEME_LABELS: Record<string, string> = {
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  mateIn4: 'Mate in 4',
  mateIn5: 'Mate in 5',
  mate: 'Mate',
  backRankMate: 'Back rank mate',
  hangingPiece: 'Hanging piece',
  discoveredAttack: 'Discovered attack',
  discoveredCheck: 'Discovered check',
  trappedPiece: 'Trapped piece',
  endgame: 'Endgame',
  middlegame: 'Middlegame',
  opening: 'Opening',
  sacrifice: 'Sacrifice',
  deflection: 'Deflection',
  attraction: 'Attraction',
  defensiveMove: 'Defensive move',
  kingsideAttack: 'Kingside attack',
  queensideAttack: 'Queenside attack',
  attackingF2F7: 'Attacking f2/f7',
  smotheredMate: 'Smothered mate',
  arabianMate: 'Arabian mate',
  anastasiaMate: "Anastasia's mate",
  operaMate: 'Opera mate',
  bodenMate: "Boden's mate",
  pillsburysMate: "Pillsbury's mate",
  epauletteMate: 'Epaulette mate',
  hookMate: 'Hook mate',
  doubleBishopMate: 'Double bishop mate',
  dovetailMate: 'Dovetail mate',
  swallowstailMate: "Swallow's tail mate",
  triangleMate: 'Triangle mate',
  blindSwineMate: 'Blind swine mate',
  morphysMate: "Morphy's mate",
  cornerMate: 'Corner mate',
  killBoxMate: 'Kill box mate',
  vukovicMate: 'Vuković mate',
  balestraMate: 'Balestra mate',
  rookEndgame: 'Rook endgame',
  pawnEndgame: 'Pawn endgame',
  queenEndgame: 'Queen endgame',
  bishopEndgame: 'Bishop endgame',
  knightEndgame: 'Knight endgame',
  queenRookEndgame: 'Queen & rook endgame',
  advancedPawn: 'Advanced pawn',
  promotion: 'Promotion',
  underPromotion: 'Underpromotion',
  enPassant: 'En passant',
  castling: 'Castling',
  doubleCheck: 'Double check',
  intermezzo: 'Intermezzo',
  clearance: 'Clearance',
  capturingDefender: 'Capturing defender',
  zugzwang: 'Zugzwang',
  xRayAttack: 'X-ray attack',
  interference: 'Interference',
  quietMove: 'Quiet move',
  exposedKing: 'Exposed king',
  collinearMove: 'Collinear move',
  crushing: 'Crushing',
  advantage: 'Advantage',
  equality: 'Equality',
  oneMove: 'One-move puzzle',
  short: 'Short puzzle',
  long: 'Long puzzle',
  veryLong: 'Very long puzzle',
  master: 'Master games',
  masterVsMaster: 'Master vs Master',
  superGM: 'Super GM games',
};

/**
 * Pedagogical ordering for the Themes tab so core tactical themes
 * appear first, followed by checkmate patterns, endgames, and other tags.
 */
export const FEATURED_THEME_ORDER: readonly string[] = [
  'fork',
  'pin',
  'skewer',
  'hangingPiece',
  'discoveredAttack',
  'trappedPiece',
  'mateIn1',
  'mateIn2',
  'mateIn3',
  'backRankMate',
  'smotheredMate',
  'sacrifice',
  'deflection',
  'attraction',
  'capturingDefender',
  'defensiveMove',
  'attackingF2F7',
  'kingsideAttack',
  'queensideAttack',
  'endgame',
  'rookEndgame',
  'pawnEndgame',
  'queenEndgame',
  'bishopEndgame',
  'knightEndgame',
  'advancedPawn',
  'promotion',
  'doubleCheck',
  'discoveredCheck',
  'intermezzo',
  'clearance',
  'xRayAttack',
  'interference',
  'zugzwang',
  'quietMove',
  'exposedKing',
  'opening',
  'middlegame',
];

/** Themes that are meta-tags rather than training topics (still shown as tags if present). */
const META_ONLY_THEMES = new Set([
  'short',
  'long',
  'veryLong',
  'oneMove',
  'crushing',
  'advantage',
  'equality',
  'master',
  'masterVsMaster',
  'superGM',
]);

export function formatThemeName(key: string): string {
  const known = THEME_LABELS[key];
  if (known) return known;
  // Fallback: split camelCase -> Sentence case
  const spaced = key.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function isTrainingTheme(key: string): boolean {
  return !META_ONLY_THEMES.has(key);
}

export interface ThemeSummary {
  key: string;
  label: string;
  count: number;
}

export function getSortedThemeList(themeCounts: Record<string, number>): ThemeSummary[] {
  const orderIndex = new Map<string, number>();
  FEATURED_THEME_ORDER.forEach((key, idx) => orderIndex.set(key, idx));

  const entries: ThemeSummary[] = [];
  for (const [key, count] of Object.entries(themeCounts)) {
    if (count <= 0 || !isTrainingTheme(key)) continue;
    entries.push({ key, label: formatThemeName(key), count });
  }

  entries.sort((a, b) => {
    const ai = orderIndex.get(a.key);
    const bi = orderIndex.get(b.key);
    if (ai !== undefined && bi !== undefined) return ai - bi;
    if (ai !== undefined) return -1;
    if (bi !== undefined) return 1;
    return b.count - a.count;
  });

  return entries;
}

let cachedIndex: PuzzleIndex | null = null;
let indexPromise: Promise<PuzzleIndex> | null = null;
const bucketCache = new Map<number, PuzzleItem[]>();
const bucketPromises = new Map<number, Promise<PuzzleItem[]>>();

export async function loadPuzzleIndex(): Promise<PuzzleIndex> {
  if (cachedIndex) return cachedIndex;
  if (!indexPromise) {
    indexPromise = fetch('/puzzles/index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load puzzle index (${res.status})`);
        return res.json() as Promise<PuzzleIndex>;
      })
      .then((data) => {
        cachedIndex = data;
        return data;
      })
      .catch((err) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

export function clampBucketFrom(rating: number, buckets: readonly PuzzleBucketMeta[]): number {
  if (buckets.length === 0) return 1200;
  // Prefer a bucket whose [from, to] range contains `rating`
  const exact = buckets.find((b) => rating >= b.from && rating <= b.to);
  if (exact) return exact.from;
  // Otherwise pick the nearest bucket from index.json
  let best = buckets[0]!;
  let bestDist = Math.abs(rating - (best.from + best.to) / 2);
  for (let i = 1; i < buckets.length; i += 1) {
    const b = buckets[i]!;
    const dist = Math.abs(rating - (b.from + b.to) / 2);
    if (dist < bestDist) {
      best = b;
      bestDist = dist;
    }
  }
  return best.from;
}

export async function loadPuzzleBucket(bucketFrom: number): Promise<PuzzleItem[]> {
  const existing = bucketCache.get(bucketFrom);
  if (existing) return existing;

  const inflight = bucketPromises.get(bucketFrom);
  if (inflight) return inflight;

  const idx = await loadPuzzleIndex();
  const meta = idx.buckets.find((b) => b.from === bucketFrom);
  if (!meta) return [];

  const promise = fetch(`/puzzles/${meta.file}`)
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to load puzzle bucket ${meta.file} (${res.status})`);
      return res.json() as Promise<RawLichessPuzzle[]>;
    })
    .then((rows) => {
      const items: PuzzleItem[] = rows.map((row) => ({
        id: row.id,
        source: 'lichess',
        fen: row.fen,
        moves: row.moves.trim().split(/\s+/).filter(Boolean),
        hasSetupMove: true,
        rating: row.rating,
        themes: row.themes,
      }));
      bucketCache.set(bucketFrom, items);
      bucketPromises.delete(bucketFrom);
      return items;
    })
    .catch((err) => {
      bucketPromises.delete(bucketFrom);
      throw err;
    });

  bucketPromises.set(bucketFrom, promise);
  return promise;
}

/**
 * Returns bucket `from` values ordered outward from the user's current rating.
 */
export function getBucketsOrderedByProximity(
  rating: number,
  buckets: readonly PuzzleBucketMeta[],
): number[] {
  const center = clampBucketFrom(rating, buckets);
  return [...buckets]
    .map((b) => b.from)
    .sort((a, b) => {
      const da = Math.abs(a - center);
      const db = Math.abs(b - center);
      if (da !== db) return da - db;
      return a - b;
    });
}

function pickRandomNearRating(
  candidates: readonly PuzzleItem[],
  targetRating: number,
  count: number,
  excludeIds: Set<string>,
): PuzzleItem[] {
  const available = candidates.filter((p) => !excludeIds.has(p.id));
  if (available.length === 0) return [];

  // Prefer puzzles within ±120 of target rating, widening if needed
  const narrow = available.filter((p) => Math.abs(p.rating - targetRating) <= 120);
  const pool = narrow.length >= count * 2 ? narrow : available;

  // Fisher-Yates partial shuffle for unbiased sampling
  const copy = [...pool];
  const take = Math.min(count, copy.length);
  const picked: PuzzleItem[] = [];
  for (let i = 0; i < take; i += 1) {
    const j = i + Math.floor(Math.random() * (copy.length - i));
    const item = copy[j]!;
    copy[j] = copy[i]!;
    picked.push(item);
    excludeIds.add(item.id);
  }
  return picked;
}

/**
 * Lazily loads buckets around `rating` and picks `count` puzzles,
 * optionally filtered by a Lichess theme key.
 */
export async function pickLichessPuzzles(options: {
  rating: number;
  count: number;
  theme?: string;
  excludeIds?: Iterable<string>;
}): Promise<PuzzleItem[]> {
  const index = await loadPuzzleIndex();
  const orderedBuckets = getBucketsOrderedByProximity(options.rating, index.buckets);
  const exclude = new Set<string>(options.excludeIds ?? []);
  const result: PuzzleItem[] = [];

  for (const bucketFrom of orderedBuckets) {
    const bucket = await loadPuzzleBucket(bucketFrom);
    const filtered = options.theme
      ? bucket.filter((p) => p.themes.includes(options.theme!))
      : bucket;

    if (filtered.length > 0) {
      const needed = options.count - result.length;
      const chosen = pickRandomNearRating(filtered, options.rating, needed, exclude);
      result.push(...chosen);
    }

    if (result.length >= options.count) break;
  }

  return result;
}

/**
 * Fetches a specific Lichess puzzle by ID + known rating (e.g. for due SRS puzzles).
 */
export async function findLichessPuzzleById(
  id: string,
  ratingHint: number,
): Promise<PuzzleItem | null> {
  const index = await loadPuzzleIndex();
  const ordered = getBucketsOrderedByProximity(ratingHint, index.buckets);
  for (const bucketFrom of ordered.slice(0, 3)) {
    const bucket = await loadPuzzleBucket(bucketFrom);
    const found = bucket.find((p) => p.id === id);
    if (found) return found;
  }
  return null;
}
