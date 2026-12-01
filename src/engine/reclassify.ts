/**
 * Re-runs classifyPly() over a stored analysis (no engine work: the stored evals are reused).
 * Used by a Dexie migration when the classification rules change, so games analysed
 * earlier get the corrected labels without being analysed again.
 */
import { classifyPly } from './classify';
import type { Classification } from './types';
import type { AnalysisRecord, ClassCountMap } from '../types/models';

function emptyCounts(): ClassCountMap {
  return { brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 };
}

/**
 * Bump when classifyPly() rules change: stored analyses are then re-labelled in the
 * background (see reclassifyStored.ts), never inside a database upgrade.
 */
export const CLASSIFY_RULES_VERSION = 11;

export function needsReclassify(analysis: AnalysisRecord): boolean {
  return (analysis.rulesVersion ?? 0) < CLASSIFY_RULES_VERSION;
}

export function reclassifyAnalysis(analysis: AnalysisRecord): AnalysisRecord {
  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  let prevClass: Classification | undefined;
  const moves = analysis.moves.map((m) => {
    const input = prevClass ? { ...m.input, prevClass } : m.input;
    const result = classifyPly(input);
    prevClass = result.cls;
    (m.color === 'white' ? whiteCounts : blackCounts)[result.cls] += 1;
    return { ...m, input, result, classification: result.cls };
  });
  return { ...analysis, moves, whiteCounts, blackCounts, rulesVersion: CLASSIFY_RULES_VERSION };
}
