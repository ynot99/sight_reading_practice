import { afterEach, describe, expect, it, vi } from 'vitest';
import worklet from '../../src/infrastructure/audio/microphone.worklet.js?raw';
import type { SoundHeard } from '../../src/application/ports/IMicrophone.js';
import { AudioClockReading } from '../../src/infrastructure/audio/audioTime.js';
import { WebMicrophone } from '../../src/infrastructure/audio/WebMicrophone.js';
import { elementAt } from '../../src/shared/asserts.js';

/** A browser's sound, as far as a microphone needs it, and what was joined to what. */
function aBrowser(options: { readonly latency?: number; readonly refuses?: string; readonly noWorklet?: boolean } = {}) {
  const joined: string[] = [];
  const track = { stop: vi.fn(), getSettings: () => (options.latency === undefined ? {} : { latency: options.latency }) };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const getUserMedia = vi.fn((_asked: MediaStreamConstraints) =>
    options.refuses === undefined
      ? Promise.resolve(stream as unknown as MediaStream)
      : Promise.reject(Object.assign(new Error('refused'), { name: options.refuses })),
  );
  const source = { connect: vi.fn(() => joined.push('microphone in')), disconnect: vi.fn(() => joined.push('microphone out')) };
  const addModule = vi.fn(() => (options.noWorklet === true ? Promise.reject(new Error('no')) : Promise.resolve()));
  const context = {
    sampleRate: 48_000,
    currentTime: 2,
    destination: 'speaker',
    resume: vi.fn(() => Promise.resolve()),
    audioWorklet: { addModule },
    createMediaStreamSource: vi.fn(() => source),
  };
  const nodes: { port: { onmessage: ((event: { data: unknown }) => void) | null; postMessage: ReturnType<typeof vi.fn> }; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      readonly port = { onmessage: null, postMessage: vi.fn() };
      readonly connect = vi.fn();
      readonly disconnect = vi.fn();
      constructor() {
        nodes.push(this);
      }
    },
  );
  const microphone = new WebMicrophone(() => context as unknown as AudioContext, new AudioClockReading(), { getUserMedia });
  return { microphone, getUserMedia, context, nodes, track, source, joined, addModule };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the microphone of a browser', () => {
  it('hears a voice as it is, each piece at the moment it was sounded on the clock the clicks are placed by', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(10_000);
    const { microphone, getUserMedia, nodes, context } = aBrowser({ latency: 0.02 });
    const heard: SoundHeard[] = [];

    const answer = await microphone.listen((sound) => heard.push(sound));

    expect(answer.heard).toBe(true);
    // Not cleaned for a call: a held note is what that takes away.
    expect(getUserMedia.mock.calls[0]?.[0]).toEqual({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    expect(nodes[0]?.connect).toHaveBeenCalledWith(context.destination);
    const samples = new Float32Array(4);
    nodes[0]?.port.onmessage?.({ data: { samples, at: 1.5 } });
    // The audio clock's nought is at 8000 on the page's; half a second before now, and 20 ms on its way in.
    expect(heard).toEqual([{ samples, samplesASecond: 48_000, atMs: 9_480 }]);
  });

  it('is let go of: its light goes out, and nothing is heard after', async () => {
    const { microphone, nodes, track, joined } = aBrowser();
    const answer = await microphone.listen(() => undefined);
    if (!answer.heard) {
      throw new Error('not heard');
    }
    answer.stop();

    expect(track.stop).toHaveBeenCalledOnce();
    expect(joined).toEqual(['microphone in', 'microphone out']);
    expect(nodes[0]?.disconnect).toHaveBeenCalledOnce();
    expect(nodes[0]?.port.onmessage).toBeNull();
    // Told to end, or the audio thread would go on running it.
    expect(nodes[0]?.port.postMessage).toHaveBeenCalledOnce();
  });

  it('says why it hears nothing', async () => {
    for (const [refuses, why] of [
      ['NotAllowedError', 'not allowed'],
      ['SecurityError', 'not allowed'],
      ['NotFoundError', 'none there'],
      ['NotReadableError', 'would not begin'],
    ] as const) {
      expect(await aBrowser({ refuses }).microphone.listen(() => undefined), refuses).toEqual({ heard: false, why });
    }
    const none = new WebMicrophone(() => ({}) as AudioContext, new AudioClockReading(), undefined);
    expect(none.offered).toBe(false);
    expect(await none.listen(() => undefined)).toEqual({ heard: false, why: 'none there' });
  });

  it('is turned off again where its sound cannot be listened to, and asked afresh the next time', async () => {
    const { microphone, track, addModule } = aBrowser({ noWorklet: true });

    expect(await microphone.listen(() => undefined)).toEqual({ heard: false, why: 'would not begin' });
    expect(track.stop).toHaveBeenCalledOnce();
    addModule.mockImplementation(() => Promise.resolve());
    expect((await microphone.listen(() => undefined)).heard).toBe(true);
    expect((await microphone.listen(() => undefined)).heard).toBe(true);
    // Taken in once a context: the failure, and the one that went.
    expect(addModule).toHaveBeenCalledTimes(2);
  });
});

/** What an audio thread asks of the part registered with it. */
interface Processor {
  process(inputs: Float32Array[][]): boolean;
  readonly port: { onmessage: (() => void) | null };
}

describe('the part of it on the audio thread', () => {
  /** Runs its text as an audio thread would, and hands back the processor it registers. */
  function processor() {
    const posted: { samples: Float32Array; at: number }[] = [];
    const clock = { currentTime: 0 };
    const made: Processor[] = [];
    class AudioWorkletProcessor {
      readonly port = { onmessage: null, postMessage: (piece: { samples: Float32Array; at: number }) => posted.push(piece) };
    }
    const register = (_name: string, Made: new () => Processor): void => {
      made.push(new Made());
    };
    new Function('AudioWorkletProcessor', 'registerProcessor', 'clock', `with (clock) { ${worklet} }`)(AudioWorkletProcessor, register, clock);
    return { posted, clock, made: elementAt(made, 0) };
  }

  it('hands over every sample once, in order, each piece with the moment of its first', () => {
    const { posted, clock, made } = processor();
    for (let block = 0; block < 20; block += 1) {
      clock.currentTime = block * 128;
      expect(made.process([[Float32Array.from({ length: 128 }, (_, at) => block * 128 + at)]])).toBe(true);
    }
    // Nothing plugged in for a moment: nothing to hear, and it goes on.
    expect(made.process([[]])).toBe(true);

    expect(posted.map((piece) => [piece.at, piece.samples.length, piece.samples[0], piece.samples.at(-1)])).toEqual([
      [0, 1_024, 0, 1_023],
      [1_024, 1_024, 1_024, 2_047],
    ]);
    made.port.onmessage?.();
    expect(made.process([[]])).toBe(false);
  });
});
