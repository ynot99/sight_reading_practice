// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { rollBeganAtMs, rollEndedAtMs } from '../../src/application/session/RunRoll.js';
import { longExercise, unisonInTwoVoices, twoBarExercise } from '../support/fixtures.js';
import {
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
  wheel,
  openThePictureOfARun,
  aFrame,
  theRowsAsked,
  scrolledAlong,
  finger,
} from '../support/theDrawing.js';

onAFreshPage();

describe('the drawing of a run or a sketch on the screen', () => {
  it('shows the window on the map the moment the picture opens', async () => {
    // A hidden sheet has no width, so the box was worked out against nothing,
    // found nothing to say, and stayed away until the first scroll measured
    // it again. jsdom lays nothing out either, so a width is lent to it here
    // for as long as the test takes - which is the only way this suite can
    // see the difference between measuring before and after. His: "minimap
    // синій прямокутник не зявляється при відчинені діалогу, а тільки при
    // першому скролі".
    const lent = (
      name: 'clientWidth',
      width: (element: HTMLElement) => number,
    ): (() => void) => {
      const had = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get(this: HTMLElement) {
          return width(this);
        },
      });
      return () => {
        if (had === undefined) {
          delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
          return;
        }
        Object.defineProperty(HTMLElement.prototype, name, had);
      };
    };
    // The view is the grid's width, the keys beside it being no part of the run.
    const giveBack = [
      lent('clientWidth', (node) => (node.classList.contains('roll__grid') ? 100 : 0)),
    ];
    try {
      const { view, runtime, midi } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      const step = runtime.controller.session?.currentStep;
      midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
      element<HTMLButtonElement>('focus-stop').click();

      element<HTMLButtonElement>('run-roll-open').click();

      // There before anybody has scrolled anything.
      expect(element('roll-map-window').hidden).toBe(false);
      expect(element('roll-map-window').style.width).not.toBe('');
    } finally {
      for (const undo of giveBack) {
        undo();
      }
    }
  });

  it('moves the box on the map without laying the page out again', async () => {
    // A `left` is a layout on the map, and the next thing to measure the
    // drawing has to wait for one - so following a scroll meant reading a
    // drawing thousands of notes wide, writing a percentage, and reading it
    // again, on every scroll event. A transform is the compositor's and
    // changes no layout at all. His: "чи можна якось швидкість оновлення зони
    // minimap прискорити? Я хочу щоб все йшло плавно, як в osu!".
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      const { view } = await openThePictureOfARun();
      const box = element('roll-map-window');
      // A second of air past the one note, at a hundred and forty to the second.
      const whole = ((view.rollScene?.lengthMs ?? 0) / 1000) * 140;
      expect(whole).toBeGreaterThan(130);
      expect(Number.parseFloat(box.style.width)).toBeCloseTo((100 / whole) * 100, 1);
      expect(box.style.transform).toBe('translateX(0.000%)');
      const wide = box.style.width;

      wheel(30);
      await aFrame();

      // Thirty along is thirty hundredths of its own width, because a
      // transform's per cent is of the element being moved, and the share it
      // is given is of the map.
      expect(box.style.transform).toBe('translateX(30.000%)');
      expect(box.style.left).toBe('');
      // The width is a width, and a scroll does not change it.
      expect(box.style.width).toBe(wide);
    } finally {
      giveBack();
    }
  });

  it('holds the moment under the pointer where it is as a wheel zooms along the run', async () => {
    // Zoomed by the left edge, the bar pointed at slid off the screen and
    // had to be hunted for again after every turn.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      const box = element('roll-map-window');
      const scrolledTo = (): number => Number.parseFloat(/translateX\((-?[\d.]+)%\)/.exec(box.style.transform)?.[1] ?? 'NaN');
      const zoom = element<HTMLInputElement>('roll-zoom');
      wheel(30);
      await aFrame();
      expect(scrolledTo()).toBeCloseTo(30, 3);
      const was = Number(zoom.value);

      // Fifty pixels into the view, which jsdom puts at the page's left edge.
      element('roll-body').dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, ctrlKey: true, clientX: 50 }),
      );

      const now = Number(zoom.value);
      expect(now).toBeGreaterThan(was);
      // What was eighty pixels along the run is eighty at the new zoom, and still fifty in.
      expect(scrolledTo()).toBeCloseTo(((30 + 50) * now) / was - 50, 1);
    } finally {
      giveBack();
    }
  });

  it('marks down the side among every key of the piano while a sketch is edited', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 0 });
    try {
      const rig = createRig();
      await rig.view.initialize();
      rig.midi.noteOn(60, rig.clock.now());
      rig.clock.advance(300);
      rig.midi.noteOff(60, rig.clock.now());
      element<HTMLButtonElement>('focus-keep').click();
      rowButton('takes-list', 'Look at this take').click();
      const top = (): string | undefined =>
        element('roll-pitch-map').querySelector<HTMLElement>('.roll-pitch-map__mark')?.style.top;
      const listening = top();

      // Rows drawn thirty pixels tall, stretched to fill the room.
      const drawn = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        return new DOMRect(0, 0, 0, this.classList.contains('roll__key') ? 30 : 0);
      });
      try {
        element<HTMLButtonElement>('roll-edit').click();
      } finally {
        drawn.mockRestore();
      }
      await aFrame();

      // Middle C among eighty-eight keys, C8 at the top.
      expect(top()).toBe(`${(((108 - 60) / 88) * 100).toFixed(3)}%`);
      expect(top()).not.toBe(listening);
      // And the rows as tall as they were drawn, not thinned to fit.
      expect(element('roll-body').querySelector<HTMLElement>('.roll')?.style.getPropertyValue('--roll-row-asked')).toBe(
        '30px',
      );
    } finally {
      giveBack();
    }
  });

  it('marks down the side the notes in the time on the screen', async () => {
    // His: "існують для мене часто ноти які вилазять out of view". The run is
    // one note, pressed and let go at its start, and a second of air - so
    // scrolled to the far end the screen shows none of it.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 0 });
    try {
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      const note = rig.runtime.controller.session?.currentStep?.expectedMidi[0] ?? 60;
      rig.midi.noteOn(note, 0);
      rig.midi.noteOff(note, 0);
      element<HTMLButtonElement>('focus-stop').click();
      element<HTMLButtonElement>('run-roll-open').click();
      const strip = element('roll-pitch-map');

      expect(strip.querySelectorAll('.roll-pitch-map__mark')).toHaveLength(1);
      // Nothing is laid out up and down here, so there is no box to claim the strip.
      expect(element('roll-pitch-map-window').hidden).toBe(true);

      // A scroll that changes nothing on the strip redraws nothing on it:
      // this is asked on every frame of a playback.
      const marks = strip.firstElementChild;
      // Down, which moves nothing along the run.
      wheel(0, 5);
      await aFrame();
      expect(strip.firstElementChild).toBe(marks);

      wheel(10_000);
      await aFrame();

      expect(strip.querySelectorAll('.roll-pitch-map__mark')).toHaveLength(0);
      // The box stays, over whatever is marked.
      expect(strip.lastElementChild).toBe(element('roll-pitch-map-window'));
    } finally {
      giveBack();
    }
  });

  it('boxes the rows on the screen', async () => {
    // The grid is the rows on the screen, the ruler and the pedal lane being
    // beside it: sixty tall, of twelve rows at thirteen.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 60 });
    try {
      const { view } = await openThePictureOfARun();
      const box = element('roll-pitch-map-window');
      const whole = (view.rollScene?.rows ?? 0) * 13;

      expect(box.hidden).toBe(false);
      expect(box.style.height).toBe(`${((60 / whole) * 100).toFixed(3)}%`);
      expect(box.style.transform).toBe('translateY(0.000%)');

      wheel(0, 45);
      await aFrame();

      // Forty-five down is forty-five sixtieths of its own heights along.
      expect(box.style.transform).toBe('translateY(75.000%)');
      // And the keys go down with the rows they name.
      expect(element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y')).toBe('45px');
      expect(box.style.top).toBe('');
    } finally {
      giveBack();
    }
  });

  it('leaves a scrolling wheel to the browser, and takes a zooming one', async () => {
    // Taken, the first message of a gesture made the browser wait on the page
    // for every one after it, and each was drawn a frame later than it could
    // have been. His: "реагує canvas на скрол повільно". A zoom is still
    // taken, or the browser zooms the whole page along with the drawing.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      const scrolling = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 30 });
      element('roll-body').dispatchEvent(scrolling);
      await aFrame();

      expect(scrolling.defaultPrevented).toBe(false);
      // Left to the browser, and still scrolled by us.
      expect(element('roll-map-window').style.transform).toBe('translateX(30.000%)');

      const zooming = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, ctrlKey: true });
      element('roll-body').dispatchEvent(zooming);

      expect(zooming.defaultPrevented).toBe(true);
    } finally {
      giveBack();
    }
  });

  it('makes the rows taller and shorter on a wheel with Alt held, and leaves the width', async () => {
    // A pinch changes the height on a screen. A desk has no pinch, and the
    // held wheel changed the width alone.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      const zoom = element<HTMLInputElement>('roll-zoom');
      const width = zoom.value;
      const taller = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, altKey: true });

      element('roll-body').dispatchEvent(taller);

      expect(taller.defaultPrevented).toBe(true);
      expect(theRowsAsked()).toBe('15px');
      expect(zoom.value).toBe(width);

      element('roll-body').dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120, altKey: true }),
      );

      expect(theRowsAsked()).toBe('13px');
    } finally {
      giveBack();
    }
  });

  it('makes the rows taller from the height they are drawn at, where the room made them taller than asked', async () => {
    // The stylesheet fills the room with the rows, so a row asked for at
    // thirteen may stand at twenty. Grown from thirteen, the first turns up
    // would change nothing on the screen.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      const key = element('roll-body').querySelector<HTMLElement>('.roll__key');
      if (key === null) {
        throw new Error('No key drawn beside the rows.');
      }
      key.getBoundingClientRect = () => ({ height: 20 }) as DOMRect;

      element('roll-body').dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, altKey: true }),
      );

      expect(theRowsAsked()).toBe('23px');
    } finally {
      giveBack();
    }
  });

  it('zooms along the run on a wheel over the map, and the rows on one over the strip of pitches', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      const zoom = element<HTMLInputElement>('roll-zoom');
      const width = Number(zoom.value);
      const overTheMap = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120 });

      element('roll-map').dispatchEvent(overTheMap);

      expect(Number(zoom.value)).toBeGreaterThan(width);
      // Left to the browser, as a plain wheel over the drawing is.
      expect(overTheMap.defaultPrevented).toBe(false);

      const widened = zoom.value;
      // A trackpad swiped sideways over the strip turns it too.
      element('roll-pitch-map').dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: -120 }),
      );

      expect(theRowsAsked()).toBe('15px');
      expect(zoom.value).toBe(widened);

      // A trackpad pinch arrives with Ctrl held, and must not zoom the page.
      const pinched = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -10, ctrlKey: true });
      element('roll-map').dispatchEvent(pinched);

      expect(pinched.defaultPrevented).toBe(true);
    } finally {
      giveBack();
    }
  });

  it('keeps the pitch where it was as the rows grow or shrink: the middle from the strip, the pointer, the fingers', async () => {
    // Only the height changed, and the top of the view stayed where it was in
    // pixels: a taller row pushed what had been in the middle down the view.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 60 });
    try {
      await openThePictureOfARun();
      // The view a hundred pixels down the screen, so a place on the screen
      // and one down the view are not the same number.
      for (const canvas of element('roll-body').querySelectorAll('canvas')) {
        canvas.getBoundingClientRect = () => new DOMRect(0, 100, 100, 60);
      }
      const down = (): number =>
        Number.parseFloat(
          element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
        );
      const asked = (): number => Number.parseFloat(theRowsAsked() || '13');
      // The row, counted from the top, under a place down the view.
      const rowUnder = async (atPx: number): Promise<number> => {
        await aFrame();
        return (down() + atPx) / asked();
      };
      wheel(0, 40);
      const before = await rowUnder(30);
      expect(down()).toBe(40);

      // Over the strip: around the middle of the view, either way.
      element('roll-pitch-map').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120 }));
      expect(asked()).toBe(15);
      expect(await rowUnder(30)).toBeCloseTo(before, 6);
      element('roll-pitch-map').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 }));
      expect(asked()).toBe(13);
      expect(await rowUnder(30)).toBeCloseTo(before, 6);

      // With Alt over the drawing: around the pointer.
      const underThePointer = await rowUnder(10);
      element('roll-body').dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, altKey: true, clientY: 110 }),
      );
      expect(asked()).toBe(15);
      expect(await rowUnder(10)).toBeCloseTo(underThePointer, 6);

      // Two fingers drawn apart down the page: around the point between them.
      const finger = (type: string, pointerId: number, clientY: number): void => {
        element('roll-body').dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX: 0, clientY }));
      };
      finger('pointerdown', 1, 110);
      finger('pointerdown', 2, 150);
      const underTheFingers = await rowUnder(50);
      finger('pointermove', 2, 190);
      expect(asked()).toBe(30);
      expect(await rowUnder(50)).toBeCloseTo(underTheFingers, 6);
      finger('pointerup', 2, 190);
      finger('pointerup', 1, 110);
    } finally {
      giveBack();
    }
  });

  it('marks the strip of a sketch in the colours its notes are drawn in, the chosen in its own', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 0 });
    try {
      const rig = createRig();
      await rig.view.initialize();
      rig.sketches.begin(
        {
          events: [
            [0, 72],
            [0, 48],
          ].flatMap(([atMs = 0, midi = 0]) => [
            { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: atMs + 400, midi },
          ]),
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Hands',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const kinds = (): string[] =>
        [...element('roll-pitch-map').querySelectorAll<HTMLElement>('.roll-pitch-map__mark')].map((mark) =>
          [...mark.classList].filter((name) => name.startsWith('roll-pitch-map__mark--')).join(' '),
        );

      // The right hand's above, the left's below, not grey.
      expect(kinds()).toEqual(['roll-pitch-map__mark--right', 'roll-pitch-map__mark--left']);

      // Chosen, its row is marked chosen.
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const highest = rig.view.rollScene?.highest ?? 0;
      const down =
        Number.parseFloat(
          element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
        ) || 0;
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 0.1 * zoom, clientY: (highest - 48 + 0.5) * 13 - down });
      expect(kinds()).toEqual(['roll-pitch-map__mark--right', 'roll-pitch-map__mark--chosen']);
    } finally {
      giveBack();
    }
  });

  it('moves the drawing with a finger, and lets it glide on when it is thrown', async () => {
    // Kept by the program rather than the page, so a finger's pan and its
    // fling are the program's to do - and the drawing, the head and the keys
    // all go together. His, of Signal: "великий canvas скролиться дуже швидко".
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      const { view } = await openThePictureOfARun();
      const whole = ((view.rollScene?.lengthMs ?? 0) / 1000) * 140;
      finger('pointerdown', 90, 'touch', 1_000);
      finger('pointermove', 80, 'touch', 1_012);
      finger('pointermove', 70, 'touch', 1_024);
      await aFrame();
      // Twenty pixels to the left is twenty pixels further along.
      expect(scrolledAlong()).toBe(20);
      // Held there before letting go: put down, not thrown.
      finger('pointerup', 70, 'touch', 1_104);
      await aFrame();
      expect(scrolledAlong()).toBe(20);

      // And thrown, it goes on - as far as the run lets it.
      finger('pointerdown', 70, 'touch', 2_000);
      finger('pointermove', 65, 'touch', 2_012);
      finger('pointermove', 60, 'touch', 2_024);
      finger('pointerup', 60, 'touch', 2_024);
      await aFrame();
      await aFrame();
      expect(scrolledAlong()).toBeGreaterThan(30);
      expect(scrolledAlong()).toBeLessThanOrEqual(whole - 100);
    } finally {
      giveBack();
    }
  });

  it('leaves a mouse pointing rather than dragging, as a page does', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      finger('pointerdown', 90, 'mouse');
      finger('pointermove', 60, 'mouse');
      finger('pointerup', 60, 'mouse');
      await aFrame();

      expect(scrolledAlong()).toBe(0);
    } finally {
      giveBack();
    }
  });

  it('turns a mouse wheel along the run with shift held, and counts a wheel in lines as lines', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      element('roll-body').dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 12, shiftKey: true }),
      );
      await aFrame();
      expect(scrolledAlong()).toBe(12);

      element('roll-body').dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 1, deltaMode: 1 }),
      );
      await aFrame();
      // A line is sixteen pixels.
      expect(scrolledAlong()).toBe(28);
    } finally {
      giveBack();
    }
  });

  it('redraws the box at most once a frame, however much is scrolled', async () => {
    // A scroll fires many times between two frames, and every one of them
    // used to redraw the box. The extra ones are thrown away unseen.
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      // The frame the opening asked for, with the zoom it was drawn at.
      await aFrame();
      const box = element('roll-map-window');
      const at = box.style.transform;
      const frames = vi.spyOn(window, 'requestAnimationFrame');

      for (const by of [5, 10, 15]) {
        wheel(by);
      }

      // Not yet: the frame is what the scrolling goes through.
      expect(box.style.transform).toBe(at);
      expect(frames).toHaveBeenCalledTimes(1);
      frames.mockRestore();

      await aFrame();
      expect(box.style.transform).not.toBe(at);
    } finally {
      giveBack();
    }
  });

  it('scrolls on a plain wheel and zooms on a held one', async () => {
    // A wheel scrolls, which the browser does better than anything written
    // here - the momentum, the rubber band, the sideways axis a trackpad
    // gives. Held down it zooms, which is the convention every drawing
    // program uses and the one a trackpad pinch already arrives as. His:
    // "горизонтальний та вертикальний скроли зробити звичайними скролами, а
    // ctrl+скрол зробити zoom in/zoom out".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const zoom = element<HTMLInputElement>('roll-zoom');
    const was = zoom.value;
    const wheel = (ctrlKey: boolean): void => {
      element('roll-body').dispatchEvent(
        new WheelEvent('wheel', { deltaY: -120, ctrlKey, bubbles: true, cancelable: true }),
      );
    };

    wheel(false);
    expect(zoom.value, 'a plain wheel is the browser’s').toBe(was);

    wheel(true);
    expect(Number(zoom.value)).toBeGreaterThan(Number(was));
  });

  it('writes nothing over the drawing on a frame that moves only the head', async () => {
    // Every write to the page makes it lay itself out again, the drawing and
    // its notes included. The play icon set again on every frame of a
    // playback cost a whole layout each: at five thousand notes, most of a
    // quarter of a second a frame.
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    await runtime.controller.openScore(longExercise({ bars: 4, tempoBpm: 60 }));
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(20);
      vi.advanceTimersByTime(100);
      // No row of squares counts the bar out over it any more.
      expect(document.getElementById('roll-beats')).toBeNull();
      const watch = new MutationObserver(() => undefined);
      watch.observe(element('roll-play'), { childList: true, attributes: true, subtree: true });

      // Well inside the first click of a bar at sixty.
      clock.advance(20);
      vi.advanceTimersByTime(100);

      expect(headAt(drawn)).not.toBe('0.000');
      expect(watch.takeRecords()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts the whole run on one line under the drawing', async () => {
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    expect(element('roll-map').querySelector('.roll-map__marks')).not.toBeNull();
    // jsdom lays nothing out, so there is no window to draw and the box says
    // so by staying away rather than by claiming the whole strip.
    expect(element('roll-map-window').hidden).toBe(true);
  });

  it('stands the marker on the map as well as in the drawing', async () => {
    // The map is where a place is looked for; leaving off the one place the
    // reader has already chosen sent them back to the drawing to see where
    // they were. His: "можеш до мінімапу додати позицію курсору".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    // A run opens with the marker at its beginning, which is the left edge.
    // Moved rather than placed, so that following a playback costs no layout.
    expect(element('roll-map-head').style.transform).toBe('translateX(0.000%)');
    expect(element('roll-map-head').style.left).toBe('');
  });

  it('keeps the map in one column with the drawing, which the sheet does not space', async () => {
    // The map is the drawing's bottom edge, as the pitch map is its right
    // one; as a row of the sheet it had the sheet's gap above it. His: "між
    // MIDI viewer та горизонтальним minimap є gap який хочеться прибрати".
    const column = element('roll-map').parentElement;

    expect(column?.classList.contains('roll-frame')).toBe(true);
    expect(document.querySelector('.roll-stage')?.parentElement).toBe(column);
  });

  it('moves the marker on the map with the head, however late the run was played', async () => {
    // The map places everything on the clock the run was played by, and the
    // head counts from the run's own nought: a run played a minute into the
    // session had its head read as a minute before it began, and held at the
    // left edge. His: "курсор на ньому не оновлюється, а завжди стоїть на
    // самому початку".
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    clock.advance(60_000);
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, clock.now());
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    const roll = runtime.controller.lastRoll;
    if (roll === null) {
      throw new Error('expected a run to have been written down');
    }
    expect(rollBeganAtMs(roll)).toBeGreaterThan(50_000);

    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(400);
      vi.advanceTimersByTime(100);
    } finally {
      vi.useRealTimers();
    }

    const share = 400 / (rollEndedAtMs(roll) - rollBeganAtMs(roll));
    expect(element('roll-map-head').style.transform).toBe(
      `translateX(${(share * 100).toFixed(3)}%)`,
    );
    element<HTMLButtonElement>('roll-stop').click();
  });

  it('outlines a unison once under the score, as it is drawn once', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    await runtime.controller.openScore(unisonInTwoVoices({ tempoBpm: 60 }));

    element<HTMLButtonElement>('focus-roll').click();

    expect(view.rollScene?.ghosts.length).toBe(view.rollScene?.notes.length);
  });

  it('tells a pointer resting on a note what it was, painted as it is', async () => {
    // Each mark drawn as an element carried a title of its own; painted, the
    // canvas has one, changed to say whatever the pointer is over. His: "а чи
    // неможливо буде hover робити на canvas?".
    const { view, runtime, midi, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const grid = element('roll-body').querySelector<HTMLElement>('.roll__grid > .roll__paint');
    const note = view.rollScene?.notes[0];
    if (grid === null || note === undefined) {
      throw new Error('expected a painted note to point at');
    }
    // jsdom lays nothing out: the grid stands at the page's corner, a second
    // is the zoom's hundred and forty pixels, and a row the thirteen asked for.
    const rest = (atMs: number, row: number): void => {
      grid.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: (atMs / 1000) * 140,
          clientY: row * 13 + 6,
        }),
      );
    };

    rest(note.fromMs + 5, note.row);
    expect(grid.title).toBe(note.says);

    // And nothing, where there is nothing to say.
    rest(note.fromMs + 5, note.row + 3);
    expect(grid.title).toBe('');
  });

  it('paints the three canvases in the frame after a scroll or a zoom, once however many ask', async () => {
    // One place for the view, and the drawing, the head and the keys all put
    // where it says in one frame: painted as the page scrolled, the notes
    // went behind the head in jerks. His: "скрол йде з ривками, але курсор
    // скролиться нормально".
    const painted: string[] = [];
    const sizes: Record<string, (node: HTMLElement) => number> = {
      clientWidth: (node) => (node.classList.contains('roll__grid') ? 300 : 0),
      clientHeight: (node) =>
        node.classList.contains('roll__grid')
          ? 150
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
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      const lane = this.parentElement?.className ?? '';
      // A canvas that takes every stroke and keeps only that it was cleared,
      // which a painting does once.
      return new Proxy(
        {},
        {
          get: (_target, name) => (name === 'clearRect' ? () => painted.push(lane) : () => undefined),
          set: () => true,
        },
      ) as unknown as RenderingContext;
    });
    const frame = (): Promise<void> =>
      new Promise((done) => {
        requestAnimationFrame(() => done());
      });
    try {
      const { view, runtime, midi, metronome } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
      element<HTMLButtonElement>('focus-play').click();
      const step = runtime.controller.session?.currentStep;
      midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
      metronome.advanceSubdivisions(48);
      element<HTMLButtonElement>('focus-stop').click();
      element<HTMLButtonElement>('run-roll-open').click();
      await frame();
      const each = ['roll__grid', 'roll__pedal', 'roll__ruler'];
      expect([...new Set(painted)].sort()).toEqual(each);

      painted.length = 0;
      for (let turn = 0; turn < 5; turn += 1) {
        element('roll-body').dispatchEvent(
          new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 10 }),
        );
      }
      // Not until the frame, and then once.
      expect(painted).toEqual([]);
      await frame();
      expect([...painted].sort()).toEqual(each);

      painted.length = 0;
      const zoom = element<HTMLInputElement>('roll-zoom');
      for (const asked of ['200', '210']) {
        zoom.value = asked;
        zoom.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await frame();
      expect([...painted].sort()).toEqual(each);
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

  it('names the bars of the drawing as the page numbers them', async () => {
    // Read off the printed bar lines, so a piece that does not begin at bar
    // one is not renumbered - and so a beat inside a bar, which is not a bar,
    // gets no name at all.
    const { view, runtime, midi, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore({
      ...twoBarExercise({ tempoBpm: 60 }),
      firstBarNumber: 5,
    });
    // After the score: opening one settles the settings from what it asks for.
    // No repeat, because a lap nothing was played in has no picture to offer.
    runtime.controller.updateSettings({
      modeId: FLOW_MODE_ID,
      countInBars: 0,
      repeatRange: false,
    });
    element<HTMLButtonElement>('focus-play').click();
    // One tick to leave the count behind, which a run passes through even
    // when there is nothing to count.
    metronome.advanceSubdivisions(1);
    for (let guard = 0; guard < 40 && runtime.controller.session?.status === 'running'; guard += 1) {
      for (const note of runtime.controller.session?.currentStep?.expectedMidi ?? []) {
        midi.noteOn(note, 0);
      }
      metronome.advanceSubdivisions(1);
    }
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const named = (view.rollScene?.bars ?? []).map((bar) => bar.name);
    const beats = view.rollScene?.lines.length ?? 0;
    // Named as the page names them, which is from five rather than from one.
    expect(named[0]).toBe('5');
    // And only the bar lines: a beat inside a bar is not a bar.
    expect(named.length).toBeGreaterThan(0);
    expect(named.length).toBeLessThan(beats);
  });

  it('zooms the drawing with two fingers, and moves the slider with them', async () => {
    // His: "zoom слайдер маленький, та не дуже зручно їм користуватись". The
    // slider stays - there is no pinch on a desktop - but it follows, because
    // two controls disagreeing about one answer is the fault we keep removing.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const body = element('roll-body');
    const drawn = body.querySelector<HTMLElement>('.roll');
    const finger = (
      type: string,
      pointerId: number,
      clientX: number,
    ): void => {
      body.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY: 0 }),
      );
    };

    finger('pointerdown', 1, 0);
    finger('pointerdown', 2, 100);
    // Twice as far apart, so twice as close a drawing.
    finger('pointermove', 2, 200);

    expect(element<HTMLInputElement>('roll-zoom').value).toBe('280');
    // And the head's two marks told, which are what it places.
    for (const mark of drawn?.querySelectorAll<HTMLElement>('.roll__head, .roll__head-mark') ?? []) {
      expect(mark.style.getPropertyValue('--roll-second')).toBe('280px');
    }

    // And the fingers coming up is not a tap: the head stays where it was.
    const at = headAt(drawn);
    finger('pointerup', 2, 200);
    finger('pointerup', 1, 0);
    body.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 400 }));

    expect(headAt(drawn)).toBe(at);
  });

  it('shortens the rows when the fingers pinch down the page', async () => {
    // Sixty rows of pitch at thirteen pixels each is most of a tall screen
    // before a note is drawn. There is no slider for it: the gesture is the
    // whole of how it is asked for. His: "зробити vertical pinch щоб все
    // зробити менше по висоті".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const body = element('roll-body');
    const drawn = body.querySelector<HTMLElement>('.roll');
    const finger = (type: string, pointerId: number, clientY: number): void => {
      body.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId, clientX: 0, clientY }),
      );
    };

    expect(drawn?.style.getPropertyValue('--roll-row-asked')).toBe('13px');

    finger('pointerdown', 1, 0);
    finger('pointerdown', 2, 200);
    // Half as far apart down the page, so half as tall a row.
    finger('pointermove', 2, 100);

    // Asked, and the stylesheet decides how much of it the room allows: a
    // row written straight over its own floor would take the floor away.
    expect(drawn?.style.getPropertyValue('--roll-row-asked')).toBe('7px');
    expect(drawn?.style.getPropertyValue('--roll-row')).toBe('');
    // And the width is left alone: the fingers were never apart across.
    expect(element<HTMLInputElement>('roll-zoom').value).toBe('140');
  });

  it('stretches the rows from the height they stand at, not the one last asked for', async () => {
    // Pinched down past the room they have, the rows stay filling it and the
    // row asked for is smaller than the one on the screen. Scaled from that,
    // a pinch up would move nothing until it had made up the difference.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const body = element('roll-body');
    const drawn = body.querySelector<HTMLElement>('.roll');
    for (const key of body.querySelectorAll<HTMLElement>('.roll__key')) {
      key.getBoundingClientRect = () => new DOMRect(0, 0, 44, 18);
    }
    const finger = (type: string, pointerId: number, clientY: number): void => {
      body.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId, clientX: 0, clientY }),
      );
    };

    finger('pointerdown', 1, 0);
    finger('pointerdown', 2, 100);
    finger('pointermove', 2, 200);

    // Twice the eighteen pixels it stands at, not twice the thirteen asked.
    expect(drawn?.style.getPropertyValue('--roll-row-asked')).toBe('36px');
  });

  it('takes two fingers and no more, and lets go when one lifts', async () => {
    // A third finger on the drawing is a hand resting, not a wider pinch; and
    // one finger left behind is a scroll, not half a pinch.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const body = element('roll-body');
    const zoom = element<HTMLInputElement>('roll-zoom');
    const finger = (type: string, pointerId: number, clientX: number): void => {
      body.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY: 0 }),
      );
    };
    const wasAt = zoom.value;

    finger('pointerdown', 1, 0);
    finger('pointerdown', 2, 100);
    finger('pointerdown', 3, 300);
    // Moving one of the *first* two, which is the move that would zoom if a
    // third finger were being ignored rather than answered.
    finger('pointermove', 2, 400);

    expect(zoom.value).toBe(wasAt);

    // Down to two again, so a pinch from here is measured from here.
    finger('pointerup', 3, 300);
    finger('pointermove', 2, 800);
    expect(zoom.value).toBe('280');

    // And one lifted leaves nothing to pinch with.
    finger('pointerup', 2, 200);
    finger('pointermove', 1, 900);

    expect(zoom.value).toBe('280');
  });

  it('shows the notes that were asked for, when they are asked for', async () => {
    // Including the ones the run never got, which are the ones worth seeing:
    // a note nobody played has nothing to colour.
    const { view, runtime, midi, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    metronome.advanceSubdivisions(16);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    // Shown from the start, because he keeps them on: "я думаю що ghost ноти
    // варто мати включеними постійно".
    expect(view.rollScene?.ghosts.length).toBeGreaterThan(0);

    const ghosts = element<HTMLInputElement>('roll-ghosts');
    ghosts.checked = false;
    ghosts.dispatchEvent(new Event('change', { bubbles: true }));

    expect(view.rollScene?.ghosts).toHaveLength(0);
  });

  it('zooms the head with the drawing', async () => {
    // The drawing is painted at the zoom; the head is placed by it.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const zoom = element<HTMLInputElement>('roll-zoom');
    zoom.value = '320';
    zoom.dispatchEvent(new Event('input', { bubbles: true }));

    const drawn = element('roll-body').querySelector<HTMLElement>('.roll');
    for (const mark of drawn?.querySelectorAll<HTMLElement>('.roll__head, .roll__head-mark') ?? []) {
      expect(mark.style.getPropertyValue('--roll-second')).toBe('320px');
    }
    expect(drawn?.querySelectorAll('.roll__head, .roll__head-mark')).toHaveLength(2);
  });
});
