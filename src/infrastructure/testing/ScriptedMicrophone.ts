import type { IMicrophone, MicrophoneAnswer, SoundHeard, WhyNothingIsHeard } from '../../application/ports/IMicrophone.js';

/** A microphone that hears what a test sings into it, once it is listened to. */
export class ScriptedMicrophone implements IMicrophone {
  offered = true;
  /** Why it is refused, where it is. */
  refused: WhyNothingIsHeard | null = null;
  /** How many are listening now. */
  listening = 0;
  private readonly hearers = new Set<(sound: SoundHeard) => void>();

  listen(hear: (sound: SoundHeard) => void): Promise<MicrophoneAnswer> {
    if (this.refused !== null) {
      return Promise.resolve({ heard: false, why: this.refused });
    }
    this.hearers.add(hear);
    this.listening += 1;
    return Promise.resolve({
      heard: true,
      stop: () => {
        if (this.hearers.delete(hear)) {
          this.listening -= 1;
        }
      },
    });
  }

  sound(sound: SoundHeard): void {
    for (const hear of this.hearers) {
      hear(sound);
    }
  }
}
