import type { DrumLoopEdge, Hand, HeardBeat, MidiFileEvent } from '../domain/midi/MidiFile.js';
import { SCALE_NAMES } from '../domain/harmony/scales.js';
import { DYNAMIC_LEVELS } from '../domain/model/Exercise.js';

/*
 * How a stream of playing is written into browser storage, for every shelf
 * that keeps one: the takes, and the sketches made from them.
 */

/**
 * One event as a tuple, which is most of what makes the library fit.
 *
 * `{"kind":"noteOn","atMs":12345,"midi":60,"velocity":0.7}` is fifty-odd
 * characters and `[0,12345,60,89]` is fifteen, over tens of thousands of
 * events. The events themselves stay the stored thing - the MIDI file is
 * derived from them on export, never the other way round, for the same
 * reason an `Exercise` and not its MusicXML is what this project keeps.
 */
type Packed = readonly (number | string)[];

/** The edges of a loop of drums, by the number each is kept as. */
const DRUM_LOOP_EDGES: readonly DrumLoopEdge[] = ['from', 'lap', 'until'];

/** A hand as a number after a press's four, where one is said: 1 the right, 2 the left. */
const HAND_CODES: Readonly<Record<Hand, number>> = { right: 1, left: 2 };

export function pack(event: MidiFileEvent): Packed {
  switch (event.kind) {
    case 'noteOn':
    case 'drumOn': {
      // A drum struck is written as a key struck is, under a number of its own.
      const packed = [event.kind === 'noteOn' ? 0 : 6, Math.round(event.atMs), event.midi, Math.round(event.velocity * 127)];
      const hand = event.hand === undefined ? [] : [HAND_CODES[event.hand]];
      // How loud it is written after its hand, none being said as nought:
      // the level by its place in the list from one, or nought for the
      // dynamic it is in, and the share towards the next.
      const written =
        event.loudness === undefined
          ? []
          : [
              hand[0] ?? 0,
              event.loudness.level === null ? 0 : DYNAMIC_LEVELS.indexOf(event.loudness.level) + 1,
              Math.round(event.loudness.shade),
            ];
      // Silenced in the editor, a one after them: none written then said as
      // a level of minus one, which reads back as none.
      return event.muted !== true
        ? [...packed, ...(written.length > 0 ? written : hand)]
        : [...packed, ...(written.length > 0 ? written : [hand[0] ?? 0, -1, 0]), 1];
    }
    case 'noteOff':
      return [1, Math.round(event.atMs), event.midi, 0];
    case 'drumOff':
      return [7, Math.round(event.atMs), event.midi, 0];
    case 'drumLoop':
      // Its number where a key's pitch is, and which edge by its place among them.
      return [8, Math.round(event.atMs), event.loop, DRUM_LOOP_EDGES.indexOf(event.edge)];
    case 'sustain':
      return [2, Math.round(event.atMs), 0, Math.round(event.value * 127)];
    case 'key':
      return [3, Math.round(event.atMs), event.fifths, SCALE_NAMES.indexOf(event.scale)];
    case 'dynamic':
      // Reached gradually, one; at once, nought.
      return [4, Math.round(event.atMs), DYNAMIC_LEVELS.indexOf(event.level), event.gradually === true ? 1 : 0];
    case 'dynamicHeld':
      return [9, Math.round(event.atMs), 0, 0];
    case 'section':
      // Its name where a note's hand is, the one place a tuple has room for words.
      return [5, Math.round(event.atMs), 0, 0, event.name];
  }
}

export function unpack(value: unknown): MidiFileEvent | null {
  if (!Array.isArray(value) || value.length < 4) {
    return null;
  }
  const [kind, atMs, a, b, hand, level, shade, muted] = value as readonly unknown[];
  if (typeof kind !== 'number' || typeof atMs !== 'number' || typeof a !== 'number' || typeof b !== 'number') {
    return null;
  }
  switch (kind) {
    case 0:
    case 6: {
      const played = { kind: kind === 0 ? ('noteOn' as const) : ('drumOn' as const), atMs, midi: a, velocity: b / 127 };
      // A level not known, or a share past the next level, is no loudness
      // written: the note is as loud as it is.
      const written = typeof level === 'number' && Number.isInteger(level) && typeof shade === 'number' && Math.abs(shade) <= 100
        ? level === 0
          ? { level: null, shade }
          : DYNAMIC_LEVELS[level - 1] === undefined
            ? undefined
            : { level: DYNAMIC_LEVELS[level - 1] ?? null, shade }
        : undefined;
      const loud = written === undefined ? played : { ...played, loudness: written };
      const struck = muted === 1 ? { ...loud, muted: true as const } : loud;
      // A hand not known is no hand said, which is what the note had before.
      return hand === HAND_CODES.right
        ? { ...struck, hand: 'right' }
        : hand === HAND_CODES.left
          ? { ...struck, hand: 'left' }
          : struck;
    }
    case 1:
      return { kind: 'noteOff', atMs, midi: a };
    case 7:
      return { kind: 'drumOff', atMs, midi: a };
    case 8: {
      const edge = DRUM_LOOP_EDGES[b];
      return edge === undefined || !Number.isInteger(a) ? null : { kind: 'drumLoop', atMs, loop: a, edge };
    }
    case 2:
      return { kind: 'sustain', atMs, value: b / 127 };
    case 3: {
      // A signature has seven sharps or flats at most, and the scale is one of those offered.
      const scale = SCALE_NAMES[b];
      return Number.isInteger(a) && a >= -7 && a <= 7 && scale !== undefined ? { kind: 'key', atMs, fifths: a, scale } : null;
    }
    case 4: {
      const level = DYNAMIC_LEVELS[a];
      return level === undefined ? null : { kind: 'dynamic', atMs, level, ...(b === 1 ? { gradually: true } : {}) };
    }
    case 9:
      return { kind: 'dynamicHeld', atMs };
    case 5:
      return typeof hand === 'string' && hand.trim() !== '' ? { kind: 'section', atMs, name: hand.trim() } : null;
    default:
      return null;
  }
}

/**
 * A beat as a tuple, as the events are: `[atMs, beat, beatsInBar]`, and its
 * value after them where it says one.
 */
export function packBeat(beat: HeardBeat): readonly number[] {
  const packed = [Math.round(beat.atMs), beat.beat, beat.beatsInBar];
  return beat.beatType === undefined ? packed : [...packed, beat.beatType];
}

/** The values a beat may be written as: a breve's half down to a demisemiquaver. */
const BEAT_TYPES: readonly number[] = [1, 2, 4, 8, 16, 32];

export function unpackBeat(value: unknown): HeardBeat | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const [atMs, beat, beatsInBar, beatType] = value as readonly unknown[];
  // Its place has to be one its bar has: the bars are counted back from it.
  if (
    typeof atMs !== 'number' ||
    !Number.isInteger(beat) ||
    !Number.isInteger(beatsInBar) ||
    (beat as number) < 0 ||
    (beat as number) >= (beatsInBar as number)
  ) {
    return null;
  }
  const read = { atMs, beat: beat as number, beatsInBar: beatsInBar as number };
  if (beatType === undefined) {
    return read;
  }
  // A value no bar is written in would give its beats no length to be.
  return BEAT_TYPES.includes(beatType as number) ? { ...read, beatType: beatType as number } : null;
}

/**
 * A click's beats read back, every one or none: a bar is read off every beat
 * of it, so one beat unreadable costs the click and not what was played; and
 * something kept before there were beats was played without one.
 */
export function theBeatsIfWhole(value: unknown): readonly HeardBeat[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const beats = value.map(unpackBeat);
  return beats.every((beat) => beat !== null) ? (beats as HeardBeat[]) : [];
}
