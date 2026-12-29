/** A piece of what a microphone hears. */
export interface SoundHeard {
  /** One channel of it, each sample from -1 to 1. */
  readonly samples: Float32Array;
  readonly samplesASecond: number;
  /** When its first sample was sounded, on the page's clock - where a click is at the moment it is heard. */
  readonly atMs: number;
}

/** Why there is nothing to hear: not let, no microphone, or one that would not begin. */
export type WhyNothingIsHeard = 'not allowed' | 'none there' | 'would not begin';

/** What asking a microphone to listen came to: a way to let go of it, or why it does not. */
export type MicrophoneAnswer =
  | { readonly heard: true; /** Lets go of it: nothing is heard after. */ readonly stop: () => void }
  | { readonly heard: false; readonly why: WhyNothingIsHeard };

/**
 * A microphone, asked for when it is wanted and let go of right after.
 *
 * What it hears is handed over and kept nowhere: whoever listens takes from it
 * what they need, and the sound goes no further than this device.
 */
export interface IMicrophone {
  /** Whether a page is offered one here at all, before anyone is asked. */
  readonly offered: boolean;
  /** Listens, once whoever holds the device lets it: the pieces come in order, and nothing between them is lost. */
  listen(hear: (sound: SoundHeard) => void): Promise<MicrophoneAnswer>;
}
