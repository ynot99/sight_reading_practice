// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { WaitMode } from '../../src/application/modes/WaitMode.js';
import { beamedSixteenths, longExercise, offBeatAfterALongNote, twoBarExercise } from '../support/fixtures.js';
import { createRig, element, headAt, tapOutside, rowButton, onAFreshPage } from '../support/theView.js';
import {
  lendTheDrawingASize,
  wheel,
  openThePictureOfARun,
  aFrame,
  scrolledAlong,
  lendTheDrawingAScroller,
} from '../support/theDrawing.js';

onAFreshPage();

describe('what the drawing is of', () => {
  it('opens a picture at its beginning, wherever the last one was left', async () => {
    const giveBack = lendTheDrawingASize({ wide: 100, tall: 200 });
    try {
      await openThePictureOfARun();
      wheel(30);
      await aFrame();
      expect(scrolledAlong()).toBe(30);

      element<HTMLButtonElement>('roll-close').click();
      element<HTMLButtonElement>('run-roll-open').click();
      await aFrame();

      expect(scrolledAlong()).toBe(0);
    } finally {
      giveBack();
    }
  });

  it('puts the picture away on a click outside its panel', async () => {
    // The way out every other sheet has and this one had not: it is opened
    // from the report rather than from the transport, so it was wired on its
    // own and missed it. His: "клік поза діалог не зачиняє MIDI viewer".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    element<HTMLButtonElement>('roll-play').click();
    expect(runtime.takePlayer.playing).not.toBeNull();

    tapOutside(element('sheet-roll'));

    expect(element('sheet-roll').hidden).toBe(true);
    // Everything closing it means, not only the sheet: the playback stops.
    expect(runtime.takePlayer.playing).toBeNull();
  });

  it('stays open for a click on the drawing itself', async () => {
    // A tap inside the panel is a tap on the run - it is how the marker is
    // placed - and closing on it would make the picture unusable.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    element('roll-body').dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(element('sheet-roll').hidden).toBe(false);
  });

  it('reads a waiting run against the pace the music asked for', async () => {
    // The pairing is the page's: the report says how late each entry was and
    // the timeline says where it was written, and the shape is drawn from the
    // two together. Asked without the second, the axis reads the gaps in
    // milliseconds and comes out in the tens of thousands of per cent - which
    // is how a flawless reading of real music scored nothing. His: "stability
    // на 0% постійно".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    await runtime.controller.openScore(offBeatAfterALongNote({ tempoBpm: 60 }));
    runtime.controller.updateSettings({
      modeId: new WaitMode().id,
      countInBars: 0,
      clickOn: false,
    });
    runtime.controller.start();

    // A half, an eighth after a rest, and a quarter - each entry taken at the
    // moment it is written at, which at sixty is nought, two and a half, and
    // three seconds.
    for (const at of [0, 2_500, 3_000]) {
      const step = runtime.controller.session?.currentStep;
      for (const midi_ of step?.expectedMidi ?? []) {
        midi.noteOn(midi_, at);
      }
    }
    element<HTMLButtonElement>('focus-stop').click();

    const said = element('run-profile').textContent ?? '';
    expect(said).toContain('100% of the written pace');
  });

  it('opens a kept recording in the same picture', async () => {
    // A recording is presses and pedal against time, which is what the
    // picture draws - so looking at one asks for no second drawing. His:
    // "можливість відчинити будь який recording у MIDI viewer".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    element<HTMLButtonElement>('roll-keep').click();
    element<HTMLButtonElement>('roll-close').click();

    // From the list, which is where a recording is actually reached from.
    element<HTMLButtonElement>('focus-takes').click();
    expect(element('sheet-takes').hidden).toBe(false);
    const look = element('takes-list').querySelector<HTMLButtonElement>(
      'button[aria-label^="Look at"]',
    );
    look?.click();

    expect(element('sheet-roll').hidden).toBe(false);
    // And the list it was asked from steps aside rather than standing over
    // the thing it has just opened.
    expect(element('sheet-takes').hidden).toBe(true);
    expect(element('roll-title').textContent).toBe('A recording');
    expect(view.rollScene?.notes.length).toBeGreaterThan(0);
    // No grid: nothing was keeping the time of free playing.
    expect(view.rollScene?.lines).toHaveLength(0);
    // And nothing a recording cannot answer is on offer.
    expect(element('roll-keep').hidden).toBe(true);
    expect(element<HTMLButtonElement>('roll-from').disabled).toBe(true);
    expect(element<HTMLButtonElement>('roll-practise').disabled).toBe(true);
  });

  it('chooses a passage out of the picture, and goes to it', async () => {
    // The stretch that went wrong is visible in the drawing and nowhere else,
    // so reaching it afterwards meant finding it again on the page by eye.
    // His: "додати можливість ставити слайс прямо з MIDI viewer, та кнопку
    // apply and jump to the slice".
    const { view, runtime, midi, renderer } = createRig();
    await view.initialize();
    await runtime.controller.openScore(longExercise({ bars: 6, tempoBpm: 60 }));
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    // Nothing chosen yet, so there is nowhere to be sent.
    expect(element('roll-passage-what').textContent).toBe('The whole piece');
    expect(element<HTMLButtonElement>('roll-practise').disabled).toBe(true);

    // The marker stands at the run's own beginning, so this makes the first
    // bar the whole of the passage. jsdom lays nothing out, so the marker
    // cannot be moved by tapping here; where a moment of a run falls in the
    // music is asked of `theMusicsPlaceAt`, which is tested on its own.
    element<HTMLButtonElement>('roll-to').click();

    expect(runtime.controller.settings.rangeFromBar).toBe(1);
    expect(runtime.controller.settings.rangeToBar).toBe(1);
    expect(element('roll-passage-what').textContent).toContain('Bars 1');
    const practise = element<HTMLButtonElement>('roll-practise');
    expect(practise.disabled).toBe(false);

    // The markers on the score stand round the passage that was just chosen,
    // and they stand there *now*. Chosen here and nowhere else, the page went
    // on showing the passage it had before until something else happened to
    // redraw it. His: "слайси ставляться з MIDI editor - але одразу не
    // перемальовуються... коли натискаю Practise this".
    expect(renderer.shownPassage?.toMeasureIndex).toBe(0);

    // Where the marker is left by a run that reached its end: on the last
    // thing played, which is the far side of the piece from the passage.
    renderer.cursor.moveTo(4);

    practise.click();

    // The picture is put away and the marker has come back to the passage.
    expect(element('sheet-roll').hidden).toBe(true);
    expect(renderer.cursor.position).toBe(0);
  });

  it('offers the picture of a run, and draws it on being asked', async () => {
    // His: "додати кнопку в кінці у статистиці щоб відчинити цей діалог з
    // MIDI viewer". The report is read at a glance; a grid of every note
    // played is the opposite of one, so it waits behind a button.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();

    const open = element<HTMLButtonElement>('run-roll-open');
    expect(element('sheet-roll').hidden).toBe(true);

    open.click();

    expect(element('sheet-roll').hidden).toBe(false);
    const drawn = element('roll-body').querySelector('.roll');
    expect(drawn).not.toBeNull();
    expect(view.rollScene?.notes.length).toBeGreaterThan(0);
  });

  it('puts the way into the MIDI viewer in the place of the pencil: the viewer on a page of a score, the pencil on one of a sketch', async () => {
    const { view, runtime, sketches } = createRig();
    await view.initialize();
    const viewer = element<HTMLButtonElement>('focus-roll');
    const pencil = element<HTMLButtonElement>('focus-sketch');
    // Beside the pencil, out of the row of the passage.
    expect([viewer.parentElement?.id, pencil.parentElement?.id]).toEqual(['focus-aside', 'focus-aside']);
    expect(viewer.closest('.focus-bar__passage')).toBeNull();
    expect([viewer.hidden, pencil.hidden]).toEqual([false, true]);
    // A sketch written down: its page has the pencil, and no viewer beside it.
    sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Penned',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Write this sketch down as a score').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Penned');
    });
    expect([viewer.hidden, pencil.hidden]).toEqual([true, false]);
    // Another score: the viewer back.
    await runtime.controller.openScore(twoBarExercise({ title: 'Scored' }));
    expect([viewer.hidden, pencil.hidden]).toEqual([false, true]);
  });

  it('opens the score itself in the MIDI viewer when focus-roll is pressed', async () => {
    const { view, runtime } = createRig();
    await view.initialize();

    expect(element('sheet-roll').hidden).toBe(true);
    element<HTMLButtonElement>('focus-roll').click();

    expect(element('sheet-roll').hidden).toBe(false);
    expect(element('roll-title').textContent).toBe(
      runtime.controller.currentExercise?.title ?? 'The score',
    );
    expect(element('roll-keep').hidden).toBe(true);
    expect(element<HTMLButtonElement>('roll-from').disabled).toBe(false);
    expect(element<HTMLButtonElement>('roll-to').disabled).toBe(false);
    expect(element<HTMLInputElement>('roll-ghosts').disabled).toBe(false);
    expect(element<HTMLInputElement>('roll-slips').disabled).toBe(false);
    expect(view.rollScene?.notes.length).toBeGreaterThan(0);
    expect(view.rollScene?.ghosts.length).toBe(view.rollScene?.notes.length);
    const notes = view.rollScene?.notes ?? [];
    const ghosts = view.rollScene?.ghosts ?? [];
    for (let i = 0; i < notes.length; i++) {
      expect(ghosts[i]?.row).toBe(notes[i]?.row);
      expect(ghosts[i]?.fromMs).toBeCloseTo(notes[i]?.fromMs ?? 0, 1);
      expect(ghosts[i]?.untilMs).toBeCloseTo(notes[i]?.untilMs ?? 0, 1);
    }
  });

  it('carries the marker put in the drawing of the score to where the page begins, by its bar, and back', async () => {
    const { view, runtime, clock, renderer } = createRig();
    await view.initialize();
    // Bars of four seconds.
    await runtime.controller.openScore(longExercise({ bars: 8, tempoBpm: 60 }));
    const body = element('roll-body');
    const ruler = (seconds: number): void => {
      clock.advance(1_000);
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      body.querySelector('.roll__ruler')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: seconds * zoom, clientY: 5 }));
    };

    // Shown and shut, nothing moves.
    element<HTMLButtonElement>('focus-roll').click();
    expect(headAt(body)).toBe('0.000');
    element<HTMLButtonElement>('roll-close').click();
    expect(runtime.controller.barARunBeginsAt).toBe(0);
    expect(renderer.markerShownAt).toEqual([]);
    // Put in the third bar, between its beats: the page begins at its bar line,
    // and is shown there, the marker being where it now is.
    element<HTMLButtonElement>('focus-roll').click();
    ruler(9.2);
    expect(headAt(body)).toBe('9.000');
    element<HTMLButtonElement>('roll-close').click();
    expect(runtime.controller.barARunBeginsAt).toBe(2);
    expect(renderer.markerShownAt).toEqual([runtime.controller.beginsAt]);
    expect(runtime.controller.beginsAt).toBeGreaterThan(0);
    // Shown again, the marker is where the page begins.
    element<HTMLButtonElement>('focus-roll').click();
    expect(headAt(body)).toBe('8.000');
    // Played on and paused further along, it is where the marker was put that counts, not where the sound got to.
    ruler(13.2);
    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      clock.advance(6_000);
      vi.advanceTimersByTime(6_000);
      element<HTMLButtonElement>('roll-play').click();
    } finally {
      vi.useRealTimers();
    }
    expect(Number(headAt(body))).toBeGreaterThan(16);
    element<HTMLButtonElement>('roll-close').click();
    expect(runtime.controller.barARunBeginsAt).toBe(3);
    // Going to practise the passage goes to its beginning, not the marker's.
    element<HTMLButtonElement>('focus-roll').click();
    ruler(17.2);
    element<HTMLButtonElement>('roll-from').click();
    ruler(25.2);
    element<HTMLButtonElement>('roll-practise').click();
    expect(runtime.controller.barARunBeginsAt).toBe(4);
    // The marker put twice, and shown twice; the passage goes to its own beginning.
    expect(renderer.markerShownAt).toHaveLength(2);
    // Shown and shut inside a passage that holds the page's beginning in,
    // the reader's own place stays theirs.
    runtime.controller.beginAtTheStart();
    element<HTMLButtonElement>('focus-roll').click();
    expect(headAt(body)).toBe('16.000');
    element<HTMLButtonElement>('roll-close').click();
    runtime.controller.updateSettings({ rangeFromBar: null, rangeToBar: null });
    expect(runtime.controller.barARunBeginsAt).toBe(0);
  });

  it('opens the drawing of the score scrolled to the marker the page has put in it', async () => {
    const lent = lendTheDrawingAScroller();
    try {
      const { view, runtime } = createRig();
      await view.initialize();
      // Bars of four seconds, the fifth far past a view of 360.
      await runtime.controller.openScore(longExercise({ bars: 8, tempoBpm: 60 }));
      runtime.controller.beginAtBar(4);
      element<HTMLButtonElement>('focus-roll').click();
      expect(headAt(element('roll-body'))).toBe('16.000');
      // Standing in the view with room before it, as a playback keeps it.
      expect(lent.headPx()).toBeGreaterThan(360);
      expect(lent.headPx()).toBeGreaterThan(lent.scrolledTo());
      expect(lent.headPx()).toBeLessThan(lent.scrolledTo() + 360);
      element<HTMLButtonElement>('roll-close').click();

      // At the top of the piece, the drawing opens at its beginning.
      runtime.controller.beginAtTheStart();
      element<HTMLButtonElement>('focus-roll').click();
      expect(lent.scrolledTo()).toBe(0);
    } finally {
      lent.giveBack();
    }
  });

  it('takes an end of the passage from the marker on the drawing of a run, whose clock began long before', async () => {
    const { view, runtime, midi, clock, metronome } = createRig();
    await view.initialize();
    await runtime.controller.openScore(longExercise({ bars: 8, tempoBpm: 60 }));
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    clock.advance(50_000);
    element<HTMLButtonElement>('focus-play').click();
    for (let beat = 0; beat < 24; beat += 1) {
      metronome.advanceSubdivisions(1);
      const pitch = runtime.controller.session?.currentStep?.expectedMidi[0] ?? 60;
      midi.noteOn(pitch, clock.now());
      midi.noteOff(pitch, clock.now() + 100);
    }
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    clock.advance(1_000);
    element('roll-body').querySelector('.roll__ruler')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 9.2 * zoom, clientY: 5 }));

    element<HTMLButtonElement>('roll-from').click();

    expect(runtime.controller.settings.rangeFromBar).toBe(3);
    // A slice laid on it is the passage too.
    clock.advance(1_000);
    element('roll-body')
      .querySelector('.roll__ruler')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 17.2 * zoom, clientY: 5, altKey: true }));
    expect(runtime.controller.settings.rangeToBar).toBe(5);
    // A run begun later than where the page now begins, shown and shut, moves nothing.
    element<HTMLButtonElement>('roll-close').click();
    runtime.controller.updateSettings({ rangeFromBar: null, rangeToBar: null });
    runtime.controller.beginAtTheStart();
    clock.advance(1_000);
    runtime.controller.beginAtBar(4);
    element<HTMLButtonElement>('focus-play').click();
    for (let beat = 0; beat < 8; beat += 1) {
      metronome.advanceSubdivisions(1);
      const pitch = runtime.controller.session?.currentStep?.expectedMidi[0] ?? 60;
      midi.noteOn(pitch, clock.now());
      midi.noteOff(pitch, clock.now() + 100);
    }
    element<HTMLButtonElement>('focus-stop').click();
    runtime.controller.beginAtTheStart();
    element<HTMLButtonElement>('run-roll-open').click();
    element<HTMLButtonElement>('roll-close').click();
    expect(runtime.controller.barARunBeginsAt).toBe(0);
  });

  it('allows choosing a passage and practising it from the score roll', async () => {
    const { view, runtime } = createRig();
    await view.initialize();

    element<HTMLButtonElement>('focus-roll').click();
    expect(element('sheet-roll').hidden).toBe(false);

    const from = element<HTMLButtonElement>('roll-from');
    const to = element<HTMLButtonElement>('roll-to');
    const practise = element<HTMLButtonElement>('roll-practise');

    expect(practise.disabled).toBe(true);

    from.click();
    to.click();

    expect(practise.disabled).toBe(false);
    practise.click();

    expect(element('sheet-roll').hidden).toBe(true);
    expect(runtime.controller.settings.rangeFromBar).not.toBeNull();
  });

  it('keeps the picture options in a sheet of their own', async () => {
    // Five controls beside a transport is a row that breaks on a phone held
    // upright, which is the device the rest of this interface was rebuilt
    // around. His: "може варто це винести як діалог?".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    expect(element('sheet-roll-options').hidden).toBe(true);

    element<HTMLButtonElement>('roll-options').click();
    expect(element('sheet-roll-options').hidden).toBe(false);

    element<HTMLButtonElement>('roll-options-close').click();
    expect(element('sheet-roll-options').hidden).toBe(true);

    // And the dimmed area outside the panel closes it too, which a thumb finds
    // without aiming.
    element<HTMLButtonElement>('roll-options').click();
    tapOutside(element('sheet-roll-options'));

    expect(element('sheet-roll-options').hidden).toBe(true);

    // And they go away with the picture they are about.
    element<HTMLButtonElement>('roll-options').click();
    element<HTMLButtonElement>('roll-close').click();

    expect(element('sheet-roll-options').hidden).toBe(true);
    expect(element('sheet-roll').hidden).toBe(true);
  });

  it('sections every slowdown, including the ones between the clicks', async () => {
    // The fault he found in the first attempt at this. A waiting run's beats
    // are the clicks he asked for, so an entry that falls between two of them
    // has no beat to be recorded twice - and with the section drawn off that
    // pair, three entries in four on sixteenths had no section and got a band
    // on the note's own row instead, one row tall and in the wait's own
    // yellow. His: "чому ти до сих пір малюєш жовті ноти замість жовтих
    // секцій".
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    await runtime.controller.openScore(beamedSixteenths({ tempoBpm: 60 }));
    runtime.controller.updateSettings({
      modeId: new WaitMode().id,
      clickWhen: 'with-me',
      countInBars: 0,
      repeatRange: false,
    });
    element<HTMLButtonElement>('focus-play').click();

    // A written sixteenth is a quarter of a second here. He takes seven
    // tenths over every one of them, so each is four hundred and fifty
    // milliseconds of the music standing still.
    let at = 1_000;
    for (let guard = 0; guard < 20 && runtime.controller.session?.status === 'running'; guard += 1) {
      at += 700;
      clock.set(at);
      for (const note of runtime.controller.session?.currentStep?.expectedMidi ?? []) {
        midi.noteOn(note, clock.now());
      }
    }
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const said = (view.rollScene?.waits ?? []).map((band) => band.says);
    // One for every entry, and not one for every fourth: the click marks the
    // beat, and he was reading sixteenths.
    expect(said.filter((title) => title === 'The music waited 450 ms').length).toBeGreaterThan(3);
    // And nothing on a note's own row, which is the mark he never asked for.
    expect(view.rollScene?.slips).toHaveLength(0);
  });

  it('sections a note waited for, and reddens nothing a reader simply took faster', async () => {
    // The grid of a waiting run is even, and what is not even about the
    // reading goes into the picture as a section the music stood still for -
    // the same mark and the same meaning as the wait at a bar line's gate.
    // Coming in early has no section to draw, there being no time there at
    // all, so the line he came in on says it instead. His: "прохав щоб сітка
    // виглядала рівно - а там де нерівності із-за гравця - кожен такий
    // slowdown замальовувати жовтою секцією just like у wait for bars".
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    runtime.controller.updateSettings({
      modeId: new WaitMode().id,
      clickWhen: 'with-me',
      countInBars: 0,
      repeatRange: false,
    });
    element<HTMLButtonElement>('focus-play').click();

    // A written quarter is a second here. The second step is dawdled over and
    // the third is snatched at.
    const gaps = [0, 1_800, 400, 1_000, 1_000, 1_000, 1_000, 1_000];
    let at = 5_000;
    for (let guard = 0; guard < gaps.length && runtime.controller.session?.status === 'running'; guard += 1) {
      at += gaps[guard] ?? 1_000;
      clock.set(at);
      for (const note of runtime.controller.session?.currentStep?.expectedMidi ?? []) {
        midi.noteOn(note, clock.now());
      }
    }
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    // Eight tenths late where he waited, six tenths early where he did not.
    const waits = (view.rollScene?.waits ?? []).map((band) => band.says);
    expect(waits).toContain('The music waited 800 ms');
    // And the five seconds he took to reach the first note at all: the music
    // was ready the moment the run began, which is the section that used not
    // to be in the picture because nothing had written that beat down.
    expect(waits).toContain('The music waited 5000 ms');
    // And nothing red, though he took the third note six tenths of a second
    // sooner than the written distance. In a frame that waits the reader is
    // the clock: a faster pace is not a fault, and there is no tempo there to
    // be judged against. Coming in early means going past a beat the run had
    // counted out, and between two entries a beat apart it counts none. Left
    // as it was, reading quarters at speed turned every line red, which he
    // read as the grid having gone: "тепер лінії взагалі зникли".
    expect(view.rollScene?.rushes).toHaveLength(0);

    // And the notes asked for keep their written lengths, whatever the reader
    // did about arriving at them: a quarter here is a second, a half is two.
    const outlines = (view.rollScene?.ghosts ?? []).map((outline) => outline.untilMs - outline.fromMs);
    expect(outlines.length).toBeGreaterThan(1);
    for (const lasts of outlines) {
      expect(lasts).toBeGreaterThan(0);
    }
    expect(outlines.map((lasts) => Math.round(lasts))).toContain(1000);
  });

  it('gives a note no band of its own in a frame that waits', async () => {
    // The band says how far off the beat one note came, which is the only
    // mark there is for it under a pulse. Where the music waits, that same gap
    // is the music standing still and is drawn full height as a section - and
    // a band as well is the gap drawn twice, the second time as one row of
    // yellow on the note's own line. Which is a yellow note, and is what he
    // was still seeing: "чому ти до сих пір малюєш жовті ноти замість жовтих
    // секцій". A chord that went down in pieces still shows as one: the
    // presses are drawn where they were struck, and their edges are staggered.
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    runtime.controller.updateSettings({
      modeId: new WaitMode().id,
      clickWhen: 'with-me',
      countInBars: 0,
      repeatRange: false,
    });
    element<HTMLButtonElement>('focus-play').click();

    // The first chord in pieces, then the rest of the bar together: a run has
    // to reach two places in the music before anything between them can be
    // put anywhere at all.
    let at = 5_000;
    const first = [...(runtime.controller.session?.currentStep?.expectedMidi ?? [])];
    expect(first.length).toBeGreaterThan(1);
    first.forEach((note, index) => {
      clock.set(at + index * 150);
      midi.noteOn(note, clock.now());
    });
    for (let guard = 0; guard < 12 && runtime.controller.session?.status === 'running'; guard += 1) {
      at += 1_000;
      clock.set(at);
      for (const note of runtime.controller.session?.currentStep?.expectedMidi ?? []) {
        midi.noteOn(note, clock.now());
      }
    }
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    expect(view.rollScene?.ghosts.length).toBeGreaterThan(0);
    expect(view.rollScene?.slips).toHaveLength(0);
    // And the chord is still legibly in pieces: two notes, struck a hundred
    // and fifty milliseconds apart, drawn where they were struck.
    const struck = (view.rollScene?.notes ?? []).map((note) => note.fromMs).slice(0, 2);
    expect(struck[0]).not.toBe(struck[1]);
  });

  it('bands every note of a run played behind the beat', async () => {
    // Which is also where the pairing shows: each note asked for is measured
    // against the press that answered *it*. Paired by pitch, a press would be
    // measured against whichever reading of that note came first, and most
    // notes would find no press at all and be banded not at all.
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    // Known material, because the claim counts bands: generated notes differ
    // from run to run, and a count off that is a test that passes by luck.
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    runtime.controller.updateSettings({
      modeId: FLOW_MODE_ID,
      countInBars: 0,
      repeatRange: false,
    });
    element<HTMLButtonElement>('focus-play').click();
    metronome.advanceSubdivisions(1);
    for (let guard = 0; guard < 60 && runtime.controller.session?.status === 'running'; guard += 1) {
      // A tenth of a second behind each beat, every time.
      clock.advance(100);
      for (const note of runtime.controller.session?.currentStep?.expectedMidi ?? []) {
        midi.noteOn(note, clock.now());
      }
      metronome.advanceSubdivisions(1);
    }
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const bands = view.rollScene?.slips ?? [];
    expect(bands.length).toBeGreaterThan(1);
    for (const band of bands) {
      expect(band.kind).toBe('late');
    }

    // And they can be put away, for the question they are in the way of.
    const slips = element<HTMLInputElement>('roll-slips');
    slips.checked = false;
    slips.dispatchEvent(new Event('change', { bubbles: true }));

    expect(view.rollScene?.slips).toHaveLength(0);
    expect(view.rollScene?.notes.length).toBeGreaterThan(0);
  });

  it('stops the run sounding when its drawing is put away', async () => {
    // A sheet closed on a playback that goes on playing is a note the reader
    // cannot get at to stop.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    element<HTMLButtonElement>('roll-play').click();

    element<HTMLButtonElement>('roll-close').click();

    expect(runtime.takePlayer.playing).toBeNull();
    expect(element('sheet-roll').hidden).toBe(true);
  });

  it('says nothing about a run nothing was played in', async () => {
    // A grid with no notes on it is a picture of nothing, and a button that
    // opens one is a button that lies about having something to show.
    const { view } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    element<HTMLButtonElement>('focus-stop').click();

    expect(element('result').querySelector('#run-roll-open')).toBeNull();
  });
});
