// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { theNotesOnTheClipboard, theClipboardTextOf } from '../../src/application/session/RunRoll.js';
import { createRig, tapTheDrawing, element, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('copying the notes of a sketch', () => {
  it('copies the notes held by a drag with Ctrl, leaving them where they were, and takes one out of the choice by a tap with it; and holds none shorter than the grid', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 400, 60],
          [0, 400, 64],
          [1_000, 1_400, 67],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Copies',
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
    const pointer = (type: string, where: { clientX: number; clientY: number }, more: PointerEventInit = {}): void => {
      body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 96, pointerType: 'mouse', button: 0, ...where, ...more }));
    };
    const drag = (from: { clientX: number; clientY: number }, to: { clientX: number; clientY: number }, more: PointerEventInit = {}): void => {
      pointer('pointerdown', from, more);
      pointer('pointermove', to, more);
      pointer('pointerup', to, more);
      body.dispatchEvent(new MouseEvent('click', { bubbles: true, ...to, ...more }));
    };
    const tap = (where: { clientX: number; clientY: number }, more: PointerEventInit = {}): void => {
      drag(where, where, more);
    };
    const notes = (): number[][] => {
      const events = sketches.find(sketch.id)?.events ?? [];
      return events
        .flatMap((event, index) => {
          if (event.kind !== 'noteOn') {
            return [];
          }
          const off = events.slice(index + 1).find((later) => later.kind === 'noteOff' && later.midi === event.midi);
          return [[event.midi, event.atMs, off?.atMs ?? -1]];
        })
        .sort(([a = 0, x = 0], [b = 0, y = 0]) => x - y || a - b);
    };
    const chosen = (): number[][] =>
      (view.rollScene?.notes ?? [])
        .filter((note) => note.chosen === true)
        .map((note) => [highest - note.row, note.fromMs])
        .sort(([a = 0, x = 0], [b = 0, y = 0]) => x - y || a - b);
    const original = notes();

    // A note not chosen, dragged with Ctrl: a copy of it goes where it is
    // dragged, on the beat, and is chosen; it stays where it was.
    drag(at(100, 60), at(1_100, 62), { ctrlKey: true });
    expect(notes()).toEqual([...original.slice(0, 2), [62, 1_000, 1_400], [67, 1_000, 1_400]]);
    expect(chosen()).toEqual([[62, 1_000]]);
    // One change, put back as one.
    element<HTMLButtonElement>('roll-undo').click();
    expect(notes()).toEqual(original);

    // Two chosen, dragged with Cmd from one of them: both copied, by as much.
    tap(at(100, 60));
    tap(at(100, 64), { shiftKey: true });
    expect(chosen()).toEqual([
      [60, 0],
      [64, 0],
    ]);
    drag(at(100, 64), at(2_100, 64), { metaKey: true });
    expect(notes()).toEqual([...original, [60, 2_000, 2_400], [64, 2_000, 2_400]]);
    expect(chosen()).toEqual([
      [60, 2_000],
      [64, 2_000],
    ]);

    // Tapped with Ctrl, one chosen is taken out of the choice, and one not
    // chosen added to it; nothing is copied.
    tap(at(2_100, 60), { ctrlKey: true });
    expect(chosen()).toEqual([[64, 2_000]]);
    tap(at(1_100, 67), { ctrlKey: true });
    expect(chosen()).toEqual([
      [67, 1_000],
      [64, 2_000],
    ]);
    expect(notes()).toHaveLength(5);

    // Its end dragged with Ctrl, a note is held longer, to the beat, not copied.
    tap(at(2_100, 64));
    drag(at(2_390, 64), at(2_980, 64), { ctrlKey: true });
    expect(notes()).toHaveLength(5);
    expect(notes().at(-1)).toEqual([64, 2_000, 3_000]);

    // Pulled back past where it begins, it ends on the first quarter of the
    // step of the grid after that, and is never a sliver off it; with Shift,
    // which puts an end anywhere, as short as a note can be heard.
    drag(at(2_990, 64), at(1_500, 64));
    expect(notes().at(-1)).toEqual([64, 2_000, 2_125]);
    drag(at(2_115, 64), at(1_500, 64), { shiftKey: true });
    expect(notes().at(-1)).toEqual([64, 2_000, 2_030]);
  });

  it('copies the chosen notes by Ctrl and an arrow: straight after them or before, up or down, past others of their pitch', async () => {
    const { view, sketches, instrument } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 400, 60],
          [500, 1_000, 64],
          // In the way of the second copy of the 60.
          [2_000, 2_400, 60],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Copies',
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
    const inOrder = ([one = 0, a = 0]: number[], [other = 0, b = 0]: number[]): number => one - other || a - b;
    const notes = (): number[][] => {
      const events = sketches.find(sketch.id)?.events ?? [];
      return events
        .flatMap((event, index) => {
          if (event.kind !== 'noteOn') {
            return [];
          }
          const off = events.slice(index + 1).find((later) => later.kind === 'noteOff' && later.midi === event.midi);
          return [[event.atMs, event.midi, off?.atMs ?? -1]];
        })
        .sort(inOrder);
    };
    const chosen = (): number[][] =>
      (view.rollScene?.notes ?? [])
        .filter((note) => note.chosen === true)
        .map((note) => [note.fromMs, (view.rollScene?.highest ?? 0) - note.row])
        .sort(inOrder);
    const key = (init: KeyboardEventInit): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      document.body.dispatchEvent(event);
      return event;
    };
    const original = [
      [0, 60, 400],
      [500, 64, 1_000],
      [2_000, 60, 2_400],
    ];

    // Nothing chosen, Ctrl+D is left to the browser.
    expect(key({ key: 'd', code: 'KeyD', ctrlKey: true }).defaultPrevented).toBe(false);
    // The first two chosen, Ctrl+D copies them straight after themselves,
    // from the first one's start to the last one's end, and chooses the copies.
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(100, 60) });
    tapTheDrawing({ pointerType: 'mouse', button: 0, shiftKey: true, ...at(600, 64) });
    expect(key({ key: 'd', code: 'KeyD', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(notes()).toEqual([...original, [1_000, 60, 1_400], [1_500, 64, 2_000]].sort(inOrder));
    expect(chosen()).toEqual([
      [1_000, 60],
      [1_500, 64],
    ]);
    // Again with Cmd and the right arrow: the 60 would go onto the other
    // 60, so the copies go on by as much again.
    key({ key: 'ArrowRight', metaKey: true });
    expect(chosen()).toEqual([
      [3_000, 60],
      [3_500, 64],
    ]);
    expect(notes()).toHaveLength(7);
    // Back before them every place is taken, and before the beginning there is none.
    const before = notes();
    expect(key({ key: 'ArrowLeft', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(notes()).toEqual(before);

    // An octave up with Shift, heard there; a semitone down without.
    instrument.played.length = 0;
    key({ key: 'ArrowUp', ctrlKey: true, shiftKey: true });
    expect(instrument.played.map((note) => note.midi)).toEqual([72, 76]);
    expect(chosen()).toEqual([
      [3_000, 72],
      [3_500, 76],
    ]);
    key({ key: 'ArrowDown', ctrlKey: true });
    expect(chosen()).toEqual([
      [3_000, 71],
      [3_500, 75],
    ]);
    expect(notes().filter(([down = 0]) => down >= 3_000)).toEqual([
      [3_000, 60, 3_400],
      [3_000, 71, 3_400],
      [3_000, 72, 3_400],
      [3_500, 64, 4_000],
      [3_500, 75, 4_000],
      [3_500, 76, 4_000],
    ]);
    // Each copy is one change, put back as one.
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(notes()).toHaveLength(9);
  });

  it('copies and cuts the chosen notes to the clipboard by Ctrl+C and Ctrl+X, and pastes them where the head is', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 400, 60],
          [500, 1_000, 64],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Clipboard',
      1,
    );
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
    try {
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
      const inOrder = ([one = 0, a = 0]: number[], [other = 0, b = 0]: number[]): number => one - other || a - b;
      const notes = (): number[][] => {
        const events = sketches.find(sketch.id)?.events ?? [];
        return events
          .flatMap((event, index) => {
            if (event.kind !== 'noteOn') {
              return [];
            }
            const off = events.slice(index + 1).find((later) => later.kind === 'noteOff' && later.midi === event.midi);
            return [[event.atMs, event.midi, off?.atMs ?? -1]];
          })
          .sort(inOrder);
      };
      const chosen = (): number[][] =>
        (view.rollScene?.notes ?? [])
          .filter((note) => note.chosen === true)
          .map((note) => [note.fromMs, (view.rollScene?.highest ?? 0) - note.row])
          .sort(inOrder);
      const key = (init: KeyboardEventInit): KeyboardEvent => {
        const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
        document.body.dispatchEvent(event);
        return event;
      };
      const paste = (text: string, on: Element = document.body): Event => {
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', {
          value: { getData: (type: string): string => (type === 'text/plain' ? text : '') },
        });
        on.dispatchEvent(event);
        return event;
      };
      const original = [
        [0, 60, 400],
        [500, 64, 1_000],
      ];

      // Nothing chosen, Ctrl+C is left to the browser.
      expect(key({ key: 'c', code: 'KeyC', ctrlKey: true }).defaultPrevented).toBe(false);
      expect(written).toEqual([]);
      // Both chosen, they are copied, and stay.
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(100, 60) });
      tapTheDrawing({ pointerType: 'mouse', button: 0, shiftKey: true, ...at(600, 64) });
      expect(key({ key: 'c', code: 'KeyC', metaKey: true }).defaultPrevented).toBe(true);
      expect(written.map((text) => theNotesOnTheClipboard(text))).toEqual([
        [
          { afterMs: 0, lengthMs: 400, midi: 60, velocity: 0.5 },
          { afterMs: 500, lengthMs: 500, midi: 64, velocity: 0.5 },
        ],
      ]);
      expect(notes()).toEqual(original);

      // With the head put at 3000, pasted from there, and chosen.
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(3_000, 50) });
      expect(paste(written[0] ?? '').defaultPrevented).toBe(true);
      expect(notes()).toEqual([...original, [3_000, 60, 3_400], [3_500, 64, 4_000]]);
      expect(chosen()).toEqual([
        [3_000, 60],
        [3_500, 64],
      ]);
      // Pasted again there, every note is over itself: nothing changes.
      expect(paste(written[0] ?? '').defaultPrevented).toBe(true);
      expect(notes()).toHaveLength(4);
      // One change, put back as one.
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      expect(notes()).toEqual(original);

      // Other text is the browser's; so is a paste into a field, or onto a sketch not being edited.
      expect(paste('C E G').defaultPrevented).toBe(false);
      const field = document.createElement('input');
      field.type = 'text';
      document.body.append(field);
      expect(paste(written[0] ?? '', field).defaultPrevented).toBe(false);
      field.remove();
      element<HTMLButtonElement>('roll-edit').click();
      expect(paste(written[0] ?? '').defaultPrevented).toBe(false);
      element<HTMLButtonElement>('roll-edit').click();
      expect(notes()).toEqual(original);

      // Ctrl+X copies the chosen and takes them out.
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(600, 64) });
      expect(key({ key: 'x', code: 'KeyX', ctrlKey: true }).defaultPrevented).toBe(true);
      expect(theNotesOnTheClipboard(written.at(-1) ?? '')).toEqual([{ afterMs: 0, lengthMs: 500, midi: 64, velocity: 0.5 }]);
      expect(notes()).toEqual([[0, 60, 400]]);
      // With no clipboard to cut to, a cut takes nothing out.
      Reflect.deleteProperty(window.navigator, 'clipboard');
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(100, 60) });
      key({ key: 'x', code: 'KeyX', ctrlKey: true });
      expect(notes()).toEqual([[0, 60, 400]]);
    } finally {
      Reflect.deleteProperty(window.navigator, 'clipboard');
    }
  });

  it('copies and pastes the chosen notes by the buttons over the drawing, from the notes copied here where the clipboard cannot say', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 400, 60],
          [500, 1_000, 64],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Fingers',
      1,
    );
    Reflect.deleteProperty(window.navigator, 'clipboard');
    try {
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
      const notes = (): number[][] => {
        const events = sketches.find(sketch.id)?.events ?? [];
        return events
          .flatMap((event, index) => {
            if (event.kind !== 'noteOn') {
              return [];
            }
            const off = events.slice(index + 1).find((later) => later.kind === 'noteOff' && later.midi === event.midi);
            return [[event.atMs, event.midi, off?.atMs ?? -1]];
          })
          .sort(([one = 0, a = 0], [other = 0, b = 0]) => one - other || a - b);
      };
      const original = [
        [0, 60, 400],
        [500, 64, 1_000],
      ];
      const copy = element<HTMLButtonElement>('roll-copy-chosen');
      const paste = element<HTMLButtonElement>('roll-paste');
      // Over the drawing, whether or not the chords are open; put by while listening.
      expect(element('roll-side').hidden).toBe(true);
      expect([copy.hidden, paste.hidden, copy.dataset['away'], paste.dataset['away']]).toEqual([false, false, undefined, undefined]);
      element<HTMLButtonElement>('roll-edit').click();
      expect([copy.dataset['away'], paste.dataset['away']]).toEqual(['true', 'true']);
      element<HTMLButtonElement>('roll-edit').click();
      const pasted = async (): Promise<void> => {
        paste.click();
        await Promise.resolve();
        await Promise.resolve();
      };
      const theClipboardSays = (readText: () => Promise<string>): void => {
        Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { readText } });
      };
      const undo = (): void => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', code: 'KeyZ', ctrlKey: true }));
      };

      // Nothing chosen, nothing to copy; nothing copied and no clipboard, nothing to paste.
      expect(copy.dataset['idle']).toBe('true');
      expect(copy.title).toContain('Choose one first');
      expect(paste.dataset['idle']).toBe('true');
      expect(paste.title).toContain('Copy notes or a change first');
      await pasted();
      expect(notes()).toEqual(original);

      // Copied here, pasted where the cursor is, and chosen.
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(600, 64) });
      expect(copy.dataset['idle']).toBeUndefined();
      copy.click();
      expect(paste.dataset['idle']).toBeUndefined();
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(3_000, 50) });
      await pasted();
      expect(notes()).toEqual([...original, [3_000, 64, 3_500]]);
      expect((view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs)).toEqual([3_000]);
      undo();

      // Notes on the clipboard are pasted before the ones copied here.
      theClipboardSays(() => Promise.resolve(theClipboardTextOf([{ afterMs: 0, lengthMs: 250, midi: 72, velocity: 0.5 }])));
      expect(paste.dataset['idle']).toBeUndefined();
      await pasted();
      expect(notes()).toEqual([...original, [3_000, 72, 3_250]]);
      undo();
      // Anything else there, or a clipboard that will not be read, and they are.
      for (const readText of [() => Promise.resolve('C E G'), () => Promise.reject(new Error('refused'))]) {
        theClipboardSays(readText);
        await pasted();
        expect(notes()).toEqual([...original, [3_000, 64, 3_500]]);
        undo();
      }
      expect(notes()).toEqual(original);
    } finally {
      Reflect.deleteProperty(window.navigator, 'clipboard');
    }
  });

  it('copies across nothing a key still down at the end follows on from', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn', atMs: 0, midi: 64, velocity: 0.5 },
          { kind: 'noteOff', atMs: 400, midi: 64 },
          { kind: 'noteOn', atMs: 500, midi: 60, velocity: 0.5 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Held',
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
    const key = (init: KeyboardEventInit): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    };
    const across = (): void => {
      key({ key: 'ArrowRight', ctrlKey: true });
      key({ key: 'ArrowLeft', ctrlKey: true });
    };

    // With another, the one held is over its copy wherever that goes.
    key({ key: 'a', code: 'KeyA', ctrlKey: true });
    across();
    expect(sketches.find(sketch.id)?.events).toHaveLength(3);
    // Alone, it has no length to go on from.
    clock.advance(1_000);
    tapTheDrawing({
      pointerType: 'mouse',
      button: 0,
      clientX: 0.6 * zoom,
      clientY: (highest - 60 + 0.5) * 13 - scrolledDown,
    });
    expect(view.rollScene?.notes.filter((note) => note.chosen === true).map((note) => note.fromMs)).toEqual([500]);
    across();
    expect(sketches.find(sketch.id)?.events).toHaveLength(3);
    // Up or down it is copied all the same.
    key({ key: 'ArrowUp', ctrlKey: true });
    expect(sketches.find(sketch.id)?.events).toHaveLength(4);
  });
});
