// @vitest-environment jsdom
import { describe, expect, it, onTestFinished } from 'vitest';
import { theNotesOnTheClipboard } from '../../src/application/session/RunRoll.js';
import { DYNAMIC_VELOCITY } from '../../src/domain/model/Exercise.js';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { createRig, tapTheDrawing, element, rowButton, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('choosing the notes of a sketch', () => {
  it('chooses one note by a click, more by Ctrl, Cmd or Shift and a click, or by a box the mouse draws with the selection tool', async () => {
    // The notes laid out as a page lays them out, which jsdom does not: the
    // box is kept to where they are.
    const rectOf = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      return this.classList.contains('roll__grid') ? new DOMRect(0, 0, 4_000, 3_000) : rectOf.call(this);
    };
    onTestFinished(() => {
      HTMLElement.prototype.getBoundingClientRect = rectOf;
    });
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 60],
          [500, 62],
          [1_000, 64],
        ].flatMap(([atMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: atMs + 400, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Three',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const highest = view.rollScene?.highest ?? 0;
    const at = (ms: number, midi: number): { clientX: number; clientY: number } => ({
      clientX: (ms / 1000) * zoom,
      clientY: (highest - midi + 0.5) * 13 - scrolledDown(),
    });
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    const notes = (): number => sketches.find(sketch.id)?.noteCount ?? -1;
    const mouse = (ms: number, midi: number, keys: PointerEventInit = {}): void => {
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(ms, midi), ...keys });
    };
    const body = element('roll-body');
    const box = element('roll-box');
    const drag = (from: [number, number], to: [number, number], keys: PointerEventInit = {}, ending = 'pointerup'): void => {
      const init = { bubbles: true, pointerId: 41, pointerType: 'mouse', button: 0, ...keys };
      body.dispatchEvent(new PointerEvent('pointerdown', { ...init, ...at(...from) }));
      body.dispatchEvent(new PointerEvent('pointermove', { ...init, ...at(...to) }));
      expect(box.hidden).toBe(false);
      body.dispatchEvent(new PointerEvent(ending, { ...init, ...at(...to) }));
      expect(box.hidden).toBe(true);
      if (ending === 'pointerup') {
        body.dispatchEvent(new MouseEvent('click', { bubbles: true, ...keys, ...at(...to) }));
      }
    };

    // A click chooses that note alone.
    mouse(600, 62);
    expect(chosen()).toEqual([500]);
    mouse(1_100, 64);
    expect(chosen()).toEqual([1_000]);
    // With Ctrl, Shift or Cmd it adds the note, or takes it out.
    mouse(100, 60, { ctrlKey: true });
    expect(chosen()).toEqual([0, 1_000]);
    mouse(100, 60, { shiftKey: true });
    expect(chosen()).toEqual([1_000]);
    mouse(600, 62, { metaKey: true });
    expect(chosen()).toEqual([500, 1_000]);
    // And with one held, a click where there is no note writes none.
    mouse(1_800, 60, { ctrlKey: true });
    expect(notes()).toBe(3);

    // With the pencil, the mouse drawn from empty space moves the drawing, as
    // over any editor's - here towards its start, where it is already.
    const panning = { bubbles: true, pointerId: 45, pointerType: 'mouse', button: 0 };
    body.dispatchEvent(new PointerEvent('pointerdown', { ...panning, ...at(50, 70) }));
    body.dispatchEvent(new PointerEvent('pointermove', { ...panning, ...at(950, 70) }));
    expect(box.hidden).toBe(true);
    body.dispatchEvent(new PointerEvent('pointerup', { ...panning, ...at(950, 70) }));
    expect(chosen()).toEqual([500, 1_000]);

    // With the selection tool, a box from empty space, drawn as it goes,
    // chooses what it touches alone, and the click it ends with writes nothing.
    element<HTMLButtonElement>('roll-select').click();
    drag([950, 60], [50, 62]);
    expect(chosen()).toEqual([0, 500]);
    expect(notes()).toBe(3);
    // With Ctrl held, what it touches is added.
    drag([1_450, 64], [950, 64], { ctrlKey: true });
    expect(chosen()).toEqual([0, 500, 1_000]);
    // Taken off the page, it chooses nothing.
    drag([950, 60], [50, 60], {}, 'pointercancel');
    expect(chosen()).toEqual([0, 500, 1_000]);
    // Dragged past the notes, it stops at their edge: there is nothing past it to choose.
    const grid = body.querySelector<HTMLElement>('.roll__grid');
    if (grid !== null) {
      grid.getBoundingClientRect = () => new DOMRect(0, 0, 400, 300);
    }
    const from = at(950, 60);
    const init = { bubbles: true, pointerId: 43, pointerType: 'mouse', button: 0 };
    body.dispatchEvent(new PointerEvent('pointerdown', { ...init, ...from }));
    body.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: 5_000, clientY: 5_000 }));
    expect([box.style.width, box.style.height]).toEqual([`${String(400 - from.clientX)}px`, `${String(300 - from.clientY)}px`]);
    body.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: -5_000, clientY: -5_000 }));
    expect([box.style.left, box.style.top, box.style.width]).toEqual(['0px', '0px', `${String(from.clientX)}px`]);
    body.dispatchEvent(new PointerEvent('pointercancel', { ...init, clientX: -5_000, clientY: -5_000 }));
    // And begun under them, on the pedal, it begins at their edge.
    body.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: 100, clientY: 310 }));
    body.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: 150, clientY: 250 }));
    expect([box.style.top, box.style.height]).toEqual(['250px', '50px']);
    body.dispatchEvent(new PointerEvent('pointercancel', { ...init, clientX: 150, clientY: 250 }));

    // A finger's tap chooses the note alone, as a click does.
    tapTheDrawing({ pointerType: 'touch', ...at(100, 60) });
    expect(chosen()).toEqual([0]);
    // A click on empty space puts the marker and lets go of the choice; two write a note.
    mouse(1_800, 60);
    expect(notes()).toBe(3);
    expect(chosen()).toEqual([]);
    mouse(1_800, 60);
    expect(notes()).toBe(4);
    const before = chosen();

    // Back to the pencil for the rest.
    element<HTMLButtonElement>('roll-select').click();

    // A finger drawn over empty space moves the drawing, as it always has,
    // and a mouse drawn along the ruler draws no box either.
    for (const [pointerType, from, to] of [
      ['touch', at(2_500, 70), at(2_300, 72)],
      ['mouse', { clientX: 50, clientY: 5 }, { clientX: 150, clientY: 5 }],
    ] as const) {
      const on = pointerType === 'mouse' ? (body.querySelector('.roll__ruler') ?? body) : body;
      const init = { bubbles: true, pointerId: 42, pointerType, button: 0 };
      on.dispatchEvent(new PointerEvent('pointerdown', { ...init, ...from }));
      on.dispatchEvent(new PointerEvent('pointermove', { ...init, ...to }));
      expect(box.hidden, pointerType).toBe(true);
      on.dispatchEvent(new PointerEvent('pointerup', { ...init, ...to }));
    }
    expect(chosen()).toEqual(before);
    expect(notes()).toBe(4);

    // Listening, the mouse chooses nothing: it puts the marker.
    element<HTMLButtonElement>('roll-edit').click();
    const listening = { bubbles: true, pointerId: 44, pointerType: 'mouse', button: 0 };
    body.dispatchEvent(new PointerEvent('pointerdown', { ...listening, ...at(950, 70) }));
    body.dispatchEvent(new PointerEvent('pointermove', { ...listening, ...at(50, 72) }));
    expect(box.hidden).toBe(true);
    body.dispatchEvent(new PointerEvent('pointerup', { ...listening, ...at(50, 72) }));
  });

  it('chooses notes on a recording to copy, by a box, Ctrl+A and Escape, and pastes them into a sketch', async () => {
    const rectOf = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      return this.classList.contains('roll__grid') ? new DOMRect(0, 0, 4_000, 3_000) : rectOf.call(this);
    };
    onTestFinished(() => {
      HTMLElement.prototype.getBoundingClientRect = rectOf;
      Reflect.deleteProperty(window.navigator, 'clipboard');
    });
    const { view, sketches, takes, midi, clock } = createRig();
    await view.initialize();
    const written: string[] = [];
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          written.push(text);
          return Promise.resolve();
        },
      },
    });
    // C, E and G, half a second apart, played freely and kept.
    clock.advance(10_000);
    for (const pitch of [60, 64, 67]) {
      midi.noteOn(pitch, clock.now());
      clock.advance(300);
      midi.noteOff(pitch, clock.now());
      clock.advance(200);
    }
    element<HTMLButtonElement>('focus-keep').click();
    expect(takes.list()[0]?.noteCount).toBe(3);
    rowButton('takes-list', 'Look at this take').click();

    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const scene = (): NonNullable<typeof view.rollScene> | null => view.rollScene;
    const began = (): number => Math.min(...(scene()?.notes ?? []).map((note) => note.fromMs));
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const at = (afterTheFirstMs: number, pitch: number): { clientX: number; clientY: number } => ({
      clientX: ((began() + afterTheFirstMs) / 1000) * zoom,
      clientY: ((scene()?.highest ?? 0) - pitch + 0.5) * 13 - scrolledDown(),
    });
    const chosen = (): number[] =>
      (scene()?.notes ?? [])
        .filter((note) => note.chosen === true)
        .map((note) => (scene()?.highest ?? 0) - note.row)
        .sort((low, high) => low - high);
    const body = element('roll-body');
    const select = element<HTMLButtonElement>('roll-select');
    const copy = element<HTMLButtonElement>('roll-copy-chosen');
    const chord = element<HTMLOutputElement>('roll-chord');
    const drag = (pointerType: string, from: { clientX: number; clientY: number }, to: { clientX: number; clientY: number }, more = {}): void => {
      const pointer = { bubbles: true, pointerId: 61, pointerType, button: 0, ...more };
      body.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, ...from }));
      body.dispatchEvent(new PointerEvent('pointermove', { ...pointer, ...to }));
      body.dispatchEvent(new PointerEvent('pointerup', { ...pointer, ...to }));
      body.dispatchEvent(new MouseEvent('click', { bubbles: true, ...to }));
    };
    const key = (init: KeyboardEventInit): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      document.body.dispatchEvent(event);
      return event;
    };

    // The box and the copy are there on a recording, the copy waiting for notes.
    expect([select.hidden, select.dataset['away']]).toEqual([false, undefined]);
    expect(select.getAttribute('aria-pressed')).toBe('false');
    expect(copy.hidden).toBe(false);
    expect(copy.dataset['idle']).toBe('true');
    expect(copy.title).toContain('Choose some first');
    expect(chosen()).toEqual([]);

    // Without the box asked for, a mouse's drag from empty space chooses nothing.
    drag('mouse', at(-100, 69), at(700, 59));
    expect(chosen()).toEqual([]);
    expect(element('roll-box').hidden).toBe(true);
    // Asked for, it draws one: the C and the E inside it.
    select.click();
    expect(select.getAttribute('aria-pressed')).toBe('true');
    drag('mouse', at(-100, 69), at(700, 59));
    expect(chosen()).toEqual([60, 64]);
    expect(copy.dataset['idle']).toBeUndefined();
    // With Shift, the drawing moves instead, and they stay chosen.
    drag('mouse', at(900, 69), at(1_400, 66), { shiftKey: true });
    expect(chosen()).toEqual([60, 64]);
    // With Ctrl, the G added; and the three are named.
    drag('mouse', at(900, 69), at(1_400, 66), { ctrlKey: true });
    expect(chosen()).toEqual([60, 64, 67]);
    expect(chord.hidden ? null : chord.textContent).toBe('C');
    // Escape lets go of them, and the sheet stays.
    key({ key: 'Escape' });
    expect(chosen()).toEqual([]);
    expect(element('sheet-roll').hidden).toBe(false);
    expect(chord.hidden).toBe(true);

    // A finger draws one as well while it is asked for, and moves the drawing once it is not.
    drag('touch', at(-100, 69), at(700, 59));
    expect(chosen()).toEqual([60, 64]);
    select.click();
    expect(select.getAttribute('aria-pressed')).toBe('false');
    key({ key: 'Escape' });
    drag('touch', at(-100, 69), at(700, 59));
    expect(chosen()).toEqual([]);

    // Ctrl+A chooses every note, and Ctrl+C - or the button - copies them.
    expect(key({ key: 'a', code: 'KeyA', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(chosen()).toEqual([60, 64, 67]);
    expect(key({ key: 'c', code: 'KeyC', ctrlKey: true }).defaultPrevented).toBe(true);
    copy.click();
    const copied = written.map((text) => theNotesOnTheClipboard(text)?.map(({ afterMs, lengthMs, midi: pitch }) => [afterMs, lengthMs, pitch]));
    expect(copied).toEqual([
      [
        [0, 300, 60],
        [500, 300, 64],
        [1_000, 300, 67],
      ],
      [
        [0, 300, 60],
        [500, 300, 64],
        [1_000, 300, 67],
      ],
    ]);
    // Nothing on the recording is changed by any of it.
    expect(takes.list()[0]?.noteCount).toBe(3);
    // Shown again, it is a drawing anew, with nothing chosen.
    element<HTMLButtonElement>('roll-close').click();
    rowButton('takes-list', 'Look at this take').click();
    expect(chosen()).toEqual([]);
    element<HTMLButtonElement>('roll-close').click();

    // Pasted into a sketch from its drawer, where the cursor is.
    Reflect.deleteProperty(window.navigator, 'clipboard');
    const sketch = sketches.begin(
      { events: [], beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })) },
      'Into',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    // On a sketch, the same copy, and the paste beside it, with the chords put away.
    expect(copy.hidden).toBe(false);
    expect(element('roll-side').hidden).toBe(true);
    element<HTMLButtonElement>('roll-paste').click();
    await Promise.resolve();
    await Promise.resolve();
    expect(sketches.find(sketch.id)?.noteCount).toBe(3);
  });

  it('chooses notes with a finger by the selection tool: a box drawn from empty space, and a tap on nothing choosing nothing', async () => {
    const rectOf = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      return this.classList.contains('roll__grid') ? new DOMRect(0, 0, 4_000, 3_000) : rectOf.call(this);
    };
    onTestFinished(() => {
      HTMLElement.prototype.getBoundingClientRect = rectOf;
    });
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 60],
          [500, 62],
          [1_000, 64],
        ].flatMap(([atMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: atMs + 400, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Three',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const highest = view.rollScene?.highest ?? 0;
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const at = (ms: number, midi: number): { clientX: number; clientY: number } => ({
      clientX: (ms / 1000) * zoom,
      clientY: (highest - midi + 0.5) * 13 - scrolledDown(),
    });
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    const notes = (): number => sketches.find(sketch.id)?.noteCount ?? -1;
    const body = element('roll-body');
    const box = element('roll-box');
    const select = element<HTMLButtonElement>('roll-select');
    const finger = (type: string, where: { clientX: number; clientY: number }): void => {
      body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 51, pointerType: 'touch', ...where }));
    };

    // There while the sketch is edited, with its name, and off.
    expect([select.hidden, select.dataset['away']]).toEqual([false, undefined]);
    expect(select.getAttribute('aria-pressed')).toBe('false');
    expect(select.title).toBe('Choose notes by drawing a box around them');
    expect(select.getAttribute('aria-label')).toBe(select.title);
    // With the pencil, a finger over empty space moves the drawing - here
    // towards its start, where it already is, so it stays put for the rest.
    finger('pointerdown', at(50, 70));
    finger('pointermove', at(950, 70));
    expect(box.hidden).toBe(true);
    finger('pointerup', at(950, 70));
    expect(chosen()).toEqual([]);

    // With the selection tool it draws a box, and chooses what it touches.
    select.click();
    expect(select.getAttribute('aria-pressed')).toBe('true');
    const down = scrolledDown();
    finger('pointerdown', at(950, 60));
    finger('pointermove', at(50, 62));
    expect(box.hidden).toBe(false);
    finger('pointerup', at(50, 62));
    body.dispatchEvent(new MouseEvent('click', { bubbles: true, ...at(50, 62) }));
    expect(chosen()).toEqual([0, 500]);
    expect(scrolledDown()).toBe(down);
    expect(notes()).toBe(3);
    // A tap on nothing chooses nothing, and writes no note.
    tapTheDrawing({ pointerType: 'touch', ...at(1_800, 60) });
    expect(chosen()).toEqual([]);
    expect(notes()).toBe(3);
    clock.advance(1_000);
    // A tap on a note still chooses it.
    tapTheDrawing({ pointerType: 'touch', ...at(1_100, 64) });
    expect(chosen()).toEqual([1_000]);

    // The tool is kept while listening, and its button goes away with the others.
    element<HTMLButtonElement>('roll-edit').click();
    expect(select.dataset['away']).toBe('true');
    element<HTMLButtonElement>('roll-edit').click();
    expect(select.getAttribute('aria-pressed')).toBe('true');
    // Either tool, two taps on nothing write a note.
    tapTheDrawing({ pointerType: 'touch', ...at(1_800, 60) });
    tapTheDrawing({ pointerType: 'touch', ...at(1_800, 60) });
    expect(notes()).toBe(4);
    select.click();
    expect(select.getAttribute('aria-pressed')).toBe('false');
    tapTheDrawing({ pointerType: 'touch', ...at(3_100, 67) });
    tapTheDrawing({ pointerType: 'touch', ...at(3_100, 67) });
    expect(notes()).toBe(5);
  });

  it('sounds the key of an empty row tapped, for a moment at a finger and while a mouse is held, as loud as the note a second tap writes', async () => {
    const { view, sketches, instrument, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        // Begun a second into the clock, and quiet from the fifth beat of the drawing.
        events: [
          { kind: 'noteOn' as const, atMs: 1_000, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 1_400, midi: 60 },
          { kind: 'dynamic' as const, atMs: 3_500, level: 'pp' as const },
        ],
        beats: [1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Heard',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const highest = view.rollScene?.highest ?? 0;
    const scrolledDown =
      Number.parseFloat(element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0') ||
      0;
    const at = (ms: number, midi: number): { clientX: number; clientY: number } => ({
      clientX: (ms / 1000) * zoom,
      clientY: (highest - midi + 0.5) * 13 - scrolledDown,
    });
    const heard = (): (number | undefined)[][] => instrument.played.map((note) => [note.midi, note.atMs]);
    const ended = (): (number | undefined)[][] => instrument.stopped.map((note) => [note.midi, note.atMs]);
    const notes = (): number => (sketches.find(sketch.id)?.events ?? []).filter((event) => event.kind === 'noteOn').length;
    const forget = (): void => {
      instrument.played.length = 0;
      instrument.stopped.length = 0;
    };

    // A finger on an empty row: its key, for a moment, and nothing written.
    clock.advance(1_000);
    const tappedAt = clock.now();
    tapTheDrawing({ pointerType: 'touch', ...at(1_800, 62) });
    expect(heard()).toEqual([[62, tappedAt]]);
    expect(ended()).toEqual([[62, tappedAt + 300]]);
    expect(notes()).toBe(1);
    const loudness = instrument.played[0]?.velocity;
    expect(loudness).toBe(DYNAMIC_VELOCITY.mf);
    // The second tap writes it, as loud as it was heard.
    forget();
    tapTheDrawing({ pointerType: 'touch', ...at(1_800, 62) });
    expect(notes()).toBe(2);
    expect(instrument.played.map((note) => [note.midi, note.velocity])).toEqual([[62, loudness]]);

    // A mouse on another row, the same; under the flag, as quiet as it says.
    forget();
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(2_800, 69) });
    expect(instrument.played.map((note) => [note.midi, note.velocity])).toEqual([[69, DYNAMIC_VELOCITY.pp]]);

    // A mouse held down on a row: its key sounding and lit until let go of.
    forget();
    const body = element('roll-body');
    const mouse = (type: string, where: { clientX: number; clientY: number }, button = 0): void => {
      body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 81, pointerType: 'mouse', button, ...where }));
    };
    const lit = (midi: number): string | undefined =>
      body.querySelector<HTMLElement>(`.roll__key[data-midi='${String(midi)}']`)?.dataset['sounding'];
    clock.advance(1_000);
    mouse('pointerdown', at(2_200, 65));
    expect([heard().map(([midi]) => midi), ended(), lit(65)]).toEqual([[65], [], 'true']);
    mouse('pointerup', at(2_200, 65));
    expect([ended().map(([midi]) => midi), lit(65)]).toEqual([[65], undefined]);
    // Not the middle button, which moves the drawing, nor on the ruler.
    forget();
    mouse('pointerdown', at(2_200, 65), 1);
    mouse('pointerup', at(2_200, 65), 1);
    const ruler = body.querySelector('.roll__ruler');
    ruler?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 82, pointerType: 'mouse', button: 0, ...at(2_200, 65), clientY: 5 }));
    ruler?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 82, pointerType: 'mouse', button: 0, ...at(2_200, 65), clientY: 5 }));
    expect(ruler).not.toBeNull();
    // Nor on the pedal's lane under the notes.
    const pedal = body.querySelector('.roll__pedal');
    expect(pedal).not.toBeNull();
    for (const type of ['pointerdown', 'pointerup']) {
      pedal?.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 83, pointerType: 'mouse', button: 0, clientX: at(2_200, 65).clientX, clientY: pedal.getBoundingClientRect().top + 2 }));
    }
    expect(heard()).toEqual([]);

    // Listening, a tap only puts the marker.
    forget();
    clock.advance(1_000);
    element<HTMLButtonElement>('roll-edit').click();
    tapTheDrawing({ pointerType: 'touch', ...at(2_800, 65) });
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(2_800, 65) });
    expect(heard()).toEqual([]);
  });

  it('makes a pinch of a second finger, whatever the first held, and forgets a finger never heard lifted', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 60],
          [500, 62],
          [1_000, 64],
        ].flatMap(([atMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: atMs + 400, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Pinched',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoomInput = element<HTMLInputElement>('roll-zoom');
    const zoom = Number(zoomInput.value);
    const highest = view.rollScene?.highest ?? 0;
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const at = (ms: number, midi: number): { clientX: number; clientY: number } => ({
      clientX: (ms / 1000) * zoom,
      clientY: (highest - midi + 0.5) * 13 - scrolledDown(),
    });
    const body = element('roll-body');
    const box = element('roll-box');
    const touch = (type: string, pointerId: number, where: { clientX: number; clientY: number }, isPrimary = false): void => {
      body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType: 'touch', isPrimary, ...where }));
    };
    const aside = (where: { clientX: number; clientY: number }, px: number) => ({ ...where, clientX: where.clientX + px });
    const zoomedBack = (): void => {
      zoomInput.value = String(zoom);
      zoomInput.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const firstPitch = (): number | undefined =>
      sketches
        .find(sketch.id)
        ?.events.find((event): event is Extract<MidiFileEvent, { kind: 'noteOn' }> => event.kind === 'noteOn' && event.atMs === 0)?.midi;
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);

    // A finger moving the drawing, never heard lifted: the next first
    // finger moves it alone, and is no pinch.
    touch('pointerdown', 65, at(1_800, 70), true);
    touch('pointerdown', 66, at(1_800, 70), true);
    touch('pointermove', 66, aside(at(1_800, 70), 100));
    expect(zoomInput.value).toBe(String(zoom));
    touch('pointerup', 66, aside(at(1_800, 70), 100));
    // A finger holding a note, never heard lifted: the next first finger
    // takes hold of a note of its own.
    touch('pointerdown', 67, at(1_100, 64), true);
    touch('pointerdown', 68, at(100, 60), true);
    touch('pointermove', 68, at(100, 57));
    touch('pointerup', 68, at(100, 57));
    expect(firstPitch()).toBe(57);

    // A note held and dragged is put back as it was, and the two fingers zoom.
    touch('pointerdown', 61, at(100, 57), true);
    touch('pointermove', 61, at(100, 55));
    touch('pointerdown', 62, aside(at(100, 55), 100));
    touch('pointermove', 62, aside(at(100, 55), 200));
    expect(zoomInput.value).toBe(String(zoom * 2));
    touch('pointerup', 62, aside(at(100, 55), 200));
    touch('pointerup', 61, at(100, 55));
    expect(firstPitch()).toBe(57);
    expect(sketches.find(sketch.id)?.noteCount).toBe(3);
    zoomedBack();

    // A box being drawn goes, choosing nothing, and the two fingers zoom.
    element<HTMLButtonElement>('roll-select').click();
    const chosenBefore = chosen();
    touch('pointerdown', 63, at(1_800, 60), true);
    touch('pointermove', 63, at(1_400, 63));
    expect(box.hidden).toBe(false);
    touch('pointerdown', 64, aside(at(1_400, 63), 100));
    expect(box.hidden).toBe(true);
    touch('pointermove', 64, aside(at(1_400, 63), 200));
    expect(zoomInput.value).toBe(String(zoom * 2));
    touch('pointerup', 64, aside(at(1_400, 63), 200));
    touch('pointerup', 63, at(1_400, 63));
    expect(chosen()).toEqual(chosenBefore);
    zoomedBack();
    element<HTMLButtonElement>('roll-select').click();

    // One of a pinch lifted and another put down: a pinch of the two down.
    touch('pointerdown', 73, at(1_800, 70), true);
    touch('pointerdown', 74, aside(at(1_800, 70), 100));
    touch('pointerup', 73, at(1_800, 70));
    touch('pointerdown', 75, aside(at(1_800, 70), 200));
    touch('pointermove', 75, aside(at(1_800, 70), 300));
    expect(zoomInput.value).toBe(String(zoom * 2));
    touch('pointerup', 75, aside(at(1_800, 70), 300));
    touch('pointerup', 74, aside(at(1_800, 70), 100));
    zoomedBack();
    // And a finger never heard lifted is not one of the next touch's pinch.
    touch('pointerdown', 76, at(1_800, 70), true);
    touch('pointerdown', 77, aside(at(1_800, 70), 100), true);
    touch('pointerdown', 78, aside(at(1_800, 70), 200));
    touch('pointermove', 78, aside(at(1_800, 70), 300));
    expect(zoomInput.value).toBe(String(zoom * 2));
  });

  it('makes a pinch of a second finger where the first was drawing the pedal, and draws none', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 60],
          [1_000, 64],
        ].flatMap(([atMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: atMs + 400, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Pinched on the pedal',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoomInput = element<HTMLInputElement>('roll-zoom');
    const zoom = Number(zoomInput.value);
    const along = (ms: number): number => (ms / 1000) * zoom;
    // Asked for each time, as the drawing is drawn again under the fingers.
    const onTheLane = (type: string, pointerId: number, clientX: number, isPrimary = false): void => {
      const lane = element('roll-body').querySelector('.roll__pedal') ?? element('roll-body');
      lane.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType: 'touch', isPrimary, clientX, clientY: 0 }));
    };

    onTheLane('pointerdown', 69, along(100), true);
    onTheLane('pointermove', 69, along(1_100));
    onTheLane('pointerdown', 70, along(1_100) + 100);
    onTheLane('pointermove', 70, along(1_100) + 200);
    expect(zoomInput.value).toBe(String(zoom * 2));
    onTheLane('pointerup', 70, along(1_100) + 200);
    onTheLane('pointerup', 69, along(1_100));
    expect(sketches.find(sketch.id)?.events.some((event) => event.kind === 'sustain')).toBe(false);
  });

  it('moves the drawing with Shift and the selection tool from wherever it goes down, the notes chosen kept', async () => {
    const { view, sketches, instrument } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 60],
          [500, 62],
        ].flatMap(([atMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: atMs + 400, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Two',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const highest = view.rollScene?.highest ?? 0;
    const scrolledDown =
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const at = (ms: number, midi: number): { clientX: number; clientY: number } => ({
      clientX: (ms / 1000) * zoom,
      clientY: (highest - midi + 0.5) * 13 - scrolledDown,
    });
    const body = element('roll-body');
    const box = element('roll-box');
    const notes = (): string =>
      JSON.stringify((view.rollScene?.notes ?? []).map((note) => [note.fromMs, highest - note.row, note.chosen === true]));
    const along = (): number =>
      Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0;
    const aFrameLater = async (): Promise<void> =>
      new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      });
    const shiftDrag = async (from: { clientX: number; clientY: number }, by: number): Promise<void> => {
      const init = { bubbles: true, pointerId: 84, pointerType: 'mouse', button: 0, shiftKey: true };
      const to = { clientX: from.clientX - by, clientY: from.clientY };
      body.dispatchEvent(new PointerEvent('pointerdown', { ...init, ...from }));
      body.dispatchEvent(new PointerEvent('pointermove', { ...init, ...to }));
      expect(box.hidden).toBe(true);
      body.dispatchEvent(new PointerEvent('pointerup', { ...init, ...to }));
      body.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true, ...to }));
      await aFrameLater();
    };

    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(100, 60) });
    element<HTMLButtonElement>('roll-select').click();
    const before = notes();
    instrument.played.length = 0;
    expect(before).toBe(JSON.stringify([[0, 60, true], [500, 62, false]]));

    // From a note that is not chosen: the drawing moves, the note does not,
    // and it is not added to the notes chosen.
    await shiftDrag(at(600, 62), 200);
    expect(along()).toBe(200);
    expect(notes()).toBe(before);
    // From the note chosen, and from empty space, the same.
    await shiftDrag(at(100, 60), 50);
    await shiftDrag(at(1_500, 67), 50);
    expect(along()).toBe(300);
    expect(notes()).toBe(before);
    expect(sketches.find(sketch.id)?.noteCount).toBe(2);
    // A hand holds nothing, so nothing it went down on was heard.
    expect(instrument.played).toEqual([]);
  });
});
