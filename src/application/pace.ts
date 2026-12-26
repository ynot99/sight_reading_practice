/** The slowest and the fastest anything is taken at; matches what the stored-settings codec will accept back. */
export const MIN_TEMPO_BPM = 20;
export const MAX_TEMPO_BPM = 300;

/**
 * A written tempo taken at the reader's share of it.
 *
 * Kept inside what the metronome and the codec will accept: a quarter of a
 * very slow piece is slower than a metronome can go, and a written rallentando
 * to ten beats a minute is slower still.
 */
export function scaledTempo(writtenBpm: number, percent: number): number {
  const bpm = Math.round((writtenBpm * percent) / 100);
  return Math.min(MAX_TEMPO_BPM, Math.max(MIN_TEMPO_BPM, bpm));
}

const MIN_TEMPO_PERCENT = 25;
const MAX_TEMPO_PERCENT = 200;

/** The reader's share of the written tempo, held to what is worth offering. */
export function clampPercent(percent: number): number {
  return Math.min(MAX_TEMPO_PERCENT, Math.max(MIN_TEMPO_PERCENT, percent));
}

/** How far one press of the tempo buttons moves, as a percentage. */
export const TEMPO_STEP_PERCENT = 5;

/**
 * How far one press of the tempo buttons moves the click in free play, in
 * beats a minute: one, so any tempo can be reached. Holding a button steps
 * again and again, which is how a long way is covered.
 */
export const FREE_CLICK_STEP_BPM = 1;
