// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { BAR_MODE_ID } from '../../src/application/modes/BarMode.js';
import { NOTE_MODE_ID } from '../../src/application/modes/NoteMode.js';
import { WaitMode } from '../../src/application/modes/WaitMode.js';
import { MIDI, longExercise, twoBarExercise } from '../support/fixtures.js';
import { describeTendency } from '../../src/ui/inWords.js';
import { healthGlideMs } from '../../src/ui/resultOfTheRun.js';
import { type Rig, createRig, element, frameButton, mountRealMarkup, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('what a run came to', () => {
  it('shows the final report when a run is stopped', async () => {
    const { view, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();

    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();

    expect(element('score-verdict').hidden).toBe(false);
    expect(element('result').textContent).toContain('Overall');
    // And the letter hands its own colour over, the way a reading's row does.
    expect(element('result').querySelector('.result__grade')?.getAttribute('data-grade')).toBe(
      element('result').querySelector('.result__grade')?.textContent,
    );
    // The pill carries the verdict once there is one; the status it was
  });

  it('puts up no verdict, and offers no last reading, for a run nobody played a key of', async () => {
    // A Stop pressed late after the count-in, or a lap left going round on
    // repeat: an F over a run nobody played says nothing.
    const { view, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    element<HTMLButtonElement>('focus-stop').click();
    const untouched = [element('score-verdict').hidden, element('score-reading').hidden, element('score-card').hidden];

    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();

    expect([untouched, element('score-verdict').hidden]).toEqual([[true, true, true], false]);
  });

  it('reports which way a run leaned, not only how far off it was', async () => {
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, matchToleranceMs: 250 });
    element<HTMLButtonElement>('focus-play').click();
    for (let guard = 0; guard < 64 && runtime.controller.session?.status === 'counting-in'; guard += 1) {
      metronome.advanceSubdivisions(1);
    }
    clock.advance(60);
    midi.playChord([...(runtime.controller.session?.currentStep?.expectedMidi ?? [])]);
    clock.advance(-60);
    // On to the next step, which is when the one played is written down.
    metronome.advanceSubdivisions(4);
    element<HTMLButtonElement>('focus-stop').click();

    expect(element('result').textContent).toMatch(/Timing\d+% · 60 ms avg/);
    expect(element('result').textContent).toContain('Tendency60 ms late');
  });

  it('says nothing of timing where the run timed no note', async () => {
    // The music waits, so no note is early or late; and in a run that keeps
    // the beat none is either, while no right one is struck.
    const said = async (modeId: string, right: boolean): Promise<string> => {
      mountRealMarkup();
      const { view, runtime, midi, metronome, clock } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ modeId });
      element<HTMLButtonElement>('focus-play').click();
      for (let guard = 0; guard < 64 && runtime.controller.session?.status === 'counting-in'; guard += 1) {
        metronome.advanceSubdivisions(1);
      }
      for (let played = 0; played < 4; played += 1) {
        const asked = runtime.controller.session?.currentStep?.expectedMidi ?? [];
        // The highest key there is, which no exercise asks for.
        midi.playChord(right ? [...asked] : [108]);
        clock.advance(300);
        metronome.advanceSubdivisions(4);
      }
      element<HTMLButtonElement>('focus-stop').click();
      return element('result').textContent ?? '';
    };

    for (const card of [await said(new WaitMode().id, true), await said(FLOW_MODE_ID, false)]) {
      expect(card).toContain('Overall');
      expect(card).not.toMatch(/Timing|Tendency|ms avg|off the beat/);
    }
  });

  it('gives the verdict there, where a panel fullscreen hides cannot', async () => {
    const { view, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();

    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();

    expect(element('score-card').hidden).toBe(false);
    expect(element('score-verdict').hidden).toBe(false);
    expect(element('result').textContent).toContain('Overall');
  });

  it('puts the verdict away on a tap, the card with it', async () => {
    // It is over the music the reader is about to go back to, and touching
    // a thing you have read is how you say you have read it.
    const { view } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    element<HTMLButtonElement>('focus-stop').click();

    element('score-verdict').click();

    expect(element('score-verdict').hidden).toBe(true);
    expect(element('score-card').hidden).toBe(true);
  });

  it('keeps it up when the tap was on a button inside it', async () => {
    // The drill button means "practise the worst bars", not "I have read
    // this" - and a dismissal riding on top of it would take the verdict
    // away from under a reader who was answering it.
    const { view, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();

    element<HTMLButtonElement>('drill').click();

    expect(element('score-verdict').hidden).toBe(false);
  });

  it('offers the next page from the verdict on a generated one, and never on a score', async () => {
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();
    const read = runtime.controller.currentExercise;
    expect(element('verdict-fresh').hidden).toBe(false);

    element<HTMLButtonElement>('verdict-fresh').click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Other notes, not the same page written out again.
    expect(runtime.controller.currentExercise?.staves).toBeDefined();
    expect(runtime.controller.currentExercise?.staves).not.toEqual(read?.staves);
    // The report was of the page that has gone.
    expect(element('score-verdict').hidden).toBe(true);

    // A score opened has no other page behind it.
    await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();
    expect(element('score-verdict').hidden).toBe(false);
    expect(element('verdict-fresh').hidden).toBe(true);
  });

  it('takes the verdict away when the music starts again', async () => {
    const { view, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();
    expect(element('score-verdict').hidden).toBe(false);

    element<HTMLButtonElement>('focus-play').click();

    expect(element('score-verdict').hidden).toBe(true);
    expect(element('score-card').hidden).toBe(true);
  });

  it('offers the last reading once it is no longer on screen', async () => {
    // His: "я можу поставити на repeat випадково, та в кінці діалог зявляється
    // та дуже швидко зникає - тому я пропустив всю статистику". Starting a run
    // is what puts the verdict away, and with repeat on that happens in the
    // same frame it went up - so there has to be a way back to it.
    const { view, midi, clock } = createRig();
    await view.initialize();
    expect(element('score-reading').hidden).toBe(true);

    // A run put the verdict away, and there is still no reading behind it -
    // so there is nothing to offer a way back to.
    element<HTMLButtonElement>('focus-play').click();
    expect(element('score-reading').hidden).toBe(true);

    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();

    // On screen, so the button for it would be a button for what is already
    // being looked at.
    expect(element('score-verdict').hidden).toBe(false);
    expect(element('score-reading').hidden).toBe(true);

    element<HTMLButtonElement>('focus-play').click();

    // Not over music that is playing: the page should be the page, and a
    // button for something the reader is not looking at is in the way. His:
    // "коли гра почалась - можеш і пілюлю з last run теж ховати?".
    expect(element('score-verdict').hidden).toBe(true);
    expect(element('score-reading').hidden).toBe(true);

    // Stopped, and the verdict put away by hand: now it is the only way back.
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();
    element('score-verdict').dispatchEvent(new Event('click', { bubbles: true }));

    expect(element('score-verdict').hidden).toBe(true);
    expect(element('score-reading').hidden).toBe(false);
  });

  it('puts the last reading back whole, strip and all', async () => {
    const { view, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('focus-play').click();
    // The panel is where messages go too, so what is in it may be anything.
    expect(element('score-verdict').hidden).toBe(true);

    const before = element('result').querySelector('.run-strip');

    element<HTMLButtonElement>('score-reading').click();

    expect(element('score-verdict').hidden).toBe(false);
    expect(element('result').textContent).toContain('Overall');
    // Built again rather than merely shown again: the panel holds messages
    // too, so what is in it may be anything by the time the reader asks.
    const after = element('result').querySelector('.run-strip');
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
  });

  it('draws the run as a strip of bars before it explains itself in numbers', async () => {
    // His: "цифрами іноді мій мозок просто йде у loading". A row of numbers
    // answers "how well"; the strip answers "where", and answers it without
    // being read. It stands first in the card for the same reason.
    const { view, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();

    const strip = element('result').querySelector('.run-strip');
    const cells = [...(strip?.querySelectorAll('.run-strip__bar') ?? [])];

    expect(strip).not.toBeNull();
    expect(element('result').firstElementChild).toBe(strip);
    // One cell per bar of the run, and each says what it was in a word.
    expect(cells.length).toBeGreaterThan(1);
    for (const cell of cells) {
      expect(cell.getAttribute('title')).toMatch(/^Bar \d+/);
      expect(['clean', 'wrong', 'unread']).toContain(cell.getAttribute('data-state'));
    }
  });

  it('draws where the presses landed, after a run that kept the beat', async () => {
    // Two numbers cannot show a shape: ten presses early and ten late have
    // the same average as a reading dead on the beat every time. His: "hit
    // error bar як в osu".
    const { view, runtime, midi, metronome, clock } = createRig();
    await view.initialize();
    // A frame that keeps the beat, which is the only kind this can be read
    // in: the rig's own is one that waits.
    runtime.controller.updateSettings({
      modeId: FLOW_MODE_ID,
      matchToleranceMs: 250,
      countInBars: 0,
    });
    element<HTMLButtonElement>('focus-play').click();
    // Each press nudged off the beat it belongs to, so the marks land in
    // different places: the shape is the whole of what the strip is for.
    // Through the count-in, which this frame has whatever the setting says.
    for (let guard = 0; guard < 64 && runtime.controller.session?.status === 'counting-in'; guard += 1) {
      metronome.advanceSubdivisions(1);
    }
    for (const off of [40, -30, 80, -10, 120, 0]) {
      const step = runtime.controller.session?.currentStep;
      if (step === null || step === undefined) {
        break;
      }
      clock.advance(off);
      midi.playChord([...step.expectedMidi]);
      clock.advance(-off);
      metronome.advanceSubdivisions(4);
    }
    element<HTMLButtonElement>('focus-stop').click();

    const bar = element('result').querySelector('#run-hits');
    const ticks = bar?.querySelectorAll('.hit-bar__tick') ?? [];

    expect(bar).not.toBeNull();
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    // In the colours of their notes, with the window they had to land in.
    expect([...ticks].every((tick) => ['perfect', 'good'].includes((tick as HTMLElement).dataset['tier'] ?? ''))).toBe(true);
    expect(bar?.querySelector('.hit-bar__perfect')).not.toBeNull();
    expect(bar?.textContent).toMatch(/\d+ perfect · \d+ good/);
    // The edges are the window the run was judged in, not a number of this
    // drawing's own: widen the tolerance and the strip means the same thing
    // about a looser reading.
    expect(bar?.textContent).toContain('250 ms early');
    expect(bar?.textContent).toContain('250 ms late');
  });

  it('leaves where the presses landed off a frame that waits', async () => {
    // There a "deviation" is how long they took to arrive and not how far off
    // they were - the same confusion that emptied two axes of the shape
    // beside it - and a row of arrival times against a tolerance would draw a
    // patient reading as a wild one, every mark pinned against the late edge.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({
      modeId: new WaitMode().id,
      matchToleranceMs: 250,
      countInBars: 0,
      clickOn: false,
    });
    element<HTMLButtonElement>('focus-play').click();
    for (let played = 0; played < 6; played += 1) {
      const step = runtime.controller.session?.currentStep;
      if (step === null || step === undefined) {
        break;
      }
      for (const note of step.expectedMidi) {
        midi.noteOn(note, played * 600);
      }
    }
    element<HTMLButtonElement>('focus-stop').click();

    expect(element('result').querySelector('#run-hits')).toBeNull();
    // And the run did happen, so this is not an empty report saying nothing.
    expect(element('result').querySelector('.run-strip')).not.toBeNull();
  });

  it('puts up no verdict for a run stopped while it was being counted in', async () => {
    // Nothing was played, so there is nothing to grade - a verdict there
    // would be a grade for keys never touched.
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ countInBars: 1, modeId: FLOW_MODE_ID });
    await runtime.controller.reloadExercise();

    element<HTMLButtonElement>('focus-play').click();
    metronome.advanceBeats(1);
    expect(element('score-count').hidden).toBe(false);
    element<HTMLButtonElement>('focus-stop').click();

    expect(element('score-verdict').hidden).toBe(true);
    expect(element('result').textContent).toBe('');
  });

  it('says how many bar lines the music waited at, where there are any', async () => {
    // His, and it is the measure of when to leave the mode for Flow: not how
    // many notes were right but how many times the music had to stop. Said
    // as a fraction of the bars read, because three in four bars and three
    // in forty are opposite readings - and said at nought too, since that is
    // the reading worth arriving at.
    const { view, runtime, metronome, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    frameButton('bar').click();
    await Promise.resolve();
    expect(runtime.controller.settings.modeId).toBe(BAR_MODE_ID);

    element<HTMLButtonElement>('sheet-modes').dispatchEvent(
      new Event('click', { bubbles: true }),
    );
    element<HTMLButtonElement>('focus-play').click();
    // The music begins on the pulse's first tick; stopped before it, the
    // run would have nothing to report.
    metronome.advanceBeats(1);
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();

    expect(element('result').textContent).toContain('Bars it waited at');
    // A fraction, because the number alone says nothing: three in four bars
    // and three in forty are opposite readings.
    expect(element('result').textContent).toMatch(/Bars it waited at\s*\d+ of \d+/);
  });

  it('says how many notes the music waited at, where every note waits', async () => {
    // The bar line's number, a note at a time, and a fraction for the same
    // reason: of the notes the reader was asked for.
    const { view, runtime, metronome, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    frameButton('note').click();
    await Promise.resolve();
    expect(runtime.controller.settings.modeId).toBe(NOTE_MODE_ID);

    element<HTMLButtonElement>('sheet-modes').dispatchEvent(
      new Event('click', { bubbles: true }),
    );
    element<HTMLButtonElement>('focus-play').click();
    metronome.advanceBeats(1);
    midi.noteOn(MIDI.C4, clock.now());
    element<HTMLButtonElement>('focus-stop').click();

    expect(element('result').textContent).toMatch(/Notes it waited at\s*\d+ of \d+/);
    expect(element('result').textContent).not.toContain('Bars it waited at');
  });

  it('shows the falling bar once the run it belongs to has begun', async () => {
    // His: only after Start. Choosing survival is a decision about the next
    // run; the falling bar is that run happening, and a full bar standing
    // over a page nobody is reading yet is the program showing its working.
    const { view, runtime } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });

    element<HTMLButtonElement>('focus-modes').click();
    (element('modes-grid').querySelector('[data-mode="survival"]') as HTMLButtonElement).click();

    expect(runtime.controller.settings.survival).toBe(true);
    expect(element('focus-health').hidden).toBe(true);

    element<HTMLButtonElement>('focus-play').click();

    expect(element('focus-health').hidden).toBe(false);

    element<HTMLButtonElement>('focus-stop').click();

    expect(element('focus-health').hidden).toBe(true);
  });

  it('gives the grade in the middle of the page, there being no panel', async () => {
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();

    const session = runtime.controller.session;
    let guard = 400;
    while (session?.status === 'running' && guard > 0) {
      guard -= 1;
      const step = session.currentStep;
      if (step === null) {
        break;
      }
      for (const note of step.expectedMidi) {
        midi.noteOn(note, 0);
      }
    }

    expect(session?.status).toBe('completed');
    // The whole report, in the middle of the page. There is no side panel
    // to put it in and the pill that used to carry two words of it is gone.
    expect(element('score-verdict').hidden).toBe(false);
    expect(element('result').textContent).toMatch(/[A-F]/);
    expect(element('result').textContent).toContain('Overall');
  });

  describe('describeTendency', () => {
    it('names a systematic lean, which the absolute average hides', () => {
      // Scatter either side of the beat averages to nothing signed; a run that
      // sits consistently ahead of it does not, and that is the difference
      // between a precision problem and a habit.
      expect(describeTendency(-45)).toBe('45 ms early');
      expect(describeTendency(60)).toBe('60 ms late');
    });

    it('does not make a habit out of being human', () => {
      expect(describeTendency(0)).toBe('even');
      expect(describeTendency(-14)).toBe('even');
      expect(describeTendency(14)).toBe('even');
    });
  });

  describe('pacing the survival bar', () => {
    it('takes its pace from the gap between pulses', () => {
      expect(healthGlideMs(120, 1_500, 1_000)).toBe(500);
    });

    it('keeps the last pace when there is nothing to measure yet', () => {
      expect(healthGlideMs(400, 1_000, null)).toBe(400);
    });

    it('never glides so briefly that it reads as a jump', () => {
      expect(healthGlideMs(500, 1_010, 1_000)).toBe(120);
    });

    it('is not re-timed by a step landing in the same turn as a pulse', () => {
      // The reported fault. A pulse fires and the bar starts a glide; the step
      // it just passed settles in the same turn. Timed from "just now" that
      // second write is a snap, and it overwrites the glide - so the bar was
      // smooth until steps began completing and jumped ever after.
      //
      // The pace is a property of the pulse, so a settlement cannot touch it:
      // there is no call to make here, which is the point.
      const paceFromPulses = healthGlideMs(120, 1_500, 1_000);

      expect(paceFromPulses).toBe(500);
      // And the next pulse measures from the pulse before it, not from the step.
      expect(healthGlideMs(paceFromPulses, 2_000, 1_500)).toBe(500);
    });

    it('keeps gliding once steps start completing', async () => {
      // The reported fault, end to end. A pulse fires and the bar starts a
      // glide; the step it just passed settles in the same turn. Re-timed from
      // "just now", that second write is a snap that overwrites the glide - so
      // the bar was smooth until steps began completing and jumped ever after.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, survival: true });
      const glide = (): string => element('focus-health-fill').style.transitionDuration;

      vi.useFakeTimers();
      try {
        vi.setSystemTime(1_000);
        rig.runtime.controller.start();

        vi.setSystemTime(2_000);
        rig.metronome.advanceSubdivisions(1);
        vi.setSystemTime(3_000);
        rig.metronome.advanceSubdivisions(1);
        expect(glide()).toBe('1000ms');

        // By here the cursor has passed steps, so settlements arrive in the
        // same turn as the pulses. The pace is the pulse's business either way.
        for (let at = 4; at <= 8; at += 1) {
          vi.setSystemTime(at * 1_000);
          rig.metronome.advanceSubdivisions(1);
        }

        expect(glide()).toBe('1000ms');
      } finally {
        vi.useRealTimers();
      }
    });

    it('never waits so long that the bar looks frozen', () => {
      // A pulse once every four seconds is a piece slow enough that a faithful
      // glide would look like nothing happening at all.
      expect(healthGlideMs(120, 5_000, 1_000)).toBe(2_000);
    });
  });

  describe('the strip of the last taps, as a run in rhythm only goes', () => {
    /** Taps the steps from one to another, each this many milliseconds off its beat. */
    const tapThrough = (rig: Rig, from: number, until: number, offMs: (index: number) => number): void => {
      const steps = rig.runtime.controller.currentTimeline?.playableSteps ?? [];
      for (const step of steps.slice(from, until)) {
        rig.metronome.advanceToTicks(step.onsetTicks);
        const at = rig.clock.now() + offMs(step.index);
        rig.midi.noteOn(MIDI.G4, at);
        rig.midi.noteOff(MIDI.G4, at + 30);
      }
    };
    const marks = (): string[] =>
      [...element('live-hits').querySelectorAll('.hit-bar__tick')].map((tick) => tick.getAttribute('title') ?? '');

    it('stands each tap where it landed for three seconds and no longer, the mean once there are enough, and goes when the run does', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(longExercise({ tempoBpm: 60, bars: 6 }));
      rig.runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, rhythmOnly: true, countInBars: 0, matchToleranceMs: 250, hearTheOtherHand: false });
      const strip = element('live-hits');
      const mean = (): boolean => strip.querySelector<HTMLElement>('.hit-bar__mean')?.hidden === false;
      vi.useFakeTimers();
      try {
        rig.runtime.controller.start();
        expect(strip.hidden).toBe(true);

        // A tap a second, as the music goes.
        tapThrough(rig, 0, 1, () => 30);
        expect([strip.hidden, marks(), mean()]).toEqual([false, ['30 ms'], false]);
        // How long it fades over, said to the stylesheet by what takes it away.
        expect(strip.style.getPropertyValue('--live-tick-ms')).toBe('3000ms');
        expect(strip.querySelector<HTMLElement>('.hit-bar__perfect')?.hidden).toBe(false);
        for (let index = 1; index < 4; index += 1) {
          vi.advanceTimersByTime(900);
          tapThrough(rig, index, index + 1, () => -10);
        }
        // Four standing: the first 2.7 seconds old and still there, the mean with them.
        expect([marks(), mean()]).toEqual([['30 ms', '-10 ms', '-10 ms', '-10 ms'], true]);
        vi.advanceTimersByTime(300);
        // Gone by itself, though nothing came after it: three left, and the mean with the shape.
        expect([marks(), mean()]).toEqual([['-10 ms', '-10 ms', '-10 ms'], false]);
        vi.advanceTimersByTime(3_000);
        // All gone, and the strip there to tap on.
        expect([strip.hidden, marks(), mean(), strip.querySelector<HTMLElement>('.hit-bar__perfect')?.hidden]).toEqual([false, [], false, true]);

        tapThrough(rig, 4, 5, () => 0);
        rig.runtime.controller.stop();
        expect([strip.hidden, marks()]).toEqual([true, []]);
        // The marks of the run before take nothing of the next with them when their time comes.
        vi.advanceTimersByTime(1_000);
        rig.runtime.controller.start();
        tapThrough(rig, 0, 1, () => 0);
        vi.advanceTimersByTime(2_500);
        // Still standing, and still counted: the Perfect window is the one it was judged in.
        expect([marks(), strip.querySelector<HTMLElement>('.hit-bar__perfect')?.hidden]).toEqual([['0 ms'], false]);
        // And with a window of no width there is nowhere to put a tap.
        rig.runtime.controller.stop();
        rig.runtime.controller.updateSettings({ matchToleranceMs: Number.POSITIVE_INFINITY });
        rig.runtime.controller.start();
        tapThrough(rig, 0, 1, () => 0);
        expect([strip.hidden, marks()]).toEqual([true, []]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('starts again with each run, and is not there on a run that asks for the keys', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(longExercise({ tempoBpm: 60, bars: 6 }));
      rig.runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, rhythmOnly: true, countInBars: 0, matchToleranceMs: 250, hearTheOtherHand: false });
      rig.runtime.controller.start();
      tapThrough(rig, 0, 6, () => 0);
      expect(marks().length).toBe(6);
      // Begun again, from nothing.
      rig.runtime.controller.stop();
      rig.runtime.controller.start();
      tapThrough(rig, 0, 2, () => 0);
      expect([element('live-hits').hidden, marks().length]).toEqual([false, 2]);

      // The keys asked for: the run's own strip says it when it is over, and nothing as it goes.
      rig.runtime.controller.stop();
      rig.runtime.controller.updateSettings({ rhythmOnly: false });
      rig.runtime.controller.start();
      const steps = rig.runtime.controller.currentTimeline?.playableSteps ?? [];
      for (const step of steps.slice(0, 8)) {
        rig.metronome.advanceToTicks(step.onsetTicks);
        rig.midi.playChord(step.expectedMidi, rig.clock.now(), 20);
      }
      expect([element('live-hits').hidden, marks().length]).toEqual([true, 0]);
    });
  });
});
