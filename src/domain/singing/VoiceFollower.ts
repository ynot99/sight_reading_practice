import { elementAt } from '../../shared/asserts.js';
import { ThinnedSound } from './ThinnedSound.js';

/** How far apart the moments a voice is listened to are. */
export const VOICE_FRAME_MS = 10;

/** How much of a voice is compared with itself to find its pitch: two or three turns of the lowest. */
const COMPARED_MS = 32;

/** The lowest and the highest a voice is looked for at: a low bass, and past a soprano. */
const LOWEST_HZ = 65;
const HIGHEST_HZ = 1600;

/** How long a moment's loudness is taken over: a turn of a low voice, and no longer than a consonant. */
const LOUDNESS_MS = 15;

/** Under this nobody is singing, whatever the microphone hears. */
const SILENCE_DB = -62;

/** How ill a pitch may fit, of 1 for noise, and be a pitch at all; and how well, to be the first to measure others by. */
const FITS_AT_ALL = 0.5;
const FITS_WELL = 0.3;

/** What an octave down costs a pitch beside the highest that fits as well: see `VoiceFollower.pitchesAt`. */
const AN_OCTAVE_DOWN_COSTS = 0.06;

/** How many pitches a moment is remembered with. */
const PITCHES_KEPT = 4;

/** A pitch a moment of a voice may be at, in semitones as MIDI counts them, and how unsure it is: nought for a pure tone. */
export interface PitchHeard {
  readonly midi: number;
  readonly doubt: number;
}

/** One moment of a voice: how loud, and the pitches it may be at, the surest first. */
export interface VoiceFrame {
  readonly loudnessDb: number;
  readonly pitches: readonly PitchHeard[];
}

/**
 * Follows a voice as its sound comes, a moment every `VOICE_FRAME_MS` from
 * the first of it: how loud it is then, and what pitches it may be at.
 *
 * The pitch by how far a stretch of the sound is from itself a little later,
 * over the mean of that for every shorter wait: least where the wait is one
 * turn of the voice. It is the difference function of YIN (A. de Cheveigné
 * and H. Kawahara, "YIN, a fundamental frequency estimator for speech and
 * music", 2002). A moment may fit several; which is meant is told from the
 * moments round it, by `theLineOfTheVoice`.
 */
export class VoiceFollower {
  private readonly thinned: ThinnedSound;
  private readonly rate: number;
  /** The sound still to be listened to, how much of it there is, and how much came before it and is let go of. */
  private sound = new Float32Array(1 << 12);
  private length = 0;
  private gone = 0;
  private readonly heard: VoiceFrame[] = [];

  constructor(samplesASecond: number) {
    this.thinned = new ThinnedSound(samplesASecond);
    this.rate = this.thinned.samplesASecond;
  }

  /** Every moment heard so far. */
  get frames(): readonly VoiceFrame[] {
    return this.heard;
  }

  /** Takes in the sound that came next. */
  hear(samples: Float32Array): void {
    this.keep(this.thinned.more(samples));
    const compared = Math.round((COMPARED_MS / 1000) * this.rate);
    const longest = Math.ceil(this.rate / LOWEST_HZ);
    // Each moment is in the middle of the sound it is told from.
    const half = (compared + longest + 2) >> 1;
    for (;;) {
      const centre = Math.round((this.heard.length * VOICE_FRAME_MS * this.rate) / 1000) - this.gone;
      const from = centre - half;
      if (centre + half > this.length) {
        this.letGoBefore(from);
        return;
      }
      const loudnessDb = this.loudnessAt(centre);
      this.heard.push({ loudnessDb, pitches: from < 0 || loudnessDb < SILENCE_DB ? [] : this.pitchesAt(from, compared, longest) });
    }
  }

  /** Lets go of the sound no moment to come is told from. */
  private letGoBefore(from: number): void {
    const past = Math.min(from, this.length);
    if (past > 0) {
      this.sound.copyWithin(0, past, this.length);
      this.length -= past;
      this.gone += past;
    }
  }

  private keep(samples: Float32Array): void {
    if (this.length + samples.length > this.sound.length) {
      const wider = new Float32Array(Math.max(this.sound.length * 2, this.length + samples.length));
      wider.set(this.sound.subarray(0, this.length));
      this.sound = wider;
    }
    this.sound.set(samples, this.length);
    this.length += samples.length;
  }

  private loudnessAt(centre: number): number {
    const reach = Math.round((LOUDNESS_MS / 2000) * this.rate);
    let energy = 0;
    for (let at = Math.max(0, centre - reach); at <= centre + reach; at += 1) {
      energy += (this.sound[at] ?? 0) ** 2;
    }
    return 10 * Math.log10(energy / (2 * reach + 1) + 1e-12);
  }

  /** The pitches a stretch of the sound may be at, the surest first. */
  private pitchesAt(from: number, compared: number, longest: number): readonly PitchHeard[] {
    const unlike = this.howUnlikeItselfLater(from, compared, longest);
    const shortest = Math.floor(this.rate / HIGHEST_HZ);
    const fitting: { readonly turn: number; readonly midi: number; readonly fits: number }[] = [];
    for (let wait = Math.max(2, shortest); wait <= longest; wait += 1) {
      const before = unlike[wait - 1] ?? 1;
      const here = unlike[wait] ?? 1;
      const after = unlike[wait + 1] ?? 1;
      if (here < FITS_AT_ALL && here <= before && here < after) {
        // The turn lies between two samples, at the foot of the curve through the three.
        const bend = before - 2 * here + after;
        const turn = wait + (bend === 0 ? 0 : (before - after) / (2 * bend));
        fitting.push({ turn: wait, midi: 69 + 12 * Math.log2(this.rate / turn / 440), fits: here });
      }
    }
    // A pitch an octave down fits as well as the pitch itself, two turns being
    // as alike as one, so of two that fit alike the higher is meant. Weighed
    // against the highest that fits well, and never against how low a voice
    // is: that marked low voices down until they were taken for silence.
    const first = fitting.find((each) => each.fits < FITS_WELL) ?? fitting[0];
    return fitting
      .map(({ turn, midi, fits }) => ({ midi, doubt: fits + AN_OCTAVE_DOWN_COSTS * Math.max(0, Math.log2(turn / (first?.turn ?? turn))) }))
      .sort((one, other) => one.doubt - other.doubt)
      .slice(0, PITCHES_KEPT);
  }

  /** For each wait up to the longest, how unlike itself that much later the sound is, over the mean for the shorter waits. */
  private howUnlikeItselfLater(from: number, compared: number, longest: number): Float32Array {
    const { sound } = this;
    const unlike = new Float32Array(longest + 2);
    unlike[0] = 1;
    let sum = 0;
    for (let wait = 1; wait < unlike.length; wait += 1) {
      let apart = 0;
      for (let at = from; at < from + compared; at += 1) {
        const step = (sound[at] ?? 0) - (sound[at + wait] ?? 0);
        apart += step * step;
      }
      sum += apart;
      unlike[wait] = sum === 0 ? 1 : (apart * wait) / sum;
    }
    return unlike;
  }
}

/** The surest pitch of a moment, where it is sure enough to be shown as it is sung; `null` where none is. */
export function thePitchShownAt(frame: VoiceFrame): number | null {
  return frame.pitches.length > 0 && elementAt(frame.pitches, 0).doubt < SURE_ENOUGH_TO_SHOW ? elementAt(frame.pitches, 0).midi : null;
}

const SURE_ENOUGH_TO_SHOW = 0.4;
