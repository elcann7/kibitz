import { describe, expect, it } from 'vitest';
import { createDefaultSettings, validateExportBundle } from './index';

describe('db helpers', () => {
  it('builds sensible default settings matching SPEC', () => {
    const defaults = createDefaultSettings();
    expect(defaults.id).toBe('default');
    expect(defaults.language).toBe('az');
    expect(defaults.boardTheme).toBe('olive');
    expect(defaults.pieceSet).toBe('cburnett');
    expect(defaults.soundEnabled).toBe(true);
    expect(defaults.soundVolume).toBe(0.4);
    expect(defaults.engineDepth).toBe(16);
    expect(defaults.autoAnalyse).toBe(true);
    expect(defaults.puzzleRating).toBe(600);
    expect(defaults.puzzleRd).toBe(350);
  });

  it('validates export bundle structure', () => {
    const valid = {
      version: 1,
      exportedAt: new Date().toISOString(),
      tables: {
        games: [],
        analyses: [],
        evalCache: [],
        puzzleProgress: [],
        srsCards: [],
        settings: [],
      },
    };
    expect(() => validateExportBundle(valid)).not.toThrow();
    expect(() => validateExportBundle({ version: 2, tables: {} })).toThrow();
    expect(() => validateExportBundle(null)).toThrow();
  });
});
