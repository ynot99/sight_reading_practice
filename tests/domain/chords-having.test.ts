import { describe, expect, it } from 'vitest';
import { CHORD_KINDS, theChordTheKeysMake } from '../../src/domain/harmony/chordName.js';
import { CHORD_SIZES, theChordsHaving, theSizeOfTheKind, type ChordSize } from '../../src/domain/harmony/chordsHaving.js';
import { SCALE_NAMES } from '../../src/domain/harmony/scales.js';

const C_MAJOR = { fifths: 0, scale: 'major' } as const;
const A_MINOR = { fifths: 0, scale: 'minor' } as const;

/** Every key signature there is, from seven flats to seven sharps. */
const EVERY_SIGNATURE = Array.from({ length: 15 }, (_, at) => at - 7);

/** The pitch classes of some keys. */
const classesOf = (midis: readonly number[]): readonly number[] => midis.map((midi) => midi % 12);

const names = (midis: readonly number[], key: Parameters<typeof theChordsHaving>[1], size?: ChordSize): string[] =>
  theChordsHaving(midis, key, size).map(({ name }) => name);

describe('the chords that have some notes', () => {
  it('finds the triads two notes belong to: C and E are in C, A minor and the augmented triad under its three names', () => {
    expect(names([60, 64], C_MAJOR, 'triads')).toEqual(['C', 'Am', 'C+', 'E+', 'A♭+']);
  });

  it('finds a chord exactly where every note asked is one of its own, whatever the notes', () => {
    // Every set of one, two and three pitch classes, against every chord there is.
    const every = theChordsHaving([], C_MAJOR);
    expect(every).toHaveLength(12 * CHORD_KINDS.length);
    for (let one = 0; one < 12; one += 1) {
      for (let two = one; two < 12; two += 1) {
        for (let three = two; three < 12; three += 1) {
          const asked = [one, two, three];
          const expected = every.filter(({ midis }) => asked.every((note) => classesOf(midis).includes(note)));
          expect(theChordsHaving(asked, C_MAJOR)).toEqual(expected);
        }
      }
    }
  });

  it('reads the notes without their octaves, or how often each is there', () => {
    expect(theChordsHaving([28, 40, 81, 93], A_MINOR)).toEqual(theChordsHaving([64, 69], A_MINOR));
  });

  it('finds nothing for notes no chord has together', () => {
    expect(theChordsHaving([60, 61, 62], C_MAJOR)).toEqual([]);
  });

  it('puts the chords of the key first, each part from the tonic up and the plainer kind first', () => {
    const found = theChordsHaving([69], A_MINOR);
    const outsideFrom = found.findIndex((chord) => !chord.ofTheKey);
    expect(outsideFrom).toBeGreaterThan(0);
    expect(found.slice(outsideFrom).every((chord) => !chord.ofTheKey)).toBe(true);
    for (const part of [found.slice(0, outsideFrom), found.slice(outsideFrom)]) {
      const aboveTheTonic = part.map(({ midis }) => ((midis[0] ?? 0) - 69 + 12) % 12);
      expect(aboveTheTonic).toEqual([...aboveTheTonic].sort((low, high) => low - high));
    }
    expect(found.slice(0, 4).map(({ name }) => name)).toEqual(['Am', 'Asus4', 'Asus2', 'Am7']);
    // A minor key's dominant, with its raised seventh, is its own.
    expect(theChordsHaving([64, 68], A_MINOR).find(({ name }) => name === 'E7')).toEqual({
      name: 'E7',
      numeral: 'V7',
      notes: ['E', 'G♯', 'B', 'D'],
      midis: [64, 68, 71, 74],
      ofTheKey: true,
    });
  });

  it.each(SCALE_NAMES)('calls each chord what its keys are called once they are written, and its notes from that root up: every %s', (scale) => {
    const otherwise = EVERY_SIGNATURE.flatMap((fifths) =>
      theChordsHaving([], { fifths, scale })
        .filter(
          ({ name, notes, midis }) =>
            theChordTheKeysMake(midis, fifths, scale)?.name !== name ||
            notes.length !== midis.length ||
            !CHORD_KINDS.some(({ suffix }) => name === `${notes[0] ?? ''}${suffix}`),
        )
        .map(({ name }) => `${name} with ${String(fifths)}`),
    );
    expect(otherwise).toEqual([]);
  });

  it('narrows to one size, every chord being of exactly one', () => {
    const suffixesOf = (size: ChordSize): string[] =>
      CHORD_KINDS.filter((kind) => theSizeOfTheKind(kind) === size).map(({ suffix }) => suffix);
    expect(suffixesOf('triads')).toEqual(['', 'm', 'dim', '+', 'sus4', 'sus2', '5']);
    expect(suffixesOf('sevenths')).toEqual(['7', 'maj7', 'm7', 'm7♭5', 'dim7', 'm(maj7)', '7sus4', '6', 'm6']);
    expect(suffixesOf('ninths')).toEqual(['add9', 'm(add9)', '9', 'maj9', 'm9']);
    const every = names([64], C_MAJOR);
    const bySize = CHORD_SIZES.flatMap((size) => names([64], C_MAJOR, size));
    expect([...bySize].sort()).toEqual([...every].sort());
  });
});
