import type { MidiFileEvent } from '../../domain/midi/MidiFile.js';
import { takeWithoutTheKeys, takeWithTheNotesPasted, theKeysOfTheTake, type KeyNamed } from './RunRoll.js';

/** A chord put into a take under some of its notes: the keys it was put in as, and when they are let go of. */
export interface ChordPut {
  readonly keys: readonly KeyNamed[];
  readonly upAtMs: number;
}

/** What putting a chord under some notes comes to. */
export interface ChordUnder {
  /** The take with the chord, or `null` where it is there already. */
  readonly events: readonly MidiFileEvent[] | null;
  readonly put: ChordPut;
  /** Every key of the chord where it comes to, those something there already sounds too. */
  readonly midis: readonly number[];
  readonly velocity: number;
  readonly lengthMs: number;
}

/**
 * A chord's keys taken down by octaves until all of them are under the
 * lowest of some notes - where they are, if they are already - or `null`
 * where that is off the end of the keyboard.
 */
export function theChordLoweredUnder(
  midis: readonly number[],
  notes: readonly { readonly midi: number }[],
  lowestKey: number,
): readonly number[] | null {
  const under = Math.min(...notes.map(({ midi }) => midi));
  const octaves = Math.max(0, Math.ceil((Math.max(...midis) - under + 1) / 12));
  const lowered = midis.map((midi) => midi - octaves * 12);
  return Math.min(...lowered) < lowestKey ? null : lowered;
}

/**
 * A take with a chord put under some of its notes: from where the first of
 * them begins to where the last is let go of, and lowered until it is heard
 * apart from them (see `theChordLoweredUnder`). In the left hand, wherever
 * it comes to: it is what carries the notes, and a chord written over it
 * later moves it and leaves them. `null` where the notes are not there, or
 * there is no room under them.
 *
 * One chord at a time is under the notes. Of the chords put so before, those
 * that begin while this one would sound go, for this one to take their
 * place - but only one still there as it was put, since one changed by hand
 * is the writer's own by then, and none with a key among the notes. A key
 * of the chord something else there already sounds is left out, as a paste
 * leaves it.
 */
export function takeWithAChordUnder(
  events: readonly MidiFileEvent[],
  asked: {
    readonly notes: readonly KeyNamed[];
    readonly midis: readonly number[];
    readonly putBefore: readonly ChordPut[];
    readonly lowestKey: number;
    readonly loudnessAt: (atMs: number) => number;
  },
): ChordUnder | null {
  const keys = theKeysOfTheTake(events);
  const notes = keys.filter((key) => isNamed(key, asked.notes));
  const midis = notes.length === 0 ? null : theChordLoweredUnder(asked.midis, notes, asked.lowestKey);
  if (midis === null) {
    return null;
  }
  const downAtMs = Math.min(...notes.map((note) => note.downAtMs));
  // A key never let go of sounds to the end of the take.
  const endsAtMs = events.reduce((last, { atMs }) => Math.max(last, atMs), 0);
  const upAtMs = Math.max(...notes.map((note) => note.upAtMs ?? endsAtMs));
  const lengthMs = upAtMs - downAtMs;
  const instead = asked.putBefore.filter((put) =>
    put.keys.every(
      (key) =>
        key.downAtMs >= downAtMs &&
        key.downAtMs < upAtMs &&
        !isNamed(key, notes) &&
        keys.some((each) => isNamed(each, [key]) && each.upAtMs === put.upAtMs),
    ),
  );
  const without = takeWithoutTheKeys(events, instead.flatMap((put) => put.keys)) ?? events;
  const velocity = asked.loudnessAt(downAtMs);
  const { events: withIt, pasted } = takeWithTheNotesPasted(
    without,
    midis.map((midi) => ({ afterMs: 0, lengthMs, midi, velocity, hand: 'left', loudness: { level: null, shade: 0 } })),
    downAtMs,
  );
  const put: ChordPut = { keys: pasted, upAtMs: Math.round(upAtMs) };
  const thereAlready = pasted.length === 0 || (instead.length > 0 && instead.every((before) => isTheSame(before, put)));
  return { events: thereAlready ? null : withIt, put, midis, velocity, lengthMs };
}

function isNamed(key: KeyNamed, named: readonly KeyNamed[]): boolean {
  return named.some((each) => each.midi === key.midi && each.downAtMs === key.downAtMs);
}

function isTheSame(one: ChordPut, other: ChordPut): boolean {
  return one.upAtMs === other.upAtMs && one.keys.length === other.keys.length && one.keys.every((key) => isNamed(key, other.keys));
}
