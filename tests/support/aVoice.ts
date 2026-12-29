/**
 * A note to be sung: its pitch in semitones, how long it is held, and the
 * silence after it, all in milliseconds. With no silence it goes into the
 * next on one breath.
 */
export interface NoteToSing {
  readonly midi: number;
  readonly longMs: number;
  readonly restMs?: number;
  /** How much softer every second beat of the voice is on it, as a hoarse one's: 0 for none. */
  readonly hoarse?: number;
  /** Begun on a hummed consonant, an n or an m: the voice goes on through it, and quieter. */
  readonly hummedInto?: boolean;
}

/** How a voice sings: what of it is not a pure held note. */
export interface HowItSings {
  readonly samplesASecond?: number;
  /** Silence before the first note. */
  readonly beforeMs?: number;
  /** How far off the piano it is all along, in semitones. */
  readonly offTheKeys?: number;
  /** How far under each note it begins, sliding up to it in some thirty milliseconds. */
  readonly slides?: number;
  /** How wide it trembles, in semitones to either side, five and a half times a second. */
  readonly trembles?: number;
  readonly loudness?: number;
}

/**
 * A voice, made up: harmonics as strong as a throat and a mouth leave them,
 * so its lowest is not its loudest - which is what makes a voice's pitch
 * worth asking about. The same for the same notes, nothing in it by chance.
 */
export function aVoiceSinging(notes: readonly NoteToSing[], how: HowItSings = {}): Float32Array {
  const { samplesASecond = 48_000, beforeMs = 0, offTheKeys = 0, slides = 0, trembles = 0, loudness = 0.12 } = how;
  const longMs = notes.reduce((sum, note) => sum + note.longMs + (note.restMs ?? 0), beforeMs);
  const sound = new Float32Array(Math.ceil((longMs / 1000) * samplesASecond));
  let turned = 0;
  let fromMs = beforeMs;
  for (const [each, note] of notes.entries()) {
    const breathedIn = each === 0 || (notes[each - 1]?.restMs ?? 0) > 0;
    const breathedOut = each === notes.length - 1 || (note.restMs ?? 0) > 0;
    const first = Math.round((fromMs / 1000) * samplesASecond);
    const last = Math.round(((fromMs + note.longMs) / 1000) * samplesASecond);
    for (let at = first; at < last && at < sound.length; at += 1) {
      const since = (at - first) / samplesASecond;
      const left = (last - at) / samplesASecond;
      const midi = note.midi + offTheKeys - slides * Math.exp(-since / 0.03) + trembles * Math.sin(2 * Math.PI * 5.5 * since);
      const hz = 440 * 2 ** ((midi - 69) / 12);
      turned += hz / samplesASecond;
      let voice = 0;
      for (let harmonic = 1; harmonic * hz < 4_000 && harmonic <= 14; harmonic += 1) {
        const mouth = 1 / (1 + ((harmonic * hz - 650) / 180) ** 2) + 0.6 / (1 + ((harmonic * hz - 1_100) / 220) ** 2) + 0.12 / harmonic;
        voice += mouth * Math.sin(2 * Math.PI * harmonic * turned);
      }
      const softer = Math.floor(turned) % 2 === 1 ? 1 - (note.hoarse ?? 0) : 1;
      const breath = Math.min(1, breathedIn ? since / 0.015 : 1, breathedOut ? left / 0.02 : 1);
      const lips = note.hummedInto === true ? 1 - 0.8 * Math.exp(-(((since - 0.03) / 0.025) ** 2)) : 1;
      sound[at] = loudness * softer * breath * lips * voice;
    }
    fromMs += note.longMs + (note.restMs ?? 0);
  }
  return sound;
}
