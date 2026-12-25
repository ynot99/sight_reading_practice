// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRig, tapTheDrawing, element, headAt, editTheSketch, onAFreshPage } from '../support/theView.js';
import { lendTheDrawingASize, openThePictureOfARun } from '../support/theDrawing.js';

onAFreshPage();

describe('the strip of keys beside the drawing', () => {
  it('sounds a key of the strip beside a sketch while it is held, and each key it is slid to, and outlines the keys of the chosen notes', async () => {
    const { view, sketches, instrument } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 60],
          [500, 64],
        ].flatMap(([atMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: atMs + 400, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Keys',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const body = element('roll-body');
    const keyOf = (midi: number): HTMLElement => {
      const found = body.querySelector<HTMLElement>(`.roll__key[data-midi='${String(midi)}']`);
      if (found === null) {
        throw new Error(`no key ${String(midi)}`);
      }
      return found;
    };
    const heard = (): (number | undefined)[][] => instrument.played.map((note) => [note.midi, note.velocity, note.atMs]);
    const ended = (): (number | undefined)[][] => instrument.stopped.map((note) => [note.midi, note.atMs]);
    const press = (type: string, on: Element, init: PointerEventInit = {}): void => {
      on.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 71, pointerType: 'mouse', button: 0, ...init }));
    };
    const head = headAt(body);
    const events = sketches.find(sketch.id)?.events;

    // Held with the mouse: heard as loud as the notes are, lit while held.
    press('pointerdown', keyOf(67));
    expect(heard()).toEqual([[67, 0.5, undefined]]);
    expect(keyOf(67).dataset['sounding']).toBe('true');
    expect(ended()).toEqual([]);
    press('pointerup', keyOf(67));
    keyOf(67).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(ended()).toEqual([[67, undefined]]);
    expect(keyOf(67).dataset['sounding']).toBeUndefined();
    // Nothing written, chosen or moved by it.
    expect(sketches.find(sketch.id)?.events).toEqual(events);
    expect(headAt(body)).toBe(head);
    // Another button sounds nothing: the right one, nor the side one.
    for (const button of [2, 3]) {
      press('pointerdown', keyOf(67), { button });
      press('pointerup', keyOf(67), { button });
    }
    expect(heard()).toHaveLength(1);

    // A finger holds it as the mouse does; slid, it sounds each key it comes
    // to in turn, letting go of the one before - by height alone, so strayed
    // onto the drawing it goes on, and past the top it stays on the top key.
    instrument.played.length = 0;
    instrument.stopped.length = 0;
    const highest = view.rollScene?.highest ?? 0;
    const scrolledDown =
      Number.parseFloat(body.querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0') || 0;
    const heightOf = (midi: number): number => (highest - midi + 0.5) * 13 - scrolledDown;
    const finger = (type: string, on: Element, clientY: number, clientX = 5): void => {
      press(type, on, { pointerType: 'touch', pointerId: 72, clientX, clientY });
    };
    finger('pointerdown', keyOf(65), heightOf(65));
    expect(heard()).toEqual([[65, 0.5, undefined]]);
    finger('pointermove', body, heightOf(65) + 4);
    expect(heard()).toHaveLength(1);
    finger('pointermove', body, heightOf(64), 300);
    finger('pointermove', body, heightOf(63), 300);
    expect(heard().map(([midi]) => midi)).toEqual([65, 64, 63]);
    expect(ended()).toEqual([
      [65, undefined],
      [64, undefined],
    ]);
    expect([keyOf(63).dataset['sounding'], keyOf(65).dataset['sounding']]).toEqual(['true', undefined]);
    const lowest = highest - (view.rollScene?.rows ?? 0) + 1;
    finger('pointermove', body, heightOf(lowest - 40));
    expect(heard().at(-1)?.[0]).toBe(lowest);
    finger('pointermove', body, -scrolledDown - 500);
    expect(heard().at(-1)?.[0]).toBe(highest);
    finger('pointerup', body, -scrolledDown - 500);
    body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(ended().at(-1)).toEqual([highest, undefined]);
    expect(sketches.find(sketch.id)?.events).toEqual(events);
    expect(headAt(body)).toBe(head);
    // A second finger makes it a pinch, and the key is let go of.
    finger('pointerdown', keyOf(65), heightOf(65));
    body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 73, pointerType: 'touch', clientX: 300, clientY: 100 }));
    expect(ended().at(-1)).toEqual([65, undefined]);
    finger('pointermove', body, heightOf(60));
    expect(heard().at(-1)?.[0]).toBe(65);
    for (const pointerId of [72, 73]) {
      body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId, pointerType: 'touch' }));
    }

    // The key of a chosen note outlined, and only while it is chosen.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a', code: 'KeyA', ctrlKey: true }));
    expect([...body.querySelectorAll<HTMLElement>(".roll__key[data-chosen='true']")].map((key) => key.dataset['midi'])).toEqual(['64', '60']);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }));
    expect(body.querySelectorAll(".roll__key[data-chosen='true']")).toHaveLength(0);
  });

  it("names the chord the keys held make over the drawing, beside the chosen notes' chord, spelt in the sketch's key", async () => {
    const rig = createRig();
    await rig.view.initialize();
    rig.sketches.begin(
      {
        events: [60, 64, 67].flatMap((midi) => [
          { kind: 'noteOn' as const, atMs: 0, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 500, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Held',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const held = element<HTMLOutputElement>('roll-chord-held');
    const chosen = element<HTMLOutputElement>('roll-chord');
    const said = (pill: HTMLOutputElement): string | null => (pill.hidden ? null : (pill.textContent ?? '').trim());
    const down = (...midis: number[]): void => {
      for (const midi of midis) {
        rig.midi.noteOn(midi, rig.clock.now());
      }
    };
    const up = (...midis: number[]): void => {
      for (const midi of midis) {
        rig.midi.noteOff(midi, rig.clock.now());
      }
    };

    // One key alone is no chord; three are, while they are held: in C, D♭ F A♭, as few notes off the key as it can be.
    down(61);
    expect(said(held)).toBeNull();
    down(65, 68);
    expect(said(held)).toBe('D♭');
    expect(held.title).toBe('The chord the keys held make');
    up(61, 65, 68);
    expect(said(held)).toBeNull();
    // In a flat key, its black keys as flats.
    const keyOfTheSketch = element<HTMLSelectElement>('roll-key');
    keyOfTheSketch.value = '10';
    keyOfTheSketch.dispatchEvent(new Event('change'));
    down(61, 65, 68);
    expect(said(held)).toBe('D♭');
    up(61, 65, 68);

    // Beside the chord of the notes chosen, each saying its own.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a', code: 'KeyA', ctrlKey: true }));
    down(62, 65, 69);
    expect([said(held), said(chosen)]).toEqual(['Dm', 'C']);
    up(62, 65, 69);
    expect([said(held), said(chosen)]).toEqual([null, 'C']);
  });

  it('lights the row of a key sounding - played, or struck by the playback at the head - on the keys and down the strip', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 0 });
    vi.useFakeTimers();
    try {
      const rig = createRig();
      await rig.view.initialize();
      rig.sketches.begin(
        {
          events: [
            [0, 60],
            [500, 64],
          ].flatMap(([atMs = 0, midi = 0]) => [
            { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: atMs + 500, midi },
          ]),
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Lit',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const highest = rig.view.rollScene?.highest ?? 0;
      const lit = (): number[] =>
        [...element('roll-body').querySelectorAll<HTMLElement>('.roll__key')].flatMap((key, row) =>
          key.dataset['sounding'] === 'true' ? [highest - row] : [],
        );
      const marked = (): number =>
        element('roll-pitch-map').querySelectorAll('.roll-pitch-map__mark--sounding').length;

      // A key played on the instrument: its row, with no note on it in view.
      rig.midi.noteOn(67, rig.clock.now());
      expect([lit(), marked()]).toEqual([[67], 1]);
      rig.midi.noteOn(72, rig.clock.now());
      expect([lit(), marked()]).toEqual([[72, 67], 2]);
      // Drawn again with the keys still down - a finer grid - and lit again.
      const grid = element<HTMLSelectElement>('roll-grid');
      grid.value = '2';
      grid.dispatchEvent(new Event('change'));
      expect([lit(), marked()]).toEqual([[72, 67], 2]);
      rig.midi.noteOff(67, rig.clock.now());
      rig.midi.noteOff(72, rig.clock.now());
      expect([lit(), marked()]).toEqual([[], 0]);
      // Below the lowest key there is no row to light.
      rig.midi.noteOn(10, rig.clock.now());
      expect([lit(), marked()]).toEqual([[], 0]);
      rig.midi.noteOff(10, rig.clock.now());

      // The drawing played back: the note under the head, and then the next.
      element<HTMLButtonElement>('roll-play').click();
      rig.clock.advance(100);
      vi.advanceTimersByTime(100);
      expect(lit()).toEqual([60]);
      // At the moment one ends and the next begins, only the next.
      rig.clock.advance(400);
      vi.advanceTimersByTime(100);
      expect([lit(), marked()]).toEqual([[64], 1]);
      // Stopped, nothing sounds.
      element<HTMLButtonElement>('roll-play').click();
      expect(lit()).toEqual([]);
      // Shut, the drawing is left as it was while keys are played.
      element<HTMLButtonElement>('roll-close').click();
      rig.midi.noteOn(67, rig.clock.now());
      expect(lit()).toEqual([]);
    } finally {
      vi.useRealTimers();
      giveBack();
    }
  });

  it('hears what is done to the notes or not by the switch in the corner over the keys, and a playback either way', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 0 });
    vi.useFakeTimers();
    try {
      const rig = createRig();
      await rig.view.initialize();
      const sketch = rig.sketches.begin(
        {
          events: [
            [0, 60],
            [500, 64],
          ].flatMap(([atMs = 0, midi = 0]) => [
            { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: atMs + 400, midi },
          ]),
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Quiet',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const body = element('roll-body');
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const highest = rig.view.rollScene?.highest ?? 0;
      const scrolledDown =
        Number.parseFloat(body.querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0') || 0;
      const at = (ms: number, midi: number): { clientX: number; clientY: number } => ({
        clientX: (ms / 1000) * zoom,
        clientY: (highest - midi + 0.5) * 13 - scrolledDown,
      });
      const keyOf = (midi: number): HTMLElement => body.querySelector<HTMLElement>(`.roll__key[data-midi='${String(midi)}']`) ?? body;
      const press = (type: string, on: Element, where: { clientX: number; clientY: number } = { clientX: 5, clientY: 5 }): void => {
        on.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 91, pointerType: 'mouse', button: 0, ...where }));
      };
      const heard = (): number[] => rig.instrument.played.map((note) => note.midi);
      const notes = (): number => (rig.sketches.find(sketch.id)?.events ?? []).filter((event) => event.kind === 'noteOn').length;
      const forget = (): void => {
        rig.instrument.played.length = 0;
        rig.instrument.stopped.length = 0;
      };
      const switched = element<HTMLButtonElement>('roll-sounds');

      // Heard, as it says, until it is pressed.
      expect([switched.getAttribute('aria-pressed'), switched.title]).toEqual(['true', 'Notes sound as they are edited']);
      expect(switched.getAttribute('aria-label')).toBe(switched.title);
      press('pointerdown', keyOf(67));
      expect(heard()).toEqual([67]);
      // A key struck before it went quiet is let go of all the same.
      switched.click();
      press('pointerup', keyOf(67));
      expect(rig.instrument.stopped.map((note) => note.midi)).toEqual([67]);
      expect([switched.getAttribute('aria-pressed'), rig.runtime.controller.settings.rollSounds]).toEqual(['false', false]);
      expect(switched.title).toBe('Notes are silent as they are edited: press to hear them');

      // Silent: the strip, a row, a note written, a note dragged.
      forget();
      press('pointerdown', keyOf(65));
      press('pointerup', keyOf(65));
      tapTheDrawing({ pointerType: 'touch', ...at(1_800, 62) });
      rig.clock.advance(1_000);
      tapTheDrawing({ pointerType: 'touch', ...at(2_800, 69) });
      tapTheDrawing({ pointerType: 'touch', ...at(2_800, 69) });
      expect(notes()).toBe(3);
      press('pointerdown', body, at(100, 60));
      press('pointermove', body, at(100, 62));
      press('pointerup', body, at(100, 62));
      expect(rig.view.rollScene?.notes.map((note) => highest - note.row)).toContain(62);
      // A mouse held on a row, and slid along the strip.
      press('pointerdown', body, at(3_600, 71));
      press('pointerup', body, at(3_600, 71));
      press('pointerdown', keyOf(65));
      press('pointermove', keyOf(65), { clientX: 5, clientY: at(0, 67).clientY });
      press('pointerup', keyOf(65), { clientX: 5, clientY: at(0, 67).clientY });
      // The chosen note moved by an arrow.
      rig.clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(100, 62) });
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowUp' }));
      expect(rig.view.rollScene?.notes.map((note) => highest - note.row)).toContain(63);
      // A chord from the drawer, from the circle, and one tapped in the lane.
      element<HTMLButtonElement>('roll-chords-open').click();
      const drawn = element('roll-chords-list').querySelector<HTMLButtonElement>('[data-chord]');
      expect(drawn).not.toBeNull();
      // jsdom lays nothing out: the drawer's first chord is under the pointer.
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => drawn });
      for (const type of ['pointerdown', 'pointerup']) {
        drawn?.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 92, pointerType: 'mouse', button: 0 }));
      }
      Reflect.deleteProperty(document, 'elementFromPoint');
      element('roll-circle').querySelector('[data-ring="major"][data-place="1"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const before = notes();
      const named = rig.view.rollScene?.chords[0];
      expect(named).toBeDefined();
      rig.clock.advance(1_000);
      tapTheDrawing(
        { pointerType: 'mouse', button: 0, clientX: (((named?.fromMs ?? 0) + 100) / 1000) * zoom, clientY: 5 },
        body.querySelector('.roll__chords > .roll__paint') ?? body,
      );
      expect(rig.view.rollScene?.chords[0]?.chosen).toBe(true);
      expect(before).toBeGreaterThan(3);
      expect(heard()).toEqual([]);
      element<HTMLButtonElement>('roll-chords-open').click();

      // A playback is heard either way.
      element<HTMLButtonElement>('roll-stop').click();
      element<HTMLButtonElement>('roll-play').click();
      rig.clock.advance(100);
      vi.advanceTimersByTime(100);
      expect(heard().length).toBeGreaterThan(0);
      element<HTMLButtonElement>('roll-play').click();

      // Pressed again, heard again.
      switched.click();
      forget();
      press('pointerdown', keyOf(65));
      expect(heard()).toEqual([65]);
      press('pointerup', keyOf(65));
    } finally {
      vi.useRealTimers();
      giveBack();
    }
  });

  it('scrolls up and down to where a finger is on the strip', async () => {
    // Centred on the finger, as along the run: half way down the strip is
    // half the rows' worth, less half of the sixty on the screen.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 60 });
    try {
      const { view } = await openThePictureOfARun();
      const whole = (view.rollScene?.rows ?? 0) * 13;
      const strip = element('roll-pitch-map');
      strip.getBoundingClientRect = () => ({ top: 100, height: 200 }) as DOMRect;
      strip.setPointerCapture = () => undefined;

      strip.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: 5, clientY: 200 }),
      );

      const to = whole / 2 - 30;
      expect(element('roll-pitch-map-window').style.transform).toBe(
        `translateY(${((to / 60) * 100).toFixed(3)}%)`,
      );
    } finally {
      giveBack();
    }
  });
});
