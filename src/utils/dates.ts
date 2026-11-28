import type { Language } from '../types/models';

const AZ_MONTHS_SHORT = [
  'yan',
  'fev',
  'mar',
  'apr',
  'may',
  'iyn',
  'iyl',
  'avq',
  'sen',
  'okt',
  'noy',
  'dek',
] as const;

const AZ_MONTHS_LONG = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avqust',
  'sentyabr',
  'oktyabr',
  'noyabr',
  'dekabr',
] as const;

const AZ_WEEKDAYS = [
  'Bazar',
  'Bazar ertəsi',
  'Çərşənbə axşamı',
  'Çərşənbə',
  'Cümə axşamı',
  'Cümə',
  'Şənbə',
] as const;

/**
 * Chromium/Edge ship no Azerbaijani month/weekday names in ICU ("26 M11 27"),
 * so AZ dates are formatted by hand.
 */
export function formatShortDate(timestampMs: number, lang: Language): string {
  // Pasted PGNs without a date are stored with endTime 0.
  if (!timestampMs) return '—';
  const d = new Date(timestampMs);
  if (lang === 'az') {
    return `${d.getDate()} ${AZ_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/** Compact axis label like "28 noy" / "28 Nov". */
export function formatAxisDate(timestampMs: number, lang: Language): string {
  const d = new Date(timestampMs);
  if (lang === 'az') {
    return `${d.getDate()} ${AZ_MONTHS_SHORT[d.getMonth()]}`;
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
  }).format(d);
}

/** Full header date for Today: "Şənbə, 28 noyabr 2026" / "Saturday, 28 November 2026". */
export function formatFullTodayDate(date: Date, lang: Language): string {
  if (lang === 'az') {
    const weekday = AZ_WEEKDAYS[date.getDay()];
    const month = AZ_MONTHS_LONG[date.getMonth()];
    return `${weekday}, ${date.getDate()} ${month} ${date.getFullYear()}`;
  }
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
