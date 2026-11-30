/**
 * Brings stored analyses up to the current classification rules, in the background.
 *
 * This used to run inside Dexie version upgrades, but an upgrade holds the database closed
 * until it finishes: with many analysed games a phone needed more than 20 s, the app looked
 * broken ("cannot open saved data") and a reload started the upgrade over. Now the database
 * opens at once and the analyses are re-labelled one at a time while the app is usable.
 */
import { db } from '../db';
import { CLASSIFY_RULES_VERSION, needsReclassify, reclassifyAnalysis } from './reclassify';
import type { AnalysisRecord } from '../types/models';

let running: Promise<void> | null = null;

/** Waits for an idle moment so re-labelling never competes with taps or scrolling. */
const pause = () =>
  new Promise<void>((resolve) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => resolve(), { timeout: 500 });
    else setTimeout(resolve, 30);
  });

/** Re-labels every analysis made under older rules. Safe to call repeatedly. */
export function reclassifyStoredAnalyses(): Promise<void> {
  running ??= (async () => {
    try {
      const keys = await db.analyses.toCollection().primaryKeys();
      for (const key of keys) {
        const a = await db.analyses.get(key);
        if (a && needsReclassify(a)) await db.analyses.put(reclassifyAnalysis(a));
        // Let taps and scrolling through between games.
        await pause();
      }
    } catch {
      // Next start tries again.
    } finally {
      running = null;
    }
  })();
  return running;
}

/** For a page showing one analysis: the up-to-date version (saved back when it changed). */
export function upToDate(a: AnalysisRecord): AnalysisRecord {
  if (!needsReclassify(a)) return a;
  const next = reclassifyAnalysis(a);
  void db.analyses.put(next).catch(() => {});
  return next;
}

export { CLASSIFY_RULES_VERSION };
