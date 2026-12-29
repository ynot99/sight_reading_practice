// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { theKeysOfTheTake } from '../../src/application/session/RunRoll.js';
import { aVoiceSinging } from '../support/aVoice.js';
import { Recorder } from '../support/recordingCanvas.js';
import { createRig, tapTheDrawing, element, headAt, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('recording into a sketch', () => {
  it('records the instrument into a sketch from the cursor after a count-in, over what is there, to the sketch\'s own beat', async () => {
    const { view, sketches, runtime, clock, metronome, midi } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ countInBars: 1 });
    const sketch = sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Recorded',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const record = element<HTMLButtonElement>('roll-record');
    const player = runtime.takePlayer;
    const struck = (pitch: number): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' && event.midi === pitch ? [event.atMs] : []));
    const pedal = (): number[][] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'sustain' ? [[event.atMs, event.value]] : []));
    const chosen = (): number[] => (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    element<HTMLInputElement>('roll-click').checked = true;
    // How many are listening to the instrument from here on: one while it records.
    let listening = 0;
    const subscribe = midi.subscribe.bind(midi);
    vi.spyOn(midi, 'subscribe').mockImplementation((listener) => {
      listening += 1;
      const off = subscribe(listener);
      return () => {
        listening -= 1;
        off();
      };
    });

    // There while the sketch is edited, saying how long the count-in is.
    expect([record.hidden, record.dataset['away']]).toEqual([false, undefined]);
    expect(record.title).toBe('Record into the sketch from the cursor, after 1 bar counted in');
    // The cursor on the second bar.
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 2.05 * zoom, clientY: 20 });

    vi.useFakeTimers();
    try {
      metronome.clicks.length = 0;
      const pressedAt = clock.now();
      record.click();
      expect(record.getAttribute('aria-pressed')).toBe('true');
      expect(record.title).toBe('Stop recording, and write in what was played');
      // A bar counted in at the sketch's own pace, and nothing sounding yet.
      expect(metronome.clicks.map((click) => [(click.atMs ?? 0) - pressedAt, click.weight])).toEqual([
        [0, 'downbeat'],
        [500, 'beat'],
        [1_000, 'beat'],
        [1_500, 'beat'],
      ]);
      expect(player.playing).toBeNull();
      expect(listening).toBe(1);
      // Struck a little before the first beat: the first beat's, and on it. Earlier: not recorded.
      midi.noteOn(64, pressedAt + 1_000);
      midi.noteOff(64, pressedAt + 1_100);
      // Less than half a beat early, and more than a downbeat ever is: the count-in's, too.
      midi.noteOn(62, pressedAt + 1_800);
      midi.noteOff(62, pressedAt + 1_880);
      midi.noteOn(67, pressedAt + 1_900);
      clock.set(pressedAt + 2_000);
      vi.advanceTimersByTime(2_000);
      // Then what is written sounds from the cursor, under the playing, and the beat goes on.
      expect(player.playing).not.toBeNull();
      expect(player.positionMs).toBe(2_000);
      expect(metronome.clicks.map((click) => (click.atMs ?? 0) - pressedAt).slice(4, 5)).toEqual([2_000]);
      midi.noteOff(67, pressedAt + 2_200);
      midi.pedal(true, pressedAt + 2_300);
      // Seen the moment it is struck, before any tick.
      const live = (): string[] =>
        view.rollNotesBeingRecorded.map((note) => `${String((view.rollScene?.highest ?? 0) - note.row)}:${String(note.fromMs)}-${String(note.untilMs)}`);
      // Struck while the C written there sounds: left out, as it will be when written in.
      midi.noteOn(60, pressedAt + 2_100);
      midi.noteOff(60, pressedAt + 2_200);
      clock.set(pressedAt + 2_750);
      midi.noteOn(65, pressedAt + 2_750);
      expect(live()).toEqual(['67:2000-2200', '65:2750-2750']);
      clock.set(pressedAt + 2_000);
      for (let step = 0; step < 10; step += 1) {
        clock.advance(100);
        vi.advanceTimersByTime(80);
      }
      expect(metronome.clicks.map((click) => (click.atMs ?? 0) - pressedAt).slice(4, 7)).toEqual([2_000, 2_500, 3_000]);
      expect(headAt(element('roll-body'))).toBe('3.000');
      // Played so far, where it goes: a key still down as far as the cursor.
      expect(live()).toEqual(['67:2000-2200', '65:2750-3000']);
      // Pressed again: written in from the cursor, a key and the pedal still down let go of there.
      record.click();
      expect(live()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
    expect(record.getAttribute('aria-pressed')).toBe('false');
    expect(player.playing).toBeNull();
    expect(listening).toBe(0);
    expect([struck(64), struck(62), struck(67), struck(65)]).toEqual([[], [], [2_000], [2_750]]);
    expect(pedal()).toEqual([
      [2_300, 1],
      [3_000, 0],
    ]);
    expect(chosen()).toEqual([2_000, 2_750]);
    // One change, put back as one.
    element<HTMLButtonElement>('roll-undo').click();
    expect([struck(67), struck(65), pedal()]).toEqual([[], [], []]);

    // Stopped while it counts in, nothing is written; nor is anything played then.
    vi.useFakeTimers();
    try {
      record.click();
      midi.noteOn(69, clock.now() + 1_800);
      element<HTMLButtonElement>('roll-stop').click();
      expect(record.getAttribute('aria-pressed')).toBe('false');
      vi.advanceTimersByTime(3_000);
      expect(struck(69)).toEqual([]);
      expect(player.playing).toBeNull();

      // With no count-in it records at once; listened to from there, it is written in.
      runtime.controller.updateSettings({ countInBars: 0 });
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 5.05 * zoom, clientY: 20 });
      metronome.clicks.length = 0;
      record.click();
      expect(record.title).toBe('Stop recording, and write in what was played');
      midi.noteOn(71, clock.now() + 10);
      clock.advance(400);
      vi.advanceTimersByTime(0);
      midi.noteOff(71, clock.now());
      element<HTMLButtonElement>('roll-edit').click();
      expect(struck(71)).toEqual([5_010]);
      expect(record.dataset['away']).toBe('true');
      element<HTMLButtonElement>('roll-edit').click();
      expect(record.title).toBe('Record into the sketch from the cursor');

      // Past what is written, the cursor goes on by itself, and the beat with it.
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 7.55 * zoom, clientY: 20 });
      metronome.clicks.length = 0;
      const pastAt = clock.now();
      record.click();
      for (let step = 0; step < 15; step += 1) {
        clock.advance(100);
        vi.advanceTimersByTime(80);
      }
      expect(headAt(element('roll-body'))).toBe('9.000');
      expect(metronome.clicks.map((click) => [(click.atMs ?? 0) - pastAt, click.weight])).toEqual([
        [0, 'beat'],
        [500, 'downbeat'],
        [1_000, 'beat'],
        [1_500, 'beat'],
      ]);
      record.click();

      // Counted in at the sketch's pace where it goes in: a crotchet a second.
      runtime.controller.updateSettings({ countInBars: 1 });
      const tempo = element<HTMLInputElement>('roll-tempo');
      tempo.value = '60';
      tempo.dispatchEvent(new Event('change'));
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 0.05 * zoom, clientY: 20 });
      metronome.clicks.length = 0;
      const slowAt = clock.now();
      record.click();
      expect(metronome.clicks.map((click) => (click.atMs ?? 0) - slowAt)).toEqual([0, 1_000, 2_000, 3_000]);
      element<HTMLButtonElement>('roll-stop').click();
    } finally {
      vi.useRealTimers();
    }
  });

  it('paints the notes being recorded on the drawing as they are played, and none once written in', async () => {
    const sizes: Record<string, (node: HTMLElement) => number> = {
      clientWidth: (node) => (node.classList.contains('roll__grid') ? 900 : 0),
      clientHeight: (node) =>
        node.classList.contains('roll__grid')
          ? 600
          : node.classList.contains('roll__ruler')
            ? 19
            : node.classList.contains('roll__pedal')
              ? 15
              : 0,
    };
    const lent = Object.keys(sizes).map(
      (name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const,
    );
    for (const [name, size] of Object.entries(sizes)) {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get(this: HTMLElement) {
          return size(this);
        },
      });
    }
    // The grid's canvas writes down what is painted on it; the others paint nothing.
    const grid = new Recorder();
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return (this.parentElement?.classList.contains('roll__grid') === true
        ? grid
        : new Proxy({}, { get: () => () => undefined, set: () => true })) as unknown as RenderingContext;
    });
    try {
      const { view, sketches, runtime, clock, midi } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ countInBars: 0 });
      sketches.begin(
        {
          events: [
            { kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.5 },
            { kind: 'noteOff', atMs: 400, midi: 60 },
          ],
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Seen',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      // How faint the notes painted are: a soft note is painted faint, and so is one being recorded.
      const faint = (): number[] =>
        [...new Set(grid.marks.filter((mark) => mark.how === 'fill' && mark.alpha > 0 && mark.alpha < 1).map((mark) => mark.alpha))];
      const painted = async (): Promise<number[]> => {
        grid.marks.length = 0;
        element<HTMLInputElement>('roll-zoom').dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise<void>((done) => {
          requestAnimationFrame(() => done());
        });
        return faint();
      };
      element<HTMLButtonElement>('roll-record').click();
      const before = await painted();
      grid.marks.length = 0;
      midi.noteOn(62, clock.now());
      // The one played, painted the moment it is struck, fainter than any written.
      const struck = faint().filter((alpha) => !before.includes(alpha));
      expect(struck).toHaveLength(1);
      element<HTMLButtonElement>('roll-record').click();
      // Written in, it is a note like the rest, and nothing is painted as being recorded.
      expect(await painted()).not.toContain(struck[0]);
    } finally {
      context.mockRestore();
      for (const [name, descriptor] of lent) {
        if (descriptor === undefined) {
          delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
        } else {
          Object.defineProperty(HTMLElement.prototype, name, descriptor);
        }
      }
    }
  });
});

describe('the beats left before a recording', () => {
  it('are counted down over the drawing as they are clicked, in the sketch\'s own metre, and gone when it begins or is stopped', async () => {
    const { view, sketches, runtime, clock, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ countInBars: 1 });
    // Five beats to a bar, four tenths of a second each.
    sketches.begin({ events: [], beats: [0, 400].map((atMs, beat) => ({ atMs, beat, beatsInBar: 5 })) }, 'In five', 1);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const record = element<HTMLButtonElement>('roll-record');
    const count = element('roll-count');
    const shown = (): string | null => (count.hidden ? null : count.textContent);
    vi.useFakeTimers();
    try {
      const pressedAt = clock.now();
      /** Lets the time go by, the timers late by what a busy page keeps them. */
      const at = (ms: number, late = 0): string | null => {
        clock.set(pressedAt + ms + late);
        vi.advanceTimersByTime(400);
        return shown();
      };
      expect(shown()).toBeNull();
      metronome.clicks.length = 0;
      record.click();
      expect(shown()).toBe('5');
      expect(metronome.clicks).toHaveLength(5);
      expect([at(400), at(800, 60), at(1_200), at(1_600)]).toEqual(['4', '3', '2', '1']);
      expect(view.sketchRecording.isRecording).toBe(true);
      // The first beat of the recording: nothing left to count.
      expect(at(2_000)).toBeNull();
      record.click();

      // Stopped while it counts, the number goes with it.
      record.click();
      expect(shown()).toBe('5');
      element<HTMLButtonElement>('roll-stop').click();
      expect(shown()).toBeNull();
      vi.advanceTimersByTime(5_000);
      expect(shown()).toBeNull();

      runtime.controller.updateSettings({ countInBars: 0 });
      record.click();
      expect(shown()).toBeNull();
      record.click();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('singing into a sketch', () => {
  const RATE = 48_000;
  const A_PIECE = 1_024;

  /** A sketch of eight middle Cs, half a second each, open to be edited, and its button for a voice. */
  async function aSketchToSingInto(countInBars = 0) {
    const rig = createRig();
    await rig.view.initialize();
    rig.runtime.controller.updateSettings({ countInBars });
    const sketch = rig.sketches.begin(
      {
        events: Array.from({ length: 8 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Sung',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const written = (): (readonly [number, number, number])[] =>
      theKeysOfTheTake(rig.sketches.find(sketch.id)?.events ?? []).flatMap((key) =>
        key.midi === 60 ? [] : [[key.midi, key.downAtMs, key.upAtMs ?? 0] as const],
      );
    return { ...rig, sing: element<HTMLButtonElement>('roll-sing'), written };
  }

  /** Lets what the microphone was asked for be answered. */
  const answered = async (): Promise<void> => {
    for (let turn = 0; turn < 5; turn += 1) {
      await Promise.resolve();
    }
  };

  it('writes in what was sung from the cursor after a count-in, shown as a line while it is sung, as one change', async () => {
    const { view, clock, metronome, midi, microphone, sing, written } = await aSketchToSingInto(1);
    const record = element<HTMLButtonElement>('roll-record');
    const said = element('roll-voice');
    expect([sing.hidden, sing.dataset['away'], sing.dataset['idle']]).toEqual([false, undefined, undefined]);
    expect(sing.title).toMatch(/^Sing into the sketch from the cursor, after 1 bar counted in\. In headphones/);
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 1.05 * zoom, clientY: 20 });

    vi.useFakeTimers();
    try {
      metronome.clicks.length = 0;
      sing.click();
      // Nothing counts in until the microphone hears.
      expect(metronome.clicks).toEqual([]);
      await answered();
      const pressedAt = clock.now();
      expect([sing.getAttribute('aria-pressed'), record.getAttribute('aria-pressed')]).toEqual(['true', 'false']);
      expect(sing.title).toBe('Stop recording, and write in what was sung');
      expect(metronome.clicks).toHaveLength(4);
      expect(microphone.listening).toBe(1);
      // Hummed through the count-in, which is not recorded; then a third and a tone, on the beats.
      const sound = aVoiceSinging([
        { midi: 50, longMs: 900, restMs: 1_100 },
        { midi: 55, longMs: 350, restMs: 150 },
        { midi: 59, longMs: 350, restMs: 150 },
        { midi: 57, longMs: 800, restMs: 200 },
      ]);
      const seen: (string | null)[] = [];
      for (let at = 0; at + A_PIECE <= sound.length; at += A_PIECE) {
        const pieceAtMs = (at / RATE) * 1000;
        clock.set(pressedAt + pieceAtMs + (A_PIECE / RATE) * 1000);
        vi.advanceTimersByTime((A_PIECE / RATE) * 1000);
        microphone.sound({ samples: sound.subarray(at, at + A_PIECE), samplesASecond: RATE, atMs: pressedAt + pieceAtMs });
        seen.push(said.textContent?.trim() ?? null);
      }
      // A key struck to find the note is not sung.
      midi.noteOn(72, clock.now());
      midi.noteOff(72, clock.now());
      expect(view.rollNotesBeingRecorded).toEqual([]);
      // The note it is on said as it is sung, and its line where it goes.
      expect([...new Set(seen)].filter((name) => name !== '')).toEqual(expect.arrayContaining(['G3', 'B3', 'A3']));
      const line = view.sketchRecording.voiceBeingRecorded;
      const highest = view.rollScene?.highest ?? 0;
      const at = (ms: number): number => Math.round(highest - (line?.rows[Math.round((ms - (line?.fromMs ?? 0)) / 10)] ?? 0));
      // The cursor stands at the second beat, a second in, where its first note was sung.
      expect([at(1_150), at(1_650), at(2_300)]).toEqual([55, 59, 57]);
      expect(written()).toEqual([]);
      sing.click();
      expect(view.sketchRecording.voiceBeingRecorded).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    expect(microphone.listening).toBe(0);
    expect(sing.getAttribute('aria-pressed')).toBe('false');
    expect(said.hidden).toBe(true);
    expect(written().map(([midiSung]) => midiSung)).toEqual([55, 59, 57]);
    for (const [each, [from, until]] of [[1_000, 1_350], [1_500, 1_850], [2_000, 2_800]].entries()) {
      expect(Math.abs((written()[each]?.[1] ?? 0) - (from ?? 0))).toBeLessThanOrEqual(30);
      expect(Math.abs((written()[each]?.[2] ?? 0) - (until ?? 0))).toBeLessThanOrEqual(30);
    }
    element<HTMLButtonElement>('roll-undo').click();
    expect(written()).toEqual([]);
  });

  it('begins at the cursor: a note sung a little early for the first beat is on it, and no line is before it', async () => {
    const { view, clock, microphone, sing, written } = await aSketchToSingInto(1);
    vi.useFakeTimers();
    try {
      sing.click();
      await answered();
      const pressedAt = clock.now();
      // Sung a tenth of a second before the beat the count-in ends on, two seconds from the press.
      const sound = aVoiceSinging([{ midi: 57, longMs: 400, restMs: 100 }, { midi: 55, longMs: 300, restMs: 200 }], { beforeMs: 1_900 });
      let before = 0;
      for (let at = 0; at + A_PIECE <= sound.length; at += A_PIECE) {
        const pieceAtMs = (at / RATE) * 1000;
        clock.set(pressedAt + pieceAtMs + (A_PIECE / RATE) * 1000);
        vi.advanceTimersByTime((A_PIECE / RATE) * 1000);
        microphone.sound({ samples: sound.subarray(at, at + A_PIECE), samplesASecond: RATE, atMs: pressedAt + pieceAtMs });
        const line = view.sketchRecording.voiceBeingRecorded;
        before = Math.min(before, line === null || line.rows.length === 0 ? 0 : line.fromMs);
      }
      expect(before).toBe(0);
      sing.click();
    } finally {
      vi.useRealTimers();
    }
    const [first, second] = written();
    expect([first?.[0], first?.[1], second?.[0]]).toEqual([57, 0, 55]);
    expect(Math.abs((first?.[2] ?? 0) - 300)).toBeLessThanOrEqual(30);
    expect(Math.abs((second?.[1] ?? 0) - 400)).toBeLessThanOrEqual(30);
  });

  it('says why nothing is heard, for a while, and records nothing', async () => {
    const { metronome, microphone, sing, written } = await aSketchToSingInto();
    const said = element('roll-voice');
    vi.useFakeTimers();
    try {
      microphone.refused = 'not allowed';
      metronome.clicks.length = 0;
      sing.click();
      await answered();
      expect([said.hidden, said.textContent?.trim()]).toEqual([false, 'The microphone is not allowed here: let this page use it in the browser']);
      expect([sing.getAttribute('aria-pressed'), metronome.clicks.length]).toEqual(['false', 0]);
      vi.advanceTimersByTime(10_000);
      expect(said.hidden).toBe(true);

      // Let, and nobody sings.
      microphone.refused = null;
      sing.click();
      await answered();
      microphone.sound({ samples: new Float32Array(RATE), samplesASecond: RATE, atMs: 0 });
      sing.click();
      expect([said.hidden, said.textContent?.trim()]).toEqual([false, 'No voice was heard']);
      expect(written()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets go of the microphone where the sketch was shut while it was asked for, and where the page goes', async () => {
    const { view, microphone, sing } = await aSketchToSingInto();
    sing.click();
    // Pressed twice before it answers, it is asked for once.
    sing.click();
    expect(microphone.listening).toBe(1);
    element<HTMLButtonElement>('roll-edit').click();
    await answered();
    expect([microphone.listening, view.sketchRecording.isRecording]).toEqual([0, false]);

    element<HTMLButtonElement>('roll-edit').click();
    sing.click();
    await answered();
    expect(microphone.listening).toBe(1);
    view.dispose();
    expect(microphone.listening).toBe(0);
  });

  it('goes on with nothing on a page that was left while it recorded', async () => {
    const { view, sing } = await aSketchToSingInto(1);
    vi.useFakeTimers();
    try {
      sing.click();
      await answered();
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      view.dispose();
      expect([view.sketchRecording.isRecording, vi.getTimerCount()]).toEqual([false, 0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('begins nothing on a page that was left while the singer was asked', async () => {
    const { view, metronome, microphone, sing } = await aSketchToSingInto(1);
    vi.useFakeTimers();
    try {
      metronome.clicks.length = 0;
      sing.click();
      view.dispose();
      await answered();
      expect([microphone.listening, view.sketchRecording.isRecording, metronome.clicks.length, vi.getTimerCount()]).toEqual([0, false, 0, 0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not offered where the browser has no microphone for a page, and rests while the drums are written', async () => {
    const { microphone, sing } = await aSketchToSingInto();
    element<HTMLButtonElement>('roll-drums').click();
    expect([sing.dataset['idle'], sing.title]).toEqual(['true', 'A voice is written as notes: go back to them from the drums to sing']);
    sing.click();
    await answered();
    expect(microphone.listening).toBe(0);
    element<HTMLButtonElement>('roll-drums').click();
    expect(sing.dataset['idle']).toBeUndefined();

    microphone.offered = false;
    element<HTMLButtonElement>('roll-edit').click();
    element<HTMLButtonElement>('roll-edit').click();
    expect(sing.hidden).toBe(true);
  });
});
