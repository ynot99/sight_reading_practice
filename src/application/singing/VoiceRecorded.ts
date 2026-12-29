import type { MidiFileEvent } from '../../domain/midi/MidiFile.js';
import { theNotesSung } from '../../domain/singing/theNotesSung.js';
import { VOICE_FRAME_MS, VoiceFollower, thePitchShownAt } from '../../domain/singing/VoiceFollower.js';
import type { SoundHeard } from '../ports/IMicrophone.js';

/** A voice as a line: its pitch every `VOICE_FRAME_MS` from a moment on, in semitones, `null` where it has none. */
export interface LineOfAVoice {
  readonly fromMs: number;
  readonly pitches: readonly (number | null)[];
}

/**
 * A voice being recorded: followed as a microphone hears it, shown as a line
 * while it is sung, and told as keys struck and let go of once it stops - as
 * an instrument's playing is, so what is recorded from either is written in
 * the one way.
 *
 * Only what it was at each moment is kept, and not the sound of it.
 */
export class VoiceRecorded {
  private follower: VoiceFollower | null = null;
  private beganAtMs = 0;
  private heardMs = 0;
  /** The line shown so far, of every moment heard. */
  private readonly shown: (number | null)[] = [];

  /** Takes in the piece of sound that came next. */
  hear(sound: SoundHeard): void {
    if (this.follower === null) {
      this.follower = new VoiceFollower(sound.samplesASecond);
    }
    // By the last piece rather than the first: a device just woken says its
    // time wrong for a while, and the clicks are placed by what it says after.
    this.beganAtMs = sound.atMs - this.heardMs;
    this.heardMs += (sound.samples.length / sound.samplesASecond) * 1000;
    this.follower.hear(sound.samples);
    for (const frame of this.follower.frames.slice(this.shown.length)) {
      this.shown.push(thePitchShownAt(frame));
    }
  }

  /** The line of it from a moment on. */
  theLineFrom(atMs: number): LineOfAVoice {
    const first = this.theFrameAt(atMs);
    return { fromMs: this.beganAtMs + first * VOICE_FRAME_MS, pitches: this.shown.slice(first) };
  }

  /**
   * What was sung from a moment on, as keys struck and let go of. What came
   * before it is not listened to at all: the breath and the talk of a
   * count-in would be taken for how loud and how in tune the singing is.
   */
  asPlayedFrom(atMs: number): readonly MidiFileEvent[] {
    if (this.follower === null) {
      return [];
    }
    const first = this.theFrameAt(atMs);
    const nought = this.beganAtMs + first * VOICE_FRAME_MS;
    return theNotesSung(this.follower.frames.slice(first)).flatMap(({ midi, fromMs, untilMs, velocity }): MidiFileEvent[] => [
      { kind: 'noteOn', atMs: nought + fromMs, midi, velocity },
      { kind: 'noteOff', atMs: nought + untilMs, midi },
    ]);
  }

  private theFrameAt(atMs: number): number {
    return Math.max(0, Math.ceil((atMs - this.beganAtMs) / VOICE_FRAME_MS));
  }
}
