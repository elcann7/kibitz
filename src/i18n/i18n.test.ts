import { describe, expect, it } from 'vitest';
import { az, en, translate } from './index';

describe('i18n dictionaries', () => {
  it('keeps identical key sets in AZ and EN', () => {
    const azKeys = Object.keys(az).sort();
    const enKeys = Object.keys(en).sort();
    expect(azKeys).toEqual(enKeys);
  });

  it('keeps chess classification terms in English across both languages', () => {
    const keys = [
      'class.brilliant',
      'class.great',
      'class.best',
      'class.excellent',
      'class.good',
      'class.book',
      'class.inaccuracy',
      'class.mistake',
      'class.miss',
      'class.blunder',
    ] as const;

    for (const key of keys) {
      expect(az[key]).toBe(en[key]);
    }
  });

  it('interpolates parameters cleanly', () => {
    expect(translate('en', 'sync.lastCheckedSeconds', { seconds: 12 })).toBe(
      'Last checked 12 s ago',
    );
    expect(translate('az', 'sync.lastCheckedSeconds', { seconds: 12 })).toBe(
      'Son yoxlama 12 san əvvəl',
    );
  });
});
