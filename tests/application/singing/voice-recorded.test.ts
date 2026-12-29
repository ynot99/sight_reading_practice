import { describe, expect, it } from 'vitest';
import { VoiceRecorded } from '../../../src/application/singing/VoiceRecorded.js';
import { aVoiceSinging } from '../../support/aVoice.js';

const RATE = 48_000;
const A_PIECE = 1_024;

/** Sings into a recording from a moment of the page's clock on, in pieces, each timed as `late` says. */
function singInto(voice: VoiceRecorded, sound: Float32Array, atMs: number, late: (piece: number) => number = () => 0): void {
  for (let at = 0, piece = 0; at < sound.length; at += A_PIECE, piece += 1) {
    voice.hear({ samples: sound.subarray(at, at + A_PIECE), samplesASecond: RATE, atMs: atMs + (at / RATE) * 1000 + late(piece) });
  }
}

const struck = (voice: VoiceRecorded, atMs: number): (readonly [number, number])[] =>
  voice.asPlayedFrom(atMs).flatMap((event) => (event.kind === 'noteOn' ? [[event.midi, event.atMs] as const] : []));

describe('a voice recorded', () => {
  it('is keys struck and let go of, at the moments they were sung', () => {
    const voice = new VoiceRecorded();
    singInto(voice, aVoiceSinging([{ midi: 50, longMs: 300, restMs: 200 }, { midi: 54, longMs: 400, restMs: 200 }]), 10_000);

    const events = voice.asPlayedFrom(10_000);
    expect(events.map((event) => event.kind)).toEqual(['noteOn', 'noteOff', 'noteOn', 'noteOff']);
    for (const [at, [midi, atMs]] of [[50, 10_000], [50, 10_300], [54, 10_500], [54, 10_900]].entries()) {
      const event = events[at];
      expect(event?.kind === 'noteOn' || event?.kind === 'noteOff' ? event.midi : null).toBe(midi);
      expect(Math.abs((event?.atMs ?? 0) - (atMs ?? 0))).toBeLessThanOrEqual(30);
    }
  });

  it('does not listen to what came before the moment asked from', () => {
    const voice = new VoiceRecorded();
    // Talked through the count-in, a good deal louder and off the piano; then sung.
    singInto(voice, aVoiceSinging([{ midi: 62.5, longMs: 700, restMs: 300 }], { loudness: 0.4 }), 0);
    singInto(voice, aVoiceSinging([{ midi: 50, longMs: 300, restMs: 200 }, { midi: 54, longMs: 400, restMs: 100 }], { loudness: 0.03 }), 1_000);

    expect(struck(voice, 900).map(([midi]) => midi)).toEqual([50, 54]);
    // The line is of all of it, from wherever it is asked.
    expect(voice.theLineFrom(0).pitches.filter((midi) => midi !== null && midi > 60).length).toBeGreaterThan(40);
    const line = voice.theLineFrom(900);
    expect(Math.abs(line.fromMs - 900)).toBeLessThanOrEqual(10);
    expect(line.pitches.some((midi) => midi !== null && midi > 60)).toBe(false);
  });

  it('is timed by the last of what was heard, a device just woken saying its first moments wrong', () => {
    const voice = new VoiceRecorded();
    singInto(voice, aVoiceSinging([{ midi: 57, longMs: 400, restMs: 200 }, { midi: 59, longMs: 400, restMs: 200 }]), 5_000, (piece) => (piece < 10 ? 180 : 0));

    const [first, second] = struck(voice, 5_000);
    expect(Math.abs((first?.[1] ?? 0) - 5_000)).toBeLessThanOrEqual(20);
    expect(Math.abs((second?.[1] ?? 0) - 5_600)).toBeLessThanOrEqual(20);
  });

  it('is nothing before anything is heard', () => {
    expect(new VoiceRecorded().asPlayedFrom(0)).toEqual([]);
    expect(new VoiceRecorded().theLineFrom(0).pitches).toEqual([]);
  });
});
