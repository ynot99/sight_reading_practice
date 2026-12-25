import type { SampleLoading } from '../application/ports/IPitchPlayer.js';

/*
 * What the page says of when the piano's recordings are fetched, beside the
 * list it is chosen from and as the choice is made.
 */

export const SAMPLE_LOADING_HINTS: Readonly<Record<SampleLoading, string>> = {
  eager: 'About 1 MB, fetched as the page opens.',
  lazy: 'Nothing is fetched until you play a note.',
  off: 'A plain synthesised tone, and no download at all.',
};
