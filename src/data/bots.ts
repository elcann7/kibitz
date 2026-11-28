import { BOT_LEVELS, type BotLevel } from '../engine/bot';
import type { Language } from '../types/models';

export type BotTier = 'beginner' | 'casual' | 'club' | 'master' | 'engine';

export interface BotProfile {
  id: string;
  name: string;
  monogram: string;
  tier: BotTier;
  accentVar: string;
  tagline: Record<Language, string>;
  level: BotLevel;
}

interface BotMeta {
  name: string;
  monogram: string;
  tier: BotTier;
  accentVar: string;
  tagline: Record<Language, string>;
}

const BOT_META_BY_ID: Record<string, BotMeta> = {
  r250: {
    name: 'Tural',
    monogram: 'TU',
    tier: 'beginner',
    accentVar: 'var(--nav-openings)',
    tagline: {
      en: 'Just learned the rules; loves pushing pawns and trading fast.',
      az: 'Qaydaları yenicə öyrənib; piyada sürməyi və tez dəyişməyi sevir.',
    },
  },
  r400: {
    name: 'Nigar',
    monogram: 'NI',
    tier: 'beginner',
    accentVar: 'var(--nav-openings)',
    tagline: {
      en: 'Curious and bold, often leaves a piece undefended.',
      az: 'Maraqlı və cəsarətli oynayır, tez-tez fiqurları müdafiəsiz qoyur.',
    },
  },
  r600: {
    name: 'Kamran',
    monogram: 'KA',
    tier: 'beginner',
    accentVar: 'var(--nav-today)',
    tagline: {
      en: 'Brings the queen out early looking for quick Check threats.',
      az: 'Sürətli Check təhdidləri üçün vəziri erkən oyuna çıxarır.',
    },
  },
  r800: {
    name: 'Aysel',
    monogram: 'AY',
    tier: 'casual',
    accentVar: 'var(--nav-today)',
    tagline: {
      en: 'Develops sensibly, though two-move tactics still slip past.',
      az: 'Fiqurları səliqəli inkişaf etdirir, amma iki gedişlik taktikaları qaçırır.',
    },
  },
  r1000: {
    name: 'Orxan',
    monogram: 'OR',
    tier: 'casual',
    accentVar: 'var(--nav-puzzles)',
    tagline: {
      en: 'Castles early, guards the centre, and plays steady chess.',
      az: 'Erkən Castling edir, mərkəzi qoruyur və sakit oyun qurur.',
    },
  },
  r1200: {
    name: 'Leyla',
    monogram: 'LE',
    tier: 'casual',
    accentVar: 'var(--nav-puzzles)',
    tagline: {
      en: 'Spots Forks and Pins quickly and punishes hanging pieces.',
      az: 'Fork və Pin-ləri tez görür, müdafiəsiz fiqurları cəzalandırır.',
    },
  },
  r1400: {
    name: 'Rəşad',
    monogram: 'RƏ',
    tier: 'club',
    accentVar: 'var(--nav-games)',
    tagline: {
      en: 'Patient positional thinker who improves pieces step by step.',
      az: 'Fiqurlarını addım-addım gücləndirən səbirli mövqe oyunçusu.',
    },
  },
  r1600: {
    name: 'Səbinə',
    monogram: 'SƏ',
    tier: 'club',
    accentVar: 'var(--nav-games)',
    tagline: {
      en: 'Sharp tactician who thrives in open middlegame battles.',
      az: 'Açıq orta oyun mübarizələrində güclü olan kəskin taktika ustası.',
    },
  },
  r1800: {
    name: 'Elvin',
    monogram: 'EL',
    tier: 'club',
    accentVar: 'var(--nav-analysis)',
    tagline: {
      en: 'Disciplined club player with sturdy endgame conversion.',
      az: 'Möhkəm sonluq texnikasına malik intizamlı klub oyunçusu.',
    },
  },
  r2000: {
    name: 'Fərid',
    monogram: 'FƏ',
    tier: 'master',
    accentVar: 'var(--nav-analysis)',
    tagline: {
      en: 'Calculates deeply and defends tough positions stubbornly.',
      az: 'Dərin hesablayır və çətin mövqeləri inadla müdafiə edir.',
    },
  },
  r2200: {
    name: 'Günel',
    monogram: 'GÜ',
    tier: 'master',
    accentVar: 'var(--nav-progress)',
    tagline: {
      en: 'Master precision in pawn structures and tactical refutations.',
      az: 'Piyada strukturlarında və taktiki təkziblərdə usta dəqiqliyi.',
    },
  },
  r2500: {
    name: 'Teymur',
    monogram: 'TE',
    tier: 'master',
    accentVar: 'var(--nav-progress)',
    tagline: {
      en: 'Relentless grandmaster pressure on every square.',
      az: 'Hər xanada qrossmeyster təzyiqi; nadir hallarda şans verir.',
    },
  },
  max: {
    name: 'Stockfish Max',
    monogram: 'SF',
    tier: 'engine',
    accentVar: 'var(--nav-play)',
    tagline: {
      en: 'Full-strength Stockfish 19 search with zero concessions.',
      az: 'Tam güclü Stockfish 19 axtarışı, heç bir güzəşt yoxdur.',
    },
  },
};

export const BOT_PROFILES: readonly BotProfile[] = BOT_LEVELS.map((level) => {
  const meta = BOT_META_BY_ID[level.id] ?? {
    name: `Bot ${level.rating}`,
    monogram: 'BT',
    tier: 'club' as const,
    accentVar: 'var(--nav-play)',
    tagline: {
      en: `Plays around ${level.rating} strength.`,
      az: `Təxminən ${level.rating} gücündə oynayır.`,
    },
  };
  return {
    id: level.id,
    name: meta.name,
    monogram: meta.monogram,
    tier: meta.tier,
    accentVar: meta.accentVar,
    tagline: meta.tagline,
    level,
  };
});

export function getBotById(id: string): BotProfile {
  return BOT_PROFILES.find((b) => b.id === id) ?? BOT_PROFILES[4] ?? BOT_PROFILES[0]!;
}

export function pickDefaultBotId(userRating?: number): string {
  if (!userRating || !Number.isFinite(userRating) || userRating <= 0) {
    return 'r1000';
  }
  let best = BOT_PROFILES[0]!;
  let bestDiff = Math.abs(best.level.rating - userRating);
  for (const bot of BOT_PROFILES) {
    const diff = Math.abs(bot.level.rating - userRating);
    if (diff < bestDiff) {
      best = bot;
      bestDiff = diff;
    }
  }
  return best.id;
}
