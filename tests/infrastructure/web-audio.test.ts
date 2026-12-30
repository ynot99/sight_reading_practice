import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MetronomeConfig, MetronomeTick } from '../../src/application/ports/IMetronome.js';
import { TimeSignature } from '../../src/domain/model/TimeSignature.js';
import { Duration } from '../../src/domain/model/Duration.js';
import { WebAudioMetronome } from '../../src/infrastructure/audio/WebAudioMetronome.js';
import { WebAudioPitchPlayer } from '../../src/infrastructure/audio/WebAudioPitchPlayer.js';
import { WebAudioHitSound } from '../../src/infrastructure/audio/WebAudioHitSound.js';
import { WebAudioDrumKit } from '../../src/infrastructure/audio/WebAudioDrumKit.js';
import { DRUM_KIT } from '../../src/domain/midi/drums.js';
import { AudioClockReading, outputLatencySeconds } from '../../src/infrastructure/audio/audioTime.js';
import { beginThePlaybackTimings, noteAFrame, thePlaybackTimingsText } from '../../src/shared/playbackTimings.js';
import { theLatestPlayback } from '../support/playbackTimings.js';

/**
 * The page's clock, held still for the length of `body`.
 *
 * A test that reads the clock, and the code it is testing reading it again,
 * are apart by however long the machine takes between the two - and under a
 * loaded suite that was more than a millisecond, so a note placed at a moment
 * came out that much early against a tolerance of half of one.
 */
function withTheClockStill(body: (now: number) => void): void {
  const now = performance.now();
  const still = vi.spyOn(performance, 'now').mockReturnValue(now);
  try {
    body(now);
  } finally {
    still.mockRestore();
  }
}

class FakeParam {
  value = 0;
  readonly ramps: { value: number; time: number }[] = [];
  cancelled = 0;

  setValueAtTime(value: number, time: number): FakeParam {
    this.value = value;
    this.ramps.push({ value, time });
    return this;
  }

  exponentialRampToValueAtTime(value: number, time: number): FakeParam {
    this.ramps.push({ value, time });
    return this;
  }

  cancelScheduledValues(): FakeParam {
    this.cancelled += 1;
    return this;
  }
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  type = '';
  buffer: unknown = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  unplugged = false;

  connect(target: FakeNode): FakeNode {
    return target;
  }

  disconnect(): void {
    this.unplugged = true;
  }

  start(at: number): void {
    this.startedAt = at;
  }

  stop(at: number): void {
    this.stoppedAt = at;
  }
}

class FakeAudioContext {
  currentTime = 0;
  resumeCalls = 0;
  state: 'suspended' | 'running' = 'running';
  private readonly watchers = new Set<() => void>();

  addEventListener(type: string, listener: () => void): void {
    if (type === 'statechange') {
      this.watchers.add(listener);
    }
  }

  /** The device going to sleep and coming back, as a tablet's does. */
  napFor(seconds: number): void {
    this.state = 'suspended';
    this.tellTheWatchers();
    // The page's clock runs on while the device's stands still, which is the
    // whole of what a nap is: `currentTime` is deliberately left alone.
    vi.advanceTimersByTime(seconds * 1000);
    this.state = 'running';
    this.tellTheWatchers();
  }

  /** A fresh page's device: asleep until the music asks for it, then woken. */
  wakeAfter(seconds: number): void {
    vi.advanceTimersByTime(seconds * 1000);
    this.state = 'running';
    this.tellTheWatchers();
  }

  private tellTheWatchers(): void {
    for (const watcher of this.watchers) {
      watcher();
    }
  }

  /** Seconds between a sound being scheduled and leaving the device. */
  outputLatency = 0;
  readonly destination = new FakeNode();
  readonly oscillators: FakeNode[] = [];
  readonly gains: FakeNode[] = [];

  createOscillator(): FakeNode {
    const node = new FakeNode();
    this.oscillators.push(node);
    return node;
  }

  createGain(): FakeNode {
    const node = new FakeNode();
    this.gains.push(node);
    return node;
  }

  readonly sampleRate = 48_000;
  readonly buffers: Float32Array[] = [];
  readonly sources: FakeNode[] = [];
  readonly filters: FakeNode[] = [];

  createBuffer(_channels: number, length: number): { getChannelData(): Float32Array } {
    const samples = new Float32Array(length);
    this.buffers.push(samples);
    return { getChannelData: () => samples };
  }

  createBufferSource(): FakeNode {
    const node = new FakeNode();
    this.sources.push(node);
    return node;
  }

  createBiquadFilter(): FakeNode {
    const node = new FakeNode();
    this.filters.push(node);
    return node;
  }

  resume(): Promise<void> {
    this.resumeCalls += 1;
    return Promise.resolve();
  }

  advance(seconds: number): void {
    this.currentTime += seconds;
  }
}

/** A device that says, as a browser's does, the last moment it put out a sound. */
class StampingAudioContext extends FakeAudioContext {
  stamp: { contextTime: number; performanceTime: number } = { contextTime: 0, performanceTime: 0 };

  getOutputTimestamp(): { contextTime: number; performanceTime: number } {
    return this.stamp;
  }
}

function contextFactory(context: FakeAudioContext): () => AudioContext {
  return () => context as unknown as AudioContext;
}

describe('WebAudioMetronome', () => {
  let context: FakeAudioContext;
  let metronome: WebAudioMetronome;
  let ticks: MetronomeTick[];

  beforeEach(() => {
    vi.useFakeTimers();
    context = new FakeAudioContext();
    metronome = new WebAudioMetronome(contextFactory(context), {
      schedulerIntervalMs: 20,
      scheduleAheadSec: 0.12,
    });
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: false,
    });
    ticks = [];
    metronome.onTick((tick) => ticks.push(tick));
  });

  afterEach(() => {
    metronome.stop();
    vi.useRealTimers();
  });

  it('begins the playback timings again as it starts', () => {
    beginThePlaybackTimings();
    noteAFrame();
    expect(theLatestPlayback(thePlaybackTimingsText('')).rows.map((row) => row[10])).toEqual(['1']);

    metronome.start();

    // The frame before it gone; only the pulse's own first look at the clocks.
    expect(theLatestPlayback(thePlaybackTimingsText('')).rows.map((row) => row[10])).toEqual(['0']);
  });

  it('unplugs each click once it has sounded', () => {
    // A click is a chain of its own, and a pulse makes several a second for
    // as long as the music lasts.
    metronome.start();
    const click = context.oscillators[0];
    const envelope = context.gains[0];
    expect(click?.unplugged).toBe(false);

    click?.onended?.();

    expect(click?.unplugged).toBe(true);
    expect(envelope?.unplugged).toBe(true);
  });

  it('reads the clocks again where the audio clock has stood since they were read', () => {
    // Measured on his iPad: the audio clock's nought 90-95 ms later than the
    // reading put it, from the first second to the last, so every tick was
    // stamped that early and the falling notes reached the keys before the sound.
    const both = (ms: number): void => {
      for (let spent = 0; spent < ms; spent += 20) {
        context.advance(0.02);
        vi.advanceTimersByTime(20);
      }
    };
    metronome.start();
    both(40);
    const first = ticks[0]?.scheduledTimeMs ?? 0;
    // Its clock stands for 92 ms while the page's runs on, then moves with it.
    vi.advanceTimersByTime(92);
    both(3_000);
    const stamped = ticks.map((tick) => Math.round((tick.scheduledTimeMs - first) - tick.index * 1_000));
    // The beats placed before the clocks were watched long enough keep the
    // old reading; every one after carries the new - to within where in its
    // 20 ms the pulse happens to look at the clock.
    expect(stamped[0]).toBe(0);
    expect(stamped.at(-1)).toBeGreaterThanOrEqual(75);
    expect(stamped.at(-1)).toBeLessThanOrEqual(92);
    // And the timings say where it was taken again.
    const { rows, happened } = theLatestPlayback(thePlaybackTimingsText(''));
    expect(rows.map((row) => row.at(-1)).filter((said) => said !== '-').map(Number)).toEqual([stamped.at(-1)]);
    // And what happened, in order: the clocks read, the audio clock standing
    // as long as it stood, and the clocks read again by as much.
    expect(happened).toEqual([
      'the clocks read',
      // As far as the pulse's looks saw it, every 20 ms.
      `the audio clock had stood ${String(stamped.at(-1))} ms`,
      `the clocks read again, ${String(stamped.at(-1))} ms apart`,
    ]);
  });

  it('places the instruments\' sounds by the reading taken again', () => {
    const reading = new AudioClockReading();
    const pulse = new WebAudioMetronome(contextFactory(context), { schedulerIntervalMs: 20, scheduleAheadSec: 0.12 }, reading);
    pulse.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: false,
    });
    const both = (ms: number): void => {
      for (let spent = 0; spent < ms; spent += 20) {
        context.advance(0.02);
        vi.advanceTimersByTime(20);
      }
    };
    try {
      pulse.start();
      both(40);
      const read = reading.of(context as unknown as AudioContext);
      vi.advanceTimersByTime(92);
      both(1_200);
      const moved = reading.of(context as unknown as AudioContext) - read;
      expect(moved).toBeGreaterThanOrEqual(75);
      expect(moved).toBeLessThanOrEqual(92);
    } finally {
      pulse.stop();
    }
  });

  it('keeps a reading the clocks agree with, however its buffers wander, and one a little out', () => {
    // Each look of the pulse lands somewhere in a buffer of the audio clock,
    // which reads that much behind the page's: never more than a buffer.
    let page = 0;
    let stood = 0;
    const look = (behindMs: number): void => {
      page += 20;
      context.currentTime = (page - stood - behindMs) / 1000;
      vi.advanceTimersByTime(20);
    };
    metronome.start();
    look(0);
    look(0);
    // Then the audio clock stands 5 ms - inside the margin, so the reading
    // is kept - and is looked at anywhere in its buffers from then on.
    stood = 5;
    const behind = [0, 22, 11, 18, 5, 14, 20, 3];
    for (let at = 0; at < 150; at += 1) {
      look(behind[at % behind.length] ?? 0);
    }
    const first = ticks[0]?.scheduledTimeMs ?? 0;
    expect(ticks.map((tick) => Math.abs(Math.round(tick.scheduledTimeMs - first - tick.index * 1_000)))).toEqual(ticks.map(() => 0));
    // Nor is wandering inside its buffers, nor 5 ms, told as the clock standing.
    expect(theLatestPlayback(thePlaybackTimingsText('')).happened.filter((what) => what.includes('stood'))).toEqual([]);
  });

  it('takes the clocks apart again when the device wakes', () => {
    // A tablet suspends its audio device the moment the screen goes off: its
    // clock stops while the page's runs on, so a difference taken before the
    // nap is wrong by the length of it ever after and every tick is stamped
    // that far in the past. That is how far out a judgement of the reader's
    // timing would be, and - once notes from moments that have gone stopped
    // being sounded - it is how the instrument came to be silent altogether.
    // His: "на айпаді здається сторінка взагалі поламалась".
    metronome.start();
    context.advance(0.06);
    vi.advanceTimersByTime(20);
    const before = ticks[0]?.scheduledTimeMs ?? 0;

    context.napFor(30);
    context.advance(1);
    vi.advanceTimersByTime(20);
    const after = ticks[ticks.length - 1]?.scheduledTimeMs ?? 0;

    // Stamped in the page's present, not half a minute behind it.
    expect(after - before).toBeGreaterThan(25_000);
  });

  it('stamps the first beat from the moment the device woke', () => {
    // A fresh page's device is asleep, and the key that starts the music is
    // what wakes it - which takes a moment. A beat stamped while it slept was
    // stamped in a moment already gone by the time it could be heard, and the
    // notes on it were dropped as too late to sound. His: "перший біт лише
    // пропускається".
    context.state = 'suspended';
    metronome.start();
    context.wakeAfter(0.3);
    const woke = performance.now();
    // Its clock seen moving, the first click is placed a lead ahead of where
    // the clock has got to; and heard a moment after that.
    context.advance(0.06);
    vi.advanceTimersByTime(20);
    context.advance(0.06);
    vi.advanceTimersByTime(20);

    expect(ticks[0]?.index).toBe(0);
    expect(ticks[0]?.scheduledTimeMs ?? 0).toBeGreaterThanOrEqual(woke);
    // And it is heard, not only counted.
    expect(context.oscillators.length).toBeGreaterThan(0);
  });

  it('begun from a moment, stamps its ticks from it however long the device took, and sounds none already gone', () => {
    // The reader's chord began the music, and the device was asleep: it wakes
    // a second and a little after. The clicks are on the chord's grid all the
    // same, and one a moment late is not heard late, which would be a click
    // off the beat - the one a few hundredths of a second gone included.
    context.state = 'suspended';
    // And it takes a twentieth of a second to get a sound to the speaker.
    context.outputLatency = 0.05;
    const begunAt = performance.now();
    metronome.start(begunAt);
    context.wakeAfter(1.04);
    for (let look = 0; look < 50; look += 1) {
      context.advance(0.02);
      vi.advanceTimersByTime(20);
    }

    expect(ticks.slice(0, 3).map((tick) => [tick.index, Math.round(tick.scheduledTimeMs - begunAt)])).toEqual([
      [0, 0],
      [1, 1000],
      [2, 2000],
    ]);
    // Only the third, put on the audio clock that much ahead of where it is heard.
    expect(context.oscillators.map((click) => Number((click.startedAt ?? 0).toFixed(3)))).toEqual([0.91]);
  });

  it('sounds no click whose moment has gone, and still counts it', () => {
    // When the page stalls - engraving a long score stalls it for seconds -
    // the audio clock goes on without it, and the scheduler wakes with every
    // click of those seconds to make. Scheduled at times already past, they
    // would all leave the speaker at once. What the click *means* is untouched:
    // the ticks are still built, counted and delivered.
    metronome.start();
    const sounded = context.oscillators.length;

    // Four seconds of clock the page never saw.
    context.advance(4);
    vi.advanceTimersByTime(20);

    // One: the beat that is actually due now. The four the page slept through
    // are not sounded at all, where before every one of them would have been.
    expect(context.oscillators.length).toBe(sounded + 1);
    // And the music has not lost its place: every beat of those seconds is
    // still a beat that happened.
    expect(ticks.length).toBeGreaterThan(3);
  });

  it('schedules audio ahead of time but delivers ticks when they are due', () => {
    metronome.start();

    expect(context.resumeCalls).toBe(1);
    expect(context.oscillators.length).toBeGreaterThan(0);
    // Nothing is audible yet, so nothing has been delivered.
    expect(ticks).toHaveLength(0);

    context.advance(0.06);
    vi.advanceTimersByTime(20);
    expect(ticks).toHaveLength(1);
    expect(ticks[0]?.index).toBe(0);
    expect(ticks[0]?.isDownbeat).toBe(true);
  });

  it('gives the first click the shortest runway it can be placed on', () => {
    // Every click but the first is arithmetic from the one before, so this is
    // the only one whose lead is felt - and in the bar frame it is felt at
    // every bar line, because a run starts again there against the reader's
    // own key going down. His: the note is drawn at once and the click is a
    // moment behind it. What is left after this is the device's own output
    // latency, which no scheduling can give back.
    metronome.start();

    const first = context.oscillators[0];

    expect(first?.startedAt).not.toBeNull();
    // A hundredth, and the band is narrow on purpose: a wider one passed at
    // every value this has ever held, so it said nothing about any of them.
    expect(first?.startedAt ?? 1).toBeLessThanOrEqual(0.015);
    // And still placed rather than raced for: several render quanta of room.
    expect(first?.startedAt ?? 0).toBeGreaterThan(0.002);
  });

  it('ticks for the loop but only clicks where the pattern says', () => {
    // Sixteenth-note resolution with a click on the beat: the loop still has
    // to tick four times, and the reader must still hear one sound.
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 4,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: false,
    });
    metronome.start();
    // A subdivision is 250 ms here, so run the clock out over several beats.
    for (let step = 0; step < 30; step += 1) {
      context.advance(0.05);
      vi.advanceTimersByTime(20);
    }

    expect(ticks.length).toBeGreaterThanOrEqual(5);
    // One oscillator per audible click, and the pulse comes once per four.
    expect(context.oscillators.length).toBe(
      ticks.filter((tick) => tick.isPulse).length,
    );
  });

  it('keeps the pulse at the configured tempo', () => {
    metronome.start();
    context.advance(0.06);
    vi.advanceTimersByTime(20);

    // One second per beat at 60 bpm with one subdivision per beat.
    context.advance(1);
    vi.advanceTimersByTime(20);
    context.advance(1);
    vi.advanceTimersByTime(20);

    expect(ticks.map((tick) => tick.index)).toEqual([0, 1, 2]);
    expect(ticks.map((tick) => tick.beat)).toEqual([1, 2, 3]);
    const q = Duration.QUARTER.ticks;
    expect(ticks.map((tick) => tick.positionTicks)).toEqual([0, q, q * 2]);

    const [first, second] = ticks;
    expect((second?.scheduledTimeMs ?? 0) - (first?.scheduledTimeMs ?? 0)).toBeCloseTo(1000, 6);
  });

  it('builds nothing past where it is held, and goes on in time when moved', () => {
    // A frame that waits at every note: the music runs up to the note the
    // reader has not played yet and no further, and a click or a tick past it
    // would be the music going on without them.
    const q = Duration.QUARTER.ticks;
    const heldAt = (holdsPastTicks: number | null): MetronomeConfig => ({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      holdsPastTicks,
      muted: false,
    });
    metronome.configure(heldAt(q));
    metronome.start();

    // Well past the second beat's moment, and the third's.
    for (const _ of [1, 2, 3]) {
      context.advance(0.5);
      vi.advanceTimersByTime(20);
    }
    context.advance(0.4);
    vi.advanceTimersByTime(20);

    expect(ticks.map((tick) => tick.positionTicks)).toEqual([0, q]);
    expect(context.oscillators).toHaveLength(2);

    // Moved on before the third beat was due: it comes at its own moment.
    metronome.configure(heldAt(q * 3));
    context.advance(0.2);
    vi.advanceTimersByTime(20);

    expect(ticks.map((tick) => tick.positionTicks)).toEqual([0, q, q * 2]);
    expect((ticks[2]?.scheduledTimeMs ?? 0) - (ticks[1]?.scheduledTimeMs ?? 0)).toBeCloseTo(1000, 6);
  });

  it('accents downbeats above other beats', () => {
    metronome.start();
    const [downbeat, offbeat] = context.oscillators;

    expect(downbeat?.frequency.value).toBeGreaterThan(offbeat?.frequency.value ?? 0);
    expect(downbeat?.type).toBe('square');
  });

  it('scales the click with the volume, and goes silent at zero', () => {
    metronome.setVolume(0);
    metronome.start();
    context.advance(0.06);
    vi.advanceTimersByTime(20);

    expect(metronome.volume).toBe(0);
    expect(context.oscillators).toHaveLength(0);
    // The pulse itself keeps running; only the sound is gone.
    expect(ticks.length).toBeGreaterThan(0);
  });

  it('keeps the pulse but makes no sound when muted', () => {
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: true,
    });
    metronome.start();
    context.advance(0.06);
    vi.advanceTimersByTime(20);

    expect(context.oscillators).toHaveLength(0);
    expect(ticks).toHaveLength(1);
  });

  it('reports whether it is running and stops cleanly', () => {
    expect(metronome.isRunning).toBe(false);

    metronome.start();
    expect(metronome.isRunning).toBe(true);

    metronome.start();
    metronome.stop();
    expect(metronome.isRunning).toBe(false);

    const delivered = ticks.length;
    context.advance(5);
    vi.advanceTimersByTime(200);
    expect(ticks).toHaveLength(delivered);
  });

  it('restarts its counters on a second run', () => {
    metronome.start();
    context.advance(2);
    vi.advanceTimersByTime(20);
    metronome.stop();
    ticks = [];
    metronome.onTick((tick) => ticks.push(tick));

    metronome.start();
    context.advance(0.06);
    vi.advanceTimersByTime(20);

    expect(ticks[0]?.index).toBe(0);
  });
});

describe('WebAudioPitchPlayer', () => {
  it('sounds a note at its equal-tempered frequency', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context));

    player.play(69, 0.8);

    expect(context.oscillators).toHaveLength(1);
    expect(context.oscillators[0]?.frequency.value).toBeCloseTo(440, 6);
    expect(context.oscillators[0]?.startedAt).toBe(0);
    expect(context.resumeCalls).toBe(1);
  });

  it('unplugs a note once it has finished, as the sampled one does', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context));
    player.play(69, 0.8);
    const tone = context.oscillators[0];

    tone?.onended?.();

    expect(tone?.unplugged).toBe(true);
    expect(context.gains.at(-1)?.unplugged).toBe(true);
  });

  it('drops a note whose moment has gone, as the sampled one does', () => {
    // The two players answer the same question and must answer it alike: the
    // fallback is what sounds while the recordings are still downloading,
    // which is exactly when a page is busiest and most likely to stall.
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context));

    player.play(69, 0.8, performance.now() - 3_000);

    expect(context.oscillators).toHaveLength(0);
  });

  it('releases a note when the key comes up', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context), { releaseSec: 0.2 });

    player.play(60, 0.5);
    context.advance(1);
    player.stop(60);

    expect(context.oscillators[0]?.stoppedAt).toBeCloseTo(1.22, 6);
    // Anchored at the level it had, then faded from there to silence.
    const gain = context.gains[0]?.gain;
    expect(gain?.ramps.at(-1)).toEqual({ value: 0.0001, time: 1.2 });
    expect(gain?.ramps.at(-2)?.time).toBe(1);
  });

  it('releases a scheduled note without a step in its envelope', () => {
    // A note handed over before it sounds has a gain of nothing yet, so pinning
    // "the current value" at the release moment drops it from full volume to
    // silence in one sample - a click on every note of a playback.
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context), { releaseSec: 0.2 });

    withTheClockStill((now) => {
      player.play(60, 0.5, now + 500);
      player.stop(60, now + 1500);
    });

    const gain = context.gains[0]?.gain;
    const anchor = gain?.ramps.at(-2);
    const fade = gain?.ramps.at(-1);
    // The fade begins at the release moment and ends a release later.
    expect(anchor?.time ?? 0).toBeCloseTo(1.5, 3);
    expect(fade?.value).toBe(0.0001);
    expect(fade?.time ?? 0).toBeCloseTo(1.7, 3);
    // And it begins from a real level. Anchoring at what the envelope holds
    // *now* would read silence, and the note would cut instead of fading.
    expect(anchor?.value ?? 0).toBeGreaterThan(0.01);
  });

  it('retriggers a repeated note instead of stacking voices', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context));

    player.play(60, 0.5);
    player.play(60, 0.5);

    expect(context.oscillators).toHaveLength(2);
    expect(context.oscillators[0]?.stoppedAt).not.toBeNull();
    expect(context.oscillators[1]?.stoppedAt).toBeNull();
  });

  it('takes back what was handed over to begin later, and leaves what has begun', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context));

    withTheClockStill((now) => {
      player.play(60, 0.5);
      player.play(64, 0.5, now + 500);
      player.stop(64, now + 1_000);

      player.takeBackFrom(now);
    });

    expect(context.oscillators[0]?.stoppedAt).toBeNull();
    expect(context.oscillators[1]?.stoppedAt ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(
      context.oscillators[1]?.startedAt ?? 0,
    );
  });

  it('ends the ringing note on a key when it is struck again, not when the repeat is handed over', () => {
    // As the sampled instrument does: a playback hands a repeat over ahead,
    // and the note before it must sound until the repeat does.
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context), { releaseSec: 0.2 });

    withTheClockStill((now) => {
      player.play(60, 0.5, now + 500);
      player.play(60, 0.5, now + 1500);
    });

    // The fade of the first begins at the repeat.
    expect(context.gains[0]?.gain.ramps.at(-2)?.time ?? 0).toBeCloseTo(1.5, 3);
  });

  it('caps the number of simultaneous voices', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context), { maxVoices: 2 });

    player.play(60, 0.5);
    player.play(64, 0.5);
    player.play(67, 0.5);

    // The oldest voice was released to make room.
    expect(context.oscillators[0]?.stoppedAt).not.toBeNull();
    expect(context.oscillators[2]?.stoppedAt).toBeNull();
  });

  it('scales note loudness with the volume', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context), { gain: 0.4 });

    player.setVolume(0.5);
    player.play(60, 1);

    // Half the slider is a quarter of the gain: 0.4 * 0.5 * 0.5 = 0.1.
    const peak = context.gains[0]?.gain.ramps.find((ramp) => ramp.value > 0.001)?.value ?? 0;
    expect(peak).toBeCloseTo(0.1, 6);
    expect(player.volume).toBe(0.5);
  });

  it('scales a note by the share it is struck at, under the volume', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context), { gain: 0.4 });

    player.play(60, 1, undefined, 0.5);
    player.play(64, 1, undefined, 0);

    const peak = context.gains[0]?.gain.ramps.find((ramp) => ramp.value > 0.001)?.value ?? 0;
    expect(peak).toBeCloseTo(0.1, 6);
    expect(context.oscillators).toHaveLength(1);
  });

  it('plays nothing at all at zero volume', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context));

    player.setVolume(0);
    player.play(60, 1);

    expect(context.oscillators).toHaveLength(0);
  });

  it('clamps volumes from outside the slider range', () => {
    const player = new WebAudioPitchPlayer(contextFactory(new FakeAudioContext()));

    player.setVolume(5);
    expect(player.volume).toBe(1);
    player.setVolume(-2);
    expect(player.volume).toBe(0);
  });

  it('releases everything on demand and ignores unknown notes', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context));

    player.stop(60);
    player.play(60, 0.5);
    player.play(64, 0.5);
    player.stopAll();

    expect(context.oscillators.every((node) => node.stoppedAt !== null)).toBe(true);
  });

  it('takes back a note handed over ahead, as the sampled one does', () => {
    // It stands in while the recordings download, and a playback started then
    // is paused like any other. See the sampled player's test of the same.
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context), { releaseSec: 0.2 });
    const now = performance.now();
    player.play(60, 0.5, now + 500);
    player.stop(60, now + 1_500);
    const tone = context.oscillators[0];

    player.stopAll();

    expect(tone?.stoppedAt ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(tone?.startedAt ?? 0);
    expect(context.gains[0]?.gain.ramps.at(-1)).toEqual({ value: 0, time: 0 });
  });

  it('cuts short a note already sounding whose end lay ahead', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context), { releaseSec: 0.2 });
    player.play(60, 0.5);
    player.stop(60, performance.now() + 3_000);
    context.advance(1);

    player.stopAll();

    expect(context.oscillators[0]?.stoppedAt).toBeCloseTo(1.22, 6);
  });

  it('forgets a note once it has ended', () => {
    const context = new FakeAudioContext();
    const player = new WebAudioPitchPlayer(contextFactory(context));
    player.play(60, 0.5);
    const tone = context.oscillators[0];
    tone?.onended?.();

    player.stopAll();

    expect(tone?.stoppedAt).toBeNull();
  });
});

describe('a device that says it runs before it sounds', () => {
  function aPulseOn(context: FakeAudioContext): { metronome: WebAudioMetronome; placed: MetronomeTick[] } {
    const metronome = new WebAudioMetronome(contextFactory(context), {
      schedulerIntervalMs: 20,
      scheduleAheadSec: 0.12,
      firstClickLeadSec: 0.06,
    });
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: false,
    });
    const placed: MetronomeTick[] = [];
    metronome.onTickPlaced((tick) => placed.push(tick));
    return { metronome, placed };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('places nothing until the device sounds, and stamps the clicks from where it is then', () => {
    // Measured on a page's first run in headless Chrome: the device said it
    // was running at once and its clock stood at nought for four hundred and
    // thirty milliseconds. Read at the start, every tick was stamped that far
    // in the past.
    const context = new StampingAudioContext();
    context.outputLatency = 0.08;
    const { metronome, placed } = aPulseOn(context);

    metronome.start();
    vi.advanceTimersByTime(400);
    expect(placed).toEqual([]);
    expect(context.oscillators).toEqual([]);

    context.advance(0.01);
    vi.advanceTimersByTime(20);

    // A lead ahead of where the clock had got, heard the device's delay after.
    expect(context.oscillators[0]?.startedAt).toBeCloseTo(0.07, 6);
    expect(placed[0]?.scheduledTimeMs).toBeCloseTo(420 - 10 + 70 + 80, 6);
    metronome.stop();
  });

  it('begins at once on a device already sounding', () => {
    // Its clock has not moved in the instant since the pulse was asked for,
    // and waiting for it to would be silence in front of a downbeat the
    // reader's own press began.
    const context = new StampingAudioContext();
    context.advance(5);
    vi.advanceTimersByTime(5_000);
    context.stamp = { contextTime: 4.99, performanceTime: performance.now() - 3 };
    const { metronome, placed } = aPulseOn(context);

    metronome.start();

    expect(placed).toHaveLength(1);
    expect(context.oscillators[0]?.startedAt).toBeCloseTo(5.06, 6);
    metronome.stop();
  });

  it('takes a device that never says when it last sounded as sounding once its clock moves', () => {
    const context = new StampingAudioContext();
    const { metronome, placed } = aPulseOn(context);

    metronome.start();
    vi.advanceTimersByTime(100);
    expect(placed).toEqual([]);

    context.advance(0.02);
    vi.advanceTimersByTime(20);

    expect(placed).toHaveLength(1);
    metronome.stop();
  });

  it('waits again after a nap, for the device to be sounding rather than only awake', () => {
    // Asleep, a device goes on reporting the last moment it put out, ever
    // further in the past: that is no word on where its clock stands now.
    const context = new StampingAudioContext();
    context.advance(1);
    vi.advanceTimersByTime(1_000);
    context.stamp = { contextTime: 0.99, performanceTime: performance.now() - 2 };
    const { metronome, placed } = aPulseOn(context);
    metronome.start();
    const before = placed.length;

    // Awake again, and its clock still standing for a while, as a device
    // starting does.
    context.napFor(30);
    vi.advanceTimersByTime(300);
    const moved = performance.now();
    // Then going, in step with the page's clock, to past the next beat - a
    // second on at sixty.
    for (let step = 0; step < 55; step += 1) {
      context.advance(0.02);
      vi.advanceTimersByTime(20);
    }

    // Placed again, and stamped from where the clock was once it moved: the
    // beat a second and sixty milliseconds of the device's clock from there.
    // A reading taken while it stood puts it three tenths of a second early.
    expect(placed.length).toBeGreaterThan(before);
    expect(placed.at(-1)?.scheduledTimeMs ?? 0).toBeCloseTo(moved + 1_060, 3);
    metronome.stop();
  });
});

describe('when the click is actually heard', () => {
  it('stamps a tick with that moment, not with the moment it was queued', () => {
    // What `MetronomeTick.scheduledTimeMs` has always promised, and what it
    // never delivered: `currentTime` is the frame the context is processing,
    // and a buffer's worth of audio still lies between it and the speaker.
    //
    // It matters because a reader plays to the click. Judged against a beat
    // that had not been heard yet, playing perfectly in time reads as playing
    // late - by exactly this much, on every note.
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const context = new FakeAudioContext();
    context.outputLatency = 0.08;
    const metronome = new WebAudioMetronome(contextFactory(context), {
      schedulerIntervalMs: 20,
      scheduleAheadSec: 0.12,
      // Pinned, because these are about *when a click is heard* rather than
      // about how soon the first one can be placed: the arithmetic below is
      // in terms of this number, and it should not move when that one does.
      firstClickLeadSec: 0.06,
    });
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: true,
    });
    const heard: MetronomeTick[] = [];
    metronome.onTick((tick) => heard.push(tick));

    metronome.start();
    // Far enough that the click has not only been queued but left the
    // speaker, which is when the tick is delivered.
    context.advance(0.2);
    vi.advanceTimersByTime(120);

    const [first] = heard;
    expect(first).toBeDefined();
    // Queued 60 ms in, heard 80 ms after that.
    expect(first?.scheduledTimeMs).toBeCloseTo(60 + 80, 3);
    vi.useRealTimers();
  });

  it('says a tick is placed as its click goes onto the audio clock, before it is heard', () => {
    // What sounds with the click has to go on with it: a tick heard is too
    // late to place a note beside it.
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const context = new FakeAudioContext();
    context.outputLatency = 0.08;
    const metronome = new WebAudioMetronome(contextFactory(context), {
      schedulerIntervalMs: 20,
      scheduleAheadSec: 0.12,
      firstClickLeadSec: 0.06,
    });
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: true,
    });
    const placed: MetronomeTick[] = [];
    const heard: MetronomeTick[] = [];
    metronome.onTickPlaced((tick) => placed.push(tick));
    metronome.onTick((tick) => heard.push(tick));

    metronome.start();

    expect(placed).toHaveLength(1);
    expect(heard).toHaveLength(0);
    // Carrying the moment it will be heard, which is the one moment both
    // events speak of.
    expect(placed[0]?.scheduledTimeMs).toBeCloseTo(60 + 80, 3);

    context.advance(0.2);
    vi.advanceTimersByTime(120);
    expect(heard[0]).toBe(placed[0]);
    vi.useRealTimers();
  });

  it('places a note from a tick where its click is, however far the clocks have parted since', () => {
    // A device just woken runs slow, and its clock moves in whole buffers: a
    // reading taken afresh for the note disagreed with the one the tick was
    // stamped by, and the note landed elsewhere than its click.
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const context = new FakeAudioContext();
    context.outputLatency = 0.08;
    const reading = new AudioClockReading();
    const metronome = new WebAudioMetronome(
      contextFactory(context),
      { schedulerIntervalMs: 20, scheduleAheadSec: 0.12, firstClickLeadSec: 0.06 },
      reading,
    );
    const piano = new WebAudioPitchPlayer(contextFactory(context), { reading });
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: false,
    });
    const placed: MetronomeTick[] = [];
    metronome.onTickPlaced((tick) => placed.push(tick));
    metronome.start();
    const click = context.oscillators[0];
    expect(click?.startedAt).toBeCloseTo(0.06, 6);

    // The page's clock runs on while the device's stands - longer than a
    // note may be late by, so a note judged late by the page's clock rather
    // than the reading it is placed by would not be sounded at all.
    vi.advanceTimersByTime(400);
    const sounding = context.oscillators.length;
    piano.play(60, 0.5, placed[0]?.scheduledTimeMs);

    // A note, and not the click it was compared with.
    expect(context.oscillators).toHaveLength(sounding + 1);
    expect(context.oscillators.at(-1)?.frequency.value).toBeCloseTo(261.63, 1);
    expect(context.oscillators.at(-1)?.startedAt).toBeCloseTo(click?.startedAt ?? -1, 6);

    // Stopped, nothing sounds beside it, and a note is placed by a fresh
    // reading again - one kept from the start would have drifted, as the
    // device waking does again here.
    metronome.stop();
    context.napFor(1);
    vi.advanceTimersByTime(100);
    withTheClockStill((now) => {
      piano.play(62, 0.5, now + 500);
    });
    expect(context.oscillators.at(-1)?.startedAt).toBeCloseTo(0.42, 6);
    vi.useRealTimers();
  });

  it('holds the tick back until the click has left the speaker', () => {
    // Everything that acts on a tick acts on it visibly: the cursor steps,
    // the step closes. Delivered when the graph *reaches* the click rather
    // than when the click is heard, all of that ran a whole output buffer
    // early - which the reader saw as the metronome and the notes agreeing
    // while the cursor sat a little in front of both.
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const context = new FakeAudioContext();
    context.outputLatency = 0.08;
    const metronome = new WebAudioMetronome(contextFactory(context), {
      schedulerIntervalMs: 20,
      scheduleAheadSec: 0.12,
      // Pinned, because these are about *when a click is heard* rather than
      // about how soon the first one can be placed: the arithmetic below is
      // in terms of this number, and it should not move when that one does.
      firstClickLeadSec: 0.06,
    });
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: true,
    });
    const ticks: MetronomeTick[] = [];
    metronome.onTick((tick) => ticks.push(tick));

    metronome.start();
    // Past the moment the click was queued for, and not yet past the moment
    // it can be heard.
    context.advance(0.1);
    vi.advanceTimersByTime(20);
    expect(ticks).toHaveLength(0);

    context.advance(0.05);
    vi.advanceTimersByTime(20);

    expect(ticks).toHaveLength(1);
    // And it still says it was heard where it was heard.
    expect(ticks[0]?.scheduledTimeMs).toBeCloseTo(60 + 80, 3);
    vi.useRealTimers();
  });

  it('starts a note early by what the device takes to sound it', () => {
    // A moment on the page's clock is when a sound is heard, and the tick
    // the note was placed by says its click is heard then. Started at the
    // moment instead, the notes of a playback were heard after the click and
    // the cursor: his "курсор зовсім трішки поспішає за саму гру".
    const context = new FakeAudioContext();
    context.outputLatency = 0.08;
    const player = new WebAudioPitchPlayer(contextFactory(context), { releaseSec: 0.2 });

    withTheClockStill((now) => {
      player.play(60, 0.5, now + 500);
      player.stop(60, now + 1500);
    });

    expect(context.oscillators[0]?.startedAt ?? 0).toBeCloseTo(0.42, 3);
    // Let go of when it is heard to be let go of, likewise.
    expect(context.gains[0]?.gain.ramps.at(-2)?.time ?? 0).toBeCloseTo(1.42, 3);
  });

  it('starts at once a note whose moment is nearer than the device can manage', () => {
    const context = new FakeAudioContext();
    context.advance(3);
    context.outputLatency = 0.08;
    const player = new WebAudioPitchPlayer(contextFactory(context));

    player.play(60, 0.5, performance.now() + 30);

    expect(context.oscillators[0]?.startedAt).toBe(3);
  });

  it('starts a single click early by the same, as a note', () => {
    // Waiting mode lays out the beats ahead of the reader's last entry, and
    // the reader hears his own piano at once.
    const context = new FakeAudioContext();
    context.outputLatency = 0.08;
    const metronome = new WebAudioMetronome(contextFactory(context));

    withTheClockStill((now) => {
      metronome.click(now + 500);
    });

    expect(context.oscillators[0]?.startedAt ?? 0).toBeCloseTo(0.42, 3);
  });

  it('takes back the single clicks not yet heard, when asked and when stopped', () => {
    // A run heard back hands its clicks over ahead of the head, as it does its
    // notes, and a pause has to take back both.
    const context = new FakeAudioContext();
    const metronome = new WebAudioMetronome(contextFactory(context));
    metronome.click(performance.now() + 500);
    const asked = context.oscillators[0];

    metronome.takeBackTheClicks();

    // Stopped before it starts, and silent from now.
    expect(asked?.stoppedAt ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(asked?.startedAt ?? 0);
    expect(context.gains[0]?.gain.ramps.at(-1)).toEqual({ value: 0, time: 0 });

    metronome.click(performance.now() + 500);
    const again = context.oscillators[1];
    metronome.stop();

    expect(again?.stoppedAt ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(again?.startedAt ?? 0);
  });

  it('forgets a single click once it has sounded', () => {
    // One a beat for as long as a run is heard back: kept any longer, every
    // one of them would be.
    const context = new FakeAudioContext();
    const metronome = new WebAudioMetronome(contextFactory(context));
    metronome.click();
    const asked = context.oscillators[0];
    context.advance(1);
    asked?.onended?.();

    metronome.takeBackTheClicks();

    expect(asked?.stoppedAt).toBeCloseTo(0.06, 6);
  });

  it('takes the graph’s own buffering where the device will not say the rest', () => {
    const device = (latencies: object): number =>
      outputLatencySeconds(latencies as unknown as BaseAudioContext);

    expect(device({ outputLatency: 0.08, baseLatency: 0.01 })).toBe(0.08);
    expect(device({ baseLatency: 0.01 })).toBe(0.01);
    expect(device({})).toBe(0);
    expect(device({ outputLatency: Number.POSITIVE_INFINITY })).toBe(0);
  });

  it('says nothing extra when the device reports no delay', () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const context = new FakeAudioContext();
    const metronome = new WebAudioMetronome(contextFactory(context), {
      schedulerIntervalMs: 20,
      scheduleAheadSec: 0.12,
      // Pinned, because these are about *when a click is heard* rather than
      // about how soon the first one can be placed: the arithmetic below is
      // in terms of this number, and it should not move when that one does.
      firstClickLeadSec: 0.06,
    });
    metronome.configure({
      bpm: 60,
      timeSignature: new TimeSignature(4, 4),
      bars: [],
      tempos: [],
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: true,
    });
    const heard: MetronomeTick[] = [];
    metronome.onTick((tick) => heard.push(tick));

    metronome.start();
    context.advance(0.1);
    vi.advanceTimersByTime(120);

    expect(heard[0]?.scheduledTimeMs).toBeCloseTo(60, 3);
    vi.useRealTimers();
  });
});

describe('WebAudioHitSound', () => {
  /** The highest level each of a hit's envelopes reaches. */
  const peaksOf = (context: FakeAudioContext): number[] =>
    context.gains.map((node) => Math.max(...node.gain.ramps.map((ramp) => ramp.value)));

  it('strikes at once, a falling body under a short snap, and lets both go', () => {
    const context = new FakeAudioContext();
    context.advance(2);
    new WebAudioHitSound(contextFactory(context), () => 1).play(60, 0.8);

    const [body, snap] = context.oscillators;
    expect([body?.type, snap?.type, body?.startedAt, snap?.startedAt]).toEqual(['sine', 'triangle', 2, 2]);
    // The body falls in pitch as it dies; the snap is over before it.
    const falls = body?.frequency.ramps.map((ramp) => ramp.value) ?? [];
    expect(falls[0]).toBeGreaterThan(falls[falls.length - 1] ?? Infinity);
    expect((snap?.stoppedAt ?? Infinity) - 2).toBeLessThan((body?.stoppedAt ?? 0) - 2);
    body?.onended?.();
    snap?.onended?.();
    expect([body?.unplugged, snap?.unplugged]).toEqual([true, true]);
  });

  it('strikes at a moment handed over ahead, whichever key, and a key coming up cuts nothing', () => {
    const context = new FakeAudioContext();
    const drum = new WebAudioHitSound(contextFactory(context), () => 1);
    withTheClockStill((now) => {
      drum.play(60, 0.5);
      drum.play(84, 0.5, now + 500);
      drum.stop(60, now + 10);
    });
    const [nowBody, , laterBody, laterSnap] = context.oscillators;
    expect((laterBody?.startedAt ?? 0) - (nowBody?.startedAt ?? 0)).toBeCloseTo(0.5, 3);
    expect(laterSnap?.startedAt).toBe(laterBody?.startedAt);
    expect(laterBody?.frequency.ramps[0]?.value).toBe(nowBody?.frequency.ramps[0]?.value);
    expect(nowBody?.stoppedAt).toBeCloseTo((nowBody?.startedAt ?? 0) + 0.15, 6);
  });

  it('takes back the hits handed over to begin later, and every one when told to stop', () => {
    const context = new FakeAudioContext();
    const drum = new WebAudioHitSound(contextFactory(context), () => 1);
    const takenBack = (index: number): boolean => {
      const node = context.oscillators[index];
      return (node?.stoppedAt ?? Number.POSITIVE_INFINITY) <= (node?.startedAt ?? 0);
    };
    withTheClockStill((now) => {
      drum.play(60, 0.5);
      drum.play(60, 0.5, now + 500);
      drum.takeBackFrom(now + 100);
    });
    expect([takenBack(0), takenBack(1), takenBack(2), takenBack(3)]).toEqual([false, false, true, true]);

    withTheClockStill((now) => {
      drum.play(60, 0.5, now + 800);
    });
    drum.stopAll();
    expect([takenBack(4), takenBack(5)]).toEqual([true, true]);
    // What was taken back is not reached again, nor one that has finished.
    drum.stopAll();
    expect([context.gains[2]?.gain.cancelled, context.gains[4]?.gain.cancelled]).toEqual([1, 1]);
    drum.play(60, 0.5);
    context.oscillators[6]?.onended?.();
    drum.stopAll();
    expect(context.gains[6]?.gain.cancelled).toBe(0);
  });

  it('sounds nothing handed over for a moment long gone', () => {
    const context = new FakeAudioContext();
    const drum = new WebAudioHitSound(contextFactory(context), () => 1);
    withTheClockStill((now) => {
      drum.play(60, 0.5, now - 5_000);
    });
    expect(context.oscillators).toEqual([]);
  });

  it('is as loud as it was struck and as the instrument is, and silent where the instrument is', () => {
    const peaks = (velocity: number, volume: number): number[] => {
      const context = new FakeAudioContext();
      new WebAudioHitSound(contextFactory(context), () => volume).play(60, velocity);
      return peaksOf(context);
    };
    const [loudBody = 0, loudSnap = 0] = peaks(1, 1);
    const [softBody = 0, softSnap = 0] = peaks(0.4, 1);
    const [quietBody = 0] = peaks(1, 0.5);
    expect(softBody / loudBody).toBeCloseTo(0.4, 6);
    expect(softSnap / loudSnap).toBeCloseTo(0.4, 6);
    expect(quietBody / loudBody).toBeCloseTo(0.25, 6);
    expect(peaks(1, 0)).toEqual([]);
  });
});

describe('WebAudioDrumKit', () => {
  /** What one hit of a drum made: its tones, its noises through their filters, and how long each rings. */
  const aHitOf = (midi: number, velocity = 1, volume = 1) => {
    const context = new FakeAudioContext();
    context.advance(2);
    new WebAudioDrumKit(contextFactory(context), () => volume).play(midi, velocity);
    return {
      context,
      tones: context.oscillators.map((node) => ({ type: node.type, pitches: node.frequency.ramps.map((ramp) => ramp.value) })),
      noises: context.filters.map((node) => ({ type: node.type, at: node.frequency.value })),
      rings: [...context.oscillators, ...context.sources].map((node) => (node.stoppedAt ?? 0) - (node.startedAt ?? 0)),
      peaks: context.gains.map((node) => Math.max(...node.gain.ramps.map((ramp) => ramp.value))),
    };
  };

  it('strikes every drum of the kit, at once, and nothing for a number the kit has no drum by', () => {
    for (const drum of DRUM_KIT) {
      const { context } = aHitOf(drum.midi);
      const started = [...context.oscillators, ...context.sources].map((node) => node.startedAt);
      expect(started.length, drum.name).toBeGreaterThan(0);
      expect(started.every((at) => at === 2), drum.name).toBe(true);
    }
    expect(aHitOf(60).context.gains).toEqual([]);
  });

  it('makes a skin a tone falling in pitch, and a hi-hat noise above where a skin sounds, the open one ringing longer', () => {
    const kick = aHitOf(36);
    const body = kick.tones[0]?.pitches ?? [];
    expect(body[0]).toBeGreaterThan(body[body.length - 1] ?? Infinity);
    const closed = aHitOf(39);
    const open = aHitOf(40);
    expect([closed.tones, closed.noises]).toEqual([[], [{ type: 'highpass', at: 7_000 }]]);
    expect(open.rings[0]).toBeGreaterThan((closed.rings[0] ?? 0) * 3);
  });

  it('is as loud as it was struck and as the instrument is, and silent where the instrument is', () => {
    const [loud = 0] = aHitOf(36, 1).peaks;
    const [soft = 0] = aHitOf(36, 0.4).peaks;
    const [quiet = 0] = aHitOf(36, 1, 0.5).peaks;
    expect(soft / loud).toBeCloseTo(0.4, 6);
    expect(quiet / loud).toBeCloseTo(0.25, 6);
    expect(aHitOf(36, 1, 0).peaks).toEqual([]);
  });

  it('makes its noise once, and takes back hits handed over ahead, and every one when told to stop', () => {
    const context = new FakeAudioContext();
    const kit = new WebAudioDrumKit(contextFactory(context), () => 1);
    const takenBack = (node: FakeNode | undefined): boolean => (node?.stoppedAt ?? Infinity) <= (node?.startedAt ?? 0);
    withTheClockStill((now) => {
      kit.play(37, 0.5);
      kit.play(37, 0.5, now + 500);
      kit.takeBackFrom(now + 100);
    });
    expect(context.buffers).toHaveLength(1);
    expect(context.sources.map(takenBack)).toEqual([false, true]);
    withTheClockStill((now) => {
      kit.play(44, 0.5, now + 800);
    });
    kit.stopAll();
    expect(context.sources.map(takenBack)).toEqual([true, true, true]);
    // Over by itself, it is let go of whole.
    context.sources[0]?.onended?.();
    expect([context.sources[0]?.unplugged, context.filters[0]?.unplugged]).toEqual([true, true]);
  });
});
