import { describe, expect, it } from 'vitest';
import { takeWithAChordUnder, theChordLoweredUnder, type ChordPut, type ChordUnder } from '../../src/application/session/chordUnder.js';
import { theKeysOfTheTake, type KeyNamed } from '../../src/application/session/RunRoll.js';
import { theChordsHaving } from '../../src/domain/harmony/chordsHaving.js';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';

const note = (midi: number, atMs: number, upAtMs: number): MidiFileEvent[] => [
  { kind: 'noteOn', atMs, midi, velocity: 0.5 },
  { kind: 'noteOff', atMs: upAtMs, midi },
];

const LOWEST_KEY = 21;
const C = [60, 64, 67];
const A_MINOR = [69, 72, 76];

/** C5 then E5, a beat each, with a beat between them, and G5 after. */
const MELODY = [...note(72, 1_000, 1_400), ...note(76, 2_000, 2_500), ...note(79, 3_000, 3_500)];
const C5: KeyNamed = { midi: 72, downAtMs: 1_000 };
const E5: KeyNamed = { midi: 76, downAtMs: 2_000 };
const G5: KeyNamed = { midi: 79, downAtMs: 3_000 };

/** The keys of a take as pitch, start and end. */
const keys = (events: readonly MidiFileEvent[] | null | undefined): string[] =>
  theKeysOfTheTake(events ?? []).map((key) => `${String(key.midi)}@${String(key.downAtMs)}-${String(key.upAtMs)}`);

/** A chord put under some notes of a take. */
function put(
  events: readonly MidiFileEvent[],
  notes: readonly KeyNamed[],
  midis: readonly number[],
  putBefore: readonly ChordPut[] = [],
): ChordUnder {
  const under = takeWithAChordUnder(events, { notes, midis, putBefore, lowestKey: LOWEST_KEY, loudnessAt: () => 0.7 });
  if (under === null) {
    throw new Error('Nothing put.');
  }
  return under;
}

/** What a take comes to with a chord put in it, but for the melody. */
const underTheMelody = (under: ChordUnder): string[] => keys(under.events).filter((key) => !keys(MELODY).includes(key));

describe('a chord lowered under some notes', () => {
  it('is all under the lowest of them, by whole octaves, and no lower than it need be, whatever the chord and the note', () => {
    for (const { name, midis } of theChordsHaving([], { fifths: 0, scale: 'major' })) {
      for (let lowest = 48; lowest <= 96; lowest += 1) {
        const lowered = theChordLoweredUnder(midis, [{ midi: lowest + 5 }, { midi: lowest }], LOWEST_KEY) ?? [];
        const by = (midis[0] ?? 0) - (lowered[0] ?? 0);
        const right =
          by >= 0 &&
          by % 12 === 0 &&
          lowered.length === midis.length &&
          lowered.every((midi, at) => midi === (midis[at] ?? 0) - by) &&
          Math.max(...lowered) < lowest &&
          (by === 0 || Math.max(...lowered) + 12 >= lowest);
        if (!right) {
          expect(`${name} under ${String(lowest)}: ${lowered.join(' ')}`).toBe('all under it, as high as it can be');
        }
      }
    }
  });

  it('has no room where it would be off the end of the keyboard', () => {
    expect(theChordLoweredUnder(C, [{ midi: 32 }], LOWEST_KEY)).toEqual([24, 28, 31]);
    expect(theChordLoweredUnder(C, [{ midi: 31 }], LOWEST_KEY)).toBeNull();
    expect(theChordLoweredUnder(A_MINOR, [{ midi: 29 }], LOWEST_KEY)).toEqual([21, 24, 28]);
  });
});

describe('a chord put under some notes of a take', () => {
  it('lasts from the first of them to the end of the last, in the left hand, as loud as is written there, the notes as they were', () => {
    const under = takeWithAChordUnder(MELODY, {
      notes: [E5, C5],
      midis: C,
      putBefore: [],
      lowestKey: LOWEST_KEY,
      loudnessAt: (atMs) => atMs / 10_000,
    });
    expect(keys(under?.events)).toEqual(['72@1000-1400', '60@1000-2500', '64@1000-2500', '67@1000-2500', '76@2000-2500', '79@3000-3500']);
    expect((under?.events ?? []).filter((event) => event.kind === 'noteOn').slice(0, 4)).toEqual([
      { kind: 'noteOn', atMs: 1_000, midi: 72, velocity: 0.5 },
      ...C.map((midi) => ({ kind: 'noteOn', atMs: 1_000, midi, velocity: 0.1, hand: 'left', loudness: { level: null, shade: 0 } })),
    ]);
    expect(under).toMatchObject({ midis: C, velocity: 0.1, lengthMs: 1_500, put: { upAtMs: 2_500 } });
  });

  it('lasts to the end of the take under a note never let go of', () => {
    const held: MidiFileEvent[] = [{ kind: 'noteOn', atMs: 500, midi: 72, velocity: 0.5 }, ...note(76, 2_000, 2_500)];
    expect(keys(put(held, [{ midi: 72, downAtMs: 500 }], C).events)).toContain('60@500-2500');
  });

  it('is nothing under notes that are not there, or with no room', () => {
    const asked = { midis: C, putBefore: [], lowestKey: LOWEST_KEY, loudnessAt: () => 0.5 };
    expect(takeWithAChordUnder(MELODY, { ...asked, notes: [] })).toBeNull();
    expect(takeWithAChordUnder(MELODY, { ...asked, notes: [{ midi: 72, downAtMs: 1_001 }] })).toBeNull();
    expect(takeWithAChordUnder(note(30, 0, 500), { ...asked, notes: [{ midi: 30, downAtMs: 0 }] })).toBeNull();
  });

  it('takes the place of the one put there before, under as many notes or more or fewer, and of none put elsewhere', () => {
    const first = put(MELODY, [C5, E5], C);
    const events = first.events ?? [];
    expect(underTheMelody(put(events, [C5, E5], A_MINOR, [first.put]))).toEqual(['57@1000-2500', '60@1000-2500', '64@1000-2500']);
    // One more note chosen, and it lasts longer; one fewer, shorter: the same place.
    expect(underTheMelody(put(events, [C5, E5, G5], C, [first.put]))).toEqual(['60@1000-3500', '64@1000-3500', '67@1000-3500']);
    expect(underTheMelody(put(events, [C5], C, [first.put]))).toEqual(['60@1000-1400', '64@1000-1400', '67@1000-1400']);
    // Begun before: another place, and what is still sounding of it there is left as it is.
    expect(underTheMelody(put(events, [E5], A_MINOR, [first.put]))).toEqual([
      '60@1000-2500',
      '64@1000-2500',
      '67@1000-2500',
      '57@2000-2500',
    ]);
    // Ended where this begins, or begun where it ends.
    const next = put(events, [G5], A_MINOR, [first.put]);
    expect(underTheMelody(next)).toHaveLength(6);
    expect(underTheMelody(put(next.events ?? [], [C5, E5], A_MINOR, [first.put, next.put]))).toEqual([
      '57@1000-2500',
      '60@1000-2500',
      '64@1000-2500',
      '69@3000-3500',
      '72@3000-3500',
      '76@3000-3500',
    ]);
    // Even one begun at the very moment this ends.
    const joined = [...MELODY, ...note(81, 2_500, 3_000)];
    const after = put(joined, [{ midi: 81, downAtMs: 2_500 }], C);
    expect(underTheMelody(put(after.events ?? [], [C5, E5], C, [after.put]))).toHaveLength(7);
  });

  it('leaves one changed by hand since, one that is no longer there, and one the notes are of', () => {
    const first = put(MELODY, [C5, E5], C);
    const events = first.events ?? [];
    // Let go of sooner: the writer's own.
    const shortened = events.map((event) => (event.kind === 'noteOff' && event.midi === 67 ? { ...event, atMs: 1_200 } : event));
    expect(underTheMelody(put(shortened, [C5, E5], A_MINOR, [first.put]))).toEqual([
      '60@1000-2500',
      '64@1000-2500',
      '67@1000-1200',
      '57@1000-2500',
    ]);
    expect(underTheMelody(put(MELODY, [C5, E5], A_MINOR, [first.put]))).toHaveLength(3);
    // Its E chosen with the melody, the new one goes under that.
    const withItsE = put(events, [{ midi: 64, downAtMs: 1_000 }, E5], A_MINOR, [first.put]);
    expect(withItsE.midis).toEqual([45, 48, 52]);
    expect(underTheMelody(withItsE)).toHaveLength(6);
  });

  it('is there already where every key of it sounds, by its own putting or not, and adds only the keys that do not', () => {
    const first = put(MELODY, [C5, E5], C);
    const events = first.events ?? [];
    for (const putBefore of [[], [first.put], [first.put, first.put]]) {
      const again = put(events, [C5, E5], C, putBefore);
      expect(again.events).toBeNull();
      expect(again.midis).toEqual(C);
    }
    const withItsRoot = [...MELODY, ...note(60, 900, 4_000)];
    expect(underTheMelody(put(withItsRoot, [C5, E5], C))).toEqual(['60@900-4000', '64@1000-2500', '67@1000-2500']);
  });
});
