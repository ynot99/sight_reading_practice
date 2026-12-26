// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { beatsWorthMarking, rollBeganAtMs, theMusicsBeats } from '../../src/application/session/RunRoll.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { twoBarExercise } from '../support/fixtures.js';
import {
  mountRealMarkup,
  createRig,
  tapTheDrawing,
  element,
  headAt,
  rowButton,
  editTheSketch,
  onAFreshPage,
} from '../support/theView.js';
import {
  lendTheDrawingASize,
  openThePictureOfARun,
  finger,
  lendTheDrawingAScroller,
  aLongRunWithTheHeadFarIn,
  aFrameOf,
  aRunToLookAt,
} from '../support/theDrawing.js';

onAFreshPage();

describe('the drawing played', () => {
  it('puts the head down on a tap, and not at the end of a pan', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
      // Put exactly where it lands rather than on the nearest beat, so that
      // a tap anywhere is somewhere the head was not.
      const snap = element<HTMLInputElement>('roll-snap');
      snap.checked = false;
      snap.dispatchEvent(new Event('change', { bubbles: true }));
      const at = headAt(drawn);
      finger('pointerdown', 90);
      finger('pointermove', 60);
      finger('pointerup', 60);
      const grid = element('roll-body').querySelector('.roll__grid');
      grid?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 60 }));

      expect(headAt(drawn)).toBe(at);

      // A finger is never quite still, and a tap that wandered a pixel or two
      // is still a tap - at the moment under it, which is thirty pixels
      // further on than where it touched the screen, the drawing having been
      // moved thirty along.
      finger('pointerdown', 90);
      finger('pointermove', 92);
      finger('pointerup', 92);
      grid?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 92 }));
      expect(headAt(drawn)).toBe(((92 + 30) / 140).toFixed(3));
    } finally {
      giveBack();
    }
  });

  it('goes back to the marker when a playback of the drawing runs out, wherever it was last held', async () => {
    const { view, sketches, runtime, clock } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          [0, 400, 60],
          [500, 900, 64],
        ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
          { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: upAtMs, midi },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Runs out',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 0.5 * zoom, clientY: 5 });
    expect(headAt(body)).toBe('0.500');
    vi.useFakeTimers();
    try {
      const play = element<HTMLButtonElement>('roll-play');
      const goOn = (ms: number): void => {
        for (let spent = 0; spent < ms; spent += 50) {
          clock.advance(50);
          vi.advanceTimersByTime(50);
        }
      };
      // Held a little way on, and played on from there.
      play.click();
      goOn(200);
      play.click();
      expect(runtime.takePlayer.playing).toBeNull();
      expect(Number(headAt(body))).toBeGreaterThan(0.6);
      play.click();
      goOn(5_000);

      expect(runtime.takePlayer.playing).toBeNull();
      expect(headAt(body)).toBe('0.500');
      expect(play.title).toBe('Play (Space)');
    } finally {
      vi.useRealTimers();
    }
  });

  it('sounds the run the drawing is of, and follows it with a head', async () => {
    // Through the player that already plays a recording back: a run written
    // down is one, pedal and all.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    element<HTMLButtonElement>('roll-play').click();

    const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
    expect(runtime.takePlayer.playing).not.toBeNull();
    expect(drawn?.classList.contains('roll--sounding')).toBe(true);
    expect(drawn?.querySelector('.roll__head')).not.toBeNull();

    element<HTMLButtonElement>('roll-play').click();

    expect(runtime.takePlayer.playing).toBeNull();
    expect(drawn?.classList.contains('roll--sounding')).toBe(false);
  });

  it('walks the head along as the run sounds', async () => {
    // The head is moved by one custom property rather than redrawn, so this
    // is the only place the number it carries can be checked against where
    // the sound has actually got to.
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    // Long enough that there is a performance to walk over at all.
    metronome.advanceSubdivisions(8);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      expect(headAt(drawn)).toBe('0.000');

      clock.advance(400);
      vi.advanceTimersByTime(100);

      expect(headAt(drawn)).toBe('0.400');
      // Its cap on the ruler with it, and nothing else told: written on the
      // drawing, every note in it inherited the number and was restyled on
      // every frame - 228 ms a frame at five thousand notes.
      expect(drawn?.querySelector<HTMLElement>('.roll__head-mark')?.style.getPropertyValue('--roll-at')).toBe('0.400');
      expect(drawn?.style.getPropertyValue('--roll-at')).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs the music past a standing cursor when it is asked to, instead of nudging the view', async () => {
    const lent = lendTheDrawingAScroller();
    try {
      const rig = await aLongRunWithTheHeadFarIn();
      rig.runtime.controller.updateSettings({ rollScrollPlayback: true });

      element<HTMLButtonElement>('roll-play').click();
      await aFrameOf();

      // The head stands 15% of the way across the 360 pixels of music, and
      // the music is scrolled under it, rather than the view being nudged
      // when the head nears its edge, which at speed is a series of jumps.
      expect(lent.headPx()).toBeGreaterThan(500);
      expect(lent.scrolledTo()).toBe(Math.round(lent.headPx() - 360 * 0.15));
    } finally {
      lent.giveBack();
    }
  });

  it('nudges the view instead where it has not been asked to', async () => {
    const lent = lendTheDrawingAScroller();
    try {
      const rig = await aLongRunWithTheHeadFarIn();
      expect(rig.runtime.controller.settings.rollScrollPlayback).toBe(false);

      element<HTMLButtonElement>('roll-play').click();
      await aFrameOf();

      // Past the front three quarters of the view, so put a quarter of the
      // way in.
      expect(lent.headPx()).toBeGreaterThan(270);
      // To the pixel, the head's place being said to a thousandth of a second.
      expect(lent.scrolledTo()).toBeCloseTo(lent.headPx() - 360 * 0.25, 0);
    } finally {
      lent.giveBack();
    }
  });

  it.each([true, false])(
    'plays on when a hand is on the drawing (music running past the cursor: %s)',
    async (runsPast) => {
      // His: "ми ставимо на паузу MIDI viewer коли я роблю скрол - я думаю
      // що не варто це робити". A scroll is looking, not stopping.
      const lent = lendTheDrawingAScroller();
      const rig = await aRunToLookAt();
      try {
        rig.runtime.controller.updateSettings({ rollScrollPlayback: runsPast });
        element<HTMLButtonElement>('roll-play').click();

        const body = element('roll-body');
        body.dispatchEvent(new Event('wheel', { bubbles: true }));
        body.dispatchEvent(
          new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: 5, clientY: 50 }),
        );

        expect(rig.runtime.takePlayer.playing).not.toBeNull();
      } finally {
        lent.giveBack();
      }
    },
  );

  it('remembers whether the music runs past the cursor', async () => {
    const store = new InMemorySettingsStore();
    const first = createRig(undefined, store);
    await first.view.initialize();
    const box = element<HTMLInputElement>('roll-scroll-playback');
    expect(box.checked).toBe(false);

    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(first.runtime.controller.settings.rollScrollPlayback).toBe(true);

    // A fresh page, as a reload is: without it the box is still the one that
    // was just ticked, and says so whether or not anything remembered it.
    mountRealMarkup();
    const next = createRig(undefined, store);
    await next.view.initialize();

    expect(element<HTMLInputElement>('roll-scroll-playback').checked).toBe(true);
    expect(next.runtime.controller.settings.rollScrollPlayback).toBe(true);
  });

  it('stands the cursor as far in as it is asked to, and moves it there at once', async () => {
    const lent = lendTheDrawingAScroller();
    try {
      const rig = await aLongRunWithTheHeadFarIn();
      rig.runtime.controller.updateSettings({ rollScrollPlayback: true });
      element<HTMLButtonElement>('roll-play').click();
      await aFrameOf();
      expect(lent.scrolledTo()).toBe(Math.round(lent.headPx() - 360 * 0.15));

      const slider = element<HTMLInputElement>('roll-head-at');
      slider.value = '50';
      slider.dispatchEvent(new Event('input'));
      await aFrameOf();

      // Half of the 360 pixels of music, while it plays rather than from
      // the next time it is started.
      expect(lent.scrolledTo()).toBe(Math.round(lent.headPx() - 180));
      expect(element<HTMLOutputElement>('roll-head-at-value').value).toBe('50');
    } finally {
      lent.giveBack();
    }
  });

  it('greys out where the cursor stands while it walks instead', async () => {
    const { view } = createRig();
    await view.initialize();
    const box = element<HTMLInputElement>('roll-scroll-playback');
    const slider = element<HTMLInputElement>('roll-head-at');
    expect(slider.disabled).toBe(true);

    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(slider.disabled).toBe(false);

    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(slider.disabled).toBe(true);
  });

  it('remembers where the cursor stands', async () => {
    const store = new InMemorySettingsStore();
    const first = createRig(undefined, store);
    await first.view.initialize();
    const slider = element<HTMLInputElement>('roll-head-at');
    slider.value = '35';
    slider.dispatchEvent(new Event('input'));

    mountRealMarkup();
    const next = createRig(undefined, store);
    await next.view.initialize();

    expect(next.runtime.controller.settings.rollHeadAtPercent).toBe(35);
    expect(element<HTMLInputElement>('roll-head-at').value).toBe('35');
    expect(element<HTMLOutputElement>('roll-head-at-value').value).toBe('35');
  });

  it('sounds the beat the run was measured against, where it is asked for', async () => {
    // Seeing how far off the beat a note was is one thing; hearing it is the
    // sense that does the work at the keyboard.
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    // A frame the pulse carries, so there is a beat in the roll at all: in
    // Wait mode the music holds still for the reader and no pulse runs.
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(8);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    metronome.clicks.length = 0;

    const played = runtime.controller.lastRoll;
    const marking = played === null ? [] : beatsWorthMarking(played);
    const began = played === null ? 0 : rollBeganAtMs(played);

    vi.useFakeTimers();
    try {
      // Asked for at a moment on the page's own clock, not at the moment it
      // fell in the run: the two clocks share nothing but a duration. The
      // first beat, at the start, handed over as the playback starts - as
      // its notes are - so it falls with them: left for the first tick, it
      // was placed a tick behind the sound, and heard late.
      const startedAt = clock.now();
      element<HTMLButtonElement>('roll-play').click();
      expect(metronome.clicks[0]?.atMs).toBe(startedAt + ((marking[0]?.atMs ?? 0) - began));
      expect(metronome.clicks[0]?.atMs).toBe(startedAt);
      expect(metronome.clicks[0]?.weight).toBe('downbeat');
      clock.advance(200);
      vi.advanceTimersByTime(100);

      // And every beat of the run exactly once, however many windows it took.
      for (let guard = 0; guard < 50 && runtime.takePlayer.playing !== null; guard += 1) {
        clock.advance(200);
        vi.advanceTimersByTime(100);
      }
    } finally {
      vi.useRealTimers();
    }

    expect(marking.length).toBeGreaterThan(1);
    expect(metronome.clicks).toHaveLength(marking.length);
    for (const asked of metronome.clicks) {
      expect(asked.weight).not.toBe('division');
    }
  });

  it('hands the beat over at once wherever a playback starts or moves, on the picture and on the notes, so the first is not late', async () => {
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(8);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    const tapTheFirstBeat = (): void => {
      const grid = element('roll-body').querySelector<HTMLElement>('.roll__grid');
      if (grid === null) {
        throw new Error('expected a grid to tap');
      }
      grid.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0,
        width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
      grid.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 1 }));
    };
    const change = (id: string, value: string): void => {
      const select = element<HTMLSelectElement>(id);
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    // Each time, the beat the head stands on is asked for there and then,
    // before any tick of the page's timer.
    const theBeatIsAskedForNow = (what: string): void => {
      expect(metronome.clicks[0]?.atMs, what).toBe(clock.now());
      metronome.clicks.length = 0;
    };

    vi.useFakeTimers();
    try {
      metronome.clicks.length = 0;
      element<HTMLButtonElement>('roll-play').click();
      theBeatIsAskedForNow('started');
      clock.advance(600);
      vi.advanceTimersByTime(600);
      metronome.clicks.length = 0;
      // Moved back to the first beat while it sounds.
      tapTheFirstBeat();
      theBeatIsAskedForNow('moved');
      change('roll-speed', '75');
      theBeatIsAskedForNow('slowed');
      change('roll-grid', '2');
      theBeatIsAskedForNow('counted finer');
      element<HTMLButtonElement>('roll-stop').click();
      element<HTMLButtonElement>('roll-stop').click();
      // Silent, a change asks for no beat.
      change('roll-grid', '1');
      change('roll-speed', '100');
      expect(metronome.clicks).toEqual([]);
      element<HTMLButtonElement>('roll-close').click();

      // On the notes, from the beginning, and at another speed.
      element<HTMLButtonElement>('run-replay').click();
      expect(runtime.controller.replay.going).toBe(true);
      theBeatIsAskedForNow('shown again');
      element<HTMLButtonElement>('focus-slower').click();
      expect(element<HTMLSelectElement>('roll-speed').value).not.toBe('100');
      theBeatIsAskedForNow('shown again slower');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves the beat out of a playback that was not asked to have one', async () => {
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    // A frame the pulse carries, so there is a beat in the roll at all: in
    // Wait mode the music holds still for the reader and no pulse runs.
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(8);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    element<HTMLInputElement>('roll-click').checked = false;
    metronome.clicks.length = 0;

    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(200);
      vi.advanceTimersByTime(100);
    } finally {
      vi.useRealTimers();
    }

    expect(metronome.clicks).toEqual([]);
  });

  it('takes back the clicks it handed over whenever the sound stops or moves', async () => {
    // They go out a little ahead of the head, as the notes do, and the notes
    // are taken back whenever the playback stops or moves. Left, a pause was
    // followed by a click. His: "коли ставлю playback на паузу за пів біту,
    // то курсор зупиняється одразу, а playback після пів біту потім ще
    // зіграє ноту".
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    // Found afresh each time: a finer grid draws the run again.
    const tap = (): void => {
      const grid = element('roll-body').querySelector<HTMLElement>('.roll__grid');
      if (grid === null) {
        throw new Error('expected a grid to tap');
      }
      grid.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0,
        width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
      grid.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10 }));
    };
    const change = (id: string, value: string): void => {
      const select = element<HTMLSelectElement>(id);
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const play = (): void => {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(100);
      vi.advanceTimersByTime(100);
    };

    vi.useFakeTimers();
    try {
      // Nothing of the drawing's is out while it is silent, and the one-off
      // clicks are also how the mode with no pulse places its beats.
      tap();
      change('roll-speed', '75');
      change('roll-grid', '2');
      element<HTMLButtonElement>('roll-stop').click();
      expect(metronome.clicksTakenBack).toBe(0);

      play();
      element<HTMLButtonElement>('roll-play').click();
      expect(metronome.clicksTakenBack, 'held').toBe(1);

      play();
      tap();
      expect(metronome.clicksTakenBack, 'moved').toBe(2);
      change('roll-speed', '50');
      expect(metronome.clicksTakenBack, 'slowed').toBe(3);
      change('roll-grid', '4');
      expect(metronome.clicksTakenBack, 'counted finer').toBe(4);
      element<HTMLButtonElement>('roll-stop').click();
      expect(metronome.clicksTakenBack, 'stopped').toBe(5);
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds a playback where it is, and stops it back to the beginning', async () => {
    // Pausing and stopping are different questions: a reader working out what
    // happened in one bar plays it, holds it, looks, and plays on from there.
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(8);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
    expect(element<HTMLButtonElement>('roll-stop').dataset['idle']).toBe('true');

    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(300);
      vi.advanceTimersByTime(100);
      // Held: the sound stops and the head stays where it stopped.
      element<HTMLButtonElement>('roll-play').click();
    } finally {
      vi.useRealTimers();
    }

    expect(runtime.takePlayer.playing).toBeNull();
    expect(headAt(drawn)).toBe('0.300');
    expect(element<HTMLButtonElement>('roll-stop').dataset['idle']).toBeUndefined();
    expect(element('roll-play').getAttribute('aria-label')).toBe('Play (Space)');

    element<HTMLButtonElement>('roll-stop').click();

    // Stopped: back to the beginning, which is what stopping means.
    expect(headAt(drawn)).toBe('0.000');
    expect(element<HTMLButtonElement>('roll-stop').dataset['idle']).toBe('true');
  });

  it('goes back to where the marker was put, and pressed there, back to the beginning with the marker', async () => {
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    // A recording two seconds long, played freely.
    for (const pitch of [60, 64, 67, 72]) {
      midi.noteOn(pitch, clock.now());
      clock.advance(400);
      midi.noteOff(pitch, clock.now());
      clock.advance(100);
    }
    element<HTMLButtonElement>('focus-keep').click();
    rowButton('takes-list', 'Look at this take').click();
    const drawn = element('roll-body');
    const back = element<HTMLButtonElement>('roll-stop');
    const place = (): string | undefined =>
      drawn.querySelector<HTMLElement>('.roll__place-mark')?.style.getPropertyValue('--roll-at');
    const icon = (): string | null => element('roll-stop-icon').getAttribute('d');
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    expect(back.dataset['idle']).toBe('true');
    expect(back.title).toBe('Back to the beginning. It is there already.');
    expect(back.getAttribute('aria-label')).toBe(back.title);

    // Put at 0.6 s: marked there, and the button would take it to the beginning.
    drawn.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 0.6 * zoom, clientY: 1_000 }));
    expect([headAt(drawn), place()]).toEqual(['0.600', '0.600']);
    expect(back.dataset['idle']).toBeUndefined();
    expect(back.title).toBe('Back to the beginning, and the marker with it');
    const stop = icon();
    // Another drawing opened is put nowhere yet.
    element<HTMLButtonElement>('focus-takes').click();
    rowButton('takes-list', 'Look at this take').click();
    expect([headAt(drawn), place()]).toEqual(['0.000', '0.000']);
    drawn.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 0.6 * zoom, clientY: 1_000 }));

    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(500);
      vi.advanceTimersByTime(100);
      // Playing, it goes back to the marker; the marker stays where it was put.
      expect(back.title).toBe('Back to where the marker was put (Shift+Space)');
      expect(icon()).not.toBe(stop);
      back.click();
    } finally {
      vi.useRealTimers();
    }
    expect(runtime.takePlayer.playing).toBeNull();
    expect([headAt(drawn), place()]).toEqual(['0.600', '0.600']);
    expect(icon()).toBe(stop);

    // Held elsewhere, the same.
    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(300);
      vi.advanceTimersByTime(100);
      element<HTMLButtonElement>('roll-play').click();
    } finally {
      vi.useRealTimers();
    }
    expect(headAt(drawn)).toBe('0.900');
    expect(back.title).toBe('Back to where the marker was put (Shift+Space)');
    back.click();
    expect(headAt(drawn)).toBe('0.600');

    // And there already, back to the beginning, the marker with it.
    back.click();
    expect([headAt(drawn), place()]).toEqual(['0.000', '0.000']);
    expect(back.dataset['idle']).toBe('true');
  });

  it('puts the head on the beat nearest where the grid was tapped', async () => {
    // The grid is the one thing in the sheet worth pointing at, and pointing
    // at a moment is how anybody looks at a recording. Where the tap lands
    // between two beats it takes the nearer, which is what the reader meant:
    // a beat is the thing worth pointing at, and a finger is a wide thing.
    const { view, runtime, midi, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
    const grid = drawn?.querySelector<HTMLElement>('.roll__grid');
    if (grid === null || grid === undefined) {
      throw new Error('expected a grid to tap');
    }
    // jsdom lays nothing out, so the one measurement the view takes is given.
    grid.getBoundingClientRect = () => ({ left: 20, top: 0, right: 0, bottom: 0,
      width: 0, height: 0, x: 20, y: 0, toJSON: () => ({}) }) as DOMRect;

    // The zoom says a hundred and forty pixels to the second, so a hundred
    // and sixty-eight pixels in is a fifth of a second past the first beat.
    grid.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 188 }));

    expect(headAt(drawn)).toBe('1.000');
  });

  it('plays from where the head was put, and moves the sound when it is moved again', async () => {
    // Which is the point of being able to place it: a bar is worked out by
    // hearing it, and hearing it again, from the same place.
    const { view, runtime, midi, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
    const grid = drawn?.querySelector<HTMLElement>('.roll__grid');
    if (grid === null || grid === undefined) {
      throw new Error('expected a grid to tap');
    }
    grid.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0,
      width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

    // The run's own beats, which is where a tap lands: pointed at rather than
    // calculated, so the test says nothing about the tempo of the material.
    const played = runtime.controller.lastRoll;
    if (played === null) {
      throw new Error('expected a run to have been written down');
    }
    const began = rollBeganAtMs(played);
    const beats = theMusicsBeats(played).map((beat) => beat.atMs - began);
    expect(beats.length).toBeGreaterThan(2);
    const second = beats[1] ?? 0;
    const third = beats[2] ?? 0;

    // Tapped a little past each beat rather than on it, because landing on
    // the beat is the claim: a finger does not hit a moment, it hits near one.
    const nudge = (third - second) / 10;
    const tapAt = (ms: number): void => {
      grid.dispatchEvent(
        new MouseEvent('click', { bubbles: true, clientX: ((ms + nudge) / 1000) * 140 }),
      );
    };

    tapAt(second);
    element<HTMLButtonElement>('roll-play').click();

    expect(runtime.takePlayer.positionMs).toBe(second);

    // And moved again while it is sounding, the sound goes with it.
    tapAt(third);

    expect(runtime.takePlayer.positionMs).toBe(third);
    expect(runtime.takePlayer.playing).not.toBeNull();

    element<HTMLButtonElement>('roll-stop').click();
  });

  it('takes the run slower when it is asked to, clicks and all', async () => {
    // His: "чи можна додати speed щоб перевидитись мою гру повільніше?" - and
    // a MIDI performance slowed is the same performance with wider gaps, so
    // the beat has to stretch with it or the picture and the ear part company.
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const speed = element<HTMLSelectElement>('roll-speed');
    speed.value = '50';
    speed.dispatchEvent(new Event('change', { bubbles: true }));
    expect(runtime.takePlayer.speed).toBe(0.5);

    const played = runtime.controller.lastRoll;
    const marking = played === null ? [] : beatsWorthMarking(played);
    const began = played === null ? 0 : rollBeganAtMs(played);
    metronome.clicks.length = 0;

    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(200);
      vi.advanceTimersByTime(100);
    } finally {
      vi.useRealTimers();
    }

    // Two hundred milliseconds of room is a hundred of the run.
    expect(runtime.takePlayer.positionMs).toBe(100);
    // And a beat a hundred milliseconds further into the run is two hundred
    // milliseconds of room away, not one.
    const at = runtime.takePlayer.positionMs;
    expect(metronome.clicks[0]?.atMs).toBe(
      clock.now() + ((marking[0]?.atMs ?? 0) - began - at) / 0.5,
    );

    element<HTMLButtonElement>('roll-stop').click();
  });

  it('keeps the picture speed out of the shelf, and its own across playbacks', async () => {
    // One player, two places asking it for something. The shelf offers no
    // speed of its own, so a take played after the picture was slowed would
    // come out slow with nothing on screen to explain it.
    const rig = createRig();
    await rig.view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = rig.runtime.controller.session?.currentStep;
    rig.midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    // Something on the shelf to play, kept so the row stays put.
    rig.midi.noteOn(60, rig.clock.now());
    rig.clock.advance(200);
    rig.midi.noteOff(60, rig.clock.now());
    element<HTMLButtonElement>('focus-keep').click();

    element<HTMLButtonElement>('run-roll-open').click();
    const speed = element<HTMLSelectElement>('roll-speed');
    speed.value = '50';
    speed.dispatchEvent(new Event('change', { bubbles: true }));
    expect(rig.runtime.takePlayer.speed).toBe(0.5);

    rowButton('takes-list', 'Play this take').click();

    expect(rig.runtime.takePlayer.speed).toBe(1);

    // And the picture remembers what it was asked for.
    element<HTMLButtonElement>('roll-play').click();

    expect(rig.runtime.takePlayer.speed).toBe(0.5);
    element<HTMLButtonElement>('roll-stop').click();
  });

  it('draws and clicks what falls between the beats, when asked', async () => {
    // His: "чи можеш додати фічу щоб малювати не тільки основні долі, а й
    // 8мі/16ті? Та щоб метроном теж клікав у них?" - one switch for both,
    // because a line the eye sees and a click the ear hears have to be the
    // same grid.
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    // Any material at all now: the cutting is asked for rather than read off
    // what the pulse happened to tick.
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    metronome.advanceSubdivisions(1);
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const lines = (): number => view.rollScene?.lines.length ?? 0;
    const divisions = (): number =>
      (view.rollScene?.lines ?? []).filter((line) => line.kind === 'division').length;
    const beatsOnly = lines();
    expect(divisions()).toBe(0);

    const grid = element<HTMLSelectElement>('roll-grid');
    grid.value = '4';
    grid.dispatchEvent(new Event('change', { bubbles: true }));

    // More lines, and the new ones are drawn as what they are.
    expect(lines()).toBeGreaterThan(beatsOnly);
    expect(divisions()).toBeGreaterThan(0);

    // And the metronome is on the same grid: the finer clicks sound too.
    metronome.clicks.length = 0;
    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(400);
      vi.advanceTimersByTime(100);
    } finally {
      vi.useRealTimers();
    }

    expect(metronome.clicks.some((asked) => asked.weight === 'division')).toBe(true);
    element<HTMLButtonElement>('roll-stop').click();

    // And the coarsest reading is fewer lines than the beats, not more: on a
    // long run that is the only one that can be read at a glance.
    grid.value = 'bars';
    grid.dispatchEvent(new Event('change', { bubbles: true }));

    expect(lines()).toBeLessThan(beatsOnly);
  });

  it('points exactly where the reader turns the snapping off', async () => {
    const { view, runtime, midi, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
    const gridEl = drawn?.querySelector<HTMLElement>('.roll__grid');
    if (gridEl === null || gridEl === undefined) {
      throw new Error('expected a grid to tap');
    }
    gridEl.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0,
      width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

    element<HTMLInputElement>('roll-snap').checked = false;
    // Seventy pixels at a hundred and forty to the second is half a second,
    // which is not where any beat of this run falls.
    gridEl.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 70 }));

    expect(headAt(drawn)).toBe('0.500');
  });
});
