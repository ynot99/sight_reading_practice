import { theBeatsToBeginIn, type SketchKey } from '../application/SketchLibrary.js';
import type { StoredTake } from '../application/TakeLibrary.js';
import { writeMidiFile, type HeardBeat, type MidiFileEvent } from '../domain/midi/MidiFile.js';

/*
 * Some playing as a file: a recording or a sketch, saved to the device or
 * read back as the page it is written down as.
 */

/**
 * A take with the beats it is written down in: the click it was played to,
 * or, played without one, common time at 120 from its first note - the bars a
 * sketch of it begins in (`theBeatsToBeginIn`), so its file, its score and
 * its sketch agree about where every bar is.
 */
export function theTakeAsWritten(take: StoredTake): StoredTake {
  return { ...take, beats: theBeatsToBeginIn(take.events, take.beats) };
}

/** Some playing as a MIDI file, in the bars of its click where it has one, and in its key where it has one. */
export function thePlayingAsAFile(
  playing: {
    readonly events: readonly MidiFileEvent[];
    readonly beats: readonly HeardBeat[];
    readonly key?: SketchKey;
  },
  name: string,
): Uint8Array {
  const key = playing.key;
  return writeMidiFile(playing.events, {
    trackName: name,
    beats: playing.beats,
    ...(key === undefined ? {} : { key: { fifths: key.fifths, minor: key.mode === 'minor' } }),
  });
}
