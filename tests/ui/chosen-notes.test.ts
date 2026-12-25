// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { buildTimeline } from '../../src/domain/timeline/Timeline.js';
import { readMidiFile } from '../../src/domain/midi/readMidiFile.js';
import {
  createRig,
  tapTheDrawing,
  element,
  rowButton,
  editTheSketch,
  waitFor,
  onAFreshPage,
} from '../support/theView.js';

onAFreshPage();

describe('what is done to the notes chosen', () => {
  it('silences the chosen notes and drums by the button or by nought, heard nowhere and kept in their place, and lets them be heard again', async () => {
    vi.useFakeTimers();
    try {
      const { view, sketches, drumKit, instrument, clock } = createRig();
      await view.initialize();
      const sketch = sketches.begin(
        {
          events: [
            { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: 400, midi: 60 },
            { kind: 'noteOn' as const, atMs: 500, midi: 64, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: 900, midi: 64 },
            { kind: 'drumOn' as const, atMs: 0, midi: 36, velocity: 0.8 },
            { kind: 'drumOff' as const, atMs: 100, midi: 36 },
            { kind: 'drumOn' as const, atMs: 500, midi: 37, velocity: 0.8 },
            { kind: 'drumOff' as const, atMs: 600, midi: 37 },
          ],
          beats: [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Silenced',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const mute = element<HTMLButtonElement>('roll-mute');
      const key = (init: KeyboardEventInit): KeyboardEvent => {
        const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
        document.body.dispatchEvent(event);
        return event;
      };
      const silenced = (): string[] =>
        (sketches.find(sketch.id)?.events ?? []).flatMap((event) =>
          (event.kind === 'noteOn' || event.kind === 'drumOn') && event.muted === true ? [`${event.kind} ${String(event.midi)}`] : [],
        );
      const heard = (): { readonly kit: number[]; readonly keys: number[] } => {
        const struck = { kit: drumKit.played.map((hit) => hit.midi), keys: instrument.played.map((note) => note.midi) };
        drumKit.played.length = 0;
        instrument.played.length = 0;
        return struck;
      };
      const play = (): void => {
        heard();
        element<HTMLButtonElement>('roll-play').click();
        clock.advance(1_000);
        vi.advanceTimersByTime(1_000);
      };

      // Nothing chosen: nought is left to the page, and the button waits.
      expect(key({ key: '0', code: 'Digit0' }).defaultPrevented).toBe(false);
      expect([mute.dataset['idle'], mute.title]).toEqual(['true', 'Silence the chosen notes (0). Choose a note first.']);

      // Every note chosen and silenced by nought: kept, drawn in its place, said so on the button.
      key({ key: 'a', code: 'KeyA', ctrlKey: true });
      expect(key({ key: '0', code: 'Digit0' }).defaultPrevented).toBe(true);
      expect(silenced()).toEqual(['noteOn 60', 'noteOn 64']);
      expect(view.rollScene?.notes.map((note) => note.muted === true)).toEqual([true, true]);
      expect([mute.dataset['idle'], mute.getAttribute('aria-pressed'), mute.title]).toEqual([
        undefined,
        'true',
        'Hear the chosen notes again (0)',
      ]);
      // Not heard when the sketch is played; the drums still are.
      play();
      expect(heard()).toEqual({ kit: [36, 37], keys: [] });
      // Put back as one change.
      element<HTMLButtonElement>('roll-undo').click();
      expect(silenced()).toEqual([]);
      // Nought with a modifier is not this.
      key({ key: '0', code: 'Digit0', ctrlKey: true });
      expect(silenced()).toEqual([]);
      // The pad's nought, and then the button heard again.
      key({ key: '0', code: 'Numpad0' });
      expect(silenced()).toEqual(['noteOn 60', 'noteOn 64']);
      mute.click();
      expect([silenced(), mute.getAttribute('aria-pressed')]).toEqual([[], 'false']);
      expect(mute.title).toBe('Silence the chosen notes (0): kept here, and heard, written and read nowhere');

      // The drums the same: silenced, not heard, the notes heard again.
      element<HTMLButtonElement>('roll-drums').click();
      key({ key: 'a', code: 'KeyA', ctrlKey: true });
      mute.click();
      expect(silenced()).toEqual(['drumOn 36', 'drumOn 37']);
      play();
      expect(heard()).toEqual({ kit: [], keys: [60, 64] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts the chosen notes on the grid by the Quantize button, whether or not the marker is put on it', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [120, 370, 60],
          [1_000, 1_200, 64],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Loose',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const quantize = element<HTMLButtonElement>('roll-quantize');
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
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    const says = 'Quantize: each chosen note begun on the nearest line of the grid, as long as it was';

    // Its letter, its name and what it does in the title.
    expect(quantize.textContent).toBe('Q');
    // Nothing chosen: dimmed, saying so, and doing nothing.
    expect(quantize.dataset['idle']).toBe('true');
    expect(quantize.title).toBe(`${says}. Choose a note first.`);
    expect(quantize.getAttribute('aria-label')).toBe(quantize.title);
    quantize.click();
    expect(notes()).toEqual([
      [60, 120, 370],
      [64, 1_000, 1_200],
    ]);

    // Both chosen, with the marker put anywhere: the loose one goes onto the
    // beat, as long as it was, and both stay chosen.
    element<HTMLInputElement>('roll-snap').click();
    expect(element<HTMLInputElement>('roll-snap').checked).toBe(false);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a', code: 'KeyA', ctrlKey: true }));
    expect(quantize.dataset['idle']).toBeUndefined();
    expect(quantize.title).toBe(says);
    quantize.click();
    expect(notes()).toEqual([
      [60, 0, 250],
      [64, 1_000, 1_200],
    ]);
    expect(chosen()).toEqual([0, 1_000]);
    // Pressed again, nothing to change, and nothing more to undo for it.
    quantize.click();
    element<HTMLButtonElement>('roll-undo').click();
    expect(notes()).toEqual([
      [60, 120, 370],
      [64, 1_000, 1_200],
    ]);
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBe('true');
  });

  it('strikes the chosen notes each a little harder or softer by the Humanize button, as one change', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [0, 250, 500, 750].flatMap((atMs) => [
          { kind: 'noteOn' as const, atMs, midi: 60, velocity: 64 / 127 },
          { kind: 'noteOff' as const, atMs: atMs + 200, midi: 60 },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Even',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const humanize = element<HTMLButtonElement>('roll-humanize');
    const struck = (): number[][] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) =>
        event.kind === 'noteOn' ? [[event.atMs, Math.round(event.velocity * 127)]] : [],
      );
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    const says = 'Humanize: each chosen note struck up to 10 steps harder or softer, as a hand would';
    const even = [
      [0, 64],
      [250, 64],
      [500, 64],
      [750, 64],
    ];

    // Its letter, its name and what it does in the title.
    expect(humanize.textContent).toBe('H');
    // Nothing chosen: dimmed, saying so, and doing nothing.
    expect(humanize.dataset['idle']).toBe('true');
    expect(humanize.title).toBe(`${says}. Choose a note first.`);
    expect(humanize.getAttribute('aria-label')).toBe(humanize.title);
    humanize.click();
    expect(struck()).toEqual(even);

    // All chosen: each struck within ten steps of where it was, where it was, and not all alike.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a', code: 'KeyA', ctrlKey: true }));
    expect(humanize.dataset['idle']).toBeUndefined();
    expect(humanize.title).toBe(says);
    humanize.click();
    const after = struck();
    expect(after.map(([atMs]) => atMs)).toEqual([0, 250, 500, 750]);
    for (const [, steps = 0] of after) {
      expect(Math.abs(steps - 64)).toBeLessThanOrEqual(10);
    }
    expect(new Set(after.map(([, steps]) => steps)).size).toBeGreaterThan(1);
    expect(chosen()).toEqual([0, 250, 500, 750]);
    // Put back as one.
    element<HTMLButtonElement>('roll-undo').click();
    expect(struck()).toEqual(even);
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBe('true');
  });

  it('sets how hard the chosen notes are struck by the marks a score writes, switched to from the slider in its place', async () => {
    const { view, sketches, runtime } = createRig();
    await view.initialize();
    const played = [
      [0, 60, 64],
      [500, 62, 96],
      [1_000, 64, 100],
    ].flatMap(([atMs = 0, midi = 0, level = 0]) => [
      { kind: 'noteOn' as const, atMs, midi, velocity: level / 127 },
      { kind: 'noteOff' as const, atMs: atMs + 400, midi },
    ]);
    const sketch = sketches.begin({ events: played, beats: [] }, 'Marked', 1);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const loudness = (): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [Math.round(event.velocity * 127)] : []));
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const tapOn = (fromMs: number): void => {
      const note = view.rollScene?.notes.find((each) => each.fromMs === fromMs);
      tapTheDrawing({ clientX: ((fromMs + 100) / 1000) * zoom, clientY: ((note?.row ?? 0) + 0.5) * 13 - scrolledDown(), shiftKey: true });
    };
    const undo = (): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', code: 'KeyZ', ctrlKey: true }));
    };
    const as = element<HTMLButtonElement>('roll-velocity-as');
    const marks = element('roll-dynamics');
    const track = element('roll-velocity-level').closest<HTMLElement>('.roll-velocity__track');
    const said = element('roll-velocity-said');
    const mark = (level: string): HTMLButtonElement | null => marks.querySelector<HTMLButtonElement>(`[data-dynamic="${level}"]`);
    const pressed = (): (string | undefined)[] =>
      [...marks.querySelectorAll<HTMLButtonElement>('[data-dynamic]')]
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map((button) => button.dataset['dynamic']);

    // The slider first, the switch saying what it would show instead.
    expect(as.getAttribute('aria-checked')).toBe('false');
    expect(as.title).toBe('Set how hard by the marks a score writes, pp to ff');
    expect(as.getAttribute('aria-label')).toBe(as.title);
    expect([marks.hidden, track?.hidden, said.hidden]).toEqual([true, false, false]);
    // Switched: the marks in its place, and kept with the settings.
    as.click();
    expect(as.getAttribute('aria-checked')).toBe('true');
    expect(as.title).toBe('Set how hard by a slider, from 1 to 127');
    expect([marks.hidden, track?.hidden, said.hidden]).toEqual([false, true, true]);
    expect(runtime.controller.settings.velocityAsDynamics).toBe(true);
    // The flags' own first - the notes given back to the flags over them -
    // then a level of their own.
    expect([...marks.querySelectorAll<HTMLElement>('[data-dynamic]')].map((button) => button.dataset['dynamic'])).toEqual([
      'flag',
      'pp',
      'p',
      'mp',
      'mf',
      'f',
      'ff',
    ]);
    const dashed = (): (string | undefined)[] =>
      [...marks.querySelectorAll<HTMLElement>('[data-from-the-flags="true"]')].map((button) => button.dataset['dynamic']);

    // Nothing chosen, none pressed; each says so and does nothing.
    expect(pressed()).toEqual([]);
    expect(mark('f')?.title).toBe('Write the chosen notes f, a level of their own, at 99. Choose a note first.');
    expect(mark('f')?.getAttribute('aria-label')).toBe(mark('f')?.title);
    mark('f')?.click();
    expect(loudness()).toEqual([64, 96, 100]);
    // Two chosen, as they were played: none pressed.
    tapOn(0);
    tapOn(500);
    expect(pressed()).toEqual([]);
    expect(mark('f')?.title).toBe('Write the chosen notes f, a level of their own, at 99');
    // At f, both - the one not chosen left - and f pressed.
    mark('f')?.click();
    expect(loudness()).toEqual([99, 99, 100]);
    expect(pressed()).toEqual(['f']);
    // With the one played chosen too, they differ, and none is pressed.
    tapOn(1_000);
    expect(pressed()).toEqual([]);
    tapOn(1_000);
    expect(pressed()).toEqual(['f']);
    // At pp; pressed again, nothing more to put back.
    mark('pp')?.click();
    expect(loudness()).toEqual([25, 25, 100]);
    expect(pressed()).toEqual(['pp']);
    mark('pp')?.click();
    undo();
    expect(loudness()).toEqual([99, 99, 100]);

    // Given back to the flags: none marked yet, so mezzo-forte, which is
    // edged in dashes - the level they are at, not their own.
    expect(mark('flag')?.title).toBe('Make the chosen notes as loud as the flag over each says');
    mark('flag')?.click();
    expect(loudness()).toEqual([79, 79, 100]);
    expect([pressed(), dashed()]).toEqual([['flag'], ['mf']]);
    // A flag marking piano from the start: they follow it, the one played does not.
    element<HTMLButtonElement>('roll-mark').click();
    element<HTMLSelectElement>('roll-mark-dynamic').value = 'p';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(loudness()).toEqual([42, 42, 100]);
    expect([pressed(), dashed()]).toEqual([['flag'], ['p']]);
    undo();
    undo();
    undo();
    expect(loudness()).toEqual([64, 96, 100]);

    // Switched back, the slider.
    as.click();
    expect([marks.hidden, track?.hidden, said.hidden]).toEqual([true, false, false]);
    expect(runtime.controller.settings.velocityAsDynamics).toBe(false);
    // Set by a number, the notes are as loud as that, and at no level.
    as.click();
    mark('mp')?.click();
    as.click();
    const level = element<HTMLInputElement>('roll-velocity-level');
    level.value = '70';
    level.dispatchEvent(new Event('change'));
    expect(loudness()).toEqual([70, 70, 100]);
    expect((sketches.find(sketch.id)?.events ?? []).some((event) => event.kind === 'noteOn' && event.loudness !== undefined)).toBe(false);
  });

  it('sets how hard the chosen notes of a sketch are struck, by as much each, in the passage row', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const played = [
      [0, 60, 64],
      [500, 62, 96],
      [1_000, 64, 100],
    ].flatMap(([atMs = 0, midi = 0, level = 0]) => [
      { kind: 'noteOn' as const, atMs, midi, velocity: level / 127 },
      { kind: 'noteOff' as const, atMs: atMs + 400, midi },
    ]);
    const sketch = sketches.begin({ events: played, beats: [] }, 'Loud', 1);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const row = element('roll-velocity');
    const level = element<HTMLInputElement>('roll-velocity-level');
    const said = (): string => element<HTMLOutputElement>('roll-velocity-said').value;
    const ticks = (): string[] =>
      [...element('roll-velocity-ticks').querySelectorAll<HTMLElement>('.roll-velocity__tick')].map((tick) => tick.style.left);
    const loudness = (): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [Math.round(event.velocity * 127)] : []));
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const tapOn = (fromMs: number): void => {
      const note = view.rollScene?.notes.find((each) => each.fromMs === fromMs);
      tapTheDrawing({ clientX: ((fromMs + 100) / 1000) * zoom, clientY: ((note?.row ?? 0) + 0.5) * 13 - scrolledDown(), shiftKey: true });
    };

    // A sketch has no passage to practise: the slider is in its place.
    expect([element('roll-passage').hidden, row.hidden]).toEqual([true, false]);
    expect(row.dataset['idle']).toBe('true');
    expect(level.title).toBe('How hard the chosen notes are struck. Choose a note first.');
    expect(level.getAttribute('aria-label')).toBe(level.title);
    level.value = '100';
    level.dispatchEvent(new Event('input'));
    expect(level.value).toBe('64');
    level.dispatchEvent(new Event('change'));
    expect(loudness()).toEqual([64, 96, 100]);

    tapOn(0);
    tapOn(500);
    expect(row.dataset['idle']).toBeUndefined();
    expect(level.title).toBe('How hard the chosen notes are struck');
    // At their average, a mark for each, softest to loudest said.
    expect(level.value).toBe('80');
    // 64 halfway along 1 to 127, and 96 three quarters of the way and a little.
    expect(ticks()).toEqual(['50%', '75.4%']);
    expect(said()).toBe('64–96');
    // Let go of where it was, nothing changes, and nothing is offered to undo.
    level.dispatchEvent(new Event('change'));
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBe('true');

    // Moved, they are shown by as much each, and kept only when let go of.
    level.value = '100';
    level.dispatchEvent(new Event('input'));
    expect(said()).toBe('84–116');
    expect(loudness()).toEqual([64, 96, 100]);
    level.dispatchEvent(new Event('change'));
    expect(loudness()).toEqual([84, 116, 100]);
    // No louder than a note can be, nor softer.
    level.value = '127';
    level.dispatchEvent(new Event('change'));
    expect(loudness()).toEqual([111, 127, 100]);
    // From their average of 119 down to 1 is 118 softer: the softer stops at 1.
    level.value = '1';
    level.dispatchEvent(new Event('change'));
    expect(loudness()).toEqual([1, 9, 100]);
    element<HTMLButtonElement>('roll-undo').click();
    element<HTMLButtonElement>('roll-undo').click();
    element<HTMLButtonElement>('roll-undo').click();
    expect(loudness()).toEqual([64, 96, 100]);

    // Listening, it is put away; a recording keeps its passage row.
    element<HTMLButtonElement>('roll-edit').click();
    expect(row.hidden).toBe(true);
    element<HTMLButtonElement>('roll-close').click();
  });

  it('gives the chosen notes of a sketch to a hand, so they are written on its staff', async () => {
    const { view, runtime, sketches, files } = createRig();
    await view.initialize();
    const played = [
      [0, 72],
      [500, 76],
    ].flatMap(([atMs = 0, midi = 0]) => [
      { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
      { kind: 'noteOff' as const, atMs: atMs + 400, midi },
    ]);
    const sketch = sketches.begin({ events: played, beats: [] }, 'Crossed', 1);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const hands = element('roll-hands');
    const [left, pitch, right] = ['roll-hand-left', 'roll-hand-pitch', 'roll-hand-right'].map((id) => element<HTMLButtonElement>(id));
    const pressed = (): string[] => [left, pitch, right].map((button) => button?.getAttribute('aria-pressed') ?? '');
    const handsOf = (): (string | undefined)[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [event.hand] : []));
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const tapOn = (fromMs: number): void => {
      const note = view.rollScene?.notes.find((each) => each.fromMs === fromMs);
      tapTheDrawing({ clientX: ((fromMs + 100) / 1000) * zoom, clientY: ((note?.row ?? 0) + 0.5) * 13 - scrolledDown(), shiftKey: true });
    };

    // Nothing chosen: dimmed, saying so, and doing nothing.
    expect(hands.dataset['idle']).toBe('true');
    expect(left?.title).toBe('Left hand: the chosen notes on the lower staff. Choose a note first.');
    expect(left?.getAttribute('aria-label')).toBe(left?.title);
    left?.click();
    expect(handsOf()).toEqual([undefined, undefined]);
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBe('true');

    tapOn(0);
    tapOn(500);
    expect(hands.dataset['idle']).toBeUndefined();
    expect(pitch?.title).toBe('By pitch: below middle C the left hand, from it the right.');
    expect(pressed()).toEqual(['false', 'true', 'false']);
    left?.click();
    expect(handsOf()).toEqual(['left', 'left']);
    expect(pressed()).toEqual(['true', 'false', 'false']);
    expect(view.rollScene?.notes.map((note) => note.shade)).toEqual(['left', 'left']);
    // Pressed again, nothing to change, and nothing to undo for it.
    left?.click();
    element<HTMLButtonElement>('roll-undo').click();
    expect(handsOf()).toEqual([undefined, undefined]);
    // Put back, the two are still chosen, for another hand.
    expect(pressed()).toEqual(['false', 'true', 'false']);
    left?.click();

    // One of them back to its pitch: the two differ, and neither is pressed.
    tapOn(0);
    pitch?.click();
    expect(handsOf()).toEqual(['left', undefined]);
    tapOn(0);
    expect(pressed()).toEqual(['false', 'false', 'false']);
    right?.click();
    expect(handsOf()).toEqual(['right', 'right']);
    left?.click();
    const before = runtime.controller.openedExercise;
    element<HTMLButtonElement>('roll-close').click();

    // Saved, a track for each hand; shut, the page it is written down on has them on the lower staff.
    element<HTMLButtonElement>('focus-scores').click();
    rowButton('sketches-list', 'Save this sketch as a MIDI file').click();
    expect(readMidiFile(files.saved[0]?.bytes ?? new Uint8Array()).trackNames).toEqual(['Right hand', 'Left hand']);
    await waitFor(() => runtime.controller.openedExercise !== before);
    const written = runtime.controller.openedExercise;
    const staves = written === null ? [] : buildTimeline(written).steps.flatMap((step) => step.notes.map((note) => note.staffNumber));
    expect(staves).toEqual([2, 2]);
  });
});
