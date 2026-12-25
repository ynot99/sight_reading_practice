// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { HOLD_MS } from '../../src/shared/holding.js';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { longExercise } from '../support/fixtures.js';
import { createRig, tapTheDrawing, element, headAt, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the slice on the ruler', () => {
  it('lays a slice in a sketch as the passage of the page written down from it, and in any other as its own', async () => {
    const { view, sketches, clock, runtime } = createRig();
    await view.initialize();
    const of = (title: string): MidiFileEvent[] =>
      title === ''
        ? []
        : Array.from({ length: 16 }, (_, at) => [
            { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
          ]).flat();
    const beats = [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 }));
    sketches.begin({ events: of('Sliced'), beats }, 'Sliced', 1);
    const other = sketches.begin({ events: of('Other'), beats }, 'Other', 2);
    const ofTheSketch = (name: string, does: string): HTMLButtonElement | null | undefined =>
      [...element('sketches-list').querySelectorAll('li')]
        .find((row) => row.textContent?.includes(name) === true)
        ?.querySelector<HTMLButtonElement>(`button[title="${does}"]`);
    const body = element('roll-body');
    const ruler = (ms: number, init: MouseEventInit = {}): void => {
      clock.advance(1_000);
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const scrolled = Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0;
      body.querySelector('.roll__ruler')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: (ms / 1000) * zoom - scrolled, clientY: 5, ...init }));
    };
    const passage = (): (number | null)[] => [runtime.controller.settings.rangeFromBar, runtime.controller.settings.rangeToBar];
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    ofTheSketch('Sliced', 'Write this sketch down as a score')?.click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Sliced');
    });

    element<HTMLButtonElement>('focus-sketch').click();
    ruler(2_200, { ctrlKey: true });
    ruler(4_200, { altKey: true });
    expect(passage()).toEqual([2, 3]);
    // Changed, the page is written again on shutting, and the passage stays.
    element<HTMLButtonElement>('roll-mark').click();
    element<HTMLSelectElement>('roll-mark-dynamic').value = 'f';
    element<HTMLButtonElement>('roll-mark-yes').click();
    const before = runtime.controller.openedExercise;
    element<HTMLButtonElement>('roll-close').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(before);
    });
    expect(passage()).toEqual([2, 3]);
    // Another sketch opened to be edited is written down on the page in
    // its place, and a slice in it is the passage of that page.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch(ofTheSketch(other.title, 'Edit this sketch'));
    expect(runtime.controller.openedExercise?.title).toBe('Other');
    ruler(6_200, { ctrlKey: true });
    expect(passage()).toEqual([4, 4]);
    // A new one, with nothing to write down, is not the page's: it has a
    // slice of its own, and the passage is left.
    element<HTMLButtonElement>('roll-close').click();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    element<HTMLButtonElement>('sketches-new').click();
    ruler(6_200, { ctrlKey: true });
    expect(body.querySelector<HTMLElement>('.roll__slice')?.hidden).toBe(false);
    expect(passage()).toEqual([4, 4]);
  });

  it('lays a slice of whole bars on the ruler by a press held and dragged, or a click with a key held, and takes it away by a press held on it', async () => {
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
      'Sliced',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const ruler = (): Element => body.querySelector('.roll__ruler') ?? body;
    const band = (): HTMLElement | null => body.querySelector<HTMLElement>('.roll__marks > .roll__slice');
    const slice = (): string | null =>
      band()?.hidden === false
        ? `${band()?.style.getPropertyValue('--roll-at') ?? ''}+${band()?.style.getPropertyValue('--roll-span') ?? ''}`
        : null;
    const clickTheRuler = (seconds: number, init: MouseEventInit = {}): void => {
      tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: seconds * zoom, clientY: 4, ...init }, ruler());
    };
    const touch = (type: string, seconds: number): void => {
      ruler().dispatchEvent(
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', isPrimary: true, button: 0, clientX: seconds * zoom, clientY: 4 }),
      );
    };
    const head = (): string | undefined => headAt(body);

    // None to begin with.
    expect(slice()).toBeNull();
    // Ctrl or Cmd and a click: the bar clicked, the head left where it was.
    const before = head();
    clickTheRuler(2.3, { ctrlKey: true });
    expect([slice(), head()]).toEqual(['2.000+2.000', before]);
    // Alt: on to the end of the bar clicked.
    clickTheRuler(5.3, { altKey: true });
    expect(slice()).toEqual('2.000+4.000');
    // Ctrl again before it, or inside it: from there, its end kept.
    clickTheRuler(0.5, { ctrlKey: true });
    expect(slice()).toEqual('0.000+6.000');
    clickTheRuler(4.5, { metaKey: true });
    expect(slice()).toEqual('4.000+2.000');
    // Alt before its start: from that bar to the end of its own.
    clickTheRuler(0.5, { altKey: true });
    expect(slice()).toEqual('0.000+2.000');

    vi.useFakeTimers();
    try {
      // A finger held on the ruler lays the bar under it; dragged, it takes in the bars as far as it goes, either way.
      touch('pointerdown', 6.3);
      vi.advanceTimersByTime(HOLD_MS - 1);
      expect(slice()).toEqual('0.000+2.000');
      vi.advanceTimersByTime(1);
      expect(slice()).toEqual('6.000+2.000');
      touch('pointermove', 3.1);
      expect(slice()).toEqual('2.000+6.000');
      touch('pointermove', 7.9);
      expect(slice()).toEqual('6.000+2.000');
      touch('pointermove', 4.2);
      touch('pointerup', 4.2);
      // Its click is no tap on the ruler: the head stays.
      ruler().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 4.2 * zoom, clientY: 4 }));
      expect([slice(), head()]).toEqual(['4.000+4.000', before]);
      // A tap after it is one.
      clickTheRuler(1.0);
      expect(head()).toBe('1.000');

      // A finger that wanders before it is held moves the drawing, and lays nothing.
      touch('pointerdown', 1.0);
      touch('pointermove', 1.5);
      vi.advanceTimersByTime(HOLD_MS);
      touch('pointerup', 1.5);
      expect(slice()).toEqual('4.000+4.000');

      // Held on the slice, it is taken away.
      touch('pointerdown', 5.0);
      vi.advanceTimersByTime(HOLD_MS);
      expect(slice()).toBeNull();
      touch('pointerup', 5.0);
      expect(slice()).toBeNull();
      // A tablet sends no click after a press held so long: the next tap,
      // on the ruler or among the notes, is a tap.
      tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: 6.0 * zoom, clientY: 20 });
      expect(head()).toBe('6.000');
    } finally {
      vi.useRealTimers();
    }

    // Drawn again, it is where it was.
    clickTheRuler(2.2, { ctrlKey: true });
    element<HTMLInputElement>('roll-slips').dispatchEvent(new Event('change'));
    expect(slice()).toEqual('2.000+2.000');

    // A note scrolled under the ruler is not taken hold of through it: the
    // press is the ruler's, and so is the click after it.
    const row = (view.rollScene?.highest ?? 0) - 60;
    const scrolledDown =
      Number.parseFloat(body.querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0') || 0;
    const chosen = (): number => (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).length;
    tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: 3.1 * zoom, clientY: (row + 0.5) * 13 - scrolledDown }, ruler());
    expect([chosen(), head()]).toEqual([0, '3.000']);
    // Nor cut through it: Alt is the slice's there, wherever the note under it would be cut.
    tapTheDrawing(
      { pointerType: 'mouse', button: 0, isPrimary: true, altKey: true, shiftKey: true, clientX: 5.2 * zoom, clientY: (row + 0.5) * 13 - scrolledDown },
      ruler(),
    );
    expect([chosen(), slice()]).toEqual([0, '2.000+4.000']);
    expect(view.rollScene?.notes).toHaveLength(16);

    // Stop takes the marker, put inside the slice, back to where the slice
    // begins, where a lap of it begins; pressed again, to the beginning.
    expect(head()).toBe('3.000');
    element<HTMLButtonElement>('roll-stop').click();
    expect(head()).toBe('2.000');
    element<HTMLButtonElement>('roll-stop').click();
    expect(head()).toBe('0.000');
    // Put outside it, the marker is where stop finds it, and it goes to the beginning.
    clickTheRuler(7.1);
    expect(head()).toBe('7.000');
    element<HTMLButtonElement>('roll-stop').click();
    expect(head()).toBe('0.000');
  });

  it('goes round a slice laid over every bar of the page, which is no passage there, until a passage or another piece is chosen', async () => {
    const { view, sketches, runtime } = createRig();
    await view.initialize();
    const ofTwoBars = {
      events: Array.from({ length: 8 }, (_, at) => [
        { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
      ]).flat(),
      beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
    };
    const two = sketches.begin(ofTwoBars, 'Two bars', 1);
    const other = sketches.begin(ofTwoBars, 'Other', 2);
    const edit = async (title: string): Promise<void> => {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch(
        [...element('sketches-list').querySelectorAll('li')]
          .find((row) => row.textContent?.includes(title) === true)
          ?.querySelector<HTMLButtonElement>('button[title="Edit this sketch"]'),
      );
    };
    await edit(two.title);
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = (): HTMLElement => element('roll-body');
    const ruler = (): Element => body().querySelector('.roll__ruler') ?? body();
    const slice = (): string | null => {
      // Drawn again, so it is the slice as it now is that is read.
      element<HTMLInputElement>('roll-slips').dispatchEvent(new Event('change'));
      const band = body().querySelector<HTMLElement>('.roll__marks > .roll__slice');
      return band?.hidden === false
        ? `${band.style.getPropertyValue('--roll-at')}+${band.style.getPropertyValue('--roll-span')}`
        : null;
    };
    const clickTheRuler = (seconds: number, init: MouseEventInit = {}): void => {
      tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: seconds * zoom, clientY: 4, ...init }, ruler());
    };
    const touch = (type: string, seconds: number): void => {
      ruler().dispatchEvent(
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', isPrimary: true, button: 0, clientX: seconds * zoom, clientY: 4 }),
      );
    };
    const passage = (): (number | null)[] => [runtime.controller.settings.rangeFromBar, runtime.controller.settings.rangeToBar];
    const theWholeOfIt = (): void => {
      clickTheRuler(0.5, { ctrlKey: true });
      clickTheRuler(3.5, { altKey: true });
      expect([slice(), passage()]).toEqual(['0.000+4.000', [null, null]]);
    };

    vi.useFakeTimers();
    try {
      // Held on the first bar and dragged over the second: both bars, which
      // on the page is the whole piece and no passage - and the band stays.
      touch('pointerdown', 0.5);
      vi.advanceTimersByTime(HOLD_MS);
      expect([slice(), passage()]).toEqual(['0.000+2.000', [1, 1]]);
      touch('pointermove', 3.5);
      expect([slice(), passage()]).toEqual(['0.000+4.000', [null, null]]);
      touch('pointermove', 3.9);
      touch('pointerup', 3.9);
      expect(slice()).toBe('0.000+4.000');
    } finally {
      vi.useRealTimers();
    }
    // A playback from inside it goes round it.
    clickTheRuler(1.0);
    element<HTMLButtonElement>('roll-play').click();
    expect([runtime.takePlayer.goingRound?.fromMs, runtime.takePlayer.goingRound?.toMs]).toEqual([0, 4_000]);
    element<HTMLButtonElement>('roll-stop').click();
    // Held on, it is taken away, as any slice is.
    vi.useFakeTimers();
    try {
      touch('pointerdown', 1.5);
      vi.advanceTimersByTime(HOLD_MS);
      touch('pointerup', 1.5);
    } finally {
      vi.useRealTimers();
    }
    expect(slice()).toBeNull();

    // A passage chosen on the page is the slice from then on, and taken
    // away, leaves none: the whole of it does not come back.
    theWholeOfIt();
    runtime.controller.choosePassage(2, 2);
    expect(slice()).toBe('2.000+2.000');
    runtime.controller.updateSettings({ rangeFromBar: null, rangeToBar: null });
    expect(slice()).toBeNull();

    // Changed, the page is written again on shutting, and it is still gone round.
    theWholeOfIt();
    element<HTMLButtonElement>('roll-mark').click();
    element<HTMLSelectElement>('roll-mark-dynamic').value = 'f';
    element<HTMLButtonElement>('roll-mark-yes').click();
    const before = runtime.controller.openedExercise;
    element<HTMLButtonElement>('roll-close').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(before);
    });
    await edit(two.title);
    expect(slice()).toBe('0.000+4.000');

    // Another piece on the page is other bars: its drawing has none.
    element<HTMLButtonElement>('roll-close').click();
    await edit(other.title);
    expect(runtime.controller.openedExercise?.title).toBe('Other');
    expect(slice()).toBeNull();
  });

  it('lays no slice for a press on the ruler once the view has gone', async () => {
    const { view, sketches, runtime } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: Array.from({ length: 8 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Held',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const ruler = body.querySelector('.roll__ruler') ?? body;
    vi.useFakeTimers();
    try {
      ruler.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'touch', isPrimary: true, button: 0, clientX: 2.5 * zoom, clientY: 4 }),
      );
      view.dispose();
      // Past the moment the press would have been held long enough.
      vi.advanceTimersByTime(HOLD_MS);
    } finally {
      vi.useRealTimers();
    }
    expect([runtime.controller.settings.rangeFromBar, runtime.controller.settings.rangeToBar]).toEqual([null, null]);
  });

  it('lays a slice on the picture of a run played, as on a sketch, and goes round it', async () => {
    const { view, runtime, midi, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const ruler = body.querySelector('.roll__ruler') ?? body;
    tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, ctrlKey: true, clientX: 0.1 * zoom, clientY: 4 }, ruler);
    const band = body.querySelector<HTMLElement>('.roll__marks > .roll__slice');
    expect(band?.hidden).toBe(false);
    expect(band?.style.getPropertyValue('--roll-at')).toBe('0.000');
    tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: 0.1 * zoom, clientY: 4 }, ruler);
    element<HTMLButtonElement>('roll-play').click();
    expect(runtime.takePlayer.goingRound?.fromMs).toBe(0);
    element<HTMLButtonElement>('roll-stop').click();
  });

  it('plays a slice round and round from inside it, its clicks a lap at a time, and plays on from outside it', async () => {
    const { view, sketches, runtime, clock, metronome } = createRig();
    await view.initialize();
    const one = sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Round',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const ruler = (): Element => body.querySelector('.roll__ruler') ?? body;
    const clickTheRuler = (seconds: number, init: MouseEventInit = {}): void => {
      tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: seconds * zoom, clientY: 4, ...init }, ruler());
    };
    const player = runtime.takePlayer;
    const round = (): string | null => (player.goingRound === null ? null : `${String(player.goingRound.fromMs)}-${String(player.goingRound.toMs)}`);
    element<HTMLInputElement>('roll-click').checked = true;

    // The second bar sliced; the head in it.
    clickTheRuler(2.2, { ctrlKey: true });
    clickTheRuler(2.5);
    vi.useFakeTimers();
    try {
      metronome.clicks.length = 0;
      const startedAt = clock.now();
      element<HTMLButtonElement>('roll-play').click();
      expect(round()).toBe('2000-4000');
      // Three laps and a half, every beat clicked once a lap and none past the slice's end.
      for (let step = 0; step < 70; step += 1) {
        clock.advance(100);
        vi.advanceTimersByTime(80);
      }
      expect(player.positionMs).toBe(3_500);
      const heard = metronome.clicks.map((click) => (click.atMs ?? 0) - startedAt).filter((atMs) => atMs < 7_000);
      expect(heard).toEqual([0, 500, 1_000, 1_500, 2_000, 2_500, 3_000, 3_500, 4_000, 4_500, 5_000, 5_500, 6_000, 6_500]);
      // The first beat of a lap is handed over before the lap begins, as its notes are.
      clock.advance(400);
      vi.advanceTimersByTime(80);
      expect(player.positionMs).toBe(3_900);
      expect(metronome.clicks.map((click) => (click.atMs ?? 0) - clock.now())).toContain(100);
      // Put outside it, behind or ahead, the playback plays on; put back inside, round again.
      clickTheRuler(6.5);
      expect(round()).toBeNull();
      clickTheRuler(0.5);
      expect(round()).toBeNull();
      metronome.clicks.length = 0;
      clickTheRuler(3.0);
      expect(round()).toBe('2000-4000');
      // Its clicks from there on, none from behind it.
      expect(metronome.clicks.map((click) => (click.atMs ?? 0) - clock.now())).toEqual([0]);
      element<HTMLButtonElement>('roll-stop').click();
      // Begun behind it, too, it plays on.
      clickTheRuler(0.5);
      element<HTMLButtonElement>('roll-play').click();
      expect(round()).toBeNull();
      element<HTMLButtonElement>('roll-stop').click();

      // From outside it, it plays on as it always has; a slice laid round the head while it plays is gone round.
      clickTheRuler(6.5);
      element<HTMLButtonElement>('roll-play').click();
      expect(round()).toBeNull();
      clickTheRuler(6.2, { ctrlKey: true });
      expect(round()).toBe('6000-8000');
      element<HTMLButtonElement>('roll-stop').click();
    } finally {
      vi.useRealTimers();
    }

    // Another drawing has none of its own, and this one keeps its own while the page is open.
    expect(one.id).toBeDefined();
    sketches.begin(
      {
        events: [
          { kind: 'noteOn', atMs: 0, midi: 62, velocity: 0.5 },
          { kind: 'noteOff', atMs: 400, midi: 62 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      // Called as the first is: a sketch is told apart by what it is, not by its name.
      'Round',
      2,
    );
    const edit = async (which: number): Promise<void> => {
      element<HTMLButtonElement>('roll-close').click();
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch(element('sketches-list').querySelectorAll<HTMLButtonElement>('button[title="Edit this sketch"]')[which]);
    };
    const shown = (): boolean => body.querySelector<HTMLElement>('.roll__slice')?.hidden === false;
    // The two, one after the other: one has it, the other has none.
    await edit(0);
    const first = shown();
    await edit(1);
    expect([first, shown()].sort()).toEqual([false, true]);
  });

  it('lays the passage of the page as the slice of its drawing, and the slice laid there as the passage', async () => {
    const { view, runtime, clock } = createRig();
    await view.initialize();
    // Bars of four seconds.
    await runtime.controller.openScore(longExercise({ bars: 8, tempoBpm: 60 }));
    const body = element('roll-body');
    const band = (): string | null => {
      const slice = body.querySelector<HTMLElement>('.roll__slice');
      return slice === null || slice.hidden ? null : `${slice.style.getPropertyValue('--roll-at')}+${slice.style.getPropertyValue('--roll-span')}`;
    };
    const ruler = (seconds: number, init: MouseEventInit = {}): void => {
      clock.advance(1_000);
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      body.querySelector('.roll__ruler')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: seconds * zoom, clientY: 5, ...init }));
    };
    const passage = (): (number | null)[] => [runtime.controller.settings.rangeFromBar, runtime.controller.settings.rangeToBar];

    // Chosen on the page, laid in the drawing as it opens.
    runtime.controller.choosePassage(3, 4);
    element<HTMLButtonElement>('focus-roll').click();
    expect(band()).toBe('8.000+8.000');
    // Laid in the drawing, by its bars, chosen on the page.
    ruler(21.2, { ctrlKey: true });
    expect(passage()).toEqual([6, 6]);
    // The page's own say of it drawn again at once.
    expect(element<HTMLInputElement>('focus-from').value).toBe('6');
    ruler(25.2, { altKey: true });
    expect(passage()).toEqual([6, 7]);
    expect(band()).toBe('20.000+8.000');
    // Its ends taken from the marker as well.
    ruler(13.2);
    element<HTMLButtonElement>('roll-from').click();
    expect([passage(), band()]).toEqual([[4, 7], '12.000+16.000']);
    // To the last bar, the drawing's end.
    ruler(30.2, { altKey: true });
    expect([passage(), band()]).toEqual([[4, 8], '12.000+21.000']);
    element<HTMLButtonElement>('roll-close').click();
    expect(passage()).toEqual([4, 8]);
  });

  it('takes the slice by either end on the ruler to another bar line, the other end staying', async () => {
    const { view, runtime, clock } = createRig();
    await view.initialize();
    // Bars of four seconds.
    await runtime.controller.openScore(longExercise({ bars: 8, tempoBpm: 60 }));
    runtime.controller.choosePassage(3, 4);
    element<HTMLButtonElement>('focus-roll').click();
    const body = element('roll-body');
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const ruler = (): Element => body.querySelector('.roll__ruler') ?? body;
    const point = (type: string, seconds: number): void => {
      ruler().dispatchEvent(
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse', button: 0, clientX: seconds * zoom, clientY: 5 }),
      );
    };
    const drag = (from: number, to: number): void => {
      clock.advance(1_000);
      point('pointerdown', from);
      point('pointermove', to);
      point('pointerup', to);
      ruler().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: to * zoom, clientY: 5 }));
    };
    const passage = (): (number | null)[] => [runtime.controller.settings.rangeFromBar, runtime.controller.settings.rangeToBar];
    const nudge = 3 / zoom;

    // The mouse over either end says so; over its middle, or away from it, not.
    for (const [seconds, grip] of [
      [8 + nudge, 'start'],
      [8 - nudge, 'start'],
      [16 - nudge, 'end'],
      [12, undefined],
      [20, undefined],
    ] as const) {
      point('pointermove', seconds);
      expect(body.dataset['grip'], String(seconds)).toBe(grip);
    }
    // Its end taken a bar on, and its start back one; the marker left where it was.
    const head = headAt(body);
    drag(16 - nudge, 21);
    expect(passage()).toEqual([3, 5]);
    drag(8 + nudge, 5);
    expect(passage()).toEqual([2, 5]);
    expect(headAt(body)).toBe(head);
    // Its start taken past its end, the end is where it was taken: the bars between.
    drag(4 + nudge, 29);
    expect(passage()).toEqual([6, 7]);
    // To the line nearest, or the drawing's end past the last.
    drag(28 - nudge, 25.5);
    expect(passage()).toEqual([6, 6]);
    drag(24 - nudge, 40);
    expect(passage()).toEqual([6, 8]);
    // Let go of, the mouse moving on moves nothing.
    point('pointermove', 10);
    expect(passage()).toEqual([6, 8]);
    // Taken onto the other end, it keeps what it had rather than become nothing.
    drag(20 + nudge, 40);
    expect(passage()).toEqual([6, 8]);
  });
});
