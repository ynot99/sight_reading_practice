// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { longExercise } from '../support/fixtures.js';
import {
  mountRealMarkup,
  createRig,
  element,
  tapOutside,
  pressListen,
  rowButton,
  waitFor,
  onAFreshPage,
} from '../support/theView.js';

onAFreshPage();

describe('the part of a piece practised', () => {
  it('narrows practice to a passage without cutting the music', async () => {
    // The page keeps the whole piece; the *run* is what gets two ends. That
    // is what leaves the bar numbers meaning what they say and what stops
    // there being a seam to repair at either edge.
    const rig = createRig();
    await rig.view.initialize();
    const wholePiece = rig.runtime.controller.currentTimeline?.length ?? 0;

    const from = element<HTMLInputElement>('focus-from');
    from.value = '2';
    from.dispatchEvent(new Event('change'));
    const to = element<HTMLInputElement>('focus-to');
    to.value = '2';
    to.dispatchEvent(new Event('change'));
    await Promise.resolve();
    await Promise.resolve();

    expect(rig.runtime.controller.settings.rangeFromBar).toBe(2);
    expect(rig.runtime.controller.currentTimeline?.length ?? 0).toBe(wholePiece);

    // And the run plays that bar and stops.
    rig.runtime.controller.updateSettings({ countInBars: 0, modeId: 'mode.flow' });
    const session = rig.runtime.controller.start();
    rig.metronome.advanceSubdivisions(1);
    expect(session?.currentStep?.measureIndex).toBe(1);

    rig.metronome.advanceBeats(12);
    expect(session?.status).toBe('completed');
  });

  it('empties the bar boxes when a new exercise is asked for', async () => {
    const { view, runtime } = createRig();
    await view.initialize();

    const from = element<HTMLInputElement>('focus-from');
    const to = element<HTMLInputElement>('focus-to');
    from.value = '2';
    from.dispatchEvent(new Event('change'));
    to.value = '3';
    to.dispatchEvent(new Event('change'));
    await Promise.resolve();
    expect(runtime.controller.settings.rangeFromBar).toBe(2);

    element<HTMLButtonElement>('scores-fresh').click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // The boxes have to follow the setting, or they would name a passage of
    // the last piece over the top of a new one.
    expect(runtime.controller.settings.rangeFromBar).toBeNull();
    expect(element<HTMLInputElement>('focus-from').value).toBe('');
    expect(element<HTMLInputElement>('focus-to').value).toBe('');
  });

  it('opens a visit with the bar boxes saying what the settings say', async () => {
    // Reported from the page: the boxes came back on the next visit still
    // naming bars of a piece nobody had opened. The setting itself was put
    // back - the material a visit opens with is not the piece those bars
    // were chosen in - but the boxes were drawn from the settings before
    // that material was loaded, so they showed the old numbers over the new
    // music, and the next thing the reader touched wrote them back.
    const store = new InMemorySettingsStore();
    const first = createRig(undefined, store);
    await first.view.initialize();
    const from = element<HTMLInputElement>('focus-from');
    from.value = '2';
    from.dispatchEvent(new Event('change'));
    await Promise.resolve();
    expect(first.runtime.controller.settings.rangeFromBar).toBe(2);

    mountRealMarkup();
    const second = createRig(undefined, store);
    await second.view.initialize();

    expect(second.runtime.controller.settings.rangeFromBar).toBeNull();
    expect(element<HTMLInputElement>('focus-from').value).toBe('');
    expect(element<HTMLInputElement>('focus-to').value).toBe('');
  });

  describe('the places marked out in a piece', () => {
    it('keeps the passage under the score it belongs to, and goes back to it', async () => {
      // His line 47: a piece is learned in places, and setting the same two
      // bar numbers by hand every evening is the part that is not practice.
      const rig = createRig();
      await rig.view.initialize();
      const kept = await rig.runtime.scores.keep(longExercise({ bars: 8 }), 1_000);
      const exercise = await rig.runtime.scores.open(kept.id);
      await rig.runtime.controller.openScore(exercise as never);
      rig.runtime.controller.updateSettings({ rangeFromBar: 5, rangeToBar: 8 });

      element<HTMLInputElement>('passage-name').value = 'The left-hand run';
      element<HTMLButtonElement>('passage-save').click();
      await waitFor(() => element('passage-list').childElementCount > 0);

      expect(element('passage-list').textContent).toContain('The left-hand run');
      expect(element('passage-list').textContent).toContain('bars 5-8');

      // Somewhere else entirely, and then back with one tap.
      rig.runtime.controller.updateSettings({ rangeFromBar: 1, rangeToBar: 2 });
      rowButton('passage-list', 'Practise bars 5-8').click();

      expect(rig.runtime.controller.settings.rangeFromBar).toBe(5);
      expect(rig.runtime.controller.settings.rangeToBar).toBe(8);
    });

    it('names it by its bars where the reader did not', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const kept = await rig.runtime.scores.keep(longExercise({ bars: 8 }), 1_000);
      await rig.runtime.controller.openScore((await rig.runtime.scores.open(kept.id)) as never);
      rig.runtime.controller.updateSettings({ rangeFromBar: 3, rangeToBar: 4 });

      element<HTMLButtonElement>('passage-save').click();
      await waitFor(() => element('passage-list').childElementCount > 0);

      expect(element('passage-list').textContent).toContain('Bars 3-4');
    });

    it('is reached from the drawer, beside the numbers it is about', async () => {
      // His: a list of places down the settings sheet is nowhere near where a
      // place is chosen. A passage is picked out with a long press on the
      // page and two numbers in the drawer, and this belongs in that reach.
      const rig = createRig();
      await rig.view.initialize();
      expect(element('sheet-places').hidden).toBe(true);

      element<HTMLButtonElement>('focus-places').click();

      expect(element('sheet-places').hidden).toBe(false);
      expect(element('sheet-places').contains(element('passage-list'))).toBe(true);
      // And nowhere else: two lists of one thing would disagree the first
      // time either was used.
      expect(element('sheet-settings').contains(element('passage-list'))).toBe(false);

      // It closes the way every other sheet does.
      tapOutside(element('sheet-places'));

      expect(element('sheet-places').hidden).toBe(true);
    });

    it('says which of the places the reader is in', async () => {
      // Without it the list is a set of places with no answer to "where am
      // I", and the two bar numbers in the drawer are the only thing that
      // knows - which is what the list exists to save the reader reading.
      const rig = createRig();
      await rig.view.initialize();
      const kept = await rig.runtime.scores.keep(longExercise({ bars: 8 }), 1_000);
      await rig.runtime.controller.openScore((await rig.runtime.scores.open(kept.id)) as never);
      rig.runtime.controller.updateSettings({ rangeFromBar: 5, rangeToBar: 8 });
      element<HTMLButtonElement>('passage-save').click();
      await waitFor(() => element('passage-list').childElementCount > 0);
      const row = (): HTMLButtonElement => rowButton('passage-list', 'Practise bars 5-8');

      expect(row().getAttribute('aria-pressed')).toBe('true');
      // And it is the row itself that is pressed, which is what the
      // stylesheet marks and what a thumb aims at.
      expect(row().classList.contains('places__go')).toBe(true);

      rig.runtime.controller.updateSettings({ rangeFromBar: 1, rangeToBar: 2 });
      element<HTMLButtonElement>('focus-places').click();

      expect(row().getAttribute('aria-pressed')).toBe('false');

      row().click();

      expect(row().getAttribute('aria-pressed')).toBe('true');
    });

    it('goes to where the place begins, not only to its two numbers', async () => {
      // His: picking one should jump to where it starts. The numbers alone
      // leave the page wherever it was, which on a long piece is nowhere
      // near - and a passage the reader cannot see is one they have to go
      // and find.
      const rig = createRig();
      await rig.view.initialize();
      const kept = await rig.runtime.scores.keep(longExercise({ bars: 8 }), 1_000);
      await rig.runtime.controller.openScore((await rig.runtime.scores.open(kept.id)) as never);
      rig.runtime.controller.updateSettings({ rangeFromBar: 5, rangeToBar: 8 });
      element<HTMLButtonElement>('passage-save').click();
      await waitFor(() => element('passage-list').childElementCount > 0);
      rig.runtime.controller.updateSettings({ rangeFromBar: null, rangeToBar: null });
      rig.renderer.cursor.moves.length = 0;
      element<HTMLButtonElement>('focus-places').click();

      rowButton('passage-list', 'Practise bars 5-8').click();

      // Four crotchets to the bar, so bar five begins at the seventeenth
      // step - and the marker is what carries the page with it.
      expect(rig.renderer.cursor.moves.at(-1)).toBe(16);
      // And the sheet gets out of the way, since the point of the tap was to
      // be somewhere.
      expect(element('sheet-places').hidden).toBe(true);
    });

    it('has nothing to offer while the material is generated', async () => {
      // An exercise is generated afresh every time, so "bars 5 to 8" of one
      // says nothing about the next.
      const rig = createRig();
      await rig.view.initialize();

      expect(element<HTMLButtonElement>('passage-save').disabled).toBe(true);
      expect(element('passage-empty').textContent).toContain('Open one of your scores');
    });
  });

  describe('dragging the markers to choose a passage', () => {
    it('narrows to the bars they were dragged around, and says so', async () => {
      const { view, runtime, renderer } = createRig();
      await view.initialize();
      // The markers stand around the whole of what is engraved, which is what
      // a reader takes hold of.
      expect(renderer.shownPassage).toEqual({
        fromMeasureIndex: 0,
        toMeasureIndex: 3,
        repeating: false,
        movable: true,
      });

      renderer.dragPassage({ fromMeasureIndex: 1, toMeasureIndex: 2 });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runtime.controller.settings.rangeFromBar).toBe(2);
      expect(runtime.controller.settings.rangeToBar).toBe(3);
      // The boxes are the same value seen at the desk, so they follow.
      expect(element<HTMLInputElement>('focus-from').value).toBe('2');
    });

    it('writes which bars are on the page into the judging log', async () => {
      // Every fault in "which bar is this" looks the same from outside, like
      // a page that started counting at one, so the answer is written down.
      const rig = createRig();
      await rig.view.initialize();
      rig.renderer.dragPassage({ fromMeasureIndex: 1, toMeasureIndex: 2 });
      await new Promise((resolve) => setTimeout(resolve, 0));

      element<HTMLButtonElement>('save-judging').click();

      const written = rig.files.saved.at(-1);
      const text = new TextDecoder().decode(written?.bytes);
      expect(text).toContain('passage: 2..3');
      // The page still holds the whole piece, whatever the passage is.
      expect(text).toContain('page 1-4');
    });

    it('starts the next run where a finger was held', async () => {
      // Pointing at a bar, which is what a long press is for. Whole bars,
      // because a run beginning halfway through one would be counted in to a
      // beat that is not the first and the reader would be waiting for a
      // downbeat that never came.
      const rig = createRig();
      await rig.view.initialize();
      const later = rig.runtime.controller.currentTimeline?.steps.find(
        (step) => step.measureIndex === 2,
      );

      rig.renderer.holdBar(2);

      expect(rig.runtime.controller.beginsAt).toBe(later?.index);
      // And the run actually begins there rather than at the top.
      rig.runtime.controller.updateSettings({ countInBars: 0 });
      rig.runtime.controller.start();
      expect(rig.runtime.controller.session?.currentStep?.measureIndex).toBe(2);
    });

    describe('filling in the marks one hold at a time', () => {
      /**
       * The whole ladder, in the order a reader climbs it.
       *
       * Which mark a hold places is read off the page rather than counted:
       * the next one missing. Said by *where in the bar* the finger landed
       * instead - near the line against the middle - a third of the misses
       * would place the wrong mark, a bar being a couple of centimetres and
       * a fingertip being one.
       */
      it('goes place, then near end, then far end, all on the one bar', async () => {
        // Read off the bar under the finger rather than out of a count of
        // holds: what the next one does is decided by what is already
        // standing *there*, so a reader can see it by looking.
        const rig = createRig();
        await rig.view.initialize();
        const { controller } = rig.runtime;

        rig.renderer.holdBar(1);
        expect(controller.beginsAt).toBeGreaterThan(0);
        expect(controller.settings.rangeFromBar).toBeNull();

        // The place is on this bar, so this is the near end.
        rig.renderer.holdBar(1);
        expect(controller.settings.rangeFromBar).toBe(2);
        expect(controller.settings.rangeToBar).toBeNull();

        // The near end is on this bar, so this is the far end: one bar.
        rig.renderer.holdBar(1);
        expect(controller.settings.rangeToBar).toBe(2);
      });

      it('lands on the bar held even where the piece has been read twice', async () => {
        // His, measured on City of Tears. A repeat is written out, so the
        // page says "3" twice and the fifth bar played is the second of them.
        // Held as the number printed on it and turned back into a place by
        // subtracting the first bar's number, a hold landed as many bars
        // early as the piece had re-read - the thirty-eighth bar put the
        // marker on the thirty-second.
        const rig = createRig();
        await rig.view.initialize();
        await rig.runtime.controller.openScore({
          ...longExercise({ bars: 8 }),
          barLabels: [1, 2, 3, 4, 3, 4, 5, 6].map((number, at) => ({
            number,
            repeated: at === 4 || at === 5,
          })),
        });
        // The seventh bar played, which the page calls 5.
        expect(rig.runtime.controller.barNumber(6)).toBe(5);

        rig.renderer.holdBar(6);
        rig.renderer.holdBar(6);

        expect(rig.runtime.controller.settings.rangeFromBar).toBe(7);
        expect(rig.renderer.shownPassage?.fromMeasureIndex).toBe(6);
      });

      it('takes in everything up to a hold further into the passage', async () => {
        // The near end standing and a hold beyond it is the reader saying
        // where the passage ends, which is how a passage of more than one bar
        // is asked for without dragging anything.
        const rig = createRig();
        await rig.view.initialize();
        const { controller } = rig.runtime;
        rig.renderer.holdBar(0);
        rig.renderer.holdBar(0);
        expect(controller.settings.rangeFromBar).toBe(1);

        rig.renderer.holdBar(1);

        expect(controller.settings.rangeFromBar).toBe(1);
        expect(controller.settings.rangeToBar).toBe(2);
      });

      it('starts again somewhere new when the hold is outside the passage', async () => {
        // A bar outside what is being practised is a reader beginning
        // somewhere else. The passage goes rather than being stretched to
        // reach a bar they never said belonged to it.
        const rig = createRig();
        await rig.view.initialize();
        const { controller } = rig.runtime;
        rig.renderer.holdBar(1);
        rig.renderer.holdBar(1);
        rig.renderer.holdBar(1);
        expect(controller.settings.rangeFromBar).toBe(2);
        expect(controller.settings.rangeToBar).toBe(2);

        rig.renderer.holdBar(0);

        expect(controller.settings.rangeFromBar).toBeNull();
        expect(controller.settings.rangeToBar).toBeNull();
        expect(controller.currentTimeline?.at(controller.beginsAt)?.measureIndex).toBe(0);
      });

      it('does not take the near end from a bar the place is not on', async () => {
        // The place is what says where the near end may go, so a hold on some
        // other bar is a fresh start rather than a passage opening there.
        const rig = createRig();
        await rig.view.initialize();
        const { controller } = rig.runtime;
        rig.renderer.holdBar(0);
        expect(controller.settings.rangeFromBar).toBeNull();

        rig.renderer.holdBar(1);

        expect(controller.settings.rangeFromBar).toBeNull();
        expect(controller.currentTimeline?.at(controller.beginsAt)?.measureIndex).toBe(1);
      });

      it('shuts the passage onto one bar when a marker is held', async () => {
        // The fast way to say "this bar and no more", read off the marker the
        // finger is on rather than from a count.
        const rig = createRig();
        await rig.view.initialize();
        const { controller } = rig.runtime;
        rig.renderer.holdBar(1);
        rig.renderer.holdBar(1);
        rig.renderer.holdBar(3);

        rig.renderer.holdMarker('from');

        expect(controller.settings.rangeFromBar).toBe(2);
        expect(controller.settings.rangeToBar).toBe(2);
      });

      it('shuts it onto the far marker’s bar from the other end', async () => {
        const rig = createRig();
        await rig.view.initialize();
        const { controller } = rig.runtime;
        rig.renderer.holdBar(1);
        rig.renderer.holdBar(1);
        rig.renderer.holdBar(3);

        rig.renderer.holdMarker('to');

        expect(controller.settings.rangeFromBar).toBe(4);
        expect(controller.settings.rangeToBar).toBe(4);
      });

      it('changes nothing while a run is being graded', async () => {
        // What is being practised is settled before a run, not during one:
        // a passage moved halfway through makes the report a report of
        // nothing in particular.
        const rig = createRig();
        await rig.view.initialize();
        rig.renderer.holdBar(1);
        rig.renderer.holdBar(1);
        const before = rig.runtime.controller.settings.rangeFromBar;
        rig.runtime.controller.updateSettings({ countInBars: 0 });
        element<HTMLButtonElement>('focus-play').click();

        rig.renderer.holdBar(3);
        rig.renderer.holdMarker('from');

        expect(rig.runtime.controller.settings.rangeFromBar).toBe(before);
        expect(rig.runtime.controller.settings.rangeToBar).toBeNull();
      });

      it('shows the markers it has just placed', async () => {
        // Placing one and leaving it invisible would be the reader wondering
        // whether the hold registered at all.
        const rig = createRig();
        await rig.view.initialize();
        rig.renderer.tapScore();
        expect(rig.renderer.shownPassage).toBeNull();

        rig.renderer.holdBar(1);
        rig.renderer.holdBar(1);

        expect(rig.renderer.shownPassage).not.toBeNull();
      });
    });

    it('takes the place back to the top from the transport bar', async () => {
      // A place can be set anywhere by holding a finger on a bar, so the way
      // back must not be "find bar one and hold a finger on that".
      const rig = createRig();
      await rig.view.initialize();
      rig.renderer.holdBar(2);
      expect(rig.runtime.controller.beginsAt).toBeGreaterThan(0);

      element<HTMLButtonElement>('focus-rewind').click();

      expect(rig.runtime.controller.beginsAt).toBe(0);
      expect(rig.renderer.cursor.position).toBe(0);
    });

    it('marks the bar the music will start from', async () => {
      // The cursor says where the music *is*, and between runs it sits at
      // the top saying nothing useful. A reader who has moved their place
      // has to be able to see that they have, by looking at the page.
      const rig = createRig();
      await rig.view.initialize();
      expect(rig.renderer.startMeasure).toBeNull();
      rig.renderer.holdBar(2);

      expect(rig.renderer.startMeasure).toBe(2);

      // And it goes away with the markers, because a reader who has put the
      // furniture away has put all of it away.
      rig.renderer.tapScore();
      expect(rig.renderer.startMeasure).toBeNull();
    });

    it('takes the mark away when the place goes back to the top', async () => {
      // From the top is where a piece starts anyway, so a mark saying so on
      // every page would be furniture.
      const rig = createRig();
      await rig.view.initialize();
      rig.renderer.holdBar(2);
      expect(rig.renderer.startMeasure).toBe(2);

      element<HTMLButtonElement>('focus-rewind').click();

      expect(rig.renderer.startMeasure).toBeNull();
    });

    it('takes the place back to the passage, not to the top of the piece', async () => {
      // A reader who has bracketed bars 2 to 3 is working on bars 2 to 3,
      // and "the beginning" means the beginning of that. MuseScore
      // disagrees with itself here - its rewind goes to the top of the score
      // while its playback starts at the selection - and that is the
      // disagreement being avoided.
      const rig = createRig();
      await rig.view.initialize();
      rig.renderer.dragPassage({ fromMeasureIndex: 1, toMeasureIndex: 2 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      const passageStart = rig.runtime.controller.currentTimeline?.steps.find(
        (step) => step.measureIndex === 1,
      );

      element<HTMLButtonElement>('focus-rewind').click();

      expect(rig.renderer.cursor.position).toBe(passageStart?.index);
      expect(rig.renderer.cursor.position).toBeGreaterThan(0);
      expect(rig.runtime.controller.beginsAt).toBe(0);
    });

    it('leaves a finished run where it finished', async () => {
      // The reader has just played to the end; putting the marker somewhere
      // else answers a question they did not ask, and on a paged score it
      // takes the page out from under the last thing they played.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ countInBars: 0, modeId: 'mode.flow' });
      rig.runtime.controller.start();
      rig.metronome.advanceBeats(40);
      expect(rig.runtime.controller.session?.status).toBe('completed');

      expect(rig.renderer.cursor.position).toBeGreaterThan(0);
    });

    it('stops a run before taking the place back', async () => {
      // Otherwise the marker would go to bar one while the music went on
      // playing from wherever it had got to.
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('focus-play').click();

      element<HTMLButtonElement>('focus-rewind').click();

      expect(rig.runtime.controller.session?.status).not.toBe('running');
      expect(rig.runtime.controller.beginsAt).toBe(0);
    });

    it('leaves the place alone while a run is going', async () => {
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('focus-play').click();

      rig.renderer.holdBar(2);

      expect(rig.runtime.controller.beginsAt).toBe(0);
    });

    it('puts the markers away on a touch, and brings them back', async () => {
      // Two lines across the staves, wanted while a passage is being chosen
      // and furniture in front of the notes the rest of the time.
      const { view, renderer } = createRig();
      await view.initialize();
      expect(renderer.shownPassage).not.toBeNull();

      renderer.tapScore();
      expect(renderer.shownPassage).toBeNull();

      renderer.tapScore();
      expect(renderer.shownPassage).not.toBeNull();
    });

    it('leaves them away across a new engraving', async () => {
      // Otherwise every zoom, tempo change or new exercise would put back
      // what the reader had just dismissed.
      const { view, renderer } = createRig();
      await view.initialize();
      renderer.tapScore();

      element<HTMLButtonElement>('scores-fresh').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(renderer.shownPassage).toBeNull();
    });

    it('reads the markers against the whole piece, drag after drag', async () => {
      // The music is not cut down any more, so a bar's place on the page does
      // not move when a passage is chosen: the second drag means the bars it
      // names, exactly as the first did.
      const { view, runtime, renderer } = createRig();
      await view.initialize();
      renderer.dragPassage({ fromMeasureIndex: 1, toMeasureIndex: 3 });
      await new Promise((resolve) => setTimeout(resolve, 0));

      renderer.dragPassage({ fromMeasureIndex: 1, toMeasureIndex: 2 });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runtime.controller.settings.rangeFromBar).toBe(2);
      expect(runtime.controller.settings.rangeToBar).toBe(3);
    });

    it('widens as readily as it narrows, because the bars are all still there', async () => {
      // The music is no longer cut down to the passage, so widening is a
      // plain drag: the bars on both sides are on the page to drag to.
      const { view, runtime, renderer } = createRig();
      await view.initialize();
      renderer.dragPassage({ fromMeasureIndex: 2, toMeasureIndex: 3 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(runtime.controller.settings.rangeFromBar).toBe(3);

      renderer.dragPassage({ fromMeasureIndex: 1, toMeasureIndex: 3 });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runtime.controller.settings.rangeFromBar).toBe(2);
      expect(runtime.controller.settings.rangeToBar).toBe(4);

      // And pulled right back out to both ends it is the whole piece again,
      // which is one state and not a range that happens to cover everything.
      renderer.dragPassage({ fromMeasureIndex: 0, toMeasureIndex: 3 });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runtime.controller.settings.rangeFromBar).toBeNull();
    });

    it('cannot be taken hold of while a run is going', async () => {
      // A run is graded, and a passage moved halfway through makes the report
      // a report of nothing in particular: some of it judged against one
      // stretch and the rest against another the reader never agreed to. The
      // markers used to move under the finger and then jump back, which said
      // the page had changed its mind.
      const { view, runtime, renderer } = createRig();
      await view.initialize();

      expect(renderer.shownPassage?.movable).toBe(true);
      expect(element<HTMLInputElement>('focus-from').disabled).toBe(false);

      element<HTMLButtonElement>('focus-play').click();

      // Still drawn - it says what is being read, which is worth seeing while
      // reading it - and no longer a handle.
      expect(renderer.shownPassage).toEqual({
        fromMeasureIndex: 0,
        toMeasureIndex: 3,
        repeating: false,
        movable: false,
      });
      expect(element<HTMLInputElement>('focus-from').disabled).toBe(true);
      expect(element<HTMLInputElement>('focus-to').disabled).toBe(true);
      expect(runtime.controller.settings.rangeFromBar).toBeNull();
    });

    it('is a handle again once the run is over', async () => {
      const { view, renderer } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      expect(renderer.shownPassage?.movable).toBe(false);

      element<HTMLButtonElement>('focus-stop').click();

      expect(renderer.shownPassage?.movable).toBe(true);
      expect(element<HTMLInputElement>('focus-from').disabled).toBe(false);
    });

    it('does not re-engrave for choosing a passage at all', async () => {
      // A passage used to cut the music down, so choosing one meant laying
      // the piece out again. Now it only says where the run begins and ends,
      // and the notes on the page are the same notes - so engraving them
      // again would blank the staves and put the reader back on page one.
      const { view, renderer } = createRig();
      await view.initialize();
      const before = renderer.loadCount;

      renderer.dragPassage({ fromMeasureIndex: 1, toMeasureIndex: 2 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      renderer.dragPassage({ fromMeasureIndex: 0, toMeasureIndex: 3 });
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(renderer.loadCount).toBe(before);
    });
  });

  describe('repeating a passage', () => {
    it('plays it round again when a playback reaches its end', async () => {
      // A repeat sign on the page means the music repeats, whoever is
      // playing it - and hearing a hard passage over and over is most of
      // what listening to one is for.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ repeatRange: true });

      await pressListen(rig.runtime.controller);
      expect(rig.runtime.controller.isListening).toBe(true);

      // Past the end of the four bars the preset writes.
      rig.metronome.advanceBeats(20);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(rig.runtime.controller.isListening).toBe(true);
    });

    it('leaves a playback the reader stopped alone', async () => {
      // Pressing the button to stop is not the music reaching its end.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ repeatRange: true });
      await pressListen(rig.runtime.controller);

      await pressListen(rig.runtime.controller);

      expect(rig.runtime.controller.isListening).toBe(false);
    });
  });

  it('turns the passage round again from the drawer', async () => {
    // A passage learned by heart is learned by playing it over, and
    // reaching for Start between each time is the one part of that which
    // is not practice.
    const { view, runtime } = createRig();
    await view.initialize();

    const repeat = element<HTMLButtonElement>('focus-repeat');
    expect(repeat.getAttribute('aria-pressed')).toBe('false');

    repeat.click();

    expect(runtime.controller.settings.repeatRange).toBe(true);
    expect(repeat.getAttribute('aria-pressed')).toBe('true');
  });

  describe('saying which bars are being read', () => {
    it('writes the passage into the drawer and marks the handle', async () => {
      // Fullscreen has no panel, so without this a hundred-bar piece cut
      // down to two looks exactly like a two-bar piece - and the handle is
      // what says so while the drawer is shut, which is most of the time.
      const { view, runtime } = createRig();
      await view.initialize();
      expect(element('focus-handle').dataset['passage']).toBe('false');
      expect(element<HTMLButtonElement>('focus-whole').disabled).toBe(true);

      const from = element<HTMLInputElement>('focus-from');
      from.value = '2';
      from.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(element<HTMLInputElement>('focus-from').value).toBe('2');
      expect(element('focus-handle').dataset['passage']).toBe('true');
      expect(element<HTMLButtonElement>('focus-whole').disabled).toBe(false);
      expect(runtime.controller.settings.rangeFromBar).toBe(2);
    });

    it('takes the passage from the drawer and puts it in the panel too', async () => {
      // One setting, two pairs of boxes: the panel is out of reach in
      // fullscreen, and boxes that could disagree would be two settings.
      const { view, runtime } = createRig();
      await view.initialize();

      const from = element<HTMLInputElement>('focus-from');
      from.value = '2';
      from.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runtime.controller.settings.rangeFromBar).toBe(2);
      expect(element<HTMLInputElement>('focus-from').value).toBe('2');
    });

    it('does not spell out the place a cursor is already standing on', async () => {
      // "bar 12 · beat 2.5" changed several times a second on music of any
      // density, and its width changed with it: what it produced was a
      // smear, not a number anyone could read. The cursor is on the note
      // and the bar numbers are printed - the answer is in front of the
      // reader, more exactly than a line of text could give it.
      //
      // That it counted by the score's own numbering rather than from one
      // again is still the rule, and still tested: see `barNumber` in
      // tests/application/practice-controller.test.ts.
      const { view } = createRig();
      await view.initialize();
      const from = element<HTMLInputElement>('focus-from');
      from.value = '2';
      from.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      element<HTMLButtonElement>('focus-play').click();

      expect(document.getElementById('position')).toBeNull();
    });

    it('gives the whole piece back', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      const from = element<HTMLInputElement>('focus-from');
      from.value = '2';
      from.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      element<HTMLButtonElement>('focus-whole').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runtime.controller.settings.rangeFromBar).toBeNull();
      expect(element<HTMLInputElement>('focus-from').value).toBe('');
      expect(element<HTMLInputElement>('focus-from').value).toBe('');
      expect(element('focus-handle').dataset['passage']).toBe('false');
    });
  });
});
