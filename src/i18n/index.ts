import { az } from './az';
import { en, type TranslationKey, type Translations } from './en';
import type { Language } from '../types/models';

export type { TranslationKey, Translations };

const dictionaries: Record<Language, Translations> = {
  az,
  en,
};

export function translate(
  lang: Language,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = dictionaries[lang];
  let template = dict[key];
  if (!params) return template;
  for (const [paramKey, value] of Object.entries(params)) {
    template = template.replaceAll(`{${paramKey}}`, String(value));
  }
  return template;
}

export { az, en };
