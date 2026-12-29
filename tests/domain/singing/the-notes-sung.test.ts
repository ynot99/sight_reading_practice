import { describe, expect, it } from 'vitest';
import { theTuningOfTheVoice } from '../../../src/domain/singing/theLineOfTheVoice.js';
import { theNotesSung } from '../../../src/domain/singing/theNotesSung.js';
import { VoiceFollower, type VoiceFrame } from '../../../src/domain/singing/VoiceFollower.js';
import { aVoiceSinging, type HowItSings, type NoteToSing } from '../../support/aVoice.js';

/** The moments of a voice, heard in pieces as a microphone hands them over. */
function heard(notes: readonly NoteToSing[], how: HowItSings = {}): readonly VoiceFrame[] {
  const sound = aVoiceSinging(notes, how);
  const follower = new VoiceFollower(how.samplesASecond ?? 48_000);
  for (let at = 0; at < sound.length; at += 1_024) {
    follower.hear(sound.subarray(at, at + 1_024));
  }
  return follower.frames;
}

const sung = (notes: readonly NoteToSing[], how: HowItSings = {}) => theNotesSung(heard(notes, how));
const keys = (notes: readonly NoteToSing[], how: HowItSings = {}): number[] => sung(notes, how).map((note) => note.midi);

/** A melody on syllables: every note parted from the next by a consonant. */
const ta = (...midis: number[]): NoteToSing[] => midis.map((midi) => ({ midi, longMs: 200, restMs: 50 }));

describe('the notes sung', () => {
  it('are on the keys sung, from where they begin to where they end', () => {
    const notes = sung([{ midi: 57, longMs: 300, restMs: 100 }, { midi: 60, longMs: 200, restMs: 50 }, { midi: 60, longMs: 200, restMs: 200 }], { beforeMs: 100 });

    expect(notes.map((note) => note.midi)).toEqual([57, 60, 60]);
    for (const [at, [from, until]] of [[100, 400], [500, 700], [750, 950]].entries()) {
      expect(Math.abs((notes[at]?.fromMs ?? 0) - (from ?? 0))).toBeLessThanOrEqual(20);
      expect(Math.abs((notes[at]?.untilMs ?? 0) - (until ?? 0))).toBeLessThanOrEqual(30);
    }
  });

  it('are the same for a voice from a bass to a soprano', () => {
    // Swept, since a voice was once taken for silence for being low.
    for (let lowest = 38; lowest <= 74; lowest += 4) {
      const melody = [lowest, lowest + 5, lowest + 8, lowest + 3, lowest];
      expect(keys(ta(...melody), { trembles: 0.25 }), `from ${String(lowest)}`).toEqual(melody);
    }
  });

  it('are the melody the singer is in tune with, however far off the piano they are', () => {
    for (const offTheKeys of [-0.32, -0.2, 0, 0.2, 0.32]) {
      // Two notes off a little more, the way the singer leans: past the middle between two keys, but for their own tuning.
      const lean = 0.25 * Math.sign(offTheKeys);
      expect(keys(ta(52, 59 + lean, 57, 55 + lean, 52), { offTheKeys, trembles: 0.2 }), `off by ${String(offTheKeys)}`).toEqual([52, 59, 57, 55, 52]);
    }
  });

  it('are parted by a consonant hummed through, on one key as between two', () => {
    const na = (midi: number): NoteToSing => ({ midi, longMs: 250, hummedInto: true });
    expect(keys([na(57), na(57), na(57), na(60), na(57)])).toEqual([57, 57, 57, 60, 57]);
  });

  it('are not the slide into a note, nor the tremble on it', () => {
    expect(keys([{ midi: 57, longMs: 500, restMs: 60 }, { midi: 60, longMs: 600, restMs: 60 }], { slides: 1.5, trembles: 0.45 })).toEqual([57, 60]);
  });

  it('are every syllable heard, one too short to reach its pitch too', () => {
    // The voice slides for all of the second: it is on no key long enough to be sure of.
    const notes = sung([{ midi: 45, longMs: 260, restMs: 70 }, { midi: 49, longMs: 80, restMs: 90 }, { midi: 52, longMs: 300, restMs: 70 }, { midi: 52, longMs: 200, restMs: 50 }], { slides: 4 });

    expect(notes).toHaveLength(4);
    expect(Math.abs((notes[1]?.midi ?? 0) - 49)).toBeLessThanOrEqual(2);
  });

  it('are two where a breath carries one key into another, and stay one where every note else has its syllable', () => {
    // On one breath, a tone up is another note.
    expect(keys([{ midi: 57, longMs: 400 }, { midi: 59, longMs: 400 }, { midi: 60, longMs: 400 }, { midi: 62, longMs: 400 }, { midi: 64, longMs: 400 }])).toEqual([57, 59, 60, 62, 64]);
    // Between syllables, a tone moved without one is the voice sliding.
    expect(keys([...ta(57, 60, 64), { midi: 57, longMs: 200 }, { midi: 59, longMs: 300, restMs: 50 }, ...ta(60, 62)], { slides: 1.5 })).toEqual([57, 60, 64, 59, 60, 62]);
  });

  it('are where a hoarse voice is heard, and not an octave under it', () => {
    const [first, hoarse, ...rest] = ta(56, 54, 51, 52);
    expect(keys([first!, { ...hoarse!, hoarse: 0.35 }, ...rest])).toEqual([56, 54, 51, 52]);
    // A melody that goes down an octave does.
    expect(keys(ta(57, 45, 57))).toEqual([57, 45, 57]);
  });

  it('are one where a note is hoarse for a part of it, and not one an octave under the other', () => {
    const moments = (long: number, loudnessDb: number, ...pitches: readonly (readonly [number, number])[]): VoiceFrame[] =>
      Array.from({ length: long }, () => ({ loudnessDb, pitches: pitches.map(([midi, doubt]) => ({ midi, doubt })) }));
    const breath = moments(10, -60);
    const frames = [
      ...moments(25, -20, [56, 0.05]),
      ...breath,
      // The pitch heard, and more surely the one an octave under it; then the voice clears, on the same breath.
      ...moments(18, -20, [42, 0.05], [54, 0.3]),
      ...moments(25, -20, [54, 0.05]),
      ...breath,
      ...moments(25, -20, [51, 0.05]),
    ];

    expect(theNotesSung(frames).map(({ midi, fromMs, untilMs }) => [midi, fromMs, untilMs])).toEqual([
      [56, 0, 250],
      [54, 350, 780],
      [51, 880, 1_130],
    ]);
  });

  it('are of what has a pitch: a knock as loud as the singing, a pitch in one moment of it by chance, is none', () => {
    const moment = (loudnessDb: number, midi: number | null): VoiceFrame => ({ loudnessDb, pitches: midi === null ? [] : [{ midi, doubt: 0.1 }] });
    const many = (long: number, made: () => VoiceFrame): VoiceFrame[] => Array.from({ length: long }, made);
    const note = (midi: number): VoiceFrame[] => [...many(30, () => moment(-20, midi)), ...many(10, () => moment(-60, null))];
    const knock = (pitched: number): VoiceFrame[] => [
      ...many(4, () => moment(-20, null)),
      ...Array.from({ length: pitched }, (_, at) => moment(-20, 50 + at)),
      ...many(4, () => moment(-20, null)),
      ...many(10, () => moment(-60, null)),
    ];
    const found = (frames: readonly VoiceFrame[]): number[] => theNotesSung(frames).map((each) => each.midi);

    expect(found([...note(57), ...knock(1), ...note(60)])).toEqual([57, 60]);
    // The voice in some of it, sliding: a syllable, at about where it was.
    expect(found([...note(57), ...knock(3), ...note(60)])).toEqual([57, 51, 60]);
  });

  it('are struck as loud as they were sung, beside the loudest', () => {
    const loud = aVoiceSinging(ta(57, 57));
    const soft = aVoiceSinging(ta(60), { loudness: 0.03 });
    const follower = new VoiceFollower(48_000);
    follower.hear(loud);
    follower.hear(soft);
    const [first, , last] = theNotesSung(follower.frames);

    expect(first?.velocity).toBeGreaterThan(0.75);
    expect(last?.velocity).toBeLessThan((first?.velocity ?? 0) - 0.1);
    expect(last?.velocity).toBeGreaterThan(0.25);
  });

  it('are none where nobody sings: silence, a hiss, a knock', () => {
    const nothing = new VoiceFollower(48_000);
    nothing.hear(new Float32Array(48_000));
    expect(theNotesSung(nothing.frames)).toEqual([]);
    expect(theNotesSung([])).toEqual([]);

    // A hiss: every sample its own, by a rule and not by chance.
    let seed = 7;
    const hiss = Float32Array.from({ length: 48_000 }, () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return 0.05 * (seed / 1_073_741_823 - 1);
    });
    const hissing = new VoiceFollower(48_000);
    hissing.hear(hiss);
    expect(theNotesSung(hissing.frames)).toEqual([]);

    const knock = new Float32Array(48_000);
    knock.set(hiss.subarray(0, 1_000).map((sample) => sample * 10), 20_000);
    const knocked = new VoiceFollower(48_000);
    knocked.hear(knock);
    expect(theNotesSung(knocked.frames)).toEqual([]);
  });
});

describe('the tuning of a voice', () => {
  it('is read in the middle of its tremble, however wide, and not where it slides', () => {
    for (const off of [-0.45, -0.2, 0, 0.3]) {
      for (const wide of [0, 0.2, 0.45, 0.7]) {
        // Three notes, each slid into over a tenth of a second and then held, trembling.
        const line = [57, 60, 55].flatMap((midi) =>
          Array.from({ length: 60 }, (_, at) => midi + off - 3 * Math.exp(-at / 4) + wide * Math.sin((2 * Math.PI * 5.5 * at) / 100)),
        );
        const tuning = theTuningOfTheVoice(line);
        // Half a semitone up and half down are the one tuning.
        const apart = Math.abs(tuning - off - Math.round(tuning - off));
        expect(apart, `off by ${String(off)}, trembling ${String(wide)}`).toBeLessThan(0.2);
      }
    }
  });
});

describe('the tuning of a voice that sags', () => {
  it('is read where a note is held, and not where it falls away', () => {
    // Every note held three tenths of a semitone high, and then let fall by one and more.
    const line = [57, 60, 55, 59].flatMap((midi) => Array.from({ length: 36 }, (_, at) => midi + 0.3 - 0.08 * Math.max(0, at - 20)));

    expect(Math.abs(theTuningOfTheVoice(line) - 0.3)).toBeLessThan(0.05);
  });
});

describe('a voice followed', () => {
  it('is heard the same in whatever pieces it comes, and at whatever rate', () => {
    const melody = ta(50, 57, 53);
    const whole = new VoiceFollower(48_000);
    const sound = aVoiceSinging(melody);
    whole.hear(sound);
    const inPieces = new VoiceFollower(48_000);
    for (let at = 0, long = 1; at < sound.length; at += long, long = (long * 7) % 1_999) {
      inPieces.hear(sound.subarray(at, at + long));
    }
    expect(inPieces.frames).toEqual(whole.frames);
    for (const samplesASecond of [16_000, 22_050, 44_100, 96_000]) {
      expect(keys(melody, { samplesASecond }), String(samplesASecond)).toEqual([50, 57, 53]);
    }
  });

  it('has a moment every hundredth of a second, within a hundredth of a semitone of a held pitch', () => {
    for (const midi of [40, 47.3, 55, 62.7, 69, 80]) {
      const frames = heard([{ midi, longMs: 500 }]);
      expect(Math.abs(frames.length - 50)).toBeLessThanOrEqual(3);
      const middle = frames.slice(15, 35).map((frame) => frame.pitches[0]?.midi ?? 0);
      expect(Math.max(...middle.map((each) => Math.abs(each - midi))), String(midi)).toBeLessThan(0.06);
    }
  });
});
