// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { DRUM_KIT, THE_KITS_RANGE } from '../../src/domain/midi/drums.js';
import { createRig, tapTheDrawing, element, headAt, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the drums of a sketch', () => {
  it('writes the drums of a sketch in place of its notes, a row for each drum, and leaves the notes as they are', async () => {
    const { view, sketches, drumKit, instrument } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Drums',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const drums = element<HTMLButtonElement>('roll-drums');
    expect([drums.hidden, drums.getAttribute('aria-pressed')]).toEqual([false, 'false']);
    const strip = (): string[] =>
      [...element('roll-body').querySelectorAll<HTMLElement>('.roll__key')].map((key) => key.textContent ?? '');
    const litInTheScale = (): number => element('roll-body').querySelectorAll('.roll__key[data-in-scale]').length;
    // The notes in their key: its scale lit, its octaves drawn.
    expect([view.rollScene?.scaleSpans.length, view.rollScene?.octaves.length]).toEqual([1, 1]);
    expect(litInTheScale()).toBeGreaterThan(0);
    // And its chords open beside it.
    const stage = (): HTMLElement | null => element('roll-body').closest<HTMLElement>('.roll-stage');
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(stage()?.dataset['chords']).toBe('true');
    const scrolledTo = (): string =>
      element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '';
    const whereTheNotesWere = scrolledTo();
    expect(Number.parseFloat(whereTheNotesWere)).toBeGreaterThan(0);

    drums.click();
    // The kit drawn from its top.
    expect(Number.parseFloat(scrolledTo())).toBe(0);
    // A row for each drum and no other, the kick at the foot, named.
    expect(drums.getAttribute('aria-pressed')).toBe('true');
    expect(strip()).toEqual([...DRUM_KIT].reverse().map((drum) => drum.short));
    expect(element('roll-body').closest<HTMLElement>('.roll-stage')?.dataset['drums']).toBe('true');
    expect(view.rollScene?.notes).toEqual([]);
    // What reads the notes as pitches waits for them; the recording is of the drums.
    expect([element('roll-chords-open').dataset['idle'], element('roll-record').dataset['idle']]).toEqual(['true', undefined]);
    expect([view.rollScene?.scaleSpans, view.rollScene?.octaves, view.rollScene?.blackRows, litInTheScale()]).toEqual([[], [], [], 0]);
    // The chords are put away while the drums are written, and kept to come
    // back to: not shut by a press there.
    expect(stage()?.dataset['chords']).toBe('false');
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(element('roll-chords-open').getAttribute('aria-pressed')).toBe('true');

    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const highest = view.rollScene?.highest ?? 0;
    // Where a moment of a row is on the screen, as the drawing now stands.
    const at = (ms: number, midi: number): { clientX: number; clientY: number } => {
      const scrolledDown =
        Number.parseFloat(
          element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
        ) || 0;
      return { clientX: (ms / 1000) * zoom, clientY: ((view.rollScene?.highest ?? 0) - midi + 0.5) * 13 - scrolledDown };
    };
    const body = element('roll-body');
    const tap = (where: { clientX: number; clientY: number }): void => {
      for (const type of ['pointerdown', 'pointerup']) {
        body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 97, pointerType: 'mouse', button: 0, ...where }));
      }
      body.dispatchEvent(new MouseEvent('click', { bubbles: true, ...where }));
    };
    const kept = (): string[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) =>
        event.kind === 'noteOn' || event.kind === 'drumOn' ? [`${event.kind} ${String(event.midi)} ${String(event.atMs)}`] : [],
      );

    // Under the kick, a row the kit has no drum for: nothing is written.
    tap(at(1_000, 33));
    tap(at(1_000, 33));
    expect(kept()).toEqual(['noteOn 60 0']);
    // Two taps on the snare's row write a snare there, heard on the kit.
    const heardOnTheKeys = instrument.played.length;
    tap(at(1_000, 37));
    tap(at(1_000, 37));
    expect(kept()).toEqual(['noteOn 60 0', 'drumOn 37 1000']);
    expect(drumKit.played.map((hit) => hit.midi)).toContain(37);
    expect(instrument.played.slice(heardOnTheKeys).map((note) => note.midi)).not.toContain(37);
    expect(sketches.find(sketch.id)?.noteCount).toBe(1);
    expect(view.rollScene?.notes.map((note) => highest - note.row)).toEqual([37]);
    // A drum is given to no hand.
    element<HTMLButtonElement>('roll-hand-left').click();
    expect(sketches.find(sketch.id)?.events.find((event) => event.kind === 'drumOn')).not.toHaveProperty('hand');

    // Back to the notes: the snare is not among them, and an undo there
    // puts back the change it says - the snare written.
    drums.click();
    expect(drums.getAttribute('aria-pressed')).toBe('false');
    expect(strip()).toContain('C4');
    // The notes where they were looked at.
    expect(scrolledTo()).toBe(whereTheNotesWere);
    expect(view.rollScene?.notes.map((note) => (view.rollScene?.highest ?? 0) - note.row)).toEqual([60]);
    element<HTMLButtonElement>('roll-undo').click();
    expect(kept()).toEqual(['noteOn 60 0']);
    element<HTMLButtonElement>('roll-redo').click();
    expect(kept()).toEqual(['noteOn 60 0', 'drumOn 37 1000']);

    // A note copied is not pasted among the drums: no row there is its.
    tap(at(100, 60));
    element<HTMLButtonElement>('roll-copy-chosen').click();
    drums.click();
    element<HTMLButtonElement>('roll-paste').click();
    // Pasted once the clipboard has been asked, which is a promise.
    await new Promise((settled) => setTimeout(settled, 0));
    expect(kept()).toEqual(['noteOn 60 0', 'drumOn 37 1000']);
    // And a drum goes up the kit as far as its top, and no further.
    tap(at(1_050, 37));
    for (let step = 0; step < DRUM_KIT.length + 2; step += 1) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowUp' }));
    }
    expect(kept()).toEqual(['noteOn 60 0', `drumOn ${String(THE_KITS_RANGE.high)} 1000`]);
  });

  it('strikes the drums by the letters of the computer keyboard while they are written, and the notes otherwise', async () => {
    const { view, sketches, drumKit, instrument } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Drums',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const typed = (...codes: string[]): void => {
      for (const code of codes) {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code }));
        document.body.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, code }));
      }
    };
    const heard = (): { drums: number[]; notes: number[] } => {
      const struck = { drums: drumKit.played.map((hit) => hit.midi), notes: instrument.played.map((note) => note.midi) };
      drumKit.played.length = 0;
      instrument.played.length = 0;
      return struck;
    };
    heard();

    // The notes written, a letter is a note.
    typed('KeyQ');
    expect(heard()).toEqual({ drums: [], notes: [60] });

    // The drums written, each row of letters is the kit from the kick.
    element<HTMLButtonElement>('roll-drums').click();
    heard();
    typed('KeyQ', 'KeyW', 'KeyO', 'KeyZ', 'Period');
    expect(heard()).toEqual({ drums: [36, 37, 44, 36, 44], notes: [] });

    // Its row lit while its letter is down - on both rows, until both are up.
    const lit = (): string[] =>
      [...element('roll-body').querySelectorAll<HTMLElement>('.roll__key[data-sounding]')].map((key) => key.textContent ?? '');
    const down = (code: string): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code }));
    };
    const up = (code: string): void => {
      document.body.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, code }));
    };
    down('KeyQ');
    down('KeyX');
    expect(lit()).toEqual(['Snare', 'Kick']);
    down('KeyZ');
    up('KeyQ');
    up('KeyX');
    expect(lit()).toEqual(['Kick']);
    up('KeyZ');
    expect(lit()).toEqual([]);
    // Back to the notes with a drum down, its number lights no key.
    down('KeyQ');
    element<HTMLButtonElement>('roll-drums').click();
    expect(lit()).toEqual([]);
    up('KeyQ');
    element<HTMLButtonElement>('roll-drums').click();
    heard();

    // Heard as the keys' notes are: not while they are not.
    const monitor = element<HTMLInputElement>('audio-feedback');
    monitor.checked = false;
    monitor.dispatchEvent(new Event('change'));
    typed('KeyQ');
    expect(heard()).toEqual({ drums: [], notes: [] });
    monitor.checked = true;
    monitor.dispatchEvent(new Event('change'));

    // The sheet shut, a letter is a note again, the drums still written in it.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }));
    expect(element('sheet-roll').hidden).toBe(true);
    typed('KeyQ');
    expect(heard()).toEqual({ drums: [], notes: [60] });
  });

  it('records the drums struck on the letters into the drums, and not the keys', async () => {
    const { view, sketches, runtime, clock, midi } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ countInBars: 0 });
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
          // A clap written already, which a clap struck while it sounds is not written over.
          { kind: 'drumOn' as const, atMs: 700, midi: 38, velocity: 0.5 },
          { kind: 'drumOff' as const, atMs: 900, midi: 38 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Drums',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const record = element<HTMLButtonElement>('roll-record');
    expect(record.title).toBe('Record into the sketch from the cursor');
    element<HTMLButtonElement>('roll-drums').click();
    expect([record.dataset['idle'], record.title]).toEqual([
      undefined,
      'Record the drums, struck on the letters Q to O or Z to the full stop, from the cursor',
    ]);
    // A key on the page's clock as the test's clock says, its own stamp being none.
    const key = (type: 'keydown' | 'keyup', code: string, atMs: number): void => {
      clock.set(atMs);
      const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, code });
      Object.defineProperty(event, 'timeStamp', { value: 0 });
      document.body.dispatchEvent(event);
    };
    const kept = (): string[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) =>
        event.kind === 'noteOn' || event.kind === 'drumOn' || event.kind === 'noteOff' || event.kind === 'drumOff'
          ? [`${event.kind} ${String(event.midi)} ${String(event.atMs)}`]
          : [],
      );

    vi.useFakeTimers();
    try {
      const pressedAt = clock.now();
      record.click();
      expect(record.getAttribute('aria-pressed')).toBe('true');
      vi.advanceTimersByTime(0);
      key('keydown', 'KeyW', pressedAt + 250);
      // A key of the instrument, among the drums, is not recorded.
      midi.noteOn(64, pressedAt + 300);
      midi.noteOff(64, pressedAt + 350);
      key('keyup', 'KeyW', pressedAt + 350);
      key('keydown', 'KeyZ', pressedAt + 500);
      key('keydown', 'KeyE', pressedAt + 800);
      key('keyup', 'KeyE', pressedAt + 850);
      // Seen as it is struck, on its row, one still down as far as now; the clap struck over the clap there, not at all.
      expect(view.rollNotesBeingRecorded.map((note) => [(view.rollScene?.highest ?? 0) - note.row, note.fromMs, note.untilMs])).toEqual([
        [37, 250, 350],
        [36, 500, 850],
      ]);
      key('keyup', 'KeyZ', pressedAt + 900);
      clock.set(pressedAt + 1_000);
      record.click();
    } finally {
      vi.useRealTimers();
    }

    // Written in among the drums, the notes as they were: one change, put back as one.
    expect(kept()).toEqual([
      'noteOn 60 0',
      'drumOn 37 250',
      'drumOff 37 350',
      'noteOff 60 400',
      'drumOn 36 500',
      'drumOn 38 700',
      'drumOff 38 900',
      'drumOff 36 900',
    ]);
    element<HTMLButtonElement>('roll-undo').click();
    expect(kept()).toEqual(['noteOn 60 0', 'noteOff 60 400', 'drumOn 38 700', 'drumOff 38 900']);
  });

  it('gives the letters back to the notes as the view goes, with the drums written', async () => {
    const { view, sketches, drumKit } = createRig();
    await view.initialize();
    sketches.begin({ events: [], beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })) }, 'Drums', 1);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-drums').click();

    view.dispose();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'KeyQ' }));

    expect(drumKit.played).toEqual([]);
  });

  it('plays a sketch with its drums on the kit and its notes on the instrument, and silences the drums when asked', async () => {
    vi.useFakeTimers();
    try {
      const { view, sketches, drumKit, instrument, clock } = createRig();
      await view.initialize();
      sketches.begin(
        {
          events: [
            { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: 400, midi: 60 },
            { kind: 'drumOn' as const, atMs: 0, midi: 36, velocity: 0.8 },
            { kind: 'drumOff' as const, atMs: 100, midi: 36 },
            { kind: 'drumOn' as const, atMs: 500, midi: 37, velocity: 0.8 },
            { kind: 'drumOff' as const, atMs: 600, midi: 37 },
          ],
          beats: [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Heard',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const play = element<HTMLButtonElement>('roll-play');
      const heard = (): { readonly kit: number[]; readonly keys: number[] } => ({
        kit: drumKit.played.map((hit) => hit.midi),
        keys: instrument.played.map((note) => note.midi),
      });

      play.click();
      clock.advance(900);
      vi.advanceTimersByTime(900);
      // Played through by then, as each is below.
      expect(heard()).toEqual({ kit: [36, 37], keys: [60] });

      // Written as drums, it sounds the same: as it is kept.
      element<HTMLButtonElement>('roll-drums').click();
      play.click();
      clock.advance(900);
      vi.advanceTimersByTime(900);
      expect(heard()).toEqual({ kit: [36, 37, 36, 37], keys: [60, 60] });

      // Silenced, only the notes.
      const silence = element<HTMLButtonElement>('roll-drums-heard');
      expect(silence.getAttribute('aria-pressed')).toBe('true');
      silence.click();
      expect(silence.getAttribute('aria-pressed')).toBe('false');
      play.click();
      clock.advance(900);
      vi.advanceTimersByTime(900);
      expect(heard()).toEqual({ kit: [36, 37, 36, 37], keys: [60, 60, 60] });

      // Silenced while it plays, from there on: the kick heard, the snare after it not.
      silence.click();
      play.click();
      clock.advance(100);
      vi.advanceTimersByTime(100);
      silence.click();
      clock.advance(800);
      vi.advanceTimersByTime(800);
      expect(heard().kit).toEqual([36, 37, 36, 37, 36]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('loops the drums: made of the slice, pulled out to the grid lap by lap, every lap kept alike, and let go of', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const struck = (midi: number, atMs: number): MidiFileEvent[] => [
      { kind: 'drumOn', atMs, midi, velocity: 0.75 },
      { kind: 'drumOff', atMs: atMs + 100, midi },
    ];
    const sketch = sketches.begin(
      {
        events: [...struck(36, 0), ...struck(37, 500), ...struck(36, 1_000), ...struck(37, 1_500)],
        beats: Array.from({ length: 16 }, (_, at) => ({ atMs: at * 500, beat: at % 4, beatsInBar: 4 })),
      },
      'Looped',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const loop = element<HTMLButtonElement>('roll-drum-loop');
    // Not while the notes are written.
    expect(loop.hidden).toBe(true);
    element<HTMLButtonElement>('roll-drums').click();
    expect([loop.hidden, loop.dataset['idle']]).toEqual([false, 'true']);

    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const ruler = (): Element => body.querySelector('.roll__ruler') ?? body;
    const clickTheRuler = (seconds: number, init: MouseEventInit = {}): void => {
      tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: seconds * zoom, clientY: 4, ...init }, ruler());
    };
    const frames = (): string[] =>
      [...body.querySelectorAll<HTMLElement>('.roll__loop')].map(
        (frame) =>
          `${frame.style.getPropertyValue('--roll-at')}+${frame.style.getPropertyValue('--roll-span')}/${frame.style.getPropertyValue('--roll-lap')}`,
      );
    const struckAt = (midi: number): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'drumOn' && event.midi === midi ? [event.atMs] : []));

    // The first bar laid as a slice, and made a loop: one lap.
    clickTheRuler(0.3, { ctrlKey: true });
    expect(loop.dataset['idle']).toBeUndefined();
    loop.click();
    expect(frames()).toEqual(['0.000+2.000/2.000']);

    // Its end pulled to the beat nearest two and a half laps: the bar written again, and half of it.
    const end = (): Element | null => body.querySelector('.roll__loop-end');
    const pull = (toSeconds: number, shown: string): void => {
      const headBefore = headAt(body);
      end()?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 77, pointerType: 'mouse', button: 0, clientX: 2 * zoom, clientY: 4 }));
      body.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 77, pointerType: 'mouse', clientX: toSeconds * zoom, clientY: 4 }));
      // Drawn where it is pulled to as it is pulled, to the grid, before it is let go of.
      expect(frames()[0]).toBe(`0.000+${shown}/2.000`);
      // Its repeats veiled from where its first lap ends, as it is pulled.
      expect(body.querySelector<HTMLElement>('.roll__loop')?.style.getPropertyValue('--roll-lap-share')).toBe((2 / Number(shown)).toFixed(6));
      expect(struckAt(36)).toHaveLength(heldBefore);
      body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 77, pointerType: 'mouse', clientX: toSeconds * zoom, clientY: 4 }));
      body.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: toSeconds * zoom, clientY: 4 }));
      // A pull, not a tap: the marker stays where it was.
      expect(headAt(body)).toBe(headBefore);
    };
    let heldBefore = 2;
    pull(4.95, '5.000');
    expect(frames()).toEqual(['0.000+5.000/2.000']);
    // Its repeats veiled from two fifths of the way along: the share of it its first lap takes.
    expect(body.querySelector<HTMLElement>('.roll__loop')?.style.getPropertyValue('--roll-lap-share')).toBe('0.400000');
    // Placed as the head is, the box it is in told where the view stands and how wide a second is.
    expect(body.querySelector<HTMLElement>('.roll__loops')?.style.getPropertyValue('--roll-second')).not.toBe('');
    expect(struckAt(36)).toEqual([0, 1_000, 2_000, 3_000, 4_000]);
    expect(struckAt(37)).toEqual([500, 1_500, 2_500, 3_500, 4_500]);
    // Pulled short of its first lap, it stops there.
    heldBefore = 5;
    pull(0.4, '2.000');
    expect(frames()).toEqual(['0.000+2.000/2.000']);
    expect(struckAt(36)).toEqual([0, 1_000]);
    heldBefore = 2;
    pull(6, '6.000');
    expect(struckAt(36)).toEqual([0, 1_000, 2_000, 3_000, 4_000, 5_000]);
    // A pull is one change, put back as one.
    element<HTMLButtonElement>('roll-undo').click();
    expect([frames(), struckAt(36)]).toEqual([['0.000+2.000/2.000'], [0, 1_000]]);
    element<HTMLButtonElement>('roll-redo').click();
    expect(struckAt(36)).toEqual([0, 1_000, 2_000, 3_000, 4_000, 5_000]);

    // A hat written into the second lap is every lap's, as one change.
    const highest = view.rollScene?.highest ?? 0;
    const where = { clientX: 2.75 * zoom, clientY: (highest - 39 + 0.5) * 13 };
    for (let tap = 0; tap < 2; tap += 1) {
      tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, ...where });
    }
    const [written = -1] = struckAt(39).filter((atMs) => atMs >= 2_000 && atMs < 4_000);
    expect(struckAt(39)).toEqual([written - 2_000, written, written + 2_000]);
    element<HTMLButtonElement>('roll-undo').click();
    expect(struckAt(39)).toEqual([]);
    element<HTMLButtonElement>('roll-redo').click();
    expect(struckAt(39)).toHaveLength(3);

    // Not drawn over the notes.
    element<HTMLButtonElement>('roll-drums').click();
    expect(frames()).toEqual([]);
    element<HTMLButtonElement>('roll-drums').click();
    expect(frames()).toHaveLength(1);

    // With the marker in it, the button lets it go: its hits stay, no longer kept alike.
    clickTheRuler(1);
    expect(loop.getAttribute('aria-pressed')).toBe('true');
    loop.click();
    expect(frames()).toEqual([]);
    expect(struckAt(36)).toEqual([0, 1_000, 2_000, 3_000, 4_000, 5_000]);
    expect(sketches.find(sketch.id)?.events.some((event) => event.kind === 'drumLoop')).toBe(false);
  });

  it('gives a sketch room past a loop or a slice taken to its last bar line, so either is taken on as far as it is wanted', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const struck = (midi: number, atMs: number): MidiFileEvent[] => [
      { kind: 'drumOn', atMs, midi, velocity: 0.75 },
      { kind: 'drumOff', atMs: atMs + 100, midi },
    ];
    // One bar of 4/4 at 120, two seconds: the room after it eight bars more, and a second of air.
    const sketch = sketches.begin(
      {
        events: [...struck(36, 0), ...struck(37, 500), ...struck(36, 1_000), ...struck(37, 1_500)],
        beats: [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Room',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-drums').click();
    const length = (): number => view.rollScene?.lengthMs ?? 0;
    expect(length()).toBe(19_000);

    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const ruler = (): Element => body.querySelector('.roll__ruler') ?? body;
    const struckAt = (midi: number): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'drumOn' && event.midi === midi ? [event.atMs] : []));
    const pointer = (target: Element, type: string, seconds: number): void => {
      target.dispatchEvent(
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 43, pointerType: 'mouse', button: 0, isPrimary: true, clientX: seconds * zoom, clientY: 4 }),
      );
    };
    const span = (selector: string): string => body.querySelector<HTMLElement>(selector)?.style.getPropertyValue('--roll-span') ?? '';
    tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: 0.3 * zoom, clientY: 4, ctrlKey: true }, ruler());
    element<HTMLButtonElement>('roll-drum-loop').click();

    // A pull taken away by the browser takes the room it was given with it.
    pointer(body.querySelector('.roll__loop-end') ?? body, 'pointerdown', 2);
    pointer(body, 'pointermove', 6);
    expect(length()).toBe(23_000);
    pointer(body, 'pointercancel', 6);
    expect([span('.roll__loop'), length(), struckAt(36)]).toEqual(['2.000', 19_000, [0, 1_000]]);

    // A loop's end pulled to the last bar line there is: the room goes on
    // past it as it is pulled, and it is pulled on, a bar line at a time.
    pointer(body.querySelector('.roll__loop-end') ?? body, 'pointerdown', 2);
    for (const [seconds, shown, room] of [
      [18, '18.000', 35_000],
      [34, '34.000', 51_000],
      [50, '50.000', 67_000],
    ] as const) {
      pointer(body, 'pointermove', seconds);
      expect([span('.roll__loop'), length()], String(seconds)).toEqual([shown, room]);
    }
    // Nothing is written until it is let go of.
    expect(struckAt(36)).toEqual([0, 1_000]);
    // Pulled back, the room it was given goes back with it.
    pointer(body, 'pointermove', 8);
    expect([span('.roll__loop'), length()]).toEqual(['8.000', 25_000]);
    pointer(body, 'pointermove', 12);
    pointer(body, 'pointerup', 12);
    body.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 12 * zoom, clientY: 4 }));
    expect(struckAt(36)).toEqual([0, 1_000, 2_000, 3_000, 4_000, 5_000, 6_000, 7_000, 8_000, 9_000, 10_000, 11_000]);
    // Its hits written, the room is past them.
    expect(length()).toBe(29_000);

    // The slice's end taken on in the same way, from its last bar line to the next.
    const nudge = 3 / zoom;
    clock.advance(1_000);
    pointer(ruler(), 'pointerdown', 2 - nudge);
    for (const [seconds, shown, room] of [
      [15.9, '16.000', 33_000],
      [19.9, '20.000', 37_000],
      // Never into the air past the last bar line, however far the pointer goes.
      [60, '36.000', 53_000],
    ] as const) {
      pointer(body, 'pointermove', seconds);
      expect([span('.roll__marks > .roll__slice'), length()], String(seconds)).toEqual([shown, room]);
    }
    pointer(body, 'pointerup', 60);
    ruler().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 60 * zoom, clientY: 4 }));
    // Let go of, it keeps its room; taken back, the room goes back to what the hits have.
    expect(length()).toBe(53_000);
    clock.advance(1_000);
    pointer(ruler(), 'pointerdown', 36 - nudge);
    pointer(body, 'pointermove', 4.1);
    pointer(body, 'pointerup', 4.1);
    ruler().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 4.1 * zoom, clientY: 4 }));
    expect([span('.roll__marks > .roll__slice'), length()]).toEqual(['4.000', 29_000]);
  });

  it('keeps the room past a slice while a hit or the pedal is dragged, as it is drawn', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    // One bar of 4/4 at 120: a kick, and the pedal - no notes, so no page
    // written down from it. Begun ten seconds into its clock, as a sketch
    // recorded is: the drawing begins at its first bar, and a slice is
    // measured from there.
    const late = 10_000;
    sketches.begin(
      {
        events: [
          { kind: 'drumOn', atMs: late, midi: 36, velocity: 0.75 },
          { kind: 'drumOff', atMs: late + 100, midi: 36 },
          { kind: 'sustain', atMs: late + 1_000, value: 1 },
          { kind: 'sustain', atMs: late + 1_500, value: 0 },
        ],
        beats: [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs: late + atMs, beat, beatsInBar: 4 })),
      },
      'Sliced',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-drums').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const ruler = (): Element => body.querySelector('.roll__ruler') ?? body;
    const length = (): number => view.rollScene?.lengthMs ?? 0;
    // Its room is eight bars past the one it is in, and a slice on to the
    // third bar's end gives it eight past that.
    expect(length()).toBe(19_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: 0.3 * zoom, clientY: 4, ctrlKey: true }, ruler());
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: 5.5 * zoom, clientY: 4, altKey: true }, ruler());
    expect(body.querySelector<HTMLElement>('.roll__marks > .roll__slice')?.style.getPropertyValue('--roll-span')).toBe('6.000');
    expect(length()).toBe(23_000);
    const drag = (target: Element, fromMs: number, toMs: number, clientY: number): number => {
      clock.advance(1_000);
      const at = (ms: number): PointerEventInit => ({ bubbles: true, pointerId: 78, pointerType: 'mouse', button: 0, isPrimary: true, clientX: (ms / 1000) * zoom, clientY });
      target.dispatchEvent(new PointerEvent('pointerdown', at(fromMs)));
      body.dispatchEvent(new PointerEvent('pointermove', at(toMs)));
      const drawn = length();
      body.dispatchEvent(new PointerEvent('pointerup', at(toMs)));
      return drawn;
    };
    // The kick taken a beat on: drawn with the room as it goes.
    const highest = view.rollScene?.highest ?? 0;
    expect(drag(body, 50, 550, (highest - 36 + 0.5) * 13)).toBe(23_000);
    // And the pedal, among the notes.
    element<HTMLButtonElement>('roll-drums').click();
    expect(drag(body.querySelector('.roll__pedal') ?? body, 1_250, 1_750, 0)).toBe(23_000);
    expect(length()).toBe(23_000);
    // Shut and opened again, the slice is still there, and its room with it.
    element<HTMLButtonElement>('roll-close').click();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    expect([view.sliceOnTheRuler.theSliceShown()?.fromMs, view.sliceOnTheRuler.theSliceShown()?.toMs, length()]).toEqual([0, 6_000, 23_000]);
  });

  it('names no chord of the drums chosen, a drum being no pitch', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    // C, E and G struck together: on the keys, and on the kit's rows of those numbers.
    const struck = (kind: 'noteOn' | 'drumOn', off: 'noteOff' | 'drumOff', midis: readonly number[]): MidiFileEvent[] =>
      midis.flatMap((midi) => [
        { kind, atMs: 0, midi, velocity: 0.5 },
        { kind: off, atMs: 400, midi },
      ]);
    sketches.begin(
      {
        events: [...struck('noteOn', 'noteOff', [60, 64, 67]), ...struck('drumOn', 'drumOff', [36, 40, 43])],
        beats: [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Chords',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const everything = (): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'KeyA', key: 'a', ctrlKey: true }));
    };
    everything();
    expect([element('roll-chord').hidden, element('roll-chord').textContent]).toEqual([false, 'C']);
    element<HTMLButtonElement>('roll-drums').click();
    everything();
    expect(view.rollScene?.notes.filter((note) => note.chosen === true)).toHaveLength(3);
    expect(element('roll-chord').hidden).toBe(true);
  });
});
