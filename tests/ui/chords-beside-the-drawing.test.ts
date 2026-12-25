// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Duration } from '../../src/domain/model/Duration.js';
import { DYNAMIC_VELOCITY, noteEntry, restEntry } from '../../src/domain/model/Exercise.js';
import { KeySignature } from '../../src/domain/model/KeySignature.js';
import { bar, chordsExercise, p, twoBarExercise } from '../support/fixtures.js';
import { createRig, tapTheDrawing, element, rowButton, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the chords beside the drawing', () => {
  it('names the chord the chosen notes make over the drawing, spelled as the sketch\'s key spells it', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          [0, 400, 60],
          [500, 900, 64],
          [1_000, 1_400, 67],
          [1_200, 1_250, 66],
          [1_300, 1_350, 69],
          [1_500, 1_900, 58],
          [2_500, 2_900, 61],
          [2_500, 2_900, 65],
          [2_500, 2_900, 68],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Chords',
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
    const tap = (ms: number, midi: number, adding = true): void => {
      tapTheDrawing({ pointerType: 'mouse', button: 0, shiftKey: adding, ...at(ms, midi) });
    };
    const chord = element<HTMLOutputElement>('roll-chord');
    const said = (): string | null => (chord.hidden ? null : chord.textContent);

    // Nothing chosen, and one note alone, is no chord.
    expect(said()).toBeNull();
    tap(100, 60, false);
    expect(said()).toBeNull();
    // Broken over time, the notes still make their chord.
    tap(600, 64);
    expect(said()).toBeNull();
    tap(1_100, 67);
    expect(said()).toBe('C');
    expect(chord.title).toBe('The chord the chosen notes make');
    // With an F sharp passing them for a twentieth of a second, mostly that chord, and said so.
    tap(1_225, 66);
    expect(said()).toBe('≈ C');
    // And an A as short: still C, by how long each sounds - counted alike, C sixth.
    tap(1_325, 69);
    expect(said()).toBe('≈ C');
    expect(chord.title).toBe('The chord most of the chosen notes make, by how long they sound');
    key({ key: 'Escape' });
    tap(100, 60, false);
    tap(600, 64);
    tap(1_100, 67);
    // With a B flat below, a seventh over its bass.
    tap(1_600, 58);
    expect(said()).toBe('C7/B♭');
    // Let go of, gone.
    key({ key: 'Escape' });
    expect(said()).toBeNull();

    // A root off the key is spelt as leaves its chord the fewer notes off it: in C, D♭ F A♭; in a flat key, a flat as well.
    tap(2_600, 61, false);
    tap(2_600, 65);
    tap(2_600, 68);
    expect(said()).toBe('D♭');
    const keyOfTheSketch = element<HTMLSelectElement>('roll-key');
    keyOfTheSketch.value = '10';
    keyOfTheSketch.dispatchEvent(new Event('change'));
    expect(said()).toBe('D♭');

    // Listening, nothing is chosen to name.
    element<HTMLButtonElement>('roll-edit').click();
    expect(said()).toBeNull();

    function key(init: KeyboardEventInit): void {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    }
  });

  it('shows the notes of a chord pointed at where it would write them, and writes them there', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Ahead',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    element<HTMLButtonElement>('roll-chords-open').click();
    const chords = (): HTMLElement[] => [...element('roll-chords-list').querySelectorAll<HTMLElement>('[data-chord]')];
    const over = (on: Element, init: PointerEventInit = {}): void => {
      on.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', ...init }));
    };
    const out = (from: Element, to: Element | null): void => {
      from.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: to }));
    };
    const ahead = (): string[] =>
      view.rollNotesShownAhead.map((note) => `${String(note.fromMs)}-${String(note.untilMs)}:${String(note.row)}`).sort();
    const notesAt = (fromMs: number): string[] =>
      (view.rollScene?.notes ?? [])
        .filter((note) => note.fromMs === fromMs)
        .map((note) => `${String(note.fromMs)}-${String(note.untilMs)}:${String(note.row)}`)
        .sort();
    // The cursor on the fourth beat, between the notes already there.
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 1.55 * zoom, clientY: 20 });

    expect(ahead()).toEqual([]);
    const first = chords()[0];
    if (first === undefined) {
      throw new Error('expected a chord in the drawer');
    }
    // Pointed at: its notes where it would write them, from the cursor's line to the next.
    over(first.querySelector('span') ?? first);
    const shown = ahead();
    expect(shown.length).toBeGreaterThan(1);
    expect(shown.every((note) => note.startsWith('1500-2000:'))).toBe(true);
    // Written: exactly those, and, still pointed at, shown where the next would go.
    const before = notesAt(1_500);
    first.click();
    expect(notesAt(1_500).filter((note) => !before.includes(note))).toEqual(shown.filter((note) => !before.includes(note)));
    expect(ahead().length).toBeGreaterThan(0);
    expect(ahead().every((note) => note.startsWith('2000-2500:'))).toBe(true);
    // A key already sounding where it would go is not shown, as it is not written:
    // middle C sounds from two seconds.
    const cRow = (view.rollScene?.highest ?? 0) - 60;
    expect(ahead()).not.toContain(`2000-2500:${String(cRow)}`);

    // Moved onto the next chord, its notes; off them all, none.
    const second = chords()[1];
    if (second === undefined) {
      throw new Error('expected a second chord');
    }
    out(first, second);
    over(second);
    expect(ahead()).not.toEqual([]);
    expect(ahead()).not.toEqual(shown.map((note) => note.replace('1500-2000', '2000-2500')));
    out(second, element('roll-body'));
    expect(ahead()).toEqual([]);
    // Moving between the parts of one chord's button keeps it.
    over(second);
    const inside = second.querySelector('span');
    out(second, inside);
    expect(ahead()).not.toEqual([]);

    // Deleting kept chords, or put away, the drawer shows nothing ahead -
    // at once, under a pointer that has not moved.
    element<HTMLButtonElement>('roll-chords-keep').click();
    over(chords()[0] ?? first);
    expect(ahead()).not.toEqual([]);
    element<HTMLButtonElement>('roll-chords-forget').click();
    expect(ahead()).toEqual([]);
    over(chords()[0] ?? first);
    expect(ahead()).toEqual([]);
    element<HTMLButtonElement>('roll-chords-forget').click();
    over(chords()[1] ?? second);
    expect(ahead()).not.toEqual([]);
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(ahead()).toEqual([]);
  });

  it('writes a chord of the key from the drawer where the cursor is, to the next line of the grid, and moves the cursor on', async () => {
    const { view, sketches, instrument } = createRig();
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
      'Palette',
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
          return [[event.atMs, event.midi, off?.atMs ?? -1, event.velocity]];
        })
        .sort(inOrder);
    };
    const chosen = (): number[][] =>
      (view.rollScene?.notes ?? [])
        .filter((note) => note.chosen === true)
        .map((note) => [note.fromMs, (view.rollScene?.highest ?? 0) - note.row])
        .sort(inOrder);
    const open = element<HTMLButtonElement>('roll-chords-open');
    const drawer = element('roll-chords');
    const chords = (): string[] =>
      [...drawer.querySelectorAll<HTMLButtonElement>('[data-chord]')].map((button) => button.textContent);
    const tapTheChord = (name: string): void => {
      [...drawer.querySelectorAll<HTMLButtonElement>('[data-chord]')]
        .find((button) => button.querySelector('.roll-chords__name')?.textContent === name)
        ?.click();
    };
    const snap = element<HTMLInputElement>('roll-snap');
    const original = [
      [0, 60, 400, 0.5],
      [500, 64, 1_000, 0.5],
    ];

    // Shut until asked for, its button there while the sketch is edited.
    expect(open.hidden).toBe(false);
    expect(open.dataset['away']).toBeUndefined();
    expect(element('roll-side').hidden).toBe(true);
    open.click();
    expect(open.getAttribute('aria-pressed')).toBe('true');
    expect(element('roll-side').hidden).toBe(false);
    expect(chords()).toEqual(['CI', 'Dmii', 'Emiii', 'FIV', 'GV', 'Amvi', 'Bdimvii°']);

    // Written from the cursor to the next line of the grid, as loud as the
    // flag over it says, heard, and chosen; and the cursor goes on to its end.
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(3_000, 50) });
    tapTheChord('Am');
    expect(notes()).toEqual([...original, [3_000, 69, 3_500, DYNAMIC_VELOCITY.mf], [3_000, 72, 3_500, DYNAMIC_VELOCITY.mf], [3_000, 76, 3_500, DYNAMIC_VELOCITY.mf]]);
    expect(chosen()).toEqual([
      [3_000, 69],
      [3_000, 72],
      [3_000, 76],
    ]);
    expect(instrument.played.slice(-3).map(({ midi, velocity }) => [midi, velocity])).toEqual([
      [69, DYNAMIC_VELOCITY.mf],
      [72, DYNAMIC_VELOCITY.mf],
      [76, DYNAMIC_VELOCITY.mf],
    ]);
    // The button keeps the focus it was pressed with, and the arrows are
    // still the notes': Shift takes the chord just written up an octave.
    const am = [...drawer.querySelectorAll<HTMLButtonElement>('[data-chord]')].find(
      (button) => button.querySelector('.roll-chords__name')?.textContent === 'Am',
    );
    am?.focus();
    const arrow = (init: KeyboardEventInit): boolean => {
      const pressed = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      (document.activeElement ?? document.body).dispatchEvent(pressed);
      return pressed.defaultPrevented;
    };
    expect(document.activeElement).toBe(am);
    expect(arrow({ key: 'ArrowUp', shiftKey: true })).toBe(true);
    expect(notes().slice(2).map(([, midi = 0]) => midi)).toEqual([81, 84, 88]);
    // A checkbox has no use for them either; a list does.
    element<HTMLInputElement>('roll-snap').focus();
    expect(arrow({ key: 'ArrowDown', shiftKey: true })).toBe(true);
    expect(notes().slice(2).map(([, midi = 0]) => midi)).toEqual([69, 72, 76]);
    element<HTMLSelectElement>('roll-key').focus();
    expect(arrow({ key: 'ArrowDown' })).toBe(false);
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    tapTheChord('F');
    expect(notes().slice(5)).toEqual([[3_500, 65, 4_000, DYNAMIC_VELOCITY.mf], [3_500, 69, 4_000, DYNAMIC_VELOCITY.mf], [3_500, 72, 4_000, DYNAMIC_VELOCITY.mf]]);
    // Following the flags over them, as a note written by hand does.
    expect(
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' && event.atMs >= 3_000 ? [event.loudness] : [])),
    ).toEqual(Array.from({ length: 6 }, () => ({ level: null, shade: 0 })));
    // Each one change, put back as one.
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(notes()).toHaveLength(5);
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(notes()).toEqual(original);

    // Off the grid, from where the cursor is; and with the marker put on it
    // again, from the line the cursor is after.
    snap.click();
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(3_100, 50) });
    tapTheChord('C');
    expect(notes().slice(2).map(([down = 0, , up = 0]) => [down, up])).toEqual([
      [3_100, 3_500],
      [3_100, 3_500],
      [3_100, 3_500],
    ]);
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    // Away from the last, or it is the second of two taps, which writes a note.
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...at(3_100, 40) });
    snap.click();
    tapTheChord('C');
    expect(notes().slice(2).map(([down = 0, , up = 0]) => [down, up])).toEqual([
      [3_000, 3_500],
      [3_000, 3_500],
      [3_000, 3_500],
    ]);
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });

    // In another key, its chords.
    const keyOfTheSketch = element<HTMLSelectElement>('roll-key');
    keyOfTheSketch.value = '7';
    element<HTMLSelectElement>('roll-scale').value = 'minor';
    keyOfTheSketch.dispatchEvent(new Event('change'));
    expect(chords()).toEqual(['Gmi', 'Adimii°', 'B♭III', 'Cmiv', 'Dmv', 'E♭VI', 'FVII']);

    // Listening, it only reads: the circle stays, the drawer of chords to write goes, and is back with the editing.
    const aSlice = (): Element | null => element('roll-circle').querySelector('[data-ring="major"][data-place="0"]');
    expect(aSlice()?.getAttribute('tabindex')).toBe('0');
    element<HTMLButtonElement>('roll-edit').click();
    expect([element('roll-side').hidden, element('roll-side').dataset['writes'], element('roll-chords').hidden]).toEqual([false, 'false', true]);
    expect([open.hidden, open.dataset['away']]).toEqual([false, undefined]);
    // Its slices only named, and no stop for a key.
    expect([aSlice()?.getAttribute('tabindex'), aSlice()?.getAttribute('aria-label')]).toEqual(['-1', 'C']);
    element<HTMLButtonElement>('roll-edit').click();
    expect([element('roll-side').hidden, element('roll-side').dataset['writes'], element('roll-chords').hidden]).toEqual([false, 'true', false]);
    expect(aSlice()?.getAttribute('tabindex')).toBe('0');
    // Put away by its button.
    open.click();
    expect(open.getAttribute('aria-pressed')).toBe('false');
    expect(element('roll-side').hidden).toBe(true);
    expect(notes()).toEqual(original);

    function key(init: KeyboardEventInit): void {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    }
  });

  it('names the chords the notes make in a lane under them while the chords are open, and none once they are put away', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    // C for a bar of four beats, and A minor for the next, at half a second a beat.
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((midi) => [
        { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi },
      ]);
    sketches.begin(
      {
        events: [...held([60, 64, 67], 0, 2_000), ...held([57, 60, 64], 2_000, 4_000)],
        beats: Array.from({ length: 8 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Lane',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const stage = (): HTMLElement | null => element('roll-body').closest<HTMLElement>('.roll-stage');
    const lane = (): string[] => (view.rollScene?.chords ?? []).map((chord) => `${String(chord.fromMs)}-${String(chord.untilMs)} ${chord.name} ${chord.numeral}`);

    expect(stage()?.dataset['chords']).toBe('false');
    expect(lane()).toEqual([]);
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(stage()?.dataset['chords']).toBe('true');
    expect(lane()).toEqual(['0-2000 C I', '2000-4000 Am vi']);

    // A pointer resting on one is told what it is.
    // Asked for each time: the drawing is drawn again as notes are chosen.
    const theLane = (): HTMLCanvasElement => {
      const found = element('roll-body').querySelector<HTMLCanvasElement>('.roll__chords > .roll__paint');
      if (found === null) {
        throw new Error('No lane of chords.');
      }
      return found;
    };
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    theLane().dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 2.5 * zoom }));
    expect(theLane().title).toBe('Am (vi): the chord the notes here make');

    // Nothing on it is a note: a press there over where a note's row would
    // be, read off the grid as a point is, takes hold of none and deletes
    // none, and a second tap writes none - over a chord it is the chord's.
    const highest = view.rollScene?.highest ?? 0;
    const scrolledDown =
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const overE4 = { clientX: 1.2 * zoom, clientY: (highest - 64 + 0.5) * 13 - scrolledDown };
    const overD4 = { ...overE4, clientY: overE4.clientY + 2 * 13 };
    const notes = (): number => (sketches.list()[0]?.events ?? []).filter((event) => event.kind === 'noteOn').length;
    const chosenKeys = (): number[][] =>
      (view.rollScene?.notes ?? [])
        .filter((note) => note.chosen === true)
        .map((note) => [note.fromMs, highest - note.row])
        .sort(([a = 0, x = 0], [b = 0, y = 0]) => a - b || x - y);
    const marker = (): string | undefined =>
      element('roll-body').querySelector<HTMLElement>('.roll__place-mark')?.style.getPropertyValue('--roll-at');
    const cChosen = [
      [0, 60],
      [0, 64],
      [0, 67],
    ];
    expect(notes()).toBe(6);
    for (const over of [overE4, overD4]) {
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...over }, theLane());
      tapTheDrawing({ pointerType: 'mouse', button: 0, ...over }, theLane());
      theLane().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...over }));
      theLane().dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', ...over }));
      expect(notes()).toBe(6);
      expect(chosenKeys()).toEqual(cChosen);
      expect(element('roll-body').dataset['grip']).toBeUndefined();
    }
    // Past the last chord, the same: nothing written, the choice let go of
    // and the marker where it was tapped.
    const pastTheChords = { ...overD4, clientX: 4.5 * zoom };
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...pastTheChords }, theLane());
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...pastTheChords }, theLane());
    expect(notes()).toBe(6);
    expect(marker()).toBe('4.500');
    // And the same press on the grid is on the note.
    const grid = element('roll-body').querySelector<HTMLElement>('.roll__grid > .roll__paint');
    grid?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', ...overE4 }));
    expect(element('roll-body').dataset['grip']).toBe('note');

    // A tap on a chord chooses its notes, rims it, and puts the marker where it begins.
    const overAm = { clientX: 2.5 * zoom, clientY: overE4.clientY };
    tapTheDrawing({ pointerType: 'touch', button: 0, ...overAm }, theLane());
    expect(chosenKeys()).toEqual([
      [2000, 57],
      [2000, 60],
      [2000, 64],
    ]);
    expect((view.rollScene?.chords ?? []).map((chord) => chord.chosen)).toEqual([false, true]);
    expect(marker()).toBe('2.000');
    // With a key held, the other's added to them; without, chosen alone.
    tapTheDrawing({ pointerType: 'mouse', button: 0, ctrlKey: true, ...overE4 }, theLane());
    expect(chosenKeys()).toHaveLength(6);
    expect((view.rollScene?.chords ?? []).map((chord) => chord.chosen)).toEqual([true, true]);
    expect(marker()).toBe('0.000');
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...overE4 }, theLane());
    expect(chosenKeys()).toEqual(cChosen);
    // As Safari sends a tap: pressed on the lane, the click to the drawing,
    // which took the pointer as it went down - and over a note's row.
    const tapAsSafariDoes = (at: { clientX: number; clientY: number }): void => {
      theLane().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 41, pointerType: 'touch', button: 0, ...at }));
      element('roll-body').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 41, pointerType: 'touch', button: 0, ...at }));
      element('roll-body').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, ...at }));
    };
    tapAsSafariDoes({ clientX: 2.5 * zoom, clientY: overE4.clientY });
    expect(chosenKeys()).toEqual([
      [2000, 57],
      [2000, 60],
      [2000, 64],
    ]);
    expect(marker()).toBe('2.000');
    // And a tap on the grid itself is still the grid's.
    tapTheDrawing({ pointerType: 'mouse', button: 0, ...overE4 }, element('roll-body').querySelector('.roll__grid > .roll__paint') ?? theLane());
    expect(chosenKeys()).toEqual([[0, 64]]);

    // Put away, there is no lane; listening rather than editing, it is there to read.
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(stage()?.dataset['chords']).toBe('false');
    expect(lane()).toEqual([]);
    element<HTMLButtonElement>('roll-chords-open').click();
    element<HTMLButtonElement>('roll-edit').click();
    expect(stage()?.dataset['chords']).toBe('true');
    expect(lane().length).toBeGreaterThan(0);
  });

  it('sounds a chord tapped in the lane as it chooses it, each pitch once, for a moment, the one before silenced', async () => {
    const { view, sketches, instrument, clock } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number, velocity = 0.5) =>
      midis.flatMap((midi) => [
        { kind: 'noteOn' as const, atMs, midi, velocity },
        { kind: 'noteOff' as const, atMs: upAtMs, midi },
      ]);
    sketches.begin(
      {
        // C for two bars of a second, its E struck twice, harder the second
        // time; A minor for the third, its A struck at the end of the second
        // and held into it.
        events: [
          ...held([60, 67], 0, 2_000),
          ...held([64], 0, 900, 0.4),
          ...held([64], 1_000, 2_000, 0.8),
          ...held([57], 1_900, 3_000),
          ...held([60, 64], 2_000, 3_000),
        ],
        beats: Array.from({ length: 12 }, (_, beat) => ({ atMs: beat * 250, beat: beat % 4, beatsInBar: 4 })),
      },
      'Heard',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(element('sheet-roll').dataset['chords']).toBe('true');
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const lane = (): Element => element('roll-body').querySelector('.roll__chords > .roll__paint') ?? element('roll-body');
    const played = (): string[] => instrument.played.map((note) => `${String(note.midi)}@${String(note.velocity)}`).sort();

    instrument.played.length = 0;
    clock.advance(1_000);
    const struckAt = clock.now();
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 0.5 * zoom, clientY: 5 }, lane());
    // The A struck at its end is its own as well.
    expect(played()).toEqual(['57@0.5', '60@0.5', '64@0.8', '67@0.5']);
    expect(instrument.stopped.slice(-4).map((note) => note.atMs)).toEqual([1, 2, 3, 4].map(() => struckAt + 1_200));
    // The next, as long as it lasts where that is less; the one before silenced first.
    instrument.played.length = 0;
    instrument.stopped.length = 0;
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 2.4 * zoom, clientY: 5 }, lane());
    expect(instrument.stopped.slice(0, 4).map((note) => `${String(note.midi)}${note.atMs === undefined ? ' now' : ''}`).sort()).toEqual([
      '57 now',
      '60 now',
      '64 now',
      '67 now',
    ]);
    // Heard whole, the A held into it too; chosen, only its own.
    expect(played()).toEqual(['57@0.5', '60@0.5', '64@0.5']);
    expect((view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs)).toEqual([2_000, 2_000]);
    expect((view.rollScene?.notes ?? []).filter((note) => note.heldIntoTheChordChosen === true).map((note) => note.fromMs)).toEqual([1_900]);
    expect(instrument.stopped.slice(4).map((note) => note.atMs)).toEqual([1, 2, 3].map(() => clock.now() + 1_000));
    // Put away, the sheet says so too.
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(element('sheet-roll').dataset['chords']).toBe('false');
  });

  it('reads the chords of a run of a score in the keys of the score, where the run began late on its clock', async () => {
    const { view, runtime, clock, midi } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: 'mode.wait', countInBars: 0 });
    await runtime.controller.openScore({
      ...twoBarExercise({ title: 'Played', key: KeySignature.minor(0) }),
      keyChanges: [{ measureIndex: 1, key: KeySignature.major(1) }],
    });
    clock.advance(10_000);
    element<HTMLButtonElement>('focus-play').click();
    const session = runtime.controller.session;
    for (let guard = 50; session?.status === 'running' && guard > 0; guard -= 1) {
      const step = session.currentStep;
      if (step === null) {
        break;
      }
      clock.advance(1_000);
      for (const key of step.expectedMidi) {
        midi.noteOn(key, clock.now());
      }
    }
    clock.advance(2_000);
    expect(session?.status).toBe('completed');
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    element<HTMLButtonElement>('roll-chords-open').click();
    element<HTMLButtonElement>('roll-chart-open').click();
    // Each bar in its own key, the change at the second bar on the run's clock as the notes are.
    const chart = element('roll-chart');
    expect([...chart.querySelectorAll('.roll-chart__bar')].map((bar) => bar.querySelector('.roll-chart__key')?.textContent ?? '')).toEqual([
      'A minor',
      'G major',
    ]);
  });

  it('reads the chords of a score as its pedal holds them, a broken chord in the bass heard with its third', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    // In A minor, the pedal down from the first bar: a quaver of G♯ and of B under E, B held above.
    await runtime.controller.openScore({
      ...twoBarExercise({ title: 'Pedalled', key: KeySignature.minor(0) }),
      pedalMarks: [{ measureIndex: 0, offsetTicks: 0, type: 'start' as const, line: true }],
      staves: [
        {
          staffNumber: 1,
          voice: 1,
          clef: 'treble' as const,
          clefChanges: [],
          measures: [bar(noteEntry(p('B4'), Duration.WHOLE)), bar(noteEntry([p('G#4'), p('B4'), p('D5')], Duration.WHOLE))],
        },
        {
          staffNumber: 2,
          voice: 2,
          clef: 'bass' as const,
          clefChanges: [],
          measures: [bar(noteEntry(p('G#3'), Duration.EIGHTH), noteEntry(p('B3'), Duration.EIGHTH), noteEntry(p('E4'), Duration.DOTTED_HALF)), bar(restEntry(Duration.WHOLE))],
        },
      ],
    });
    element<HTMLButtonElement>('focus-roll').click();
    element<HTMLButtonElement>('roll-chords-open').click();
    element<HTMLButtonElement>('roll-chart-open').click();
    expect(
      [...element('roll-chart').querySelectorAll('.roll-chart__chord')].map(
        (chord) => `${chord.querySelector('.roll-chart__name')?.textContent ?? ''} ${chord.querySelector('.roll-chart__numeral')?.textContent ?? ''}`,
      ),
    ).toEqual(['E/G♯ V', 'G♯dim ♯vii°']);
  });

  it('names and numbers the chord of the keys held in the scale of the sketch, beside it and in the middle of the circle', async () => {
    const { view, sketches, midi, clock } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 57, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 1_500, midi: 57 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'In A minor',
      1,
      { fifths: 0, mode: 'minor' },
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    // Its leading note's chord: G♯, not the A♭ a key without sharps would spell.
    for (const key of [68, 71, 74]) {
      midi.noteOn(key, clock.now());
    }
    expect(element('roll-chord-held').textContent?.trim()).toBe('G♯dim');
    element<HTMLButtonElement>('roll-chords-open').click();
    const circle = element('roll-circle');
    expect([
      circle.querySelector('.roll-circle__sounding-name')?.textContent,
      circle.querySelector('.roll-circle__sounding-numeral')?.textContent,
    ]).toEqual(['G♯dim', '♯vii°']);
  });

  it('offers no chords beside a recording, whose keys nothing says, though a score is open, nor beside a sketch no longer kept', async () => {
    const { view, runtime, sketches, midi, clock } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ title: 'Open' }));
    const open = element<HTMLButtonElement>('roll-chords-open');
    midi.noteOn(60, clock.now());
    clock.advance(300);
    midi.noteOff(60, clock.now());
    element<HTMLButtonElement>('focus-keep').click();
    rowButton('takes-list', 'Look at this take').click();
    expect(open.hidden).toBe(true);
    element<HTMLButtonElement>('roll-close').click();
    // A sketch shown, and let go of elsewhere.
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Gone',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    expect(open.hidden).toBe(false);
    sketches.remove(sketch.id);
    open.click();
    expect(open.hidden).toBe(true);
  });

  it('reads a score in the key its music comes home to, where its signature says only which notes are flat, and begins a sketch of it there', async () => {
    const { view, runtime, sketches } = createRig();
    await view.initialize();
    const inDMinor = [
      ['D3', 'F4', 'A4'],
      ['G3', 'Bb4', 'D5'],
      ['A3', 'C#5', 'E5'],
      ['D3', 'F4', 'A4'],
    ];
    // One flat, which F major is written with as well.
    await runtime.controller.openScore(chordsExercise([...inDMinor, ...inDMinor], { title: 'One flat', key: KeySignature.major(-1) }));
    element<HTMLButtonElement>('focus-roll').click();
    element<HTMLButtonElement>('roll-chords-open').click();
    element<HTMLButtonElement>('roll-chart-open').click();
    const said = [...element('roll-chart').querySelectorAll('.roll-chart__chord')].map(
      (chord) =>
        `${chord.querySelector('.roll-chart__key')?.textContent ?? '-'} ${chord.querySelector('.roll-chart__name')?.textContent ?? ''} ${chord.querySelector('.roll-chart__numeral')?.textContent ?? ''}`,
    );
    expect(said.slice(0, 3)).toEqual(['D minor Dm i', '- Gm iv', '- A V']);
    // The circle reads it there too: D minor the tonic, F the third.
    const numeralOf = (name: string): string | undefined =>
      [...element('roll-circle').querySelectorAll('.roll-circle__label')]
        .find((label) => label.querySelector('.roll-circle__name')?.textContent === name)
        ?.querySelector('.roll-circle__numeral')?.textContent ?? undefined;
    expect([numeralOf('Dm'), numeralOf('F')]).toEqual(['i', 'III']);
    element<HTMLButtonElement>('roll-edit').click();
    expect(sketches.list()[0]?.key).toEqual({ fifths: -1, mode: 'minor' });
  });

  it('reads the chords of a score in its own keys, the circle and the chart there to read and nothing to write with', async () => {
    const { view, runtime, clock, instrument } = createRig();
    await view.initialize();
    // In A minor for a bar, then G major.
    await runtime.controller.openScore({
      ...twoBarExercise({ title: 'Read', key: KeySignature.minor(0) }),
      keyChanges: [{ measureIndex: 1, key: KeySignature.major(1) }],
      rehearsalMarks: [
        { measureIndex: 0, offsetTicks: 0, text: 'Verse' },
        { measureIndex: 1, offsetTicks: 0, text: 'Chorus' },
      ],
    });
    element<HTMLButtonElement>('focus-roll').click();
    const open = element<HTMLButtonElement>('roll-chords-open');
    const side = element('roll-side');
    const circle = element('roll-circle');
    // There for the score, to read.
    expect([open.hidden, open.title]).toEqual([false, 'The chords of the music: the circle of fifths and their chart']);
    open.click();
    // The circle to read, and nothing to write with: no drawer, no goals, slices no stop for a key.
    expect([side.hidden, side.dataset['writes'], element('roll-chords').hidden]).toEqual([false, 'false', true]);
    const slice = circle.querySelector('[data-ring="major"][data-place="0"]');
    expect([slice?.getAttribute('tabindex'), slice?.getAttribute('aria-label')]).toEqual(['-1', 'C']);
    expect(circle.querySelector('.roll-circle__middle')?.getAttribute('tabindex')).toBe('-1');
    // The chart, in the score's own keys, each named where it begins.
    element<HTMLButtonElement>('roll-chart-open').click();
    const chart = element('roll-chart');
    const said = (): string[] =>
      [...chart.querySelectorAll('.roll-chart__chord')].map(
        (chord) =>
          `${chord.querySelector('.roll-chart__key')?.textContent ?? '-'} ${chord.querySelector('.roll-chart__name')?.textContent ?? ''} ${chord.querySelector('.roll-chart__numeral')?.textContent ?? ''}`,
      );
    expect(said()).toEqual(['A minor F5/C VI5', 'G major G5 I5']);
    // Its parts as the score names them, each beginning a row.
    expect([...chart.querySelectorAll<HTMLElement>('.roll-chart__bar')].map((bar) => bar.dataset['section'] ?? null)).toEqual(['Verse', 'Chorus']);
    // A chord pressed puts the cursor there, nothing being chosen to write over, and is heard; the circle reads it in G.
    clock.advance(1_000);
    instrument.played.length = 0;
    [...chart.querySelectorAll<HTMLElement>('.roll-chart__chord')][1]?.click();
    expect([...new Set(instrument.played.map((note) => note.midi))].sort((a, b) => a - b)).toEqual([43, 50, 67]);
    expect([...chart.querySelectorAll<HTMLElement>('[data-here]')].map((chord) => chord.querySelector('.roll-chart__name')?.textContent)).toEqual(['G5']);
    expect(`${circle.querySelector('.roll-circle__sounding-name')?.textContent ?? ''} ${circle.querySelector('.roll-circle__sounding-numeral')?.textContent ?? ''}`).toBe('G5 I5');
    expect(circle.querySelectorAll('[data-ring][data-in-the-key]')).toHaveLength(7);
    // D, the dominant of G and nothing of A minor; F, the other way round.
    expect(circle.querySelector('[data-ring="major"][data-place="2"]')?.getAttribute('data-in-the-key')).toBe('true');
    expect(circle.querySelector('[data-ring="major"][data-place="11"]')?.hasAttribute('data-in-the-key')).toBe(false);
    // Tapped in the lane under the notes, a chord is heard too, and the cursor goes where it begins.
    element<HTMLButtonElement>('roll-chart-open').click();
    const lane = element('roll-body').querySelector<HTMLCanvasElement>('.roll__chords > .roll__paint');
    if (lane === null) {
      throw new Error('No lane of chords.');
    }
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    clock.advance(1_000);
    instrument.played.length = 0;
    tapTheDrawing({ pointerType: 'touch', button: 0, clientX: 1.5 * zoom, clientY: 5 }, lane);
    expect([...new Set(instrument.played.map((note) => note.midi))].sort((a, b) => a - b)).toEqual([48, 60, 62, 64, 65]);
    expect(`${circle.querySelector('.roll-circle__sounding-name')?.textContent ?? ''}`).toBe('F5/C');
  });

  it('writes a chord of the drawer over the chord tapped in the lane, moving its notes as little as they can', async () => {
    const { view, sketches, instrument } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((midi) => [
        { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi },
      ]);
    // C in the left hand under a melody in the right for a bar; then G
    // in the right hand alone.
    const sketch = sketches.begin(
      {
        events: [...held([48, 52, 55], 0, 2_000), ...held([76], 0, 1_000), ...held([79], 1_000, 2_000), ...held([67, 71, 74], 2_000, 4_000), ...held([78], 3_000, 3_250)],
        beats: Array.from({ length: 8 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Over',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const theLane = (): HTMLCanvasElement => {
      const found = element('roll-body').querySelector<HTMLCanvasElement>('.roll__chords > .roll__paint');
      if (found === null) {
        throw new Error('No lane of chords.');
      }
      return found;
    };
    const drawer = (name: string): HTMLButtonElement => {
      const found = [...element('roll-chords-list').querySelectorAll<HTMLButtonElement>('[data-chord]')].find(
        (button) => button.querySelector('.roll-chords__name')?.textContent === name,
      );
      if (found === undefined) {
        throw new Error(`No ${name} in the drawer.`);
      }
      return found;
    };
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
        .sort(([a = 0, x = 0], [b = 0, y = 0]) => a - b || x - y);
    };
    const lane = (): string[] => (view.rollScene?.chords ?? []).map((chord) => `${String(chord.fromMs)} ${chord.name}`);
    const original = notes();
    expect(lane()).toEqual(['0 C', '2000 G']);
    const marker = (): string | undefined =>
      element('roll-body').querySelector<HTMLElement>('.roll__place-mark')?.style.getPropertyValue('--roll-at');

    // Tapped, the drawer's buttons say they write over it; the chord it
    // already is changes nothing, and nothing is there to be put back.
    tapTheDrawing({ pointerType: 'touch', button: 0, clientX: 0.5 * zoom, clientY: 5 }, theLane());
    expect(drawer('F').title).toBe('Make the chosen C F (IV), moving its notes as little as they can');
    drawer('C').click();
    expect(notes()).toEqual(original);
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBe('true');
    drawer('F').click();
    // The left hand's C E G moved to F, C and A, in their own time; the melody stays.
    expect(notes()).toEqual([
      [0, 41, 2_000],
      [0, 48, 2_000],
      [0, 57, 2_000],
      [0, 76, 1_000],
      [1_000, 79, 2_000],
      ...original.slice(5),
    ]);
    expect(instrument.played.slice(-3).map((note) => note.midi)).toEqual([41, 48, 57]);
    // And named in the lane as what it now is.
    expect(lane()).toEqual(['0 F', '2000 G']);
    expect(marker()).toBe('0.000');
    // Still the chord chosen, so another is tried over it at once.
    expect((view.rollScene?.chords ?? []).map((chord) => chord.chosen)).toEqual([true, false]);
    expect(drawer('G').title).toMatch(/^Make the chosen /);
    // One change, put back as one.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', code: 'KeyZ', ctrlKey: true }));
    expect(notes()).toEqual(original);

    // In one hand alone, every key of the chord moves.
    tapTheDrawing({ pointerType: 'touch', button: 0, clientX: 2.5 * zoom, clientY: 5 }, theLane());
    drawer('Am').click();
    // Every key of the chord: a note passing over it that is none of its tones stays.
    expect(notes().slice(5)).toEqual([
      [2_000, 69, 4_000],
      [2_000, 72, 4_000],
      [2_000, 76, 4_000],
      [3_000, 78, 3_250],
    ]);
    // Two chords chosen, it is written where the cursor is.
    tapTheDrawing({ pointerType: 'mouse', button: 0, ctrlKey: true, clientX: 0.5 * zoom, clientY: 5 }, theLane());
    expect(drawer('F').title).toMatch(/^Write F \(IV\) where the cursor is/);

    // Chosen any other way, a chord of the drawer is written where the cursor is.
    tapTheDrawing({ pointerType: 'touch', button: 0, clientX: 0.5 * zoom, clientY: 5 }, theLane());
    element<HTMLButtonElement>('roll-select').click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a', code: 'KeyA', ctrlKey: true }));
    expect(drawer('F').title).toMatch(/^Write F \(IV\) where the cursor is/);
    const before = notes().length;
    drawer('F').click();
    expect(notes().length).toBe(before + 3);
  });

  it('sounds a chord of the drawer while it is held, slid over the others, and writes the one let go of', async () => {
    // jsdom lays nothing out, so where a pointer is says which chord it is
    // over: the chords stand fifty pixels apart down the drawer, and
    // anywhere else is off them.
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: (_x: number, y: number): Element | null =>
        element('roll-chords-list').querySelector(`[data-chord="${String(Math.floor(y / 50))}"] .roll-chords__name`) ??
        document.body,
    });
    try {
      const { view, sketches, instrument, clock } = createRig();
      await view.initialize();
      const sketch = sketches.begin(
        {
          events: [
            { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: 1_000, midi: 60 },
          ],
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Palette',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      element<HTMLButtonElement>('roll-chords-open').click();
      const chord = (at: number): HTMLElement => {
        const found = element('roll-chords-list').querySelector<HTMLElement>(`[data-chord="${String(at)}"]`);
        if (found === null) {
          throw new Error(`No chord ${String(at)} in the drawer.`);
        }
        return found;
      };
      const pointer = (type: string, on: EventTarget, at: number, more: PointerEventInit = {}): void => {
        on.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientY: at * 50 + 10, ...more }));
      };
      const written = (): number[][] =>
        (sketches.find(sketch.id)?.events ?? [])
          .filter((event) => event.kind === 'noteOn')
          .map((event) => [event.atMs, event.midi])
          .slice(1);
      const heard = (): (number | undefined)[][] => instrument.played.map((note) => [note.midi, note.atMs]);
      const silenced = (): (number | undefined)[][] => instrument.stopped.map((note) => [note.midi, note.atMs]);
      const [C, , , F, , Am] = [0, 1, 2, 3, 4, 5];
      const begun = clock.now();
      instrument.played.length = 0;
      instrument.stopped.length = 0;

      // Pressed, heard whole and at once; nothing written until it is let go of.
      pointer('pointerdown', chord(Am), Am);
      expect(heard()).toEqual([
        [69, begun],
        [72, begun],
        [76, begun],
      ]);
      expect(written()).toEqual([]);
      // Slid onto another, the one before let go of and this one struck.
      clock.advance(100);
      pointer('pointermove', chord(Am), F);
      expect(silenced()).toEqual([
        [69, undefined],
        [72, undefined],
        [76, undefined],
      ]);
      expect(heard().slice(3)).toEqual([
        [65, begun + 100],
        [69, begun + 100],
        [72, begun + 100],
      ]);
      // Let go of at once, it is written there, struck nothing more, and
      // sounds on as long as it is written: to the next line of the grid.
      pointer('pointerup', chord(Am), F);
      chord(F).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      expect(written()).toEqual([
        [0, 65],
        [0, 69],
        [0, 72],
      ]);
      expect(heard()).toHaveLength(6);
      expect(silenced().slice(3)).toEqual([
        [65, begun + 100 + 500],
        [69, begun + 100 + 500],
        [72, begun + 100 + 500],
      ]);

      // Held longer than it is written, it ends as it is let go of; and
      // heard whole, though the key the sketch already holds there is not
      // written again.
      instrument.stopped.length = 0;
      pointer('pointerdown', chord(C), C);
      expect(heard().slice(6)).toEqual([
        [60, begun + 100],
        [64, begun + 100],
        [67, begun + 100],
      ]);
      clock.advance(2_000);
      pointer('pointerup', chord(C), C);
      expect(written().slice(3)).toEqual([
        [500, 64],
        [500, 67],
      ]);
      expect(silenced()).toEqual([
        [60, begun + 2_100],
        [64, begun + 2_100],
        [67, begun + 2_100],
      ]);

      // Slid off the chords, silent, and let go of there, it writes nothing.
      instrument.stopped.length = 0;
      pointer('pointerdown', chord(C), C);
      pointer('pointermove', chord(C), -1);
      expect(silenced()).toEqual([
        [60, undefined],
        [64, undefined],
        [67, undefined],
      ]);
      pointer('pointerup', chord(C), -1);
      expect(written()).toHaveLength(5);
      expect(heard()).toHaveLength(12);

      // A mouse's right button only deletes, and is not heard.
      pointer('pointerdown', chord(C), C, { pointerType: 'mouse', button: 2 });
      expect(heard()).toHaveLength(12);

      // Taken from the finger by the browser, it is let go of and writes nothing.
      instrument.stopped.length = 0;
      pointer('pointerdown', chord(C), C);
      pointer('pointercancel', chord(C), C);
      expect(silenced().map(([midi]) => midi)).toEqual([60, 64, 67]);
      expect(written()).toHaveLength(5);

      // A second finger on the chords lets go of what the first held.
      instrument.stopped.length = 0;
      pointer('pointerdown', chord(C), C);
      pointer('pointerdown', chord(Am), Am, { pointerId: 8 });
      expect(silenced().map(([midi]) => midi)).toEqual([60, 64, 67]);
      pointer('pointerup', chord(Am), -1, { pointerId: 8 });

      // Deleting, a chord is only deleted: neither heard nor written.
      const writtenNow = written().length;
      element<HTMLButtonElement>('roll-chords-keep').click();
      element<HTMLButtonElement>('roll-chords-forget').click();
      const kept = 7;
      const before = heard().length;
      pointer('pointerdown', chord(kept), kept, { pointerType: 'mouse', button: 0 });
      pointer('pointerup', chord(kept), kept, { pointerType: 'mouse', button: 0 });
      chord(kept).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      expect(heard()).toHaveLength(before);
      expect(written()).toHaveLength(writtenNow);
      expect(element('roll-chords-list').querySelector(`[data-chord="${String(kept)}"]`)).toBeNull();

      // Where the drawer holds more than is seen, a finger moving as it
      // comes down scrolls it: the chord it struck silenced, and nothing
      // written where it is let go of. A finger only resting unsteadily is
      // not moving yet.
      const column = element('roll-chords');
      let scrolled = 200;
      Object.defineProperty(column, 'scrollHeight', { configurable: true, value: 900 });
      Object.defineProperty(column, 'clientHeight', { configurable: true, value: 300 });
      Object.defineProperty(column, 'scrollTop', {
        configurable: true,
        get: () => scrolled,
        set: (to: number) => {
          scrolled = to;
        },
      });
      instrument.stopped.length = 0;
      const heardBefore = heard().length;
      const writtenBefore = written().length;
      pointer('pointerdown', chord(C), C);
      pointer('pointermove', chord(C), C, { clientY: 10 + 3 });
      expect([scrolled, silenced()]).toEqual([200, []]);
      pointer('pointermove', chord(C), C, { clientY: 10 + 60 });
      expect(scrolled).toBe(140);
      expect(silenced().map(([midi]) => midi)).toEqual([60, 64, 67]);
      pointer('pointermove', chord(C), C, { clientY: 10 - 50 });
      expect(scrolled).toBe(250);
      pointer('pointerup', chord(C), F);
      expect(heard()).toHaveLength(heardBefore + 3);
      expect(written()).toHaveLength(writtenBefore);
      // Resting first, it slides over them, as where there is nothing to scroll.
      pointer('pointerdown', chord(C), C);
      clock.advance(300);
      pointer('pointermove', chord(C), F);
      expect(heard().slice(-3).map(([midi]) => midi)).toEqual([65, 69, 72]);
      expect(scrolled).toBe(250);
      pointer('pointerup', chord(C), F);
      expect(written()).toHaveLength(writtenBefore + 3);
      // A mouse, which scrolls with its wheel, slides at once.
      pointer('pointerdown', chord(C), C, { pointerType: 'mouse', button: 0 });
      pointer('pointermove', chord(C), Am, { pointerType: 'mouse', button: 0 });
      expect(heard().slice(-3).map(([midi]) => midi)).toEqual([69, 72, 76]);
      pointer('pointerup', chord(C), -1, { pointerType: 'mouse', button: 0 });
    } finally {
      Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });

  it('keeps the chosen notes as a chord in the drawer, writes it, and lets go of it', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [2_000, 2_400, 48],
          [2_000, 2_400, 55],
          [2_000, 2_400, 64],
          [2_500, 3_000, 60],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Kept',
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
    const tap = (ms: number, midi: number, adding = true): void => {
      tapTheDrawing({
        pointerType: 'mouse',
        button: 0,
        shiftKey: adding,
        clientX: (ms / 1000) * zoom,
        clientY: (highest - midi + 0.5) * 13 - scrolledDown,
      });
    };
    const written = (from: number): number[][] => {
      const events = sketches.find(sketch.id)?.events ?? [];
      return events
        .flatMap((event, index) => {
          if (event.kind !== 'noteOn' || event.atMs < from || event.atMs >= 2_000) {
            return [];
          }
          const off = events.slice(index + 1).find((later) => later.kind === 'noteOff' && later.midi === event.midi);
          return [[event.atMs, event.midi, off?.atMs ?? -1]];
        })
        .sort(([one = 0, a = 0], [other = 0, b = 0]) => one - other || a - b);
    };
    element<HTMLButtonElement>('roll-chords-open').click();
    const list = element('roll-chords-list');
    const buttons = (): HTMLButtonElement[] => [...list.querySelectorAll<HTMLButtonElement>('[data-chord]')];
    const keep = element<HTMLButtonElement>('roll-chords-keep');

    // Nothing chosen, or one note, is no chord to keep.
    expect(keep.dataset['idle']).toBe('true');
    expect(keep.title).toContain('Choose two notes or more first');
    tap(2_600, 60, false);
    expect(keep.dataset['idle']).toBe('true');
    // C over its fifth and third, kept: after the key's own, with its bass under its name.
    tap(2_100, 48, false);
    tap(2_100, 55);
    tap(2_100, 64);
    expect(keep.dataset['idle']).toBeUndefined();
    expect(keep.textContent).toBe('+');
    expect(keep.title).toBe('Keep C, the chosen notes, as a chord');
    keep.click();
    expect(sketches.keptChords()).toEqual([[48, 55, 64]]);
    expect(buttons().map((button) => button.textContent)).toEqual(['CI', 'Dmii', 'Emiii', 'FIV', 'GV', 'Amvi', 'Bdimvii°', 'CC3']);
    expect(buttons().map((button) => button.classList.contains('roll-chords__chord--kept'))).toEqual([
      false, false, false, false, false, false, false, true,
    ]);
    // The same notes chosen, it lets go of them.
    expect(keep.textContent).toBe('\u2212');
    expect(keep.title).toBe('Take C out of the chords kept');

    // A chord of the key is there already.
    buttons()[5]?.click();
    expect(written(0)).toEqual([
      [0, 69, 500],
      [0, 72, 500],
      [0, 76, 500],
    ]);
    expect(keep.dataset['idle']).toBe('true');
    expect(keep.title).toBe("Am is the key's own vi, here already.");
    keep.click();
    expect(sketches.keptChords()).toEqual([[48, 55, 64]]);

    // The one kept is written as it was kept, after it.
    buttons()[7]?.click();
    expect(written(500)).toEqual([
      [500, 48, 1_000],
      [500, 55, 1_000],
      [500, 64, 1_000],
    ]);
    // And let go of, it is gone from the drawer; the notes written stay.
    keep.click();
    expect(sketches.keptChords()).toEqual([]);
    expect(buttons()).toHaveLength(7);
    expect(keep.textContent).toBe('+');
    expect(written(500)).toHaveLength(3);
  });

  it('deletes chords kept from the drawer by its delete switch, or by the right button, and never the key\'s own', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 2_000, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 2_400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Forgetting',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const open = element<HTMLButtonElement>('roll-chords-open');
    const forget = element<HTMLButtonElement>('roll-chords-forget');
    const list = element('roll-chords-list');
    const buttons = (): HTMLButtonElement[] => [...list.querySelectorAll<HTMLButtonElement>('[data-chord]')];
    const noteCount = (): number => sketches.find(sketch.id)?.noteCount ?? -1;
    const key = (init: KeyboardEventInit): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    };
    /** Shut and opened again, so the drawer is drawn from the chords kept now. */
    const reopen = (): void => {
      open.click();
      open.click();
    };
    open.click();

    // Nothing kept, nothing to delete.
    expect(forget.dataset['idle']).toBe('true');
    expect(forget.title).toBe('Delete chords you kept. None is kept yet.');
    forget.click();
    expect(forget.getAttribute('aria-pressed')).toBe('false');

    sketches.keepTheChord([48, 55, 64]);
    sketches.keepTheChord([57, 60, 64, 67]);
    reopen();
    expect(forget.dataset['idle']).toBeUndefined();
    expect(forget.title).toBe('Delete chords you kept: then a tap on one deletes it');
    forget.click();
    expect(forget.getAttribute('aria-pressed')).toBe('true');
    expect(forget.title).toBe('Done deleting chords');
    expect(list.dataset['forgetting']).toBe('true');
    // The ones kept marked to be deleted, the key's own not.
    expect(buttons().map((button) => button.textContent)).toEqual([
      'CI', 'Dmii', 'Emiii', 'FIV', 'GV', 'Amvi', 'Bdimvii°', 'C×', 'Am7×',
    ]);
    expect(buttons()[7]?.title).toBe('Delete C (C3) from the chords kept');
    expect(buttons()[0]?.title).toBe("C is the key's own, and is not deleted");

    // A key's own tapped: neither deleted nor written.
    buttons()[0]?.click();
    expect(noteCount()).toBe(1);
    expect(sketches.keptChords()).toHaveLength(2);
    // One kept tapped: deleted, and nothing written.
    buttons()[7]?.click();
    expect(sketches.keptChords()).toEqual([[57, 60, 64, 67]]);
    expect(noteCount()).toBe(1);
    expect(forget.getAttribute('aria-pressed')).toBe('true');
    // Escape ends the deleting, and the sheet stays.
    key({ key: 'Escape' });
    expect(forget.getAttribute('aria-pressed')).toBe('false');
    expect(list.dataset['forgetting']).toBe('false');
    expect(element('sheet-roll').hidden).toBe(false);
    // Ended, a tap writes again.
    buttons()[7]?.click();
    expect(noteCount()).toBe(5);
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    // The last one deleted, the deleting ends by itself.
    forget.click();
    buttons()[7]?.click();
    expect(sketches.keptChords()).toEqual([]);
    expect(forget.getAttribute('aria-pressed')).toBe('false');
    expect(forget.dataset['idle']).toBe('true');
    // Shut, the drawer opens again writing, not deleting.
    sketches.keepTheChord([48, 55, 64]);
    reopen();
    forget.click();
    reopen();
    expect(forget.getAttribute('aria-pressed')).toBe('false');

    // The right button deletes one kept at once; a finger held there does not.
    const menu = (pointerType: string, at: number): boolean => {
      const target = buttons()[at];
      target?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType }));
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
      target?.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(menu('touch', 7)).toBe(false);
    expect(sketches.keptChords()).toHaveLength(1);
    expect(menu('mouse', 7)).toBe(true);
    expect(sketches.keptChords()).toEqual([]);
    expect(buttons()).toHaveLength(7);
    menu('mouse', 0);
    expect(buttons()).toHaveLength(7);
    expect(noteCount()).toBe(1);
  });

  it('breaks the chosen chords by the arrows beside Quantize, a key a step of the grid as it is drawn', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          [0, 2_000, 60],
          [0, 2_000, 64],
          [0, 2_000, 67],
          [3_000, 3_500, 72],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Broken',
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
    const tap = (ms: number, midi: number, adding = true): void => {
      tapTheDrawing({
        pointerType: 'mouse',
        button: 0,
        shiftKey: adding,
        clientX: (ms / 1000) * zoom,
        clientY: (highest - midi + 0.5) * 13 - scrolledDown,
      });
    };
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
    const chosen = (): number[][] =>
      (view.rollScene?.notes ?? [])
        .filter((note) => note.chosen === true)
        .map((note) => [note.fromMs, (view.rollScene?.highest ?? 0) - note.row])
        .sort(([one = 0, a = 0], [other = 0, b = 0]) => one - other || a - b);
    const undo = (): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', code: 'KeyZ', ctrlKey: true }));
    };
    const up = element<HTMLButtonElement>('roll-arpeggio-up');
    const down = element<HTMLButtonElement>('roll-arpeggio-down');
    const upAndDown = element<HTMLButtonElement>('roll-arpeggio-up-and-down');
    const original = notes();
    element<HTMLButtonElement>('roll-chords-open').click();

    // No chord chosen - nothing, or keys not struck together - nothing to break.
    for (const button of [up, down, upAndDown]) {
      expect(button.dataset['idle'], button.id).toBe('true');
      expect(button.title, button.id).toContain('Choose a chord first');
    }
    tap(100, 60, false);
    tap(3_100, 72);
    expect(up.dataset['idle']).toBe('true');
    up.click();
    expect(notes()).toEqual(original);

    // The chord chosen, broken up a beat a key over its two seconds; the
    // C alone stays as it was; and what it became is chosen.
    tap(100, 64);
    tap(100, 67);
    expect(up.dataset['idle']).toBeUndefined();
    expect(up.title).toBe('Break the chosen chords up, a key a step of the grid');
    up.click();
    expect(notes()).toEqual([
      [0, 60, 500],
      [500, 64, 1_000],
      [1_000, 67, 1_500],
      [1_500, 60, 2_000],
      [3_000, 72, 3_500],
    ]);
    expect(chosen()).toEqual([
      [0, 60],
      [500, 64],
      [1_000, 67],
      [1_500, 60],
      [3_000, 72],
    ]);
    // One change, put back as one.
    undo();
    expect(notes()).toEqual(original);

    down.click();
    expect(notes().slice(0, 4).map(([, midi]) => midi)).toEqual([67, 64, 60, 67]);
    undo();
    upAndDown.click();
    expect(notes().slice(0, 4).map(([, midi]) => midi)).toEqual([60, 64, 67, 64]);
    undo();

    // On a finer grid, faster.
    const grid = element<HTMLSelectElement>('roll-grid');
    grid.value = '2';
    grid.dispatchEvent(new Event('change', { bubbles: true }));
    up.click();
    expect(notes().slice(0, 8).map(([down = 0, midi = 0]) => [down, midi])).toEqual([
      [0, 60],
      [250, 64],
      [500, 67],
      [750, 60],
      [1_000, 64],
      [1_250, 67],
      [1_500, 60],
      [1_750, 64],
    ]);
  });
});
