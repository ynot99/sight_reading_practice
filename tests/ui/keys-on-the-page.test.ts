// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { Duration } from '../../src/domain/model/Duration.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { oneKeyInBothHands, p, twoBarExercise } from '../support/fixtures.js';
import { Recorder } from '../support/recordingCanvas.js';
import { mountRealMarkup, createRig, element, frameButton, pressListen, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the keys under the page and the notes falling onto them', () => {
  it('shows the docked keyboard and lights sounding notes during playback, toggling with the button', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const toggle = element<HTMLButtonElement>('focus-keyboard');
    const keys = element('replay-keys');

    // Before playback, keys are hidden
    expect(keys.hidden).toBe(true);
    expect(document.body.dataset['listening']).toBeUndefined();

    await pressListen(runtime.controller);

    expect(document.body.dataset['listening']).toBe('true');
    expect(keys.hidden).toBe(false);
    expect(keys.dataset['shows']).toBe('falling-notes');
    expect(toggle.dataset['shows']).toBe('falling-notes');
    expect(toggle.title).toBe('Falling notes and keyboard. Press for keyboard only.');

    // Metronome advance sounds the step, lit as heard: nobody played it, so
    // it is in no verdict's colour - the left hand's in that hand's own.
    metronome.advanceSubdivisions(2);
    const lit = [...keys.querySelectorAll<HTMLElement>('[data-shade]')];
    expect(lit.length).toBeGreaterThan(0);
    expect(lit.every((key) => key.dataset['shade'] === 'heard' || key.dataset['shade'] === 'heard-left')).toBe(true);

    // Pause unlights keys
    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.isListeningPaused).toBe(true);
    expect(keys.querySelectorAll<HTMLElement>('[data-shade]').length).toBe(0);

    // Resume lights again
    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.isListening).toBe(true);
    metronome.advanceSubdivisions(2);
    expect(keys.querySelectorAll<HTMLElement>('[data-shade="heard"]').length).toBeGreaterThan(0);

    // The button goes round: the keyboard alone, the score alone, and the
    // notes falling onto the keyboard again.
    toggle.click();
    expect(runtime.controller.settings.keysShown).toBe('keys');
    expect(keys.hidden).toBe(false);
    expect(keys.dataset['shows']).toBe('keys');
    expect(document.body.dataset['keysHidden']).toBeUndefined();
    expect(toggle.dataset['shows']).toBe('keys');
    expect(toggle.title).toBe('Keyboard only. Press for the score only.');

    toggle.click();
    expect(runtime.controller.settings.keysShown).toBe('none');
    expect(keys.hidden).toBe(true);
    expect(document.body.dataset['keysHidden']).toBe('true');
    expect(toggle.dataset['shows']).toBe('none');
    expect(toggle.title).toBe('The score only. Press for falling notes and keyboard.');

    toggle.click();
    expect(runtime.controller.settings.keysShown).toBe('falling-notes');
    expect(keys.hidden).toBe(false);
    expect(keys.dataset['shows']).toBe('falling-notes');
    expect(document.body.dataset['keysHidden']).toBeUndefined();

    // Stop playback cleans up keyboard and state
    element<HTMLButtonElement>('focus-stop').click();
    expect(keys.hidden).toBe(true);
    expect(document.body.dataset['listening']).toBeUndefined();
    expect(document.body.dataset['keysHidden']).toBeUndefined();
    expect(keys.querySelectorAll<HTMLElement>('[data-shade]').length).toBe(0);
  });

  it('keeps a held note lit under the notes that move over it, and lets it go where it ends', async () => {
    // The bass whole note under four quarters is down the whole bar. Lit with
    // each step's own notes alone, it went dark at the melody's second note.
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const keys = element('replay-keys');
    const lit = (): number[] =>
      [...keys.querySelectorAll<HTMLElement>('[data-shade]')]
        .map((key) => Number(key.dataset['midi']))
        .sort((left, right) => left - right);
    await pressListen(runtime.controller);

    metronome.advanceSubdivisions(2);
    expect(lit()).toEqual([p('C3').midi, p('D4').midi]);

    // Into the second bar, where the whole note has ended.
    metronome.advanceSubdivisions(4);
    expect(lit()).toEqual([p('G2').midi, p('D3').midi, p('G4').midi]);

    element<HTMLButtonElement>('focus-stop').click();
  });

  it('drops the notes a playback will sound onto the keys, and lets go of them when it stops', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const lane = element('replay-keys').querySelector('canvas');
    if (lane === null) {
      throw new Error('No lane over the keys.');
    }
    await pressListen(runtime.controller);
    metronome.advanceSubdivisions(1);

    // Three seconds of the music over the keys at sixty to the crotchet: the
    // first beat on its key, the next two coming down onto theirs, and the
    // bass's whole note under all of them. Lit as heard, as the keys are -
    // the bass, written for the left hand, in that hand's own ink.
    const scene = view.fallingLane.fallingScene
      .map((bar) => [bar.midi, bar.shade, Number(bar.top.toFixed(3)), Number(bar.bottom.toFixed(3))])
      .sort((left, right) => Number(left[0]) - Number(right[0]));
    expect(scene).toEqual([
      [p('C3').midi, 'heard-left', 0, 1],
      [p('C4').midi, 'heard', 0.667, 1],
      [p('D4').midi, 'heard', 0.333, 0.667],
      [p('E4').midi, 'heard', 0, 0.333],
    ]);
    // And the keys they land on lit alike: the bass in the left hand's ink.
    const litKeys = (): string[][] =>
      [...element('replay-keys').querySelectorAll<HTMLElement>('[data-shade]')].map((key) => [key.dataset['midi'] ?? '', key.dataset['shade'] ?? '']);
    expect(litKeys()).toEqual([
      [String(p('C3').midi), 'heard-left'],
      [String(p('C4').midi), 'heard'],
    ]);
    // Two beats on, the second bar's bass is coming down, not yet handed to
    // the instrument, and in the left hand's ink as well.
    metronome.advanceSubdivisions(2);
    expect(
      view.fallingLane.fallingScene.filter((bar) => bar.midi === p('G2').midi || bar.midi === p('D3').midi).map((bar) => bar.shade),
    ).toEqual(['heard-left', 'heard-left']);

    lane.width = 300;
    element<HTMLButtonElement>('focus-stop').click();

    // Nothing falling, and the picture of what was let go of.
    expect(view.fallingLane.fallingScene).toEqual([]);
    expect(lane.width).toBe(0);
  });

  it('lights a key of a playback held by both hands as heard, and one held by the left alone in its ink', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(oneKeyInBothHands({ tempoBpm: 60 }));
    await pressListen(runtime.controller);
    const shadeOf = (midi: number): string | undefined =>
      element('replay-keys').querySelector<HTMLElement>(`[data-midi='${String(midi)}']`)?.dataset['shade'];

    metronome.advanceSubdivisions(1);
    expect([shadeOf(p('C4').midi), shadeOf(p('D4').midi)]).toEqual(['heard', 'heard-left']);
    metronome.advanceSubdivisions(1);
    expect(shadeOf(p('D4').midi)).toBe('heard');
    element<HTMLButtonElement>('focus-stop').click();
  });

  it('puts the keyboard up in free play, lights what is held, and lets what was played rise off the keys', async () => {
    // Nothing is coming, so the lane holds what has been played: the newest
    // at the keys, a key still down growing out of its key.
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const keys = element('replay-keys');
    expect(keys.hidden).toBe(true);

    element<HTMLButtonElement>('focus-modes').click();
    frameButton('free').click();

    expect(runtime.controller.freePlay.isTheFrame).toBe(true);
    expect(keys.hidden).toBe(false);
    expect(document.body.dataset['freePlay']).toBe('true');

    const at = clock.now();
    midi.noteOn(60, at);
    clock.advance(1_500);
    midi.noteOff(60, clock.now());
    midi.noteOn(64, clock.now());
    clock.advance(750);

    const lit = [...keys.querySelectorAll<HTMLElement>('[data-shade]')];
    expect(lit.map((key) => [key.dataset['midi'], key.dataset['shade']])).toEqual([['64', 'heard']]);
    // Three seconds of what was played over the keys: middle C let go of
    // three quarters of a second ago, the E held since then.
    const scene = view.fallingLane.fallingScene.map((bar) => [
      bar.midi,
      bar.shade,
      Number(bar.top.toFixed(3)),
      Number(bar.bottom.toFixed(3)),
    ]);
    expect(scene).toEqual([
      [60, 'heard', 0.25, 0.75],
      [64, 'heard', 0.75, 1],
    ]);
    expect(view.fallingLane.fallingBarLines).toEqual([]);
    expect(view.fallingLane.fallingRuling).toEqual([]);

    // The chord held, named at the top while it is held.
    const chord = element<HTMLOutputElement>('free-chord');
    expect(chord.hidden).toBe(true);
    midi.noteOn(67, clock.now());
    midi.noteOn(60, clock.now());
    expect(chord.hidden).toBe(false);
    expect(chord.textContent).toBe('C');
    midi.noteOff(60, clock.now());
    // E and G alone make no chord with a name.
    expect(chord.hidden).toBe(true);
    midi.noteOn(60, clock.now());
    expect(chord.textContent).toBe('C');
    // Not named, from the button in the bar: the one question the circle of fifths asks for its middle.
    const names = element<HTMLButtonElement>('focus-chord-names');
    const before = [names.getAttribute('aria-pressed'), names.title];
    names.click();
    const hidden = [chord.hidden, names.getAttribute('aria-pressed'), names.title, runtime.controller.settings.circleNamesTheChord];
    // Struck again while it is hidden: still not named.
    midi.noteOff(60, clock.now());
    midi.noteOn(60, clock.now());
    const stillHidden = chord.hidden;
    names.click();
    expect([before, hidden, stillHidden, chord.hidden, chord.textContent]).toEqual([
      ['true', 'The chord held is named: press to hide it'],
      [true, 'false', 'The chord held is not named: press to name it', false],
      true,
      false,
      'C',
    ]);
    // Asked from anywhere else, the button says so too.
    runtime.controller.updateSettings({ circleNamesTheChord: false });
    const fromElsewhere = names.getAttribute('aria-pressed');
    runtime.controller.updateSettings({ circleNamesTheChord: true });
    expect(fromElsewhere).toBe('false');

    // Out of free play, the keyboard goes with it and no key stays lit.
    frameButton('free').click();
    expect(runtime.controller.freePlay.isTheFrame).toBe(false);
    expect(keys.hidden).toBe(true);
    expect(document.body.dataset['freePlay']).toBeUndefined();
    expect(keys.querySelectorAll('[data-shade]')).toHaveLength(0);
    // And the name with it: a chord named during a run is the score read out.
    expect(chord.hidden).toBe(true);
    midi.noteOn(72, clock.now());
    expect(chord.hidden).toBe(true);
  });

  it('says on its button in free play that the chord held is not named, kept so, before a key is played', async () => {
    const store = new InMemorySettingsStore();
    const first = createRig(undefined, store);
    await first.view.initialize();
    first.runtime.controller.updateSettings({ circleNamesTheChord: false });

    mountRealMarkup();
    const next = createRig(undefined, store);
    await next.view.initialize();

    expect(element('focus-chord-names').getAttribute('aria-pressed')).toBe('false');
  });

  it('plays the keys on the screen in free play, and nowhere else', async () => {
    const { view, runtime, instrument } = createRig();
    await view.initialize();
    const keys = element('replay-keys');
    const key = (midi: number): HTMLElement => {
      const found = keys.querySelector<HTMLElement>(`[data-midi="${String(midi)}"]`);
      if (found === null) {
        throw new Error(`No key ${String(midi)} on the screen.`);
      }
      return found;
    };
    const touch = (type: string, target: EventTarget, pointerId: number): void => {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType: 'touch' }));
    };

    // Not in a frame a run is played in: the keys only show what is played.
    touch('pointerdown', key(60), 1);
    expect(instrument.played).toHaveLength(0);
    touch('pointerup', key(60), 1);

    element<HTMLButtonElement>('focus-modes').click();
    frameButton('free').click();

    // Two fingers, one on a white key and one on the black key inside another.
    touch('pointerdown', key(60), 1);
    touch('pointerdown', key(61), 2);
    expect(runtime.controller.freePlay.keysDown).toEqual([60, 61]);
    expect(instrument.played.map((note) => note.midi)).toEqual([60, 61]);
    expect(element('free-chord').hidden).toBe(true);

    // Let go anywhere, the key that finger was on comes up.
    touch('pointerup', document.body, 1);
    expect(runtime.controller.freePlay.keysDown).toEqual([61]);
    // A finger that slides the row instead is let go of as the slide begins.
    touch('pointercancel', key(61), 2);
    expect(runtime.controller.freePlay.keysDown).toEqual([]);

    // A key held as free play ends is let go of with it.
    touch('pointerdown', key(64), 3);
    expect(runtime.controller.freePlay.keysDown).toEqual([64]);
    frameButton('free').click();
    frameButton('free').click();
    expect(runtime.controller.freePlay.keysDown).toEqual([]);
    // So back in free play the same key sounds again rather than reading as still down.
    touch('pointerdown', key(64), 4);
    expect(runtime.controller.freePlay.keysDown).toEqual([64]);
    touch('pointerup', key(64), 4);
  });

  it('plays each key a pointer slides onto in free play, and a finger only where the keys fit the screen', async () => {
    const watched: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly report: () => void;
        constructor(report: () => void) {
          this.report = report;
        }
        observe(): void {
          watched.push(this.report);
        }
        disconnect(): void {}
      },
    );
    // jsdom lays nothing out, so where a pointer is says which key it is over:
    // x is the key's number, and anywhere else is off the keys.
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: (x: number): Element | null =>
        document.querySelector(`#replay-keys [data-midi="${String(x)}"]`) ?? document.body,
    });
    try {
      const { view, runtime, instrument } = createRig();
      await view.initialize();
      const keys = element('replay-keys');
      const row = keys.querySelector<HTMLElement>('.replay-keys__row');
      const scroller = keys.querySelector<HTMLElement>('.replay-keys__scroller');
      if (row === null || scroller === null) {
        throw new Error('No row of keys.');
      }
      const key = (midi: number): HTMLElement => {
        const found = keys.querySelector<HTMLElement>(`[data-midi="${String(midi)}"]`);
        if (found === null) {
          throw new Error(`No key ${String(midi)} on the screen.`);
        }
        return found;
      };
      const pointer = (
        type: string,
        target: EventTarget,
        pointerId: number,
        clientX: number,
        pointerType = 'touch',
      ): void => {
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType, clientX }));
      };
      const fitTheScreen = (fits: boolean): void => {
        Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 728 });
        Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: fits ? 1000 : 400 });
        for (const report of watched) {
          report();
        }
      };
      element<HTMLButtonElement>('focus-modes').click();
      frameButton('free').click();

      // The whole keyboard on the screen: a finger plays what it slides onto.
      fitTheScreen(true);
      expect(row.dataset['scrolls']).toBe('false');
      // A finger's events keep going to the key it went down on.
      pointer('pointerdown', key(60), 1, 60);
      pointer('pointermove', key(60), 1, 60);
      pointer('pointermove', key(60), 1, 62);
      expect(runtime.controller.freePlay.keysDown).toEqual([62]);
      expect(instrument.played.map((note) => note.midi)).toEqual([60, 62]);

      // A second finger on a key the first slides over: the first leaves it,
      // and it stays down under the second.
      pointer('pointerdown', key(64), 2, 64);
      pointer('pointermove', key(60), 1, 64);
      pointer('pointermove', key(60), 1, 65);
      expect(runtime.controller.freePlay.keysDown).toEqual([64, 65]);

      // Off the keys, nothing sounds; back on, it plays again.
      pointer('pointermove', key(60), 1, 0);
      expect(runtime.controller.freePlay.keysDown).toEqual([64]);
      pointer('pointermove', key(60), 1, 67);
      expect(runtime.controller.freePlay.keysDown).toEqual([64, 67]);
      pointer('pointerup', document.body, 1, 67);
      pointer('pointerup', document.body, 2, 64);
      expect(runtime.controller.freePlay.keysDown).toEqual([]);

      // A row wider than its screen: a finger's slide moves the row, and the
      // key it went down on is all it plays.
      fitTheScreen(false);
      expect(row.dataset['scrolls']).toBe('true');
      pointer('pointerdown', key(60), 3, 60);
      pointer('pointermove', key(60), 3, 62);
      expect(runtime.controller.freePlay.keysDown).toEqual([60]);
      pointer('pointerup', document.body, 3, 62);
      // The mouse slides the row along nothing, and plays.
      pointer('pointerdown', key(60), 4, 60, 'mouse');
      pointer('pointermove', document.body, 4, 62, 'mouse');
      expect(runtime.controller.freePlay.keysDown).toEqual([62]);

      // Out of free play a pointer still held plays nothing as it moves.
      frameButton('free').click();
      pointer('pointermove', document.body, 4, 64, 'mouse');
      expect(runtime.controller.freePlay.keysDown).toEqual([]);
      expect(instrument.played.filter((note) => note.midi === 64)).toHaveLength(1);
      pointer('pointerup', document.body, 4, 64, 'mouse');
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });

  it('paints the falling notes a frame at a time while the music moves, and not once it is held', async () => {
    // However it is held: the lane asks the controller at every frame, so a
    // performance stopped without the page being told stops the lane too.
    const frames = new Map<number, FrameRequestCallback>();
    let asked = 0;
    const ask = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      asked += 1;
      frames.set(asked, callback);
      return asked;
    });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      frames.delete(id);
    });
    const runTheFrames = (): void => {
      const due = [...frames.values()];
      frames.clear();
      for (const frame of due) {
        frame(0);
      }
    };
    try {
      const { view, runtime, metronome } = createRig();
      await view.initialize();
      await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      runtime.controller.updateSettings({ rhythmRuler: 'eighth' });
      const lane = element('replay-keys').querySelector<HTMLCanvasElement>('.replay-keys__track canvas');
      if (lane === null) {
        throw new Error('No lane over the keys.');
      }
      // A lane with room on it, since jsdom lays nothing out and has no canvas.
      const recorder = new Recorder();
      let painted = 0;
      Object.defineProperty(lane, 'clientWidth', { value: 300, configurable: true });
      Object.defineProperty(lane, 'clientHeight', { value: 100, configurable: true });
      Object.defineProperty(lane, 'getContext', {
        configurable: true,
        value: () => {
          painted += 1;
          return recorder;
        },
      });

      runTheFrames();
      expect(painted).toBe(0);

      await pressListen(runtime.controller);
      metronome.advanceSubdivisions(1);
      runTheFrames();
      runTheFrames();
      expect(painted).toBe(2);
      expect(recorder.marks.filter((mark) => mark.how === 'fill').length).toBeGreaterThan(0);
      // The first bar's line with them, on the keys as the music begins, and
      // a beat ruled at the side.
      expect(recorder.marks.some((mark) => mark.how === 'text' && mark.words === '1')).toBe(true);
      expect(recorder.marks.some((mark) => mark.how === 'fill' && mark.x === 0 && mark.wide === 18)).toBe(true);

      runtime.controller.pauseListening();
      runTheFrames();
      runTheFrames();
      expect(painted).toBe(2);

      element<HTMLButtonElement>('focus-play').click();
      runTheFrames();
      expect(painted).toBe(3);

      // Nor with the keyboard alone, when the picture is let go of, nor with
      // the score alone; and again once the notes are asked for back.
      element<HTMLButtonElement>('focus-keyboard').click();
      expect(lane.width).toBe(0);
      runTheFrames();
      runTheFrames();
      expect(painted).toBe(3);
      element<HTMLButtonElement>('focus-keyboard').click();
      runTheFrames();
      expect(painted).toBe(3);
      element<HTMLButtonElement>('focus-keyboard').click();
      runTheFrames();
      expect(painted).toBe(4);

      element<HTMLButtonElement>('focus-stop').click();
    } finally {
      ask.mockRestore();
      cancel.mockRestore();
    }
  });

  it('lets the notes be seen through the bar while they fall, and only then', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const falling = (): string | undefined => document.body.dataset['notesFalling'];
    expect(falling()).toBeUndefined();

    await pressListen(runtime.controller);
    metronome.advanceSubdivisions(1);
    expect(falling()).toBe('true');

    // Held, the bar is what the reader is about to press.
    element<HTMLButtonElement>('focus-play').click();
    expect(falling()).toBeUndefined();
    element<HTMLButtonElement>('focus-play').click();
    expect(falling()).toBe('true');

    // Nothing falls with the keyboard alone, or with the score alone.
    element<HTMLButtonElement>('focus-keyboard').click();
    expect(falling()).toBeUndefined();
    element<HTMLButtonElement>('focus-keyboard').click();
    expect(falling()).toBeUndefined();
    element<HTMLButtonElement>('focus-keyboard').click();
    expect(falling()).toBe('true');

    element<HTMLButtonElement>('focus-stop').click();
    expect(falling()).toBeUndefined();
  });

  it('drops the bar lines with the notes, numbered as the page numbers its bars', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    await pressListen(runtime.controller);
    const lines = (): [string, number][] =>
      view.fallingLane.fallingBarLines.map((line) => [line.label, Number(line.at.toFixed(3))]);

    // The first bar begins as the music does, on the keys; the second is
    // four seconds off, past the lane's three.
    metronome.advanceSubdivisions(1);
    expect(lines()).toEqual([['1', 1]]);

    // Two seconds on, the second bar is a third of the way down.
    metronome.advanceSubdivisions(2);
    expect(lines()).toEqual([['2', 0.333]]);

    element<HTMLButtonElement>('focus-stop').click();
    expect(view.fallingLane.fallingBarLines).toEqual([]);
  });

  it('rules the beats and their divisions at the sides of the lane, in the grid the page is ruled in, or else the click\'s', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const ruling = (): [string, number][] =>
      view.fallingLane.fallingRuling.map((line) => [line.weight, Number(line.at.toFixed(3))]);

    // The page not ruled, the lane is ruled where the click falls: on the beat.
    await pressListen(runtime.controller);
    metronome.advanceSubdivisions(1);
    expect(ruling()).toEqual([
      ['beat', 0.667],
      ['beat', 0.333],
    ]);
    element<HTMLButtonElement>('focus-stop').click();

    // In eighths: a beat a second, a division between, over the lane's three
    // seconds - and the bar's own line left to the bar line.
    runtime.controller.updateSettings({ rhythmRuler: 'eighth' });
    await pressListen(runtime.controller);
    metronome.advanceSubdivisions(1);
    // The bar lines asked of the same performance first, as a frame asks.
    expect(view.fallingLane.fallingBarLines.map((line) => line.label)).toEqual(['1']);
    expect(ruling()).toEqual([
      ['division', 0.833],
      ['beat', 0.667],
      ['division', 0.5],
      ['beat', 0.333],
      ['division', 0.167],
    ]);

    element<HTMLButtonElement>('focus-stop').click();
    expect(view.fallingLane.fallingRuling).toEqual([]);
  });

  it('lets the pedal fall onto its mark as the playback holds it', async () => {
    // At sixty, down for the first two beats and again for the next two.
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore({
      ...twoBarExercise({ tempoBpm: 60 }),
      pedalMarks: [
        { measureIndex: 0, offsetTicks: 0, type: 'start', line: true },
        { measureIndex: 0, offsetTicks: 2 * Duration.QUARTER.ticks, type: 'stop', line: true },
        { measureIndex: 0, offsetTicks: 2 * Duration.QUARTER.ticks, type: 'start', line: true },
        { measureIndex: 1, offsetTicks: 0, type: 'stop', line: true },
      ],
    });
    const column = element('replay-keys').querySelector<HTMLCanvasElement>('.replay-keys__side canvas');
    expect(column).not.toBeNull();

    await pressListen(runtime.controller);
    metronome.advanceSubdivisions(1);

    // Two presses over the lane's three seconds: the first on the mark now,
    // the second coming down onto it two seconds off.
    expect(view.fallingLane.fallingPedal.map((press) => [Number(press.lift.toFixed(3)), Number(press.foot.toFixed(3))])).toEqual([
      [0.333, 1],
      [-0.333, 0.333],
    ]);

    element<HTMLButtonElement>('focus-stop').click();
    expect(view.fallingLane.fallingPedal).toEqual([]);
    expect(column?.width).toBe(0);
  });

  it('hides the pedal falling onto its mark, and lets it fall again, with a press of the mark', async () => {
    const frames: FrameRequestCallback[] = [];
    const ask = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const runAFrame = (): void => {
      for (const frame of frames.splice(0)) {
        frame(0);
      }
    };
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore({
      ...twoBarExercise({ tempoBpm: 60 }),
      pedalMarks: [
        { measureIndex: 0, offsetTicks: 0, type: 'start', line: true },
        { measureIndex: 1, offsetTicks: 0, type: 'stop', line: true },
      ],
    });
    const keys = element('replay-keys');
    const toggle = keys.querySelector<HTMLButtonElement>('.replay-keys__side button');
    const column = keys.querySelector<HTMLCanvasElement>('.replay-keys__side canvas');
    if (toggle === null || column === null) {
      throw new Error('No pedal mark to press, or no column over it.');
    }
    // A column with room on it, since jsdom lays nothing out and has no canvas.
    const recorder = new Recorder();
    Object.defineProperty(column, 'clientWidth', { value: 56, configurable: true });
    Object.defineProperty(column, 'clientHeight', { value: 300, configurable: true });
    Object.defineProperty(column, 'getContext', { configurable: true, value: () => recorder });
    // The mark is in the place pressed, which is the whole of it.
    expect(toggle.contains(keys.querySelector('.replay-keys__pedal'))).toBe(true);
    expect(toggle.querySelector('.replay-keys__pedal-dot')).not.toBeNull();

    await pressListen(runtime.controller);
    metronome.advanceSubdivisions(1);
    runAFrame();
    expect(recorder.marks.length).toBeGreaterThan(0);
    expect(toggle.dataset['falls']).toBe('true');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.title).toContain('Press to hide it');

    toggle.click();

    expect(runtime.controller.settings.pedalFalls).toBe(false);
    expect(toggle.dataset['falls']).toBe('false');
    expect(toggle.title).toContain('Press to let it fall');
    // Let go of at once, and left unpainted while the music goes on.
    expect(column.width).toBe(0);
    recorder.marks.length = 0;
    runAFrame();
    expect(recorder.marks).toEqual([]);

    toggle.click();
    runAFrame();

    expect(runtime.controller.settings.pedalFalls).toBe(true);
    expect(recorder.marks.length).toBeGreaterThan(0);

    // With the keyboard alone nothing falls: dimmed, with the reason, and
    // still answering for when the notes fall again.
    element<HTMLButtonElement>('focus-keyboard').click();
    expect(toggle.dataset['idle']).toBe('true');
    expect(toggle.title).toContain('keyboard is shown alone');
    toggle.click();
    expect(runtime.controller.settings.pedalFalls).toBe(false);
    ask.mockRestore();
  });

  it('closes the cursors on the notes coming a frame at a time while a run goes, and takes them off when it stops', async () => {
    const frames: FrameRequestCallback[] = [];
    const ask = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const runAFrame = (): void => {
      for (const frame of frames.splice(0)) {
        frame(0);
      }
    };
    try {
      const { view, runtime, metronome, renderer, clock } = createRig();
      await view.initialize();
      await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0, closingCursors: true });

      element<HTMLButtonElement>('focus-play').click();
      metronome.advanceSubdivisions(1);
      const began = clock.now();
      clock.advance(750);
      runAFrame();

      // A second ahead: the first note met a moment ago and still white, and
      // the second three quarters of the way closed on it.
      expect(renderer.closing.map((cue) => [cue.stepIndex, cue.closing])).toEqual([[1, 0.75]]);
      clock.set(began + 1_050);
      runAFrame();
      expect(renderer.closing.map((cue) => [cue.stepIndex, Number(cue.closing.toFixed(2))])).toEqual([
        [1, 1],
        [2, 0.05],
      ]);

      element<HTMLButtonElement>('focus-stop').click();
      runAFrame();
      expect(renderer.closing).toEqual([]);
      expect(frames).toEqual([]);
    } finally {
      ask.mockRestore();
    }
  });

  it('closes the cursors on the first note through the count-in', async () => {
    const frames: FrameRequestCallback[] = [];
    const ask = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    try {
      const { view, runtime, metronome, renderer, clock } = createRig();
      await view.initialize();
      await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 1, closingCursors: true });

      element<HTMLButtonElement>('focus-play').click();
      // The last beat of the count-in, a tick being a beat here: the music is
      // a second away.
      metronome.advanceSubdivisions(4);
      expect(runtime.controller.session?.status).toBe('counting-in');
      clock.advance(250);
      for (const frame of frames.splice(0)) {
        frame(0);
      }

      expect(renderer.closing.map((cue) => [cue.stepIndex, cue.closing])).toEqual([[0, 0.25]]);
    } finally {
      ask.mockRestore();
    }
  });

  it('takes the keyboard away however a playback ends, not only on Stop', async () => {
    // Another frame ends the performance from inside the controller, and the
    // page hears no Stop and no end of the music.
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const keys = element('replay-keys');
    await pressListen(runtime.controller);
    metronome.advanceSubdivisions(2);
    expect(keys.hidden).toBe(false);

    frameButton('wait').click();

    expect(runtime.controller.isListening).toBe(false);
    expect(keys.hidden).toBe(true);
    expect(document.body.dataset['listening']).toBeUndefined();
    expect(keys.querySelector('[data-shade]')).toBeNull();
  });

  it('brings the keyboard round to where the playback begins, not to the top of the piece', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    // A keyboard wider than its screen, laid out a key every ten pixels, since
    // jsdom lays nothing out.
    const keys = element('replay-keys');
    const scroller = keys.querySelector<HTMLElement>('.replay-keys__scroller');
    if (scroller === null) {
      throw new Error('No scroller under the keys.');
    }
    let scrolledTo: number | null = null;
    Object.defineProperty(scroller, 'scrollWidth', { value: 1_000, configurable: true });
    Object.defineProperty(scroller, 'clientWidth', { value: 200, configurable: true });
    Object.defineProperty(scroller, 'scrollLeft', {
      configurable: true,
      get: () => scrolledTo ?? 0,
      set: (left: number) => {
        scrolledTo = left;
      },
    });
    for (const key of keys.querySelectorAll<HTMLElement>('[data-midi]')) {
      Object.defineProperty(key, 'offsetLeft', { value: Number(key.dataset['midi']) * 10 });
      Object.defineProperty(key, 'offsetWidth', { value: 10 });
    }
    runtime.controller.updateSettings({ rangeFromBar: 2, rangeToBar: 2 });

    await pressListen(runtime.controller);

    // Bar two's lowest note is G2, centred: not bar one's C3.
    expect(scrolledTo).toBe(p('G2').midi * 10 + 5 - 100);

    element<HTMLButtonElement>('focus-stop').click();
  });

  it('slides the keyboard along to a note struck out of sight during playback', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    // Two hundred pixels of a keyboard laid a key every ten, since jsdom lays
    // nothing out.
    const keys = element('replay-keys');
    const scroller = keys.querySelector<HTMLElement>('.replay-keys__scroller');
    if (scroller === null) {
      throw new Error('No scroller under the keys.');
    }
    let left = 0;
    const slides: number[] = [];
    Object.defineProperty(scroller, 'scrollWidth', { value: 1_000, configurable: true });
    Object.defineProperty(scroller, 'clientWidth', { value: 200, configurable: true });
    Object.defineProperty(scroller, 'scrollLeft', {
      configurable: true,
      get: () => left,
      set: (to: number) => {
        left = to;
      },
    });
    Object.defineProperty(scroller, 'scrollTo', {
      configurable: true,
      value: (options: ScrollToOptions) => {
        slides.push(options.left ?? Number.NaN);
      },
    });
    for (const key of keys.querySelectorAll<HTMLElement>('[data-midi]')) {
      Object.defineProperty(key, 'offsetLeft', { value: Number(key.dataset['midi']) * 10 });
      Object.defineProperty(key, 'offsetWidth', { value: 10 });
    }
    await pressListen(runtime.controller);
    // Opened on C3, which leaves D4 past the right-hand edge.
    expect(left).toBe(p('C3').midi * 10 + 5 - 100);

    metronome.advanceSubdivisions(2);

    expect(slides).toEqual([p('D4').midi * 10 + 5 - 100]);
    element<HTMLButtonElement>('focus-stop').click();
  });

  it('shows the pedal down where the music holds it during playback', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore({
      ...twoBarExercise({ tempoBpm: 60 }),
      pedalMarks: [
        { measureIndex: 0, offsetTicks: 0, type: 'start', line: true },
        { measureIndex: 1, offsetTicks: 0, type: 'stop', line: true },
      ],
    });
    const pedal = element('replay-keys').querySelector<HTMLElement>('.replay-keys__pedal');
    await pressListen(runtime.controller);

    metronome.advanceSubdivisions(2);
    expect(pedal?.dataset['down']).toBe('true');

    metronome.advanceSubdivisions(4);
    expect(pedal?.dataset['down']).toBe('false');

    element<HTMLButtonElement>('focus-stop').click();
  });

  it('keeps the keyboard hidden during regular practice runs', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    const keys = element('replay-keys');

    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.session?.status).toBe('running');
    expect(keys.hidden).toBe(true);

    element<HTMLButtonElement>('focus-stop').click();
    expect(keys.hidden).toBe(true);
  });

  it('tells the stylesheet how tall the bar is, each time it changes', async () => {
    // What keeps the verdict out from under the bar. The bar is out of the
    // flow, and taller on a narrow screen and with the drawer open.
    const watched: { report: () => void; target: Element }[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly report: () => void;
        constructor(report: () => void) {
          this.report = report;
        }
        observe(target: Element): void {
          watched.push({ report: this.report, target });
        }
        disconnect(): void {}
      },
    );
    try {
      const { view } = createRig();
      await view.initialize();
      const bar = element('focus-bar');
      const ofTheBar = watched.filter((watch) => watch.target === bar);
      expect(ofTheBar).toHaveLength(1);

      for (const height of [76, 188]) {
        Object.defineProperty(bar, 'offsetHeight', { configurable: true, value: height });
        ofTheBar[0]?.report();
        expect(document.documentElement.style.getPropertyValue('--focus-bar-height')).toBe(`${String(height)}px`);
      }
    } finally {
      vi.unstubAllGlobals();
      document.documentElement.style.removeProperty('--focus-bar-height');
    }
  });
});
