import type { IMicrophone, MicrophoneAnswer, SoundHeard, WhyNothingIsHeard } from '../../application/ports/IMicrophone.js';
import type { AudioClockReading } from './audioTime.js';
import worklet from './microphone.worklet.js?raw';

/** What a piece of sound is as the audio thread hands it over: see `microphone.worklet.js`. */
interface PieceOfSound {
  readonly samples: Float32Array;
  /** Its first sample's moment on the audio clock, in seconds. */
  readonly at: number;
}

/**
 * As the voice is, and not as a call would have it: a browser cleans a
 * microphone for speech, and takes a held note for a hum to be got rid of.
 */
const AS_IT_IS: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

/** How long a sound is on its way from the microphone where the browser does not say, in seconds. */
const ON_ITS_WAY_UNSAID = 0.01;

/**
 * The browser's microphone.
 *
 * Its pieces are timed by the crossing between the clocks that the clicks
 * are placed by, less the time a sound takes to come in: so a note sung on a
 * click is at that click's moment.
 */
export class WebMicrophone implements IMicrophone {
  private readonly contextFactory: () => AudioContext;
  private readonly reading: AudioClockReading;
  private readonly devices: Pick<MediaDevices, 'getUserMedia'> | undefined;
  /** The part that runs on the audio thread, taken in once. */
  private takenIn: Promise<void> | null = null;

  constructor(contextFactory: () => AudioContext, reading: AudioClockReading, devices: Pick<MediaDevices, 'getUserMedia'> | undefined) {
    this.contextFactory = contextFactory;
    this.reading = reading;
    this.devices = devices;
  }

  get offered(): boolean {
    return this.devices !== undefined;
  }

  async listen(hear: (sound: SoundHeard) => void): Promise<MicrophoneAnswer> {
    if (this.devices === undefined) {
      return { heard: false, why: 'none there' };
    }
    let stream: MediaStream;
    try {
      stream = await this.devices.getUserMedia({ audio: AS_IT_IS });
    } catch (error) {
      return { heard: false, why: whyRefused(error) };
    }
    try {
      return await this.hearThe(stream, hear);
    } catch {
      letGoOf(stream);
      return { heard: false, why: 'would not begin' };
    }
  }

  private async hearThe(stream: MediaStream, hear: (sound: SoundHeard) => void): Promise<MicrophoneAnswer> {
    const context = this.contextFactory();
    await context.resume();
    this.takenIn ??= takeIn(context);
    try {
      await this.takenIn;
    } catch (error) {
      this.takenIn = null;
      throw error;
    }
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, 'microphone');
    const settings = stream.getAudioTracks()[0]?.getSettings() as (MediaTrackSettings & { latency?: number }) | undefined;
    const onItsWay = settings?.latency ?? ON_ITS_WAY_UNSAID;
    node.port.onmessage = ({ data }: MessageEvent<PieceOfSound>) => {
      hear({ samples: data.samples, samplesASecond: context.sampleRate, atMs: this.reading.of(context) + (data.at - onItsWay) * 1000 });
    };
    source.connect(node);
    // Nothing comes out of it; but a part of the graph that leads nowhere is not run by every browser.
    node.connect(context.destination);
    return {
      heard: true,
      stop: () => {
        node.port.onmessage = null;
        node.port.postMessage('done');
        source.disconnect();
        node.disconnect();
        letGoOf(stream);
      },
    };
  }
}

/** Takes in the part for the audio thread by its text, so it is there offline and in every build without a file of its own to be found. */
async function takeIn(context: AudioContext): Promise<void> {
  const address = URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(address);
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** Turns the microphone off, and its light with it. */
function letGoOf(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function whyRefused(error: unknown): WhyNothingIsHeard {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'not allowed';
  }
  return name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none there' : 'would not begin';
}
