import { BOT_LEVELS, type BotLevel } from '../engine/bot';
import { az } from '../i18n/az';
import { en, type TranslationKey } from '../i18n/en';
import type { Language } from '../types/models';

export type BotStrengthGroup = 'beginner' | 'intermediate' | 'advanced' | 'master';

export type BotStyleTag =
  | 'beginner'
  | 'attacker'
  | 'gambiteer'
  | 'solid'
  | 'positional'
  | 'endgameGrinder'
  | 'tactician'
  | 'grandmaster'
  | 'engine';

export interface BotProfile {
  id: string;
  name: string;
  group: BotStrengthGroup;
  groupKey: TranslationKey;
  style: BotStyleTag;
  styleKey: TranslationKey;
  taglineKey: TranslationKey;
  tagline: Record<Language, string>;
  level: BotLevel;
}

export interface BotGroupSection {
  group: BotStrengthGroup;
  labelKey: TranslationKey;
  rangeLabel: string;
  bots: readonly BotProfile[];
}

interface BotMeta {
  name: string;
  group: BotStrengthGroup;
  style: BotStyleTag;
  taglineKey: TranslationKey;
}

const GROUP_LABEL_KEY: Record<BotStrengthGroup, TranslationKey> = {
  beginner: 'play.group.beginner',
  intermediate: 'play.group.intermediate',
  advanced: 'play.group.advanced',
  master: 'play.group.master',
};

const STYLE_LABEL_KEY: Record<BotStyleTag, TranslationKey> = {
  beginner: 'play.style.beginner',
  attacker: 'play.style.attacker',
  gambiteer: 'play.style.gambiteer',
  solid: 'play.style.solid',
  positional: 'play.style.positional',
  endgameGrinder: 'play.style.endgameGrinder',
  tactician: 'play.style.tactician',
  grandmaster: 'play.style.grandmaster',
  engine: 'play.style.engine',
};

const BOT_META_BY_ID: Record<string, BotMeta> = {
  r250: {
    name: 'Pip',
    group: 'beginner',
    style: 'beginner',
    taglineKey: 'play.bot.r250.line',
  },
  r400: {
    name: 'Mila',
    group: 'beginner',
    style: 'attacker',
    taglineKey: 'play.bot.r400.line',
  },
  r600: {
    name: 'Toby',
    group: 'beginner',
    style: 'beginner',
    taglineKey: 'play.bot.r600.line',
  },
  r800: {
    name: 'Nora',
    group: 'beginner',
    style: 'attacker',
    taglineKey: 'play.bot.r800.line',
  },
  r1000: {
    name: 'Leo',
    group: 'intermediate',
    style: 'solid',
    taglineKey: 'play.bot.r1000.line',
  },
  r1200: {
    name: 'Ivy',
    group: 'intermediate',
    style: 'solid',
    taglineKey: 'play.bot.r1200.line',
  },
  r1400: {
    name: 'Felix',
    group: 'intermediate',
    style: 'gambiteer',
    taglineKey: 'play.bot.r1400.line',
  },
  r1600: {
    name: 'Sasha',
    group: 'advanced',
    style: 'tactician',
    taglineKey: 'play.bot.r1600.line',
  },
  r1800: {
    name: 'Viktor',
    group: 'advanced',
    style: 'positional',
    taglineKey: 'play.bot.r1800.line',
  },
  r2000: {
    name: 'Elena',
    group: 'advanced',
    style: 'endgameGrinder',
    taglineKey: 'play.bot.r2000.line',
  },
  r2200: {
    name: 'Kai',
    group: 'master',
    style: 'attacker',
    taglineKey: 'play.bot.r2200.line',
  },
  r2500: {
    name: 'Orion',
    group: 'master',
    style: 'grandmaster',
    taglineKey: 'play.bot.r2500.line',
  },
  max: {
    name: 'Stockfish 19',
    group: 'master',
    style: 'engine',
    taglineKey: 'play.bot.max.line',
  },
};

export const BOT_GROUP_ORDER: readonly BotStrengthGroup[] = [
  'beginner',
  'intermediate',
  'advanced',
  'master',
];

/** Returns 'Max' for full-strength engine levels, or the numeric rating string otherwise. */
export function formatBotRating(level: Pick<BotLevel, 'rating' | 'isMax'>): string {
  return level.isMax ? 'Max' : String(level.rating);
}

/**
 * Formats a stored game player's rating for display.
 * Uses an explicit rating label (such as 'Max') when present, otherwise a positive rating.
 */
export function formatPlayerRating(rating: number, ratingLabel?: string): string | null {
  if (ratingLabel && ratingLabel.trim().length > 0) {
    return ratingLabel.trim();
  }
  return rating > 0 ? String(rating) : null;
}

export const BOT_PROFILES: readonly BotProfile[] = BOT_LEVELS.map((level) => {
  const meta: BotMeta =
    BOT_META_BY_ID[level.id] ??
    (level.isMax
      ? BOT_META_BY_ID.max!
      : {
          name: `Bot ${level.rating}`,
          group:
            level.rating <= 800
              ? 'beginner'
              : level.rating <= 1400
                ? 'intermediate'
                : level.rating <= 2000
                  ? 'advanced'
                  : 'master',
          style: 'solid',
          taglineKey: 'play.bot.r1000.line',
        });

  return {
    id: level.id,
    name: level.isMax ? 'Stockfish 19' : meta.name,
    group: meta.group,
    groupKey: GROUP_LABEL_KEY[meta.group],
    style: meta.style,
    styleKey: STYLE_LABEL_KEY[meta.style],
    taglineKey: meta.taglineKey,
    tagline: {
      en: en[meta.taglineKey],
      az: az[meta.taglineKey],
    },
    level,
  };
});

export const BOT_GROUPS: readonly BotGroupSection[] = BOT_GROUP_ORDER.map((group) => {
  const bots = BOT_PROFILES.filter((b) => b.group === group);
  const first = bots[0];
  const last = bots[bots.length - 1];
  const rangeLabel =
    first && last
      ? first === last
        ? formatBotRating(first.level)
        : `${formatBotRating(first.level)}–${formatBotRating(last.level)}`
      : '';
  return {
    group,
    labelKey: GROUP_LABEL_KEY[group],
    rangeLabel,
    bots,
  };
}).filter((section) => section.bots.length > 0);

export function getBotById(id: string): BotProfile {
  return BOT_PROFILES.find((b) => b.id === id) ?? BOT_PROFILES[4] ?? BOT_PROFILES[0]!;
}

export function pickDefaultBotId(userRating?: number): string {
  if (!userRating || !Number.isFinite(userRating) || userRating <= 0) {
    return 'r1000';
  }
  const ratedBots = BOT_PROFILES.filter((b) => !b.level.isMax);
  if (ratedBots.length === 0) return BOT_PROFILES[0]!.id;

  let best = ratedBots[0]!;
  let bestDiff = Math.abs(best.level.rating - userRating);
  for (const bot of ratedBots) {
    const diff = Math.abs(bot.level.rating - userRating);
    if (diff < bestDiff) {
      best = bot;
      bestDiff = diff;
    }
  }
  return best.id;
}
