import { floorMod } from '../../shared/asserts.js';
import {
  CHORD_KINDS,
  theNameOfTheRoot,
  theNotesOfTheChordNamed,
  theNumeralOfTheChord,
  type ChordKind,
  type KeyOfTheChord,
} from './chordName.js';
import { theKeysOfTheChord } from './circleOfFifths.js';
import { theChordInTheKey } from './harmonicFunction.js';
import { theTonicPitchClass } from './scales.js';

/** How far a chord is built above its root, as a list of chords is narrowed by: see `theSizeOfTheKind`. */
export type ChordSize = 'triads' | 'sevenths' | 'ninths';

export const CHORD_SIZES: readonly ChordSize[] = ['triads', 'sevenths', 'ninths'];

/** The ninth over a root, as a kind has it: within the octave. */
const A_NINTH = 2;

/** A chord found among all there are, as it is called and numbered in a key. */
export interface ChordFound {
  readonly name: string;
  readonly numeral: string;
  /** What its notes are called, from the root up. */
  readonly notes: readonly string[];
  /** Its keys, root first, the root in the octave of middle C. */
  readonly midis: readonly number[];
  /** Whether its every note is the key's: see `theChordInTheKey`. */
  readonly ofTheKey: boolean;
}

/**
 * How far a kind of chord is built: three notes or fewer, the suspended and
 * the bare fifth with them, are the triads; four or more with the ninth
 * among them, whether or not the seventh is under it, the ninths; and the
 * rest, the sixths with them, the sevenths.
 */
export function theSizeOfTheKind(kind: ChordKind): ChordSize {
  if (kind.intervals.length <= 3) {
    return 'triads';
  }
  return kind.intervals.includes(A_NINTH) ? 'ninths' : 'sevenths';
}

/**
 * Every chord that has all of some notes among its own - each kind this
 * names on each of the twelve roots - or, asked of no notes, every chord
 * there is; of one size only, where one is asked for.
 *
 * Which octave a note is in, and how often it is there, change nothing, as
 * they change nothing in a chord's name. The key's own chords come first,
 * then the rest, each from the tonic up and the plainer kind first: none is
 * left out for being outside the key, since a chord borrowed into it is one
 * of the reasons to look.
 *
 * It says which chords the notes belong to, not which would sound well
 * under them. A melody's passing notes belong to none of the chords under
 * it, so a whole bar of one may well find nothing.
 */
export function theChordsHaving(
  midis: readonly number[],
  key: KeyOfTheChord,
  size: ChordSize | null = null,
): readonly ChordFound[] {
  const tonic = theTonicPitchClass(key.fifths, key.scale);
  const found = Array.from({ length: 12 }, (_, above) => floorMod(tonic + above, 12)).flatMap((root) =>
    CHORD_KINDS.filter(
      (kind) =>
        (size === null || theSizeOfTheKind(kind) === size) &&
        midis.every((midi) => kind.intervals.includes(floorMod(midi - root, 12))),
    ).map((kind): ChordFound => {
      const chord = { root, kind };
      return {
        name: `${theNameOfTheRoot(chord, key)}${kind.suffix}`,
        numeral: theNumeralOfTheChord(chord, key),
        notes: theNotesOfTheChordNamed(chord, key.fifths, key.scale),
        midis: theKeysOfTheChord(root, kind),
        ofTheKey: theChordInTheKey(chord, key).ofTheKey,
      };
    }),
  );
  return [...found.filter((chord) => chord.ofTheKey), ...found.filter((chord) => !chord.ofTheKey)];
}
