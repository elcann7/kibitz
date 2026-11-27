import { useCallback } from 'react';
import { translate, type TranslationKey } from './index';
import { useAppStore } from '../store/useAppStore';

export function useI18n() {
  const lang = useAppStore((s) => s.settings.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const toggleLanguage = useAppStore((s) => s.toggleLanguage);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(lang, key, params),
    [lang],
  );

  return {
    t,
    lang,
    setLanguage,
    toggleLanguage,
  };
}
