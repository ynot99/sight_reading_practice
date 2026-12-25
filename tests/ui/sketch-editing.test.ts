// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { rollOfTheTake, theKeysOfTheTake } from '../../src/application/session/RunRoll.js';
import { DYNAMIC_VELOCITY } from '../../src/domain/model/Exercise.js';
import {
  createRig,
  tapTheDrawing,
  element,
  frameButton,
  headAt,
  rowButton,
  editTheSketch,
  onAFreshPage,
  holdTheMetronome,
} from '../support/theView.js';
import { lendTheDrawingASize, wheel, aFrame } from '../support/theDrawing.js';

onAFreshPage();

describe('editing the notes of a sketch', () => {
  it('moves a note shorter than a beat on the grid its length fits, by a drag and by an arrow, and pulls either end into a step by its parts', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    // A quaver at 120, a beat of 500 ms, and a crotchet after it.
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 250, midi: 60 },
          { kind: 'noteOn' as const, atMs: 1_000, midi: 64, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 1_500, midi: 64 },
        ],
        beats: [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Quavers',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const body = element('roll-body');
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const highest = view.rollScene?.highest ?? 0;
    const scrolledDown =
      Number.parseFloat(body.querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0') || 0;
    const at = (ms: number, midi: number): { clientX: number; clientY: number } => ({
      clientX: (ms / 1000) * zoom,
      clientY: (highest - midi + 0.5) * 13 - scrolledDown,
    });
    const drag = (from: { clientX: number; clientY: number }, to: { clientX: number; clientY: number }): void => {
      clock.advance(1_000);
      for (const [type, where] of [['pointerdown', from], ['pointermove', to], ['pointerup', to]] as const) {
        body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 93, pointerType: 'mouse', button: 0, ...where }));
      }
      body.dispatchEvent(new MouseEvent('click', { bubbles: true, ...to }));
    };
    const begun = (midi: number): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' && event.midi === midi ? [event.atMs] : []));
    const arrow = (key: string): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }));
    };

    // The quaver dragged three tenths of a beat on: to the half beat, before the beat.
    drag(at(125, 60), at(275, 60));
    expect(begun(60)).toEqual([250]);
    // By an arrow, a half beat at a time either way.
    arrow('ArrowRight');
    expect(begun(60)).toEqual([500]);
    arrow('ArrowLeft');
    expect(begun(60)).toEqual([250]);
    arrow('ArrowLeft');
    expect(begun(60)).toEqual([0]);
    // Its end pulled into the next beat: to the third of it nearest, short of the beat.
    const ended = (midi: number): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOff' && event.midi === midi ? [event.atMs] : []));
    drag({ ...at(250, 60), clientX: at(250, 60).clientX - 2 }, { ...at(330, 60), clientX: at(330, 60).clientX - 2 });
    expect(ended(60)).toEqual([333]);
    // The crotchet, dragged as far, stays on the beat; by an arrow, a beat at a time.
    drag(at(1_250, 64), at(1_400, 64));
    expect(begun(64)).toEqual([1_000]);
    // Its start pulled into its last beat: to the third of it nearest.
    drag({ ...at(1_000, 64), clientX: at(1_000, 64).clientX + 2 }, { ...at(1_300, 64), clientX: at(1_300, 64).clientX + 2 });
    expect([begun(64), ended(64)]).toEqual([[1_333], [1_500]]);
  });

  it('sounds a note of a sketch while it is held, at each pitch it is dragged to, and one written for as long as it is', async () => {
    const { view, sketches, instrument, clock } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          { kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.25 },
          { kind: 'noteOff', atMs: 400, midi: 60 },
          { kind: 'noteOn', atMs: 500, midi: 64, velocity: 0.75 },
          { kind: 'noteOff', atMs: 900, midi: 64 },
        ],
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
    const press = (type: string, where: { clientX: number; clientY: number }): void => {
      element('roll-body').dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 61, pointerType: 'mouse', button: 0, ...where }));
    };
    const heard = (): (number | undefined)[][] => instrument.played.map((note) => [note.midi, note.velocity, note.atMs]);
    const ended = (): (number | undefined)[][] => instrument.stopped.map((note) => [note.midi, note.atMs]);

    // Held, it sounds as loud as it was struck, and goes on sounding.
    press('pointerdown', at(100, 60));
    expect(heard()).toEqual([[60, 0.25, undefined]]);
    expect(ended()).toEqual([]);
    // Dragged up a row, the new pitch; along its row, nothing new.
    press('pointermove', { clientX: at(100, 60).clientX, clientY: at(100, 61).clientY });
    expect(heard()).toEqual([
      [60, 0.25, undefined],
      [61, 0.25, undefined],
    ]);
    expect(ended()).toEqual([[60, undefined]]);
    press('pointermove', { clientX: at(300, 60).clientX, clientY: at(100, 61).clientY });
    expect(heard()).toHaveLength(2);
    // Let go of, silent.
    press('pointerup', { clientX: at(300, 60).clientX, clientY: at(100, 61).clientY });
    expect(ended()).toEqual([
      [60, undefined],
      [61, undefined],
    ]);

    // A tap on a note sounds it, and lets it go.
    instrument.played.length = 0;
    instrument.stopped.length = 0;
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(600, 64) });
    expect(heard()).toEqual([[64, 0.75, undefined]]);
    expect(ended()).toEqual([[64, undefined]]);
    // Taken away rather than let go of, silent too.
    press('pointerdown', at(600, 64));
    press('pointercancel', at(600, 64));
    expect(ended()).toEqual([
      [64, undefined],
      [64, undefined],
    ]);

    // A note written where there was none: its key heard while the mouse is
    // down on the row, and at the second click the note, as loud as the
    // flag over it says, for the beat it is long.
    instrument.played.length = 0;
    instrument.stopped.length = 0;
    const now = clock.now();
    press('pointerdown', at(1_600, 67));
    expect(heard()).toEqual([[67, DYNAMIC_VELOCITY.mf, undefined]]);
    expect(ended()).toEqual([]);
    press('pointerup', at(1_600, 67));
    element('roll-body').dispatchEvent(new MouseEvent('click', { bubbles: true, ...at(1_600, 67) }));
    expect(heard()).toEqual([[67, DYNAMIC_VELOCITY.mf, undefined]]);
    expect(ended()).toEqual([[67, undefined]]);
    instrument.played.length = 0;
    instrument.stopped.length = 0;
    press('pointerdown', at(1_600, 67));
    press('pointerup', at(1_600, 67));
    element('roll-body').dispatchEvent(new MouseEvent('click', { bubbles: true, ...at(1_600, 67) }));
    expect(heard()).toEqual([
      [67, DYNAMIC_VELOCITY.mf, undefined],
      [67, DYNAMIC_VELOCITY.mf, now],
    ]);
    expect(ended()).toEqual([
      [67, undefined],
      [67, now + 500],
    ]);

    // A drag over empty space moves the drawing, and lets go of the key as it begins to.
    instrument.played.length = 0;
    instrument.stopped.length = 0;
    press('pointerdown', at(2_500, 70));
    expect(heard()).toEqual([[70, DYNAMIC_VELOCITY.mf, undefined]]);
    press('pointermove', at(2_000, 72));
    expect(ended()).toEqual([[70, undefined]]);
    press('pointerup', at(2_000, 72));
    expect(heard()).toHaveLength(1);
    expect(ended()).toHaveLength(1);
  });

  it('strikes each pitch once among the chosen notes heard together, as hard as the hardest of it', async () => {
    const { view, sketches, instrument } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          [0, 60, 0.5],
          [500, 64, 0.5],
          [1_000, 60, 0.75],
          [1_500, 60, 0.25],
        ].flatMap(([atMs = 0, midi = 0, velocity = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity },
          { kind: 'noteOff' as const, atMs: atMs + 400, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Twice',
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
    const press = (type: string, where: { clientX: number; clientY: number }): void => {
      element('roll-body').dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 62, pointerType: 'mouse', button: 0, ...where }));
    };
    const inOrder = ([one = 0]: (number | undefined)[], [other = 0]: (number | undefined)[]): number => one - other;
    const heard = (): (number | undefined)[][] => instrument.played.map((note) => [note.midi, note.velocity]).sort(inOrder);
    const ended = (): (number | undefined)[][] => instrument.stopped.map((note) => [note.midi]).sort(inOrder);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a', code: 'KeyA', ctrlKey: true }));
    instrument.played.length = 0;

    // Held, the three Cs are one C, as hard as the hardest - neither the first nor the last.
    press('pointerdown', at(100, 60));
    expect(heard()).toEqual([
      [60, 0.75],
      [64, 0.5],
    ]);
    // Taken up a row, each pitch let go of once and struck once higher.
    press('pointermove', { clientX: at(100, 60).clientX, clientY: at(100, 61).clientY });
    expect(heard()).toEqual([
      [60, 0.75],
      [61, 0.75],
      [64, 0.5],
      [65, 0.5],
    ]);
    expect(ended()).toEqual([[60], [64]]);
    press('pointerup', { clientX: at(100, 60).clientX, clientY: at(100, 61).clientY });
    expect(ended()).toEqual([[60], [61], [64], [65]]);

    // Stepped up by an arrow, the same.
    instrument.played.length = 0;
    instrument.stopped.length = 0;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowUp' }));
    expect(heard()).toEqual([
      [62, 0.75],
      [66, 0.5],
    ]);
    expect(ended()).toEqual([[62], [66]]);
  });

  it('lights a note as it is pressed, sounds every note a press would move, and takes a note out by two taps or the right button', async () => {
    const { view, sketches, instrument, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 60, 0.25],
          [500, 62, 0.5],
          [1_000, 64, 0.75],
        ].flatMap(([atMs = 0, midi = 0, velocity = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity },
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
    const scrolledDown =
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const at = (ms: number, midi: number): { clientX: number; clientY: number } => ({
      clientX: (ms / 1000) * zoom,
      clientY: (highest - midi + 0.5) * 13 - scrolledDown,
    });
    const press = (type: string, where: { clientX: number; clientY: number }, keys: PointerEventInit = {}): void => {
      element('roll-body').dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 71, pointerType: 'mouse', button: 0, ...where, ...keys }),
      );
    };
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    const sounding = (): (number | undefined)[][] => instrument.played.map((note) => [note.midi, note.velocity]);
    const silenced = (): number[] => instrument.stopped.map((note) => note.midi);
    const fresh = (): void => {
      instrument.played.length = 0;
      instrument.stopped.length = 0;
    };

    // Pressed, a note is chosen alone at once, lit while it is held.
    press('pointerdown', at(100, 60));
    expect(chosen()).toEqual([0]);
    press('pointerup', at(100, 60));
    expect(chosen()).toEqual([0]);
    // With Shift, added as it is pressed, and not taken out again on letting go.
    press('pointerdown', at(600, 62), { shiftKey: true });
    expect(chosen()).toEqual([0, 500]);
    press('pointerup', at(600, 62), { shiftKey: true });
    expect(chosen()).toEqual([0, 500]);

    // Pressed among others chosen, they all stay chosen, and all sound.
    fresh();
    press('pointerdown', at(100, 60));
    expect(chosen()).toEqual([0, 500]);
    expect(sounding()).toEqual([
      [60, 0.25],
      [62, 0.5],
    ]);
    // Dragged a row up, all fall silent and sound a semitone higher.
    press('pointermove', { clientX: at(100, 60).clientX, clientY: at(100, 61).clientY });
    expect(silenced()).toEqual([60, 62]);
    expect(sounding().slice(2)).toEqual([
      [61, 0.25],
      [63, 0.5],
    ]);
    // Taken away, every one is silent and nothing moved.
    press('pointercancel', { clientX: at(100, 60).clientX, clientY: at(100, 61).clientY });
    expect(silenced()).toEqual([60, 62, 61, 63]);
    // Let go of without moving, the one pressed is chosen alone.
    press('pointerdown', at(100, 60));
    press('pointerup', at(100, 60));
    expect(chosen()).toEqual([0]);

    // Two taps on a note take it out, and only that one; put back as one change.
    const count = (): number => sketches.find(sketch.id)?.noteCount ?? -1;
    const tap = (where: { clientX: number; clientY: number }, keys: PointerEventInit = {}): void => {
      press('pointerdown', where, keys);
      press('pointerup', where, keys);
    };
    clock.advance(1_000);
    tap(at(1_100, 64));
    expect(count()).toBe(3);
    tap(at(1_100, 64));
    expect(count()).toBe(2);
    expect(view.rollScene?.notes.map((note) => note.fromMs)).toEqual([0, 500]);
    element<HTMLButtonElement>('roll-undo').click();
    expect(count()).toBe(3);
    // Two taps far apart in time, or with Shift held, are two taps.
    tap(at(1_100, 64));
    clock.advance(401);
    tap(at(1_100, 64));
    expect(count()).toBe(3);
    tap(at(1_100, 64), { shiftKey: true });
    tap(at(1_100, 64), { shiftKey: true });
    expect(count()).toBe(3);
    // The right button takes one out at once, and is no menu there.
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...at(1_100, 64) });
    element('roll-body').dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    expect(count()).toBe(2);
    element<HTMLButtonElement>('roll-undo').click();
    expect(count()).toBe(3);
    // Where there is no note, the menu is the browser's.
    const elsewhere = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...at(2_500, 70) });
    element('roll-body').dispatchEvent(elsewhere);
    expect(elsewhere.defaultPrevented).toBe(false);
    clock.advance(1_000);
    // Taken out of the choice as it is pressed with Shift, a note dragged is moved alone.
    press('pointerdown', at(100, 60));
    press('pointerup', at(100, 60));
    press('pointerdown', at(600, 62), { shiftKey: true });
    press('pointerup', at(600, 62), { shiftKey: true });
    expect(chosen()).toEqual([0, 500]);
    press('pointerdown', at(600, 62), { shiftKey: true });
    expect(chosen()).toEqual([0]);
    press('pointermove', { clientX: at(1_100, 62).clientX, clientY: at(600, 62).clientY }, { shiftKey: true });
    press('pointerup', { clientX: at(1_100, 62).clientX, clientY: at(600, 62).clientY }, { shiftKey: true });
    expect(
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [[event.midi, event.atMs]] : [])),
    ).toEqual([
      [60, 0],
      [62, 1_000],
      [64, 1_000],
    ]);
    element<HTMLButtonElement>('roll-undo').click();
    // Listening, two taps and the right button take nothing out.
    element<HTMLButtonElement>('roll-edit').click();
    clock.advance(1_000);
    tap(at(1_100, 64));
    tap(at(1_100, 64));
    const listening = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...at(1_100, 64) });
    element('roll-body').dispatchEvent(listening);
    expect(listening.defaultPrevented).toBe(false);
    expect(count()).toBe(3);
  });

  it('edits as an editor does: a tap puts the marker, two write a note, the right button takes one out, the middle one moves the drawing', async () => {
    const { view, sketches, instrument, clock } = createRig();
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
    const count = (): number => sketches.find(sketch.id)?.noteCount ?? -1;
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    const click = (where: { clientX: number; clientY: number }, init: PointerEventInit = {}): void => {
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...where, ...init });
    };
    const aFrameLater = async (): Promise<void> =>
      new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      });
    const along = (): number =>
      Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0;

    // A click where there is no note puts the marker there, on the beat, and
    // lets go of what was chosen.
    click(at(100, 60));
    expect(chosen()).toEqual([0]);
    clock.advance(1_000);
    click(at(1_480, 67));
    expect(headAt(body)).toBe('1.500');
    expect(chosen()).toEqual([]);
    expect(count()).toBe(2);
    // Two near enough each other write a note; two apart are two clicks.
    click(at(1_480, 67));
    expect(count()).toBe(3);
    element<HTMLButtonElement>('roll-undo').click();
    // And leave the marker where it was before them: a click alone moves it.
    clock.advance(1_000);
    click(at(980, 69));
    expect(headAt(body)).toBe('1.000');
    clock.advance(1_000);
    click(at(2_480, 69));
    expect(headAt(body)).toBe('2.500');
    click(at(2_480, 69));
    expect(count()).toBe(3);
    expect(headAt(body)).toBe('1.000');
    element<HTMLButtonElement>('roll-undo').click();
    clock.advance(1_000);
    click(at(1_480, 67));
    click({ clientX: at(1_480, 67).clientX + 13, clientY: at(1_480, 67).clientY });
    expect(count()).toBe(2);
    // A click on a note and one just past its end on nothing, eleven pixels
    // apart, make no pair either way.
    clock.advance(1_000);
    click(at(390, 60));
    click(at(470, 60));
    expect(count()).toBe(2);
    clock.advance(1_000);
    click(at(470, 60));
    click(at(390, 60));
    expect(count()).toBe(2);
    expect(chosen()).toEqual([0]);

    // The right button takes hold of nothing as it goes down, and sounds nothing.
    clock.advance(1_000);
    instrument.played.length = 0;
    const right = { bubbles: true, cancelable: true, pointerId: 81, pointerType: 'mouse', button: 2 };
    body.dispatchEvent(new PointerEvent('pointerdown', { ...right, ...at(600, 62) }));
    body.dispatchEvent(new PointerEvent('pointerup', { ...right, ...at(600, 62) }));
    expect(chosen()).toEqual([0]);
    expect(instrument.played).toEqual([]);

    // The middle button moves the drawing from wherever it goes down, a note
    // included, with either tool, and keeps the page from scrolling by it.
    element<HTMLButtonElement>('roll-select').click();
    const middle = { bubbles: true, cancelable: true, pointerId: 82, pointerType: 'mouse', button: 1 };
    const down = new PointerEvent('pointerdown', { ...middle, ...at(600, 62) });
    body.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(chosen()).toEqual([0]);
    body.dispatchEvent(new PointerEvent('pointermove', { ...middle, clientX: at(600, 62).clientX - 200, clientY: at(600, 62).clientY }));
    body.dispatchEvent(new PointerEvent('pointerup', { ...middle, clientX: at(600, 62).clientX - 200, clientY: at(600, 62).clientY }));
    await aFrameLater();
    expect(along()).toBe(200);
    element<HTMLButtonElement>('roll-select').click();
    // And with the pencil, the left one does from empty space - stopping
    // where it is let go of, however fast it went: a mouse throws nothing.
    const left = { bubbles: true, pointerId: 83, pointerType: 'mouse', button: 0 };
    const atMoment = (type: string, clientX: number, timeStamp: number): void => {
      const event = new PointerEvent(type, { ...left, clientX, clientY: 20 });
      Object.defineProperty(event, 'timeStamp', { value: timeStamp });
      body.dispatchEvent(event);
    };
    atMoment('pointerdown', 600, 1_000);
    atMoment('pointermove', 550, 1_010);
    atMoment('pointermove', 500, 1_020);
    atMoment('pointerup', 500, 1_020);
    await aFrameLater();
    await aFrameLater();
    expect(along()).toBe(300);
    expect(count()).toBe(2);
  });

  it('edits by the keys: all chosen, let go of, moved by the grid and by pitch, undone and redone, and back to the marker', async () => {
    const { view, runtime, sketches, instrument, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 60],
          [500, 62],
          [1_000, 100],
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
    const key = (init: KeyboardEventInit, on: EventTarget = document.body): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      on.dispatchEvent(event);
      return event;
    };
    const struck = (): number[][] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [[event.midi, event.atMs]] : []));
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    // The note being moved: neither the one left at 60 nor the one at the top.
    const moving = (): number[] | undefined => struck().find(([midi]) => midi !== 60 && (midi ?? 0) < 90);
    const top = (): number[] | undefined => struck().find(([midi]) => (midi ?? 0) >= 90);
    const choose = (ms: number, midi: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(ms, midi) });
    };

    // Nothing chosen, an arrow is left to the page.
    expect(key({ key: 'ArrowRight' }).defaultPrevented).toBe(false);
    // Ctrl+A chooses every note, and Escape lets go of them, the sheet staying.
    expect(key({ key: 'a', code: 'KeyA', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(chosen()).toEqual([0, 500, 1_000]);
    expect(key({ key: 'Escape' }).defaultPrevented).toBe(true);
    expect(chosen()).toEqual([]);
    expect(element('sheet-roll').hidden).toBe(false);

    // Across, a line of the grid at a time, and no further than its first.
    choose(600, 62);
    key({ key: 'ArrowRight' });
    expect(moving()).toEqual([62, 1_000]);
    key({ key: 'ArrowLeft' });
    key({ key: 'ArrowLeft' });
    expect(moving()).toEqual([62, 0]);
    expect(chosen()).toEqual([0]);
    const before = struck();
    key({ key: 'ArrowLeft' });
    expect(struck()).toEqual(before);
    // Up a semitone, heard there; with Shift an octave.
    instrument.played.length = 0;
    instrument.stopped.length = 0;
    const now = clock.now();
    key({ key: 'ArrowUp' });
    expect(instrument.played.map((note) => [note.midi, note.atMs])).toEqual([[63, now]]);
    expect(instrument.stopped.map((note) => [note.midi, note.atMs])).toEqual([[63, now + 300]]);
    key({ key: 'ArrowUp', shiftKey: true });
    expect(moving()).toEqual([75, 0]);
    key({ key: 'ArrowDown', shiftKey: true });
    key({ key: 'ArrowDown' });
    expect(moving()).toEqual([62, 0]);
    // Not off the keyboard: a note at 100 goes up a semitone, not an octave.
    choose(1_100, 100);
    key({ key: 'ArrowUp', shiftKey: true });
    expect(top()).toEqual([100, 1_000]);
    key({ key: 'ArrowUp' });
    expect(top()).toEqual([101, 1_000]);
    // With Alt held, or a list holding the focus, an arrow is not the editor's.
    expect(key({ key: 'ArrowUp', altKey: true }).defaultPrevented).toBe(false);
    expect(key({ key: 'ArrowUp' }, element('roll-key')).defaultPrevented).toBe(false);
    expect(key({ key: 'ArrowUp' }, element('roll-velocity-level')).defaultPrevented).toBe(false);
    expect(top()).toEqual([101, 1_000]);

    // Undone with Ctrl+Z, done again with Ctrl+Shift+Z or Ctrl+Y, until something else is done.
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(top()).toEqual([100, 1_000]);
    key({ key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    expect(top()).toEqual([101, 1_000]);
    // Two back, the step down to 62 before it too; and forward again one at a time.
    key({ key: 'z', code: 'KeyZ', metaKey: true });
    key({ key: 'z', code: 'KeyZ', metaKey: true });
    expect([top(), moving()]).toEqual([
      [100, 1_000],
      [63, 0],
    ]);
    key({ key: 'y', code: 'KeyY', ctrlKey: true });
    expect([top(), moving()]).toEqual([
      [100, 1_000],
      [62, 0],
    ]);
    key({ key: 'y', code: 'KeyY', ctrlKey: true });
    expect(top()).toEqual([101, 1_000]);
    choose(1_100, 101);
    key({ key: 'ArrowDown' });
    key({ key: 'y', code: 'KeyY', ctrlKey: true });
    expect(top()).toEqual([100, 1_000]);

    // Shift held as a note is dragged, it goes exactly where the pointer takes it.
    const drag = { bubbles: true, pointerId: 91, pointerType: 'mouse', button: 0 };
    const body = element('roll-body');
    const from = at(100, 60);
    body.dispatchEvent(new PointerEvent('pointerdown', { ...drag, ...from }));
    body.dispatchEvent(new PointerEvent('pointermove', { ...drag, shiftKey: true, clientX: from.clientX + 0.15 * zoom, clientY: from.clientY }));
    body.dispatchEvent(new PointerEvent('pointerup', { ...drag, shiftKey: true, clientX: from.clientX + 0.15 * zoom, clientY: from.clientY }));
    expect(struck().find(([midi]) => midi === 60)).toEqual([60, 150]);
    // And so does its end.
    const end = at(540, 60);
    body.dispatchEvent(new PointerEvent('pointerdown', { ...drag, ...end }));
    body.dispatchEvent(new PointerEvent('pointermove', { ...drag, shiftKey: true, clientX: end.clientX + 0.13 * zoom, clientY: end.clientY }));
    body.dispatchEvent(new PointerEvent('pointerup', { ...drag, shiftKey: true, clientX: end.clientX + 0.13 * zoom, clientY: end.clientY }));
    expect(sketches.find(sketch.id)?.events.find((event) => event.kind === 'noteOff' && event.midi === 60)?.atMs).toBe(680);

    // Shift+Space goes back to the marker, a playback going stopped.
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(1_480, 70) });
    expect(headAt(body)).toBe('1.500');
    element<HTMLButtonElement>('roll-play').click();
    expect(runtime.takePlayer.playing).not.toBeNull();
    expect(element('roll-play').title).toBe('Pause (Space)');
    expect(key({ key: ' ', code: 'Space', shiftKey: true }).defaultPrevented).toBe(true);
    expect(runtime.takePlayer.playing).toBeNull();
    expect(headAt(body)).toBe('1.500');

    // On a Mac or an iPad, the titles name the command key by its sign.
    const platform = Object.getOwnPropertyDescriptor(Navigator.prototype, 'platform');
    Object.defineProperty(Navigator.prototype, 'platform', { configurable: true, get: () => 'MacIntel' });
    try {
      key({ key: 'a', code: 'KeyA', metaKey: true });
      expect(element('roll-undo').title).toBe('Put back the last change (⌘Z; again with Shift)');
    } finally {
      if (platform !== undefined) {
        Object.defineProperty(Navigator.prototype, 'platform', platform);
      }
    }

    // Escape lets go first, and with nothing chosen shuts the sheet.
    key({ key: 'Escape' });
    expect(chosen()).toEqual([]);
    key({ key: 'Escape' });
    expect(element('sheet-roll').hidden).toBe(true);
  });

  it('scrolls to what an undo or a redo changed where none of it is on the screen, and nowhere where some is', async () => {
    // A hundred pixels of the drawing on the screen: the note at the start
    // is on it, the one ten seconds in is far off it. One more past it, so
    // the drawing is as long without that one. Begun two seconds into its
    // clock, so the drawing's nought is not the clock's.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      const { view, sketches, clock } = createRig();
      await view.initialize();
      const sketch = sketches.begin(
        {
          events: [2_000, 12_000, 22_000].flatMap((atMs) => [
            { kind: 'noteOn' as const, atMs, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: atMs + 400, midi: 60 },
          ]),
          beats: [2_000, 2_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Keys',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const far = (10_000 / 1000) * zoom;
      const scrolledAlong = (): number =>
        (Number.parseFloat(/translateX\((-?[\d.]+)%\)/.exec(element('roll-map-window').style.transform)?.[1] ?? 'NaN') / 100) *
        100;
      const scrolledDown = (): number =>
        Number.parseFloat(
          element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
        ) || 0;
      const key = (init: KeyboardEventInit): void => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      };
      const struck = (): number[] =>
        (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [event.atMs] : []));

      // Scrolled to the far note, it is taken out there.
      wheel(far - 50);
      await aFrame();
      expect(scrolledAlong()).toBeCloseTo(far - 50, 3);
      clock.advance(1_000);
      tapTheDrawing({
        pointerType: 'mouse',
        button: 0,
        clientX: 55,
        clientY: ((view.rollScene?.highest ?? 0) - 60 + 0.5) * 13 - scrolledDown(),
      });
      key({ key: 'Delete' });
      expect(struck()).toEqual([2_000, 22_000]);

      // Back at the start, the undo puts it back out of sight: the drawing
      // goes to it, a tenth of the screen in.
      wheel(-far);
      await aFrame();
      expect(scrolledAlong()).toBe(0);
      const down = scrolledDown();
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      await aFrame();
      expect(struck()).toEqual([2_000, 12_000, 22_000]);
      expect(scrolledAlong()).toBeCloseTo(far - 10, 3);
      expect(scrolledDown()).toBe(down);

      // Taken out again by the redo, it is on the screen: nothing moves.
      key({ key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
      await aFrame();
      expect(struck()).toEqual([2_000, 22_000]);
      expect(scrolledAlong()).toBeCloseTo(far - 10, 3);

      // Put back and taken out by a redo from the start, the drawing goes
      // to it as it did for the undo.
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      wheel(-far);
      await aFrame();
      expect(scrolledAlong()).toBe(0);
      key({ key: 'y', code: 'KeyY', ctrlKey: true });
      await aFrame();
      expect(struck()).toEqual([2_000, 22_000]);
      expect(scrolledAlong()).toBeCloseTo(far - 10, 3);
    } finally {
      giveBack();
    }
    // Its own time allowed: it opens the editor over the sketch written
    // down, and paints a drawing given a size at every step - measured from
    // 1.6 to 5.8 s on one machine in one day, by how busy it was.
  }, 20_000);

  it('writes a note in the cell of the grid it is tapped in, never on or over another of its pitch', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          // On the third beat, and one off the grid across the fifth and sixth.
          [1_000, 1_500, 62],
          [2_250, 2_750, 64],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Cells',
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
    const twice = (ms: number, midi: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(ms, midi) });
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(ms, midi) });
    };
    const of = (midi: number): number[][] => {
      const events = sketches.find(sketch.id)?.events ?? [];
      return events.flatMap((event, index) => {
        if (event.kind !== 'noteOn' || event.midi !== midi) {
          return [];
        }
        const off = events.slice(index + 1).find((later) => later.kind === 'noteOff' && later.midi === midi);
        return [[event.atMs, off?.atMs ?? -1]];
      });
    };

    // Just before a note, in the cell before its beat: the cell, not the note's beat.
    twice(900, 62);
    expect(of(62)).toEqual([
      [500, 1_000],
      [1_000, 1_500],
    ]);
    // Again and again there, nothing more: the place is taken.
    twice(900, 62);
    twice(700, 62);
    expect(of(62)).toHaveLength(2);
    // In a cell another of its pitch begins partway through, cut short where that one begins.
    twice(2_100, 64);
    expect(of(64)).toEqual([
      [2_000, 2_250],
      [2_250, 2_750],
    ]);
    // In the cell that one reaches into, nothing: its start would be inside it.
    twice(2_900, 64);
    expect(of(64)).toEqual([
      [2_000, 2_250],
      [2_250, 2_750],
    ]);
    // On another pitch the same cell is free.
    twice(900, 63);
    expect(of(63)).toEqual([[500, 1_000]]);
  });

  it('moves a note neither by a drag nor by an arrow over another of its pitch', async () => {
    const { view, sketches, clock, instrument } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 400, 62],
          [1_000, 1_500, 62],
          [1_000, 1_500, 63],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Over',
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
    const pointer = (type: string, where: { clientX: number; clientY: number }): void => {
      body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 95, pointerType: 'mouse', button: 0, ...where }));
    };
    const notes = (): number[][] => {
      const events = sketches.find(sketch.id)?.events ?? [];
      return events.flatMap((event, index) => {
        if (event.kind !== 'noteOn') {
          return [];
        }
        const off = events.slice(index + 1).find((later) => later.kind === 'noteOff' && later.midi === event.midi);
        return [[event.midi, event.atMs, off?.atMs ?? -1]];
      });
    };
    const key = (init: KeyboardEventInit): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    };

    // Dragged onto the other of its pitch, it stays where it last fitted.
    pointer('pointerdown', at(100, 62));
    pointer('pointermove', at(600, 62));
    pointer('pointermove', at(1_100, 62));
    pointer('pointerup', at(1_100, 62));
    expect(notes()).toEqual([
      [62, 500, 900],
      [62, 1_000, 1_500],
      [63, 1_000, 1_500],
    ]);
    // Dragged on past it, it goes where it fits again.
    clock.advance(1_000);
    pointer('pointerdown', at(600, 62));
    pointer('pointermove', at(1_100, 62));
    pointer('pointermove', at(1_600, 62));
    pointer('pointerup', at(1_600, 62));
    expect(notes()[2]).toEqual([62, 1_500, 1_900]);
    element<HTMLButtonElement>('roll-undo').click();
    // Held longer into it, it stops short of it.
    clock.advance(1_000);
    pointer('pointerdown', at(890, 62));
    pointer('pointermove', at(990, 62));
    pointer('pointermove', at(1_390, 62));
    pointer('pointerup', at(1_390, 62));
    expect(notes()[0]).toEqual([62, 500, 1_000]);

    // Taken up a row onto 63, which holds that place, it stays, and is not heard there.
    clock.advance(1_000);
    instrument.played.length = 0;
    pointer('pointerdown', at(1_100, 62));
    pointer('pointermove', at(1_100, 63));
    pointer('pointerup', at(1_100, 63));
    expect(instrument.played.map((note) => note.midi)).toEqual([62]);
    expect(notes().filter(([, down]) => down === 1_000).sort(([one = 0], [other = 0]) => one - other)).toEqual([
      [62, 1_000, 1_500],
      [63, 1_000, 1_500],
    ]);
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(600, 62) });

    // An arrow steps over a place another of its pitch holds to the next that is free.
    key({ key: 'ArrowRight' });
    expect(notes().find(([midi, down]) => midi === 62 && down !== 1_000)).toEqual([62, 1_500, 2_000]);
    key({ key: 'ArrowLeft' });
    expect(notes().find(([midi, down]) => midi === 62 && down !== 1_000)).toEqual([62, 500, 1_000]);
    // And up past a pitch taken: from 62 at 1000 over 63, to 64.
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(1_100, 62) });
    key({ key: 'ArrowUp' });
    expect(notes().filter(([, down]) => down === 1_000).sort(([one = 0], [other = 0]) => one - other)).toEqual([
      [63, 1_000, 1_500],
      [64, 1_000, 1_500],
    ]);
  });

  it('cuts a note in two with Alt and a click, on the nearest line of the grid, or exactly with Shift', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff', atMs: 1_000, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Cut',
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
    const at = (ms: number): { clientX: number; clientY: number } => ({
      clientX: (ms / 1000) * zoom,
      clientY: (highest - 60 + 0.5) * 13 - scrolledDown,
    });
    const notes = (): number[][] =>
      theKeysOfTheTake(sketches.find(sketch.id)?.events ?? []).map((key) => [key.downAtMs, key.upAtMs ?? -1]);
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    const altClick = (ms: number, init: PointerEventInit = {}): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, altKey: true, ...at(ms), ...init });
    };

    // On the beat nearest, both parts chosen, and the marker left where it was.
    const head = headAt(element('roll-body'));
    altClick(620);
    expect(notes()).toEqual([
      [0, 500],
      [500, 1_000],
    ]);
    expect(chosen()).toEqual([0, 500]);
    expect(headAt(element('roll-body'))).toBe(head);
    // One change, put back as one.
    element<HTMLButtonElement>('roll-undo').click();
    expect(notes()).toEqual([[0, 1_000]]);

    // Exactly where it is clicked with Shift, or with the grid let go of.
    altClick(620, { shiftKey: true });
    expect(notes()).toEqual([
      [0, 620],
      [620, 1_000],
    ]);
    element<HTMLButtonElement>('roll-undo').click();
    element<HTMLInputElement>('roll-snap').click();
    altClick(380);
    expect(notes()).toEqual([
      [0, 380],
      [380, 1_000],
    ]);
    element<HTMLButtonElement>('roll-undo').click();
    // Never a part too short to hear, and never a drag or a choice instead.
    altClick(10);
    altClick(990);
    expect([notes(), chosen()]).toEqual([[[0, 1_000]], []]);
    // Without Alt a press is a press.
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(620) });
    expect([notes(), chosen()]).toEqual([[[0, 1_000]], [0]]);
    // A finger has no Alt to hold: its press is a press.
    altClick(620, { pointerType: 'touch' });
    expect(notes()).toEqual([[0, 1_000]]);
  });

  it('draws the pedal on its lane as notes are drawn: pressed by a drag, made longer by its end, moved, and taken out', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff', atMs: 400, midi: 60 },
          { kind: 'sustain', atMs: 1_000, value: 1 },
          { kind: 'sustain', atMs: 1_500, value: 0 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Pedalled',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const lane = (): Element => element('roll-body').querySelector('.roll__pedal') ?? element('roll-body');
    const on = (type: string, ms: number, init: PointerEventInit = {}): void => {
      lane().dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 77, pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 0, ...init }),
      );
    };
    const drag = (from: number, to: number, init: PointerEventInit = {}): void => {
      clock.advance(1_000);
      on('pointerdown', from, init);
      on('pointermove', to, init);
      on('pointerup', to, init);
    };
    const tap = (ms: number, init: PointerEventInit = {}): void => {
      on('pointerdown', ms, init);
      on('pointerup', ms, init);
      lane().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: (ms / 1000) * zoom, clientY: 0 }));
    };
    const pressed = (): (number | null)[][] =>
      rollOfTheTake({ events: sketches.find(sketch.id)?.events ?? [], beats: [] }).pedal.map((span) => [span.downAtMs, span.upAtMs]);
    const undo = (): void => element<HTMLButtonElement>('roll-undo').click();
    const stage = element('roll-body').closest<HTMLElement>('.roll-stage');

    // Being edited, its lane is tall enough for a finger.
    expect(stage?.dataset['editing']).toBe('true');

    // Drawn on the empty lane, from the beat nearest to the beat nearest.
    drag(2_100, 2_900);
    expect(pressed()).toEqual([
      [1_000, 1_500],
      [2_000, 3_000],
    ]);
    undo();
    expect(pressed()).toEqual([[1_000, 1_500]]);
    // Exactly with Shift; and back, from right to left, the same.
    drag(2_900, 2_100, { shiftKey: true });
    expect(pressed()).toEqual([
      [1_000, 1_500],
      [2_100, 2_900],
    ]);
    undo();
    // Too short to be a press, nothing.
    drag(2_100, 2_110, { shiftKey: true });
    expect(pressed()).toEqual([[1_000, 1_500]]);

    // Taken by its end, longer.
    const nearTheEnd = 1_500 - (4 / zoom) * 1_000;
    drag(nearTheEnd, nearTheEnd + 600);
    expect(pressed()).toEqual([[1_000, 2_000]]);
    undo();
    // Taken by its start, put down earlier, let up where it was; and later,
    // never past its end.
    const nearTheStart = 1_000 + (4 / zoom) * 1_000;
    drag(nearTheStart, nearTheStart - 600);
    expect(pressed()).toEqual([[500, 1_500]]);
    undo();
    drag(nearTheStart, nearTheStart + 2_000);
    expect(pressed()).toEqual([[1_470, 1_500]]);
    undo();
    // The mouse resting on it says what it would take hold of.
    for (const [ms, grip] of [
      [nearTheStart, 'start'],
      [1_250, 'note'],
      [1_500 - (4 / zoom) * 1_000, 'end'],
      [2_500, undefined],
    ] as const) {
      on('pointermove', ms);
      expect(element('roll-body').dataset['grip'], String(ms)).toBe(grip);
    }
    // One too short for a grip at each end has a third of it for each, and the middle to move it by.
    const short = (15 / zoom) * 1_000;
    drag(2_100, 2_100 + short, { shiftKey: true });
    expect(pressed().at(-1)).toEqual([2_100, Math.round(2_100 + short)]);
    for (const [ms, grip] of [
      [2_100 + short / 6, 'start'],
      [2_100 + short / 2, 'note'],
      [2_100 + (5 * short) / 6, 'end'],
    ] as const) {
      on('pointermove', ms);
      expect(element('roll-body').dataset['grip'], String(ms)).toBe(grip);
    }
    undo();
    // Taken in the middle, moved.
    drag(1_200, 1_700);
    expect(pressed()).toEqual([[1_500, 2_000]]);
    undo();
    expect(pressed()).toEqual([[1_000, 1_500]]);

    // Two taps on it take it out, as a note's do; and so does the right button.
    clock.advance(1_000);
    tap(1_200);
    expect(pressed()).toEqual([[1_000, 1_500]]);
    tap(1_200);
    expect(pressed()).toEqual([]);
    undo();
    lane().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 1.2 * zoom, clientY: 0 }));
    expect(pressed()).toEqual([]);
    undo();

    // A tap on the empty lane puts the marker there, and writes nothing.
    clock.advance(1_000);
    tap(2_600);
    expect(headAt(element('roll-body'))).toBe('2.500');
    expect(pressed()).toEqual([[1_000, 1_500]]);
    expect(sketches.find(sketch.id)?.noteCount).toBe(1);

    // Listening, the lane is the drawing's and draws nothing.
    element<HTMLButtonElement>('roll-edit').click();
    expect(stage?.dataset['editing']).toBe('false');
    drag(2_100, 2_900);
    expect(pressed()).toEqual([[1_000, 1_500]]);
  });

  it('takes the chosen note out with Delete and puts it back with Ctrl+Z, while a sketch is edited and nothing is typed', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const played = [0, 500, 1_000].flatMap((atMs, at) => [
      { kind: 'noteOn' as const, atMs, midi: 60 + 2 * at, velocity: 0.5 },
      { kind: 'noteOff' as const, atMs: atMs + 400, midi: 60 + 2 * at },
    ]);
    const sketch = sketches.begin({ events: played, beats: [] }, 'Keys', 1);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const row = view.rollScene?.notes.find((note) => note.fromMs === 500)?.row ?? 0;
    tapTheDrawing({ clientX: 0.6 * zoom, clientY: (row + 0.5) * 13 - scrolledDown() });
    const notes = (): number => sketches.find(sketch.id)?.noteCount ?? -1;
    const press = (init: KeyboardEventInit, on: EventTarget = document.body): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      on.dispatchEvent(event);
      return event;
    };

    // Typed into a box, a key is the box's.
    const search = element<HTMLInputElement>('scores-search');
    expect(press({ key: 'Delete', code: 'Delete' }, search).defaultPrevented).toBe(false);
    expect(notes()).toBe(3);

    // Two chosen go together, and come back together.
    tapTheDrawing({ clientX: 0.1 * zoom, clientY: (row + 2.5) * 13 - scrolledDown(), shiftKey: true });
    press({ key: 'Delete', code: 'Delete' });
    expect(notes()).toBe(1);
    press({ key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(notes()).toBe(3);
    tapTheDrawing({ clientX: 0.6 * zoom, clientY: (row + 0.5) * 13 - scrolledDown() });
    expect(press({ key: 'Delete', code: 'Delete' }).defaultPrevented).toBe(true);
    expect(notes()).toBe(2);
    // Redo is not offered, so its keys do nothing.
    press({ key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    expect(notes()).toBe(2);
    expect(press({ key: 'z', code: 'KeyZ', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(notes()).toBe(3);
    // On a Mac, the command key; and Backspace as well as Delete.
    tapTheDrawing({ clientX: 0.6 * zoom, clientY: (row + 0.5) * 13 - scrolledDown() });
    press({ key: 'Backspace', code: 'Backspace' });
    expect(notes()).toBe(2);
    press({ key: 'z', code: 'KeyZ', metaKey: true });
    expect(notes()).toBe(3);

    // Listening, and with the viewer shut, the keys are nobody's here.
    tapTheDrawing({ clientX: 0.6 * zoom, clientY: (row + 0.5) * 13 - scrolledDown() });
    press({ key: 'Delete', code: 'Delete' });
    expect(notes()).toBe(2);
    element<HTMLButtonElement>('roll-edit').click();
    expect(press({ key: 'z', code: 'KeyZ', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(notes()).toBe(2);
    element<HTMLButtonElement>('roll-edit').click();
    element<HTMLButtonElement>('roll-close').click();
    expect(press({ key: 'z', code: 'KeyZ', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(notes()).toBe(2);
  });

  it('moves a note of a sketch where it is dragged from, onto the beat', async () => {
    const { view, metronome, clock, midi, sketches } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    frameButton('free').click();
    element<HTMLButtonElement>('free-beats-fewer').click();
    holdTheMetronome();
    // A note on each of three beats of the click's 100 bpm, 600 ms apart.
    for (const pitch of [60, 62, 64]) {
      metronome.advanceBeats(1);
      midi.noteOn(pitch, clock.now());
      clock.advance(300);
      midi.noteOff(pitch, clock.now());
    }
    holdTheMetronome();
    element<HTMLButtonElement>('focus-keep').click();
    rowButton('takes-list', 'Look at this take').click();
    element<HTMLButtonElement>('roll-edit').click();
    const id = sketches.list()[0]?.id ?? '';
    const struck = (): number[][] =>
      (sketches.find(id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [[event.midi, event.atMs]] : []));
    const before = struck();
    expect(before.map(([pitch]) => pitch)).toEqual([60, 62, 64]);

    // On the grid that stands at the drawing's corner, a row thirteen pixels.
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const highest = view.rollScene?.highest ?? 0;
    // Editing, every key has its row, and the drawing is scrolled down to the notes.
    const scrolledDown =
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    expect(highest).toBe(108);
    expect(scrolledDown).toBeGreaterThan(0);
    const onNote = (fromMs: number, pitch: number): { x: number; y: number } => ({
      x: ((fromMs + 100) / 1000) * zoom,
      y: (highest - pitch + 0.5) * 13 - scrolledDown,
    });
    const point = (type: string, at: { x: number; y: number }, pointerType = 'touch'): void => {
      element('roll-body').dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 3, pointerType, clientX: at.x, clientY: at.y }),
      );
    };
    const click = (at: { x: number; y: number }): void => {
      element('roll-body').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: at.x, clientY: at.y }));
    };
    const tap = (at: { x: number; y: number }): void => {
      // Apart in time, so two in a row on one note are not taken for a double tap.
      clock.advance(1_000);
      point('pointerdown', at);
      point('pointerup', at);
      click(at);
    };
    const chosen = (): number[][] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => [highest - note.row, note.fromMs]);
    const second = onNote(600, 62);
    // Nine tenths of a beat on, and a row up: the half-beat note goes on
    // half beats, and the nearest of them is the next beat.
    const dragged = { x: second.x + 0.9 * 0.6 * zoom, y: second.y - 13 };

    tap(second);
    expect(chosen()).toEqual([[62, 600]]);
    // A finger that wavers a little on it is still tapping, and moves nothing.
    const wavered = { x: second.x + 3, y: second.y + 2 };
    clock.advance(1_000);
    point('pointerdown', second);
    point('pointermove', wavered);
    point('pointerup', wavered);
    click(wavered);
    // A tap, so the note is chosen alone, as it was; moved, nothing.
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBe('true');
    expect(chosen()).toEqual([[62, 600]]);
    tap(second);
    expect(chosen()).toEqual([[62, 600]]);
    point('pointerdown', second);
    point('pointermove', dragged);
    // Shown where it is going before it is let go of, and kept nowhere yet.
    expect(chosen()).toEqual([[63, 1_200]]);
    expect(struck()).toEqual(before);
    point('pointerup', dragged);
    // The click a finger makes letting go is not a tap on the drawing.
    click(dragged);
    expect(struck()).toEqual([before[0], [63, (before[1]?.[1] ?? 0) + 600], before[2]]);
    expect(chosen()).toEqual([[63, 1_200]]);
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBeUndefined();
    element<HTMLButtonElement>('roll-undo').click();
    expect(struck()).toEqual(before);

    // Off the grid where the marker is put exactly, with the mouse as well -
    // which the drawing keeps hold of past its edge until it lets go.
    const captured: number[] = [];
    element('roll-body').setPointerCapture = (pointerId: number) => {
      captured.push(pointerId);
    };
    element<HTMLInputElement>('roll-snap').click();
    tap(second);
    captured.length = 0;
    point('pointerdown', second, 'mouse');
    expect(captured).toEqual([3]);
    point('pointermove', { x: second.x + 0.15 * zoom, y: second.y }, 'mouse');
    point('pointerup', { x: second.x + 0.15 * zoom, y: second.y }, 'mouse');
    expect(struck()[1]).toEqual([62, (before[1]?.[1] ?? 0) + 150]);
    // The right button is the menu's, and the drawing takes no hold of it.
    for (const type of ['pointerdown', 'pointerup']) {
      element('roll-body').dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 4, pointerType: 'mouse', button: 2, clientX: second.x, clientY: second.y }),
      );
    }
    expect(captured).toEqual([3]);

    // Taken away rather than let go of: nothing changes.
    const now = struck();
    // The first chosen as well, with Shift.
    tapTheDrawing({ pointerType: 'touch', shiftKey: true, clientX: onNote(0, 60).x, clientY: onNote(0, 60).y });
    point('pointerdown', onNote(0, 60));
    point('pointermove', { x: onNote(0, 60).x + 0.3 * zoom, y: onNote(0, 60).y });
    point('pointercancel', { x: onNote(0, 60).x + 0.3 * zoom, y: onNote(0, 60).y });
    expect(struck()).toEqual(now);
    expect(chosen()).toEqual([
      [60, 0],
      [62, 750],
    ]);

    // The chosen are dragged together, by as much as the one taken hold of.
    point('pointerdown', onNote(0, 60));
    point('pointermove', { x: onNote(0, 60).x + 0.3 * zoom, y: onNote(0, 60).y - 13 });
    point('pointerup', { x: onNote(0, 60).x + 0.3 * zoom, y: onNote(0, 60).y - 13 });
    expect(struck()).toEqual([[61, 300], [63, (now[1]?.[1] ?? 0) + 300], now[2]]);
    expect(chosen()).toEqual([
      [61, 300],
      [63, 1_050],
    ]);
    element<HTMLButtonElement>('roll-undo').click();
    expect(struck()).toEqual(now);
    // Put back where they were, still in hand.
    expect(chosen()).toEqual([
      [60, 0],
      [62, 750],
    ]);
    // Taken far above the keyboard, the highest of them stops on its top key.
    tap(onNote(0, 60));
    tapTheDrawing({ pointerType: 'touch', shiftKey: true, clientX: onNote(750, 62).x, clientY: onNote(750, 62).y });
    point('pointerdown', onNote(0, 60));
    point('pointermove', { x: onNote(0, 60).x, y: onNote(0, 60).y - 80 * 13 });
    point('pointerup', { x: onNote(0, 60).x, y: onNote(0, 60).y - 80 * 13 });
    expect(struck().slice(0, 2)).toEqual([
      [106, 0],
      [108, now[1]?.[1] ?? 0],
    ]);
    element<HTMLButtonElement>('roll-undo').click();
    expect(struck()).toEqual(now);
    // And far below it, the lowest on its bottom key.
    tap(onNote(0, 60));
    tapTheDrawing({ pointerType: 'touch', shiftKey: true, clientX: onNote(750, 62).x, clientY: onNote(750, 62).y });
    point('pointerdown', onNote(0, 60));
    point('pointermove', { x: onNote(0, 60).x, y: onNote(0, 60).y + 80 * 13 });
    point('pointerup', { x: onNote(0, 60).x, y: onNote(0, 60).y + 80 * 13 });
    expect(struck().slice(0, 2)).toEqual([
      [21, 0],
      [23, now[1]?.[1] ?? 0],
    ]);
    element<HTMLButtonElement>('roll-undo').click();
    expect(struck()).toEqual(now);

    // Not chosen: taken hold of and chosen alone as it is pressed, so it is
    // lit while held, and moved alone in the same gesture - exactly, the
    // grid being off.
    tap(onNote(750, 62));
    const third = onNote(1_200, 64);
    point('pointerdown', third);
    expect(chosen()).toEqual([[64, 1_200]]);
    point('pointermove', { x: third.x + 0.7 * 0.6 * zoom, y: third.y - 13 });
    point('pointerup', { x: third.x + 0.7 * 0.6 * zoom, y: third.y - 13 });
    expect(struck()).toEqual([...now.slice(0, 2), [65, (now[2]?.[1] ?? 0) + 420]]);
    expect(chosen()).toEqual([[65, 1_620]]);
    // Pressed and let go of without moving, a note is a tap: chosen alone.
    const first = onNote(0, 60);
    point('pointerdown', first);
    point('pointerup', first);
    click(first);
    expect(chosen()).toEqual([[60, 0]]);
    // With Shift, another is added, and taken out again.
    const moved = onNote(1_620, 65);
    tapTheDrawing({ pointerType: 'touch', shiftKey: true, clientX: moved.x, clientY: moved.y });
    expect(chosen()).toEqual([
      [60, 0],
      [65, 1_620],
    ]);
    tapTheDrawing({ pointerType: 'touch', shiftKey: true, clientX: moved.x, clientY: moved.y });
    expect(chosen()).toEqual([[60, 0]]);

    // Its end taken hold of, in its last few pixels, it is held longer, to
    // the nearest beat; and shorter, never to nothing.
    element<HTMLInputElement>('roll-snap').click();
    const held = (): number | undefined =>
      sketches.find(id)?.events.find((event) => event.kind === 'noteOff' && event.midi === 60)?.atMs;
    expect(held()).toBe(300);
    const end = { x: (280 / 1000) * zoom, y: first.y };
    const mouse = (type: string, at: { x: number; y: number }): void => {
      point(type, at, 'mouse');
    };
    mouse('pointermove', first);
    expect(element('roll-body').dataset['grip']).toBe('note');
    mouse('pointermove', end);
    expect(element('roll-body').dataset['grip']).toBe('end');
    mouse('pointermove', { x: first.x, y: first.y - 13 });
    expect(element('roll-body').dataset['grip']).toBeUndefined();
    // Two chosen, both by as much.
    tapTheDrawing({ pointerType: 'touch', shiftKey: true, clientX: onNote(750, 62).x, clientY: onNote(750, 62).y });
    const heldToo = (): number | undefined =>
      sketches.find(id)?.events.find((event) => event.kind === 'noteOff' && event.midi === 62)?.atMs;
    expect(heldToo()).toBe(1_050);
    mouse('pointerdown', end);
    mouse('pointermove', { x: end.x + 0.25 * zoom, y: end.y + 13 });
    mouse('pointerup', { x: end.x + 0.25 * zoom, y: end.y + 13 });
    expect([held(), heldToo()]).toEqual([600, 1_350]);
    expect(chosen()).toEqual([
      [60, 0],
      [62, 750],
    ]);
    const longer = { x: (580 / 1000) * zoom, y: first.y };
    element<HTMLInputElement>('roll-snap').click();
    mouse('pointerdown', longer);
    mouse('pointermove', { x: 0, y: longer.y });
    mouse('pointerup', { x: 0, y: longer.y });
    expect([held(), heldToo()]).toEqual([30, 780]);
    element<HTMLButtonElement>('roll-undo').click();
    expect([held(), heldToo()]).toEqual([600, 1_350]);

    // Its start taken hold of, in its first few pixels, both begin later
    // by as much, each let go of where it was - exactly, the grid being off.
    const begun = (): number[] => [60, 62].map((pitch) => struck().find(([each]) => each === pitch)?.[1] ?? -1);
    const start = { x: 3, y: first.y };
    mouse('pointermove', start);
    expect(element('roll-body').dataset['grip']).toBe('start');
    mouse('pointerdown', start);
    mouse('pointermove', { x: start.x + 0.1 * zoom, y: start.y });
    mouse('pointerup', { x: start.x + 0.1 * zoom, y: start.y });
    expect([begun(), [held(), heldToo()]]).toEqual([
      [100, 850],
      [600, 1_350],
    ]);
    element<HTMLButtonElement>('roll-undo').click();
    // Never so late as to leave less than a note can be heard as.
    mouse('pointerdown', start);
    mouse('pointermove', { x: start.x + 3 * zoom, y: start.y });
    mouse('pointerup', { x: start.x + 3 * zoom, y: start.y });
    expect(begun()).toEqual([600 - 30, 1_350 - 30]);
    element<HTMLButtonElement>('roll-undo').click();
    // On the grid, earlier to the beat nearest, and never later than the
    // last line before it ends - in the last step, its quarters, thirds and
    // half lines too, so the C a beat long can be left a quarter of one.
    element<HTMLInputElement>('roll-snap').click();
    const second62 = { x: (753 / 1_000) * zoom, y: onNote(750, 62).y };
    mouse('pointerdown', second62);
    mouse('pointermove', { x: second62.x - 0.2 * zoom, y: second62.y });
    mouse('pointerup', { x: second62.x - 0.2 * zoom, y: second62.y });
    expect(begun()).toEqual([0, 600]);
    element<HTMLButtonElement>('roll-undo').click();
    mouse('pointerdown', second62);
    mouse('pointermove', { x: second62.x + 3 * zoom, y: second62.y });
    mouse('pointerup', { x: second62.x + 3 * zoom, y: second62.y });
    expect(begun()).toEqual([450, 1_200]);
  });
});
