// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { WaitMode } from '../../src/application/modes/WaitMode.js';
import { MIDI, oneHandWalksUnderAHeldNote, twoBarExercise } from '../support/fixtures.js';
import { createRig, element, pressListen, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the page of the score and what stands over it', () => {
  it('is empty until there is something to say', async () => {
    const { view } = createRig();
    await view.initialize();

    expect(element('score-card').hidden).toBe(true);
    // Over the music and not over the app: in fullscreen the score is the
    // whole page anyway, and this is about the score either way.
    expect(element('score-card').parentElement?.id).toBe('score');
  });

  it('counts the run in there, rather than in the corner of an eye', async () => {
    // What the reader is doing during a count-in is reading the first bar,
    // so the number belongs where they are already looking.
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ countInBars: 1, modeId: FLOW_MODE_ID });
    await runtime.controller.reloadExercise();
    expect(element('score-count').hidden).toBe(true);

    runtime.controller.start();
    // The count is beaten, not announced on starting: the number is how
    // many pulses are left, and it takes a pulse to know.
    metronome.advanceBeats(1);

    expect(element('score-count').hidden).toBe(false);
    expect(Number.parseInt(element('score-count').textContent ?? '', 10)).toBeGreaterThan(0);
    expect(element('score-card').hidden).toBe(false);

    // And nowhere else counts it. The pill and the desk's status line say

    // And it is gone by the time there is a bar to play.
    metronome.advanceBeats(8);
    expect(element('score-count').hidden).toBe(true);
  });

  it('shows the page ahead only while there is music moving', async () => {
    // Reported from the page: the run stopped and the top of the next page
    // stayed hanging over the system he had just played. It exists to
    // soften a page turn, and nothing is about to turn when nothing is
    // playing.
    const { view, renderer } = createRig();
    await view.initialize();
    expect(renderer.nextPagePreview).toBe(false);

    element<HTMLButtonElement>('focus-play').click();
    expect(renderer.nextPagePreview).toBe(true);

    element<HTMLButtonElement>('focus-stop').click();
    expect(renderer.nextPagePreview).toBe(false);
  });

  it('shows it for a playback too, which is where he asked for it', async () => {
    const { view, renderer, runtime } = createRig();
    await view.initialize();

    await pressListen(runtime.controller);
    expect(renderer.nextPagePreview).toBe(true);

    // Held, not ended: the music will go on from where it is.
    await pressListen(runtime.controller);
    expect(renderer.nextPagePreview).toBe(true);

    element<HTMLButtonElement>('focus-stop').click();
    expect(renderer.nextPagePreview).toBe(false);
  });

  it('walks the other hand’s marker in time, not all at once', async () => {
    // The run says where the accompaniment will be and when; the waiting is
    // done here, because the view is the layer with a clock. Without it the
    // second marker would arrive wherever the first one did, which is the
    // fault it exists to answer.
    vi.useFakeTimers();
    try {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
      rig.runtime.controller.updateSettings({
        handStaff: 1,
        hearTheOtherHand: true,
        modeId: new WaitMode().id,
        countInBars: 0,
        clickOn: false,
      });
      rig.runtime.controller.start();
      rig.midi.noteOn(MIDI.C4, 0);

      // Only where the music has actually got to, which is the reader's own
      // step: the three under their held note are still to come.
      expect(rig.renderer.otherHand.position).toBe(0);

      rig.clock.advance(2_000);
      vi.advanceTimersByTime(2_000);

      // Two quarters of the bass later, and not the fourth.
      expect(rig.renderer.otherHand.position).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not walk the other hand’s marker back to bars the reader has come in ahead of', async () => {
    vi.useFakeTimers();
    try {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
      rig.runtime.controller.updateSettings({
        handStaff: 1,
        hearTheOtherHand: true,
        modeId: new WaitMode().id,
        countInBars: 0,
        clickOn: false,
      });
      rig.runtime.controller.start();
      rig.midi.noteOn(MIDI.C4, 0);
      rig.clock.advance(1_500);
      vi.advanceTimersByTime(1_500);

      // Into the second bar after two of the bass's four quarters.
      rig.midi.noteOn(MIDI.D4, rig.clock.now());
      const cameInAt = rig.renderer.otherHand.position;
      rig.clock.advance(3_000);
      vi.advanceTimersByTime(3_000);

      expect(cameInAt).toBe(4);
      expect(rig.renderer.otherHand.position).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes the other hand’s marker off the page when its run ends, and leaves no walk of it running', async () => {
    // It stood where the accompaniment had got to after the run, and with
    // its place still a step index went on standing over that step of the
    // next piece opened - played with both hands, so nothing moved it again.
    vi.useFakeTimers();
    try {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
      rig.runtime.controller.updateSettings({
        handStaff: 1,
        hearTheOtherHand: true,
        modeId: new WaitMode().id,
        countInBars: 0,
        clickOn: false,
      });
      rig.runtime.controller.start();
      rig.midi.noteOn(MIDI.C4, 0);
      rig.clock.advance(1_000);
      vi.advanceTimersByTime(1_000);
      const walking = [rig.renderer.otherHand.visible, rig.renderer.otherHand.position];

      element<HTMLButtonElement>('focus-stop').click();
      const movesWhenStopped = rig.renderer.otherHand.moves.length;
      rig.clock.advance(4_000);
      vi.advanceTimersByTime(4_000);

      expect(walking).toEqual([true, 1]);
      expect(rig.renderer.otherHand.visible).toBe(false);
      // The rest of the phrase it was walking went with the run.
      expect(rig.renderer.otherHand.moves).toHaveLength(movesWhenStopped);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes the other hand’s marker off the page when another piece is opened', async () => {
    vi.useFakeTimers();
    try {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
      rig.runtime.controller.updateSettings({
        handStaff: 1,
        hearTheOtherHand: true,
        modeId: new WaitMode().id,
        countInBars: 0,
        clickOn: false,
      });
      rig.runtime.controller.start();
      rig.midi.noteOn(MIDI.C4, 0);
      rig.clock.advance(1_000);
      vi.advanceTimersByTime(1_000);
      const walking = rig.renderer.otherHand.visible;

      await rig.runtime.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 90 }));
      rig.clock.advance(4_000);
      vi.advanceTimersByTime(4_000);

      expect(walking).toBe(true);
      expect(rig.renderer.otherHand.visible).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says the page is being drawn while it is being drawn', async () => {
    // Engraving a long score is seconds - more of them since the bars can
    // be ruled - and the page it replaces stays on screen while it works.
    // Without this the reader has asked for something and nothing whatever
    // has happened.
    const { view, runtime } = createRig();
    await view.initialize();
    expect(element('score-engraving').hidden).toBe(true);

    const seen: boolean[] = [];
    runtime.controller.events.on('engraving', ({ busy }) => {
      seen.push(busy);
      if (busy) {
        expect(element('score-engraving').hidden).toBe(false);
        expect(element('score-card').hidden).toBe(false);
      }
    });
    await runtime.controller.openScore(twoBarExercise({ title: 'Something New' }));

    // Said on the way in and taken back on the way out.
    expect(seen).toEqual([true, false]);
    expect(element('score-engraving').hidden).toBe(true);
  });

  describe('turning the pages', () => {
    /** Through the controls themselves: the wiring is the thing being tested. */
    async function readAsPages(turns: string): Promise<void> {
      const select = element<HTMLSelectElement>('page-turns');
      select.value = turns;
      select.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    it('leaves the turning to the reader when asked to', async () => {
      // For a piece already learned: looking up to find that the page has
      // turned itself is worse than not looking up at all.
      const rig = createRig();
      await rig.view.initialize();

      await readAsPages('manual');

      expect(rig.renderer.pagesFollowTheMusic).toBe(false);
      expect(element('score-pages').hidden).toBe(false);
      expect(element('score-page-at').textContent).toBe('1 / 2');
      // Nowhere to go back to from the first page.
      expect(element<HTMLButtonElement>('score-page-back').disabled).toBe(true);
    });

    it('turns a page from the arrows under the score', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await readAsPages('manual');

      element<HTMLButtonElement>('score-page-on').click();

      expect(rig.renderer.pages.at).toBe(1);
      expect(element('score-page-at').textContent).toBe('2 / 2');
      // And the far end is the far end.
      expect(element<HTMLButtonElement>('score-page-on').disabled).toBe(true);
    });

    it('follows the music, and shows nothing early, when told to turn quietly', async () => {
      const rig = createRig();
      await rig.view.initialize();

      await readAsPages('automatic');

      expect(rig.renderer.pagesFollowTheMusic).toBe(true);
      expect(rig.renderer.nextPagePreview).toBe(false);
      // Arrows would be furniture: nothing is waiting to be turned by hand.
      expect(element('score-pages').hidden).toBe(true);
    });

    it('says nothing about page turns while the score is one long strip', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await readAsPages('manual');

      // Back to scrolling, which is now the thing a reader has to ask for.
      const box = element<HTMLInputElement>('paged-score');
      box.checked = false;
      box.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Disabled rather than hidden - a control that disappears is one the
      // reader goes looking for - and no arrows over a score that scrolls.
      expect(element<HTMLSelectElement>('page-turns').disabled).toBe(true);
      expect(element('score-pages').hidden).toBe(true);
    });
  });

  it('turns the page when the music leaves it, and not on every beat', async () => {
    // A page turn is for looking at one thing until it is finished with.
    // Scrolling a little every beat is the behaviour it exists to replace.
    const rig = createRig();
    await rig.view.initialize();
    // Flow mode, because it is the metronome that moves the music there -
    // in Wait mode the page waits for the reader and never leaves the bar.
    rig.runtime.controller.updateSettings({ countInBars: 0, modeId: 'mode.flow' });
    rig.runtime.controller.start();

    rig.renderer.shownMeasures.length = 0;
    rig.renderer.barsPerPage = 2;
    // Three bars of 4/4, which is past the end of a page holding two.
    rig.metronome.advanceBeats(12);

    // The renderer is told where the music is on every notated beat and
    // decides for itself whether that is still on the page being read.
    expect(new Set(rig.renderer.shownMeasures)).toEqual(new Set([0, 1, 2]));
    expect(rig.renderer.pages.at).toBe(1);
  });
});
