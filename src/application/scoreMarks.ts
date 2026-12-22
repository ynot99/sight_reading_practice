import { CLICK_PATTERNS } from './ports/IMetronome.js';
import type { SavedPassage, StoredScoreSummary } from './ports/IScoreStore.js';

/** What a kept score carries beside its document, its name and its dates. */
export type ScoreMarks = Pick<StoredScoreSummary, 'markedAtMs' | 'passages' | 'clickPattern' | 'stars' | 'howHardItLooks'>;

/**
 * What a kept score carries beside its document, read off a record this
 * program did not just write: a backup file, or the drive's list.
 *
 * One reading for both, because two came to disagree: the drive's learned
 * the stars, the click and how hard a piece looks, and a backup's did not,
 * so a restore dropped them and nothing said so. A mark that does not hold
 * together is left out, as one never given, and passages that are not there
 * are none - which is what a file written before they existed carries.
 */
export function theMarksReadOff(record: Readonly<Record<string, unknown>>): ScoreMarks {
  const { markedAtMs, passages, clickPattern, stars, howHardItLooks } = record;
  const click = CLICK_PATTERNS.find((pattern) => pattern === clickPattern);
  return {
    ...(typeof markedAtMs === 'number' ? { markedAtMs } : {}),
    passages: Array.isArray(passages) ? (passages as unknown[]).filter(isPassage) : [],
    ...(click === undefined ? {} : { clickPattern: click }),
    ...(typeof stars === 'number' ? { stars } : {}),
    ...(typeof howHardItLooks === 'number' ? { howHardItLooks } : {}),
  };
}

function isPassage(value: unknown): value is SavedPassage {
  const passage = value as Partial<Record<keyof SavedPassage, unknown>> | null;
  return (
    passage !== null &&
    typeof passage.name === 'string' &&
    typeof passage.fromBar === 'number' &&
    typeof passage.toBar === 'number'
  );
}
