// @vitest-environment jsdom
import { theScaleComplex } from '../../src/domain/solfege/scaleComplex.js';
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { LISTEN_MODE_ID } from '../../src/application/modes/ListenFrame.js';
import { Duration } from '../../src/domain/model/Duration.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { MIDI } from '../support/fixtures.js';
import { mountRealMarkup, createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the Solfege rounds', () => {
  it('opens a scale complex from the Solfege list of the scores sheet, in the key and scale chosen, on no shelf', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    const scale = element<HTMLSelectElement>('solfege-complex-scale');
    const key = element<HTMLSelectElement>('solfege-complex-key');
    const shown = (): Record<string, boolean | string | null> => ({
      solfege: !element('solfege').hidden,
      scores: !element('scores-list').hidden,
      tools: !element('scores-tools').hidden,
      sketches: !element('sketches-list').hidden,
      empty: !element('scores-empty').hidden,
      pressed: element('scores-show-solfege').getAttribute('aria-pressed'),
    });
    element<HTMLButtonElement>('focus-scores').click();
    expect(shown()).toMatchObject({ solfege: false, scores: true, pressed: 'false' });

    // The third list: the exercises alone, and nothing of the shelf or the sketches.
    element<HTMLButtonElement>('scores-show-solfege').click();
    expect(shown()).toEqual({ solfege: true, scores: false, tools: false, sketches: false, empty: false, pressed: 'true' });
    expect([...scale.options].map((option) => `${option.value} ${option.label}`)).toEqual([
      'major Major',
      'minor Minor',
      'harmonicMinor Harmonic minor',
      'melodicMinor Melodic minor',
    ]);
    expect([key.options.length, key.value, key.selectedOptions[0]?.label]).toEqual([15, '0', 'C major']);
    // Another scale keeps the signature, every key named in it.
    scale.value = 'harmonicMinor';
    scale.dispatchEvent(new Event('change', { bubbles: true }));
    expect([key.value, key.selectedOptions[0]?.label, key.options[0]?.label]).toEqual(['0', 'A harmonic minor', 'A♭ harmonic minor']);

    key.value = '3';
    element<HTMLButtonElement>('solfege-complex-open').click();
    const asked = theScaleComplex({ fifths: 3, scale: 'harmonicMinor' });
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual([asked.title, true]);
    });
    expect([element('sheet-scores').hidden, runtime.controller.openedExercise?.rehearsalMarks?.length]).toEqual([true, 4]);
    // Opened again, the list is where it was left; and the scores are a press away.
    element<HTMLButtonElement>('focus-scores').click();
    expect(shown()).toMatchObject({ solfege: true, pressed: 'true' });
    expect([scale.value, key.value]).toEqual(['harmonicMinor', '3']);
    element<HTMLButtonElement>('scores-show-scores').click();
    expect(shown()).toMatchObject({ solfege: false, scores: true, tools: true, pressed: 'false' });
  });

  it('opens a round of intervals by ear from the Solfege list, the intervals and the way chosen, its question heard again from the page and the modes dimmed', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const chips = (): string[] =>
      [...element('solfege-intervals-which').querySelectorAll<HTMLButtonElement>('[data-semitones]')].map(
        (chip) => `${chip.textContent}${chip.getAttribute('aria-pressed') === 'true' ? '*' : ''}`,
      );
    const chip = (short: string): HTMLButtonElement | undefined =>
      [...element('solfege-intervals-which').querySelectorAll<HTMLButtonElement>('[data-semitones]')].find((each) => each.textContent === short);
    const open = element<HTMLButtonElement>('solfege-intervals-open');
    const way = element<HTMLSelectElement>('solfege-intervals-way');

    // The thirds, the fourth, the fifth and the octave to begin with.
    expect(chips()).toEqual(['m2', 'M2', 'm3*', 'M3*', 'P4*', 'TT', 'P5*', 'm6', 'M6', 'm7', 'M7', 'P8*']);
    expect([...way.options].map((option) => `${option.value} ${option.label}`)).toEqual(['up Upwards', 'down Downwards', 'together Together']);
    // Each chosen or not by a press; none chosen, nothing to open, and it says why.
    for (const short of ['m3', 'M3', 'P4', 'P5', 'P8']) {
      chip(short)?.click();
    }
    expect([open.dataset['idle'], open.title]).toEqual(['true', 'Hear & play back: choose an interval or more to be asked']);
    open.click();
    expect(element('sheet-scores').hidden).toBe(false);
    chip('TT')?.click();
    chip('m6')?.click();
    expect(chips().filter((each) => each.endsWith('*'))).toEqual(['TT*', 'm6*']);
    expect(open.dataset['idle']).toBeUndefined();

    way.value = 'down';
    open.click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Intervals played back', true]);
    });
    const round = runtime.controller.openedExercise;
    expect([round?.playedBack?.heard, round?.playedBack?.keyFirst]).toEqual([true, false]);
    // Every answer a tritone or a minor sixth under the note given.
    const spans = (round?.staves[0]?.measures ?? []).map((measure) => {
      const [given, answer] = measure.entries;
      return (answer?.kind === 'note' ? (answer.pitches[0]?.midi ?? 0) : 0) - (given?.kind === 'note' ? (given.pitches[0]?.midi ?? 0) : 0);
    });
    expect(new Set(spans).size).toBeGreaterThan(0);
    expect(spans.every((span) => span === -6 || span === -8)).toBe(true);
    // Its question heard again from the page; the modes dimmed, saying why.
    const again = element<HTMLButtonElement>('score-hear-again');
    const heard = vi.spyOn(runtime.controller.questions, 'hearAgain');
    expect(again.hidden).toBe(false);
    again.click();
    expect(heard).toHaveBeenCalledTimes(1);
    const modes = element<HTMLButtonElement>('focus-modes');
    expect([modes.dataset['idle'], modes.title]).toEqual([
      'true',
      'Modes: this page is answered on the keys as it asks, whatever they say for music that is read',
    ]);

    // Music that is read again: neither.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('solfege-complex-open').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.playedBack).toBeUndefined();
    });
    expect([again.hidden, modes.dataset['idle'], modes.title]).toEqual([true, undefined, 'Modes']);
  });

  it('opens a round of melodic dictation from the Solfege list, in the key, mode, length and rhythm chosen', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const key = element<HTMLSelectElement>('solfege-dictation-key');
    const mode = element<HTMLSelectElement>('solfege-dictation-mode');
    const bars = element<HTMLSelectElement>('solfege-dictation-bars');
    const rhythm = element<HTMLSelectElement>('solfege-dictation-rhythm');
    const said = (list: HTMLSelectElement): string[] => [...list.options].map((option) => `${option.value} ${option.label}`);

    expect([said(mode), said(bars), said(rhythm)]).toEqual([
      ['major Major', 'minor Minor'],
      ['2 2 bars', '4 4 bars'],
      ['crotchets Crotchets', 'quavers With quavers'],
    ]);
    expect([key.options.length, key.value, key.selectedOptions[0]?.label]).toEqual([15, '0', 'C major']);
    // Minor keeps the signature: two flats, G minor.
    key.value = '-2';
    mode.value = 'minor';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    expect([key.value, key.selectedOptions[0]?.label]).toEqual(['-2', 'G minor']);

    bars.value = '4';
    rhythm.value = 'quavers';
    element<HTMLButtonElement>('solfege-dictation-open').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Melodic dictation', true]);
    });
    const round = runtime.controller.openedExercise;
    expect([round?.key.fifths, round?.key.mode, round?.playedBack, element('score-hear-again').hidden]).toEqual([
      -2,
      'minor',
      {
        questions: [
          { from: 0, until: 4 },
          { from: 4, until: 8 },
          { from: 8, until: 12 },
          { from: 12, until: 16 },
        ],
        heard: true,
        keyFirst: true,
        inTime: false,
      },
      false,
    ]);
    expect(
      (round?.staves[0]?.measures ?? []).some((measure) => measure.entries.some((entry) => entry.duration.ticks === Duration.EIGHTH.ticks)),
    ).toBe(true);
  });

  it('asks the intervals chosen to be named on the page, bar by bar, says which were right, moves on, and says how the round went', async () => {
    const { view, runtime, instrument } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-intervals-name-them').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Intervals by name', true]);
    });
    const round = runtime.controller.openedExercise;
    const pad = element('score-answers');
    // The choices offered now, and what was picked, judged once it all is.
    const chips = (): string[] => [...pad.querySelectorAll<HTMLButtonElement>('[data-choice]')].map((chip) => chip.textContent);
    const given = (): string[] =>
      [...pad.querySelectorAll<HTMLElement>('.score__answers-given .solfege__chip')].map(
        (chip) => `${chip.textContent}${chip.dataset['verdict'] === undefined ? '' : `|${chip.dataset['verdict']}`}`,
      );
    const press = (choice: string): void => {
      pad.querySelector<HTMLButtonElement>(`[data-choice="${choice}"]`)?.click();
    };
    const answerOf = (at: number): string => round?.byName?.[at]?.parts[0]?.answer ?? '';
    const wrongFor = (at: number): string => ['m3', 'M3', 'P4', 'P5', 'P8'].find((each) => each !== answerOf(at)) ?? '';

    // On the page, the room it takes kept clear of the music, the first bar asked, the intervals chosen offered.
    expect([pad.hidden, element('score').dataset['asking']]).toEqual([false, 'named']);
    expect(element('score-answers-asks').textContent).toBe('1 of 10 · bar 1: interval?');
    expect(chips()).toEqual(['m3', 'M3', 'P4', 'P5', 'P8']);
    // Right: said so on the one picked, and nothing more to pick.
    press(answerOf(0));
    expect([given(), chips()]).toEqual([[`${answerOf(0)}|right`], []]);
    expect(element('score-answers-asks').textContent).toBe('1 of 10 · bar 1');
    // A press while it shows how it went moves on at once, the marker to the next bar.
    pad.click();
    expect(element('score-answers-asks').textContent).toBe('2 of 10 · bar 2: interval?');
    expect(runtime.controller.barARunBeginsAt).toBe(1);
    // Wrong: said so on the one picked, and the right one shown beside it;
    // each heard as its bar would sound with it, and waited on to be moved on from.
    press(wrongFor(1));
    expect(given()).toEqual([`${wrongFor(1)}|wrong`, `${answerOf(1)}|right`]);
    const heard = (): number[] => instrument.played.filter((note) => note.velocity === 0.7).map((note) => note.midi);
    instrument.played.length = 0;
    pad.querySelector<HTMLButtonElement>(`[data-hear="${wrongFor(1)}"]`)?.click();
    const asWrong = heard();
    instrument.played.length = 0;
    pad.querySelector<HTMLButtonElement>(`[data-hear="${answerOf(1)}"]`)?.click();
    expect([asWrong, heard()]).toEqual(
      [wrongFor(1), answerOf(1)].map((choice) => (round?.byName?.[1]?.parts[0]?.heardAs?.[choice] ?? []).flat()),
    );
    await new Promise((resolve) => setTimeout(resolve, 1_400));
    expect(element('score-answers-asks').textContent).toBe('2 of 10 · bar 2');
    // Next beside the question, where a long row of what was picked cannot push it out of the strip.
    const next = element<HTMLButtonElement>('score-answers-next');
    expect([next.hidden, next.closest('.score__answers-head') !== null]).toEqual([false, true]);
    next.click();
    expect(element('score-answers-asks').textContent).toBe('3 of 10 · bar 3: interval?');
    // Right: moved on from by itself a moment later, with nothing to wait for.
    press(answerOf(2));
    expect(element('score-answers-next').hidden).toBe(true);
    await vi.waitFor(
      () => {
        expect(element('score-answers-asks').textContent).toBe('4 of 10 · bar 4: interval?');
      },
      { timeout: 3_000 },
    );
    // Kept among the readings once it is over, and once only: a press on how it went keeps nothing more.
    const kept = vi.spyOn(runtime.controller.questions, 'recordTheRoundNamed');
    for (let at = 3; at < 9; at += 1) {
      press(answerOf(at));
      pad.click();
    }
    // The last moved on from by itself, as a right answer is.
    press(answerOf(9));
    const keptBeforeTheEnd = kept.mock.calls.length;
    await vi.waitFor(
      () => {
        expect(element('score-answers-asks').textContent).toBe('9 of 10 right.');
      },
      { timeout: 3_000 },
    );
    expect([chips(), given()]).toEqual([[], []]);
    pad.click();
    expect([keptBeforeTheEnd, kept.mock.calls]).toEqual([0, [[{ right: 9, of: 10 }]]]);

    // Music that is played puts the answers away.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('solfege-intervals-open').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Intervals played back');
    });
    expect([chips(), given(), element('score').dataset['asking']]).toEqual([[], [], 'played-back']);
  });

  it('opens the Solfege list as it was left after a reload, and asks a round by what it remembers', async () => {
    // Every reload put each list back at its first choice, and the intervals
    // at the five a round begins with.
    const store = new InMemorySettingsStore();
    const first = createRig(undefined, store);
    await first.view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const choose = (id: string, value: string): void => {
      const list = element<HTMLSelectElement>(id);
      list.value = value;
      list.dispatchEvent(new Event('change', { bubbles: true }));
    };
    choose('solfege-dictation-mode', 'minor');
    choose('solfege-dictation-key', '-2');
    choose('solfege-dictation-bars', '4');
    choose('solfege-complex-scale', 'harmonicMinor');
    choose('solfege-complex-key', '3');
    choose('solfege-intervals-way', 'together');
    const chip = (short: string): HTMLButtonElement | undefined =>
      [...element('solfege-intervals-which').querySelectorAll<HTMLButtonElement>('[data-semitones]')].find((each) => each.textContent === short);
    for (const short of ['m3', 'M3', 'P4', 'P5', 'TT']) {
      chip(short)?.click();
    }
    const chosen = (): string[] =>
      [...element('solfege-intervals-which').querySelectorAll<HTMLButtonElement>('[aria-pressed="true"]')].map((each) => each.textContent);
    const left = chosen();
    // A choice the list no longer offers, as an older version may have kept.
    first.runtime.controller.updateSettings({ solfegeAsked: { ...first.runtime.controller.settings.solfegeAsked, 'rhythm-level': 'triplets' } });

    mountRealMarkup();
    const next = createRig(undefined, store);
    await next.view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const shown = (id: string): string => `${element<HTMLSelectElement>(id).value} ${element<HTMLSelectElement>(id).selectedOptions[0]?.label ?? ''}`;

    expect(left).toEqual(['TT', 'P8']);
    expect([chosen(), shown('solfege-intervals-way')]).toEqual([['TT', 'P8'], 'together Together']);
    // Each list of keys named in the mode or scale it was left with.
    expect([shown('solfege-dictation-mode'), shown('solfege-dictation-key'), shown('solfege-dictation-bars')]).toEqual(['minor Minor', '-2 G minor', '4 4 bars']);
    expect([shown('solfege-complex-scale'), shown('solfege-complex-key')]).toEqual(['harmonicMinor Harmonic minor', '3 F♯ harmonic minor']);
    expect(shown('solfege-rhythm-level')).toBe('simple Crotchets, quavers and minims');
    element<HTMLButtonElement>('solfege-dictation-open').click();
    await vi.waitFor(() => {
      expect(next.runtime.controller.openedExercise?.title).toBe('Melodic dictation');
    });
    expect([next.runtime.controller.openedExercise?.key.fifths, next.runtime.controller.openedExercise?.key.mode, next.runtime.controller.openedExercise?.staves[0]?.measures.length]).toEqual([-2, 'minor', 16]);
  });

  it('moves on from a question answered no more once the view has gone', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-intervals-name-them').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Intervals by name');
    });
    const answer = runtime.controller.openedExercise?.byName?.[0]?.parts[0]?.answer ?? '';
    element('score-answers').querySelector<HTMLButtonElement>(`[data-choice="${answer}"]`)?.click();
    expect(element('score-answers-asks').textContent).toBe('1 of 10 · bar 1');

    view.dispose();
    // Past the moment a right answer is moved on from by itself.
    await new Promise((resolve) => setTimeout(resolve, 1_400));
    expect(element('score-answers-asks').textContent).toBe('1 of 10 · bar 1');
  });

  it('names each button of the Solfege list by how what it opens is answered, and names it by its words', async () => {
    // "By ear" opened intervals answered on the keys and chords answered on
    // the screen, and nothing said which.
    const { view, runtime } = createRig();
    await view.initialize();
    const buttons = [...element('solfege').querySelectorAll<HTMLButtonElement>('.solfege__asks button')];
    const said: { readonly id: string; readonly shown: string; readonly how: string; readonly named: boolean }[] = [];
    for (const button of buttons) {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      const before = runtime.controller.openedExercise;
      button.click();
      await vi.waitFor(() => {
        expect(runtime.controller.openedExercise).not.toBe(before);
      });
      const opened = runtime.controller.openedExercise;
      const how =
        opened?.byName !== undefined
          ? opened.namedByEar === true
            ? 'Hear & name'
            : 'Read & name'
          : opened?.playedBack?.heard === true
            ? opened.playedBack.inTime
              ? 'Hear & tap back'
              : 'Hear & play back'
            : opened?.playedBack?.inTime === 'throughout'
              ? 'Read & tap'
              : 'Open';
      // What a reader would say to ask for it is in what it is called.
      const name = button.getAttribute('aria-label') ?? button.textContent;
      said.push({ id: button.id, shown: button.textContent, how, named: name.includes(button.textContent) });
    }
    expect(said.filter((each) => each.shown !== each.how || !each.named)).toEqual([]);
    // Every way there is, so none of them was left out of the sweep.
    expect([said.length, [...new Set(said.map((each) => each.how))].sort()]).toEqual([
      17,
      ['Hear & name', 'Hear & play back', 'Hear & tap back', 'Open', 'Read & name', 'Read & tap'],
    ]);
  });

  it('asks the intervals chosen to be named by ear: each heard as it is asked, kept off the page until answered', async () => {
    const { view, runtime, renderer } = createRig();
    await view.initialize();
    const heard = vi.spyOn(runtime.controller.questions, 'hearTheBarNamed');
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-intervals-hear-name').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Intervals named by ear');
    });
    const round = runtime.controller.openedExercise;
    const pad = element('score-answers');
    const chips = (): string[] => [...pad.querySelectorAll<HTMLButtonElement>('[data-choice]')].map((chip) => chip.textContent);
    // The intervals chosen offered, the first heard at once, every note of the round kept off the page.
    expect([chips(), heard.mock.calls, renderer.concealed.size]).toEqual([['m3', 'M3', 'P4', 'P5', 'P8'], [[0]], (runtime.controller.currentTimeline?.steps ?? []).filter((step) => step.notes.length > 0).length]);
    // Answered, the bar is shown and the next heard.
    pad.querySelector<HTMLButtonElement>(`[data-choice="${round?.byName?.[0]?.parts[0]?.answer ?? ''}"]`)?.click();
    pad.click();
    expect(heard.mock.calls).toEqual([[0], [1]]);
  });

  it('offers no passage and no hand for music answered by name, in the drawer or on the page', async () => {
    // Nothing is played there: a passage would only dim what is still to be named.
    const { view, runtime, renderer } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-intervals-hear-name').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Intervals named by ear');
    });
    const offered = (): unknown[] => [element('focus-passage').hidden, element('focus-hands').hidden, renderer.shownPassage, renderer.handsPlaying];
    expect(offered()).toEqual([true, true, null, []]);
    // Nor a bar held to begin a passage there.
    renderer.holdBar(1);
    expect([runtime.controller.settings.rangeFromBar, runtime.controller.beginsAt, offered()]).toEqual([null, 0, [true, true, null, []]]);
    // Music that is played offers both again.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-intervals-open').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Intervals played back');
    });
    expect([element('focus-passage').hidden, element('focus-hands').hidden, renderer.shownPassage !== null, renderer.handsPlaying.length > 0]).toEqual([false, false, true, true]);
  });

  it('keeps the question heard again and the run of right answers in the strip over the music, moving nothing on', async () => {
    // A pill in the corner, apart from the question it heard again.
    const { view, runtime } = createRig();
    await view.initialize();
    const heard = vi.spyOn(runtime.controller.questions, 'hearTheBarNamed');
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-intervals-hear-name').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Intervals named by ear');
    });
    const round = runtime.controller.openedExercise;
    const pad = element('score-answers');
    const again = element<HTMLButtonElement>('score-hear-again');
    const streak = element<HTMLOutputElement>('score-answers-streak');
    const answer = (at: number): void => {
      pad.querySelector<HTMLButtonElement>(`[data-choice="${round?.byName?.[at]?.parts[0]?.answer ?? ''}"]`)?.click();
    };
    const wrong = (at: number): void => {
      pad.querySelector<HTMLButtonElement>(`[data-choice]:not([data-choice="${round?.byName?.[at]?.parts[0]?.answer ?? ''}"])`)?.click();
    };
    const shown = (): string => (streak.hidden ? '' : streak.value);
    expect([pad.contains(again), again.hidden, shown()]).toEqual([true, false, '']);

    answer(0);
    // Heard again while it shows how it went: heard, and still that question.
    again.click();
    expect([heard.mock.calls.at(-1), element('score-answers-asks').textContent, shown()]).toEqual([[0], '1 of 10 · bar 1', '1 in a row']);
    pad.click();
    answer(1);
    pad.click();
    const two = shown();
    wrong(2);
    const broken = shown();
    pad.querySelector<HTMLButtonElement>('[data-next]')?.click();
    for (let at = 3; at < 9; at += 1) {
      answer(at);
      pad.click();
    }
    // The last wrong: the most there were, not the run it ended on.
    wrong(9);
    pad.querySelector<HTMLButtonElement>('[data-next]')?.click();
    expect([two, broken, shown()]).toEqual(['2 in a row', '', 'best 6 in a row']);
  });

  it('says in the strip how many questions played back were found with no key wrong, and the most once the run is over', async () => {
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-intervals-open').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Intervals played back');
    });
    const streak = element<HTMLOutputElement>('score-answers-streak');
    const shown = (): string => (streak.hidden ? '' : streak.value);
    const timeline = runtime.controller.currentTimeline;
    const play = (bar: number): void => {
      for (const step of [timeline?.at(bar * 2), timeline?.at(bar * 2 + 1)]) {
        for (const key of step?.expectedMidi ?? []) {
          midi.noteOn(key, clock.now());
        }
      }
    };
    element<HTMLButtonElement>('focus-play').click();
    const begun = shown();
    play(0);
    const one = shown();
    play(1);
    const two = shown();
    element<HTMLButtonElement>('focus-stop').click();
    expect([begun, one, two, shown()]).toEqual(['', '1 in a row', '2 in a row', 'best 2 in a row']);
    // Begun again, nothing yet.
    element<HTMLButtonElement>('focus-play').click();
    expect(shown()).toBe('');
  });

  it('asks the notes of a melodic dictation by their degrees, a note at a time, a phrase to a question', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    const heard = vi.spyOn(runtime.controller.questions, 'hearTheBarNamed');
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-dictation-hear-name').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Melodic dictation by degrees');
    });
    const round = runtime.controller.openedExercise;
    const pad = element('score-answers');
    const chips = (): string[] => [...pad.querySelectorAll<HTMLButtonElement>('[data-choice]')].map((chip) => chip.textContent);
    const first = round?.byName?.[0];
    expect([chips(), element('score-answers-asks').textContent, heard.mock.calls]).toEqual([
      ['1', '2', '3', '4', '5', '6', '7'],
      '1 of 4 · bar 1: note 1?',
      [[0]],
    ]);
    // The choices under the question, what was picked under them: a phrase's picks grow, the choices stay in sight.
    pad.querySelector<HTMLButtonElement>(`[data-part="0"][data-choice="${first?.parts[0]?.answer ?? ''}"]`)?.click();
    const choicesRow = pad.querySelector('[data-choice]')?.parentElement;
    const pickedRow = pad.querySelector('.score__answers-given');
    expect(choicesRow !== null && choicesRow !== undefined && pickedRow !== null && choicesRow.compareDocumentPosition(pickedRow) === Node.DOCUMENT_POSITION_FOLLOWING).toBe(true);
    // Every note named, right: the next phrase asked, two bars on.
    for (const [at, part] of (first?.parts ?? []).entries()) {
      if (at === 0) {
        continue;
      }
      pad.querySelector<HTMLButtonElement>(`[data-part="${String(at)}"][data-choice="${part.answer}"]`)?.click();
    }
    pad.click();
    expect([element('score-answers-asks').textContent, heard.mock.calls.at(-1)]).toEqual(['2 of 4 · bar 3: note 1?', [2]]);
  });

  it('offers another round at the end of a round of naming: what was asked, other notes, asked from the first', async () => {
    // It ended with how it went and nowhere to go but back to the list.
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-intervals-name-them').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Intervals by name');
    });
    const first = runtime.controller.openedExercise;
    const pad = element('score-answers');
    const again = (): HTMLButtonElement | null => pad.querySelector<HTMLButtonElement>('[data-another-round]:not([hidden])');
    const offeredAsked = again();
    const kept = vi.spyOn(runtime.controller.questions, 'recordTheRoundNamed');
    for (let at = 0; at < 10; at += 1) {
      pad.querySelector<HTMLButtonElement>(`[data-choice="${first?.byName?.[at]?.parts[0]?.answer ?? ''}"]`)?.click();
      pad.click();
    }
    expect([offeredAsked, element('score-answers-asks').textContent, again()?.textContent]).toEqual([null, '10 of 10 right.', 'Another round']);
    // Moved on from its last by a press, it is kept as one moved on from by itself is.
    expect(kept.mock.calls).toEqual([[{ right: 10, of: 10 }]]);

    again()?.click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(first);
    });
    const next = runtime.controller.openedExercise;
    const choices = [...pad.querySelectorAll<HTMLButtonElement>('[data-choice]')].map((chip) => chip.textContent);
    expect([next?.title, next?.metadata?.generatorId, next?.metadata?.seed === first?.metadata?.seed]).toEqual(['Intervals by name', first?.metadata?.generatorId, false]);
    expect([element('score-answers-asks').textContent, choices]).toEqual(['1 of 10 · bar 1: interval?', ['m3', 'M3', 'P4', 'P5', 'P8']]);
  });

  it('offers another round on the verdict of music played back, with no shape of a reading, and keeps both for music read', async () => {
    const { view, runtime, midi, clock, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ previewSeconds: 0 });
    const open = async (button: string, title: string): Promise<void> => {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      const before = runtime.controller.openedExercise;
      element<HTMLButtonElement>(button).click();
      await vi.waitFor(() => {
        expect(runtime.controller.openedExercise).not.toBe(before);
      });
      expect(runtime.controller.openedExercise?.title).toContain(title);
    };
    const playItAll = (): void => {
      element<HTMLButtonElement>('focus-play').click();
      for (let guard = 0; guard < 400; guard += 1) {
        const session = runtime.controller.session;
        if (session?.status === 'counting-in') {
          metronome.advanceSubdivisions(1);
          continue;
        }
        if (session?.status !== 'running') {
          break;
        }
        clock.advance(500);
        for (const key of session.currentStep?.expectedMidi ?? []) {
          midi.noteOn(key, clock.now());
        }
      }
    };
    const verdict = (): (string | boolean | null)[] => [
      runtime.controller.session?.status ?? null,
      element('verdict-fresh').hidden,
      element('verdict-fresh').textContent,
      document.getElementById('run-profile') !== null,
    ];

    await open('solfege-intervals-open', 'Intervals played back');
    const first = runtime.controller.openedExercise;
    playItAll();
    expect(verdict()).toEqual(['completed', false, 'Another round', false]);
    element<HTMLButtonElement>('verdict-fresh').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(first);
    });
    expect([runtime.controller.openedExercise?.title, runtime.controller.openedExercise?.metadata?.seed === first?.metadata?.seed]).toEqual(['Intervals played back', false]);
    // Its verdict put away with the round it was of: it stood over the next.
    expect(element('score-verdict').hidden).toBe(true);

    // Nor over another piece opened from the list.
    playItAll();
    const overTheRound = element('score-verdict').hidden;
    await open('solfege-complex-open', 'major');
    expect([overTheRound, element('score-verdict').hidden]).toEqual([false, true]);
    // Music read after it: the shape of the reading, and no other round of anything.
    playItAll();
    expect(verdict()).toEqual(['completed', true, 'A fresh exercise', true]);
  });

  it('greys the marker while the bar of a rhythm is played to the reader, and gives it back once heard or the run stopped', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ previewSeconds: 0 });
    let heardUntil = 0;
    runtime.controller.events.on('listeningUntil', ({ atMs }) => {
      heardUntil = atMs;
    });
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-rhythm-open').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.playedBack?.inTime).toBe('each-bar');
    });
    const listening = (): string | undefined => element('score').dataset['hearing'];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      expect(listening()).toBeUndefined();
      element<HTMLButtonElement>('focus-play').click();
      const lasts = heardUntil - runtime.clock.now();
      expect([listening(), lasts > 0]).toEqual(['true', true]);
      // Grey until the bar has been heard, and its own colour from then.
      vi.advanceTimersByTime(lasts - 1);
      expect(listening()).toBe('true');
      vi.advanceTimersByTime(1);
      expect(listening()).toBeUndefined();
      // Stopped while it is heard: given back at once.
      element<HTMLButtonElement>('focus-stop').click();
      element<HTMLButtonElement>('focus-play').click();
      expect(listening()).toBe('true');
      element<HTMLButtonElement>('focus-stop').click();
      expect(listening()).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers another round in the strip once music played back is played through, the verdict put away or not, until a run begins', async () => {
    const { view, runtime, midi, clock, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ previewSeconds: 0 });
    // Each bar heard before it is tapped.
    let heardUntil = 0;
    runtime.controller.events.on('listeningUntil', ({ atMs }) => {
      heardUntil = atMs;
    });
    const play = (keys: number): void => {
      element<HTMLButtonElement>('focus-play').click();
      for (let guard = 0; guard < 400 && keys > 0; guard += 1) {
        const session = runtime.controller.session;
        if (session?.status === 'counting-in') {
          metronome.advanceSubdivisions(1);
          continue;
        }
        if (session?.status !== 'running') {
          break;
        }
        clock.advance(Math.max(0, heardUntil - clock.now()));
        for (const key of session.currentStep?.expectedMidi ?? []) {
          midi.noteOn(key, clock.now());
        }
        // In time: the beat moves the run on.
        metronome.advanceSubdivisions(1);
        keys -= 1;
      }
    };
    const strip = (): (boolean | string)[] => [
      element('score-answers-again').hidden,
      element('score-answers-tap').hidden,
      element('score-answers-asks').textContent.startsWith('Played through'),
    ];
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-rhythm-open').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.playedBack?.inTime).toBe('each-bar');
    });
    const first = runtime.controller.openedExercise;
    // Before a run and in one: the task, and Tap.
    expect(strip()).toEqual([true, false, false]);
    play(2);
    expect([runtime.controller.session?.status, strip()]).toEqual(['running', [true, false, false]]);
    // Stopped with keys played, and judged: another round offered, and kept when the verdict is put away.
    element<HTMLButtonElement>('focus-stop').click();
    expect([element('score-verdict').hidden, strip()]).toEqual([false, [false, true, true]]);
    element('score-verdict').click();
    expect([element('score-verdict').hidden, strip()]).toEqual([true, [false, true, true]]);
    // Begun again, the task again; stopped with nothing played, nothing judged and nothing offered.
    element<HTMLButtonElement>('focus-play').click();
    expect(strip()).toEqual([true, false, false]);
    element<HTMLButtonElement>('focus-stop').click();
    expect(strip()).toEqual([true, false, false]);
    // Played through again, and pressed: another round of the same.
    play(400);
    expect([runtime.controller.session?.status, strip()]).toEqual(['completed', [false, true, true]]);
    element<HTMLButtonElement>('score-answers-again').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(first);
    });
    expect([runtime.controller.openedExercise?.title, strip()]).toEqual([first?.title, [true, false, false]]);
  });

  it('dims Start on a page answered by name, saying why, and counts down to nothing when it or the space bar is pressed', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ previewSeconds: 3 });
    const play = element<HTMLButtonElement>('focus-play');
    const open = async (button: string, title: string): Promise<void> => {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      element<HTMLButtonElement>(button).click();
      await vi.waitFor(() => {
        expect(runtime.controller.openedExercise?.title).toContain(title);
      });
    };
    const start = (): (string | boolean | undefined)[] => [play.dataset['idle'], play.getAttribute('aria-label') ?? undefined, play.title];

    await open('solfege-chords-by-ear', 'Chords by ear');
    const dimmed = start();
    play.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }));
    expect(dimmed).toEqual(['true', 'Start: this page is answered with the buttons above, not played', 'Start: this page is answered with the buttons above, not played']);
    expect([element('score-count').hidden, runtime.controller.session?.status ?? null]).toEqual([true, null]);

    // Lit again on music that is played.
    await open('solfege-intervals-open', 'Intervals played back');
    expect(start()).toEqual([undefined, 'Start', 'Start']);
  });

  it('taps a rhythm back from the screen, a key down as the finger goes down and up as it comes up, on a rhythm alone', async () => {
    // Where there is no keyboard, a rhythm had nothing to be tapped on.
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    const open = async (button: string, title: string): Promise<void> => {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      element<HTMLButtonElement>(button).click();
      await vi.waitFor(() => {
        expect(runtime.controller.openedExercise?.title).toBe(title);
      });
    };
    const tap = element<HTMLButtonElement>('score-answers-tap');
    await open('solfege-intervals-open', 'Intervals played back');
    const onAnInterval = tap.hidden;
    await open('solfege-rhythm-open', 'Rhythmic dictation');
    const pressed = vi.spyOn(runtime.screenKeys, 'press');
    const released = vi.spyOn(runtime.screenKeys, 'release');
    element<HTMLButtonElement>('focus-play').click();
    const waiting = runtime.controller.session?.status;
    metronome.advanceSubdivisions(1);
    tap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 }));
    // The downbeat given, the bar under way.
    const given = [runtime.controller.session?.status, pressed.mock.calls, released.mock.calls.length];
    tap.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
    expect([onAnInterval, tap.hidden, waiting, given, released.mock.calls]).toEqual([true, false, 'counting-in', ['running', [[71]], 0], [[71]]]);
    // Over music that is read, no Tap.
    await open('solfege-complex-open', theScaleComplex({ fifths: 0, scale: 'major' }).title);
    expect(tap.hidden).toBe(true);
  });

  it('says nothing of the modes chosen on a page they do not play, on Start or in the corner, and dims them saying why', async () => {
    // A frame and a mode chosen for other music, shown over music played
    // back or answered by name, said this would be played by them.
    const { view, runtime } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: LISTEN_MODE_ID, readAheadSteps: 1 });
    const said = async (button: string, title: string): Promise<(string | boolean | undefined)[]> => {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      element<HTMLButtonElement>(button).click();
      await vi.waitFor(() => {
        expect(runtime.controller.openedExercise?.title).toContain(title);
      });
      return [
        element('focus-play-frame').hidden,
        element('score-modes').hidden,
        element('focus-modes').dataset['idle'],
        element('focus-modes').title,
      ];
    };

    expect(await said('solfege-complex-open', 'major')).toEqual([false, false, undefined, 'Modes']);
    expect(await said('solfege-rhythm-open', 'Rhythmic dictation')).toEqual([
      true,
      true,
      'true',
      'Modes: this page is answered on the keys as it asks, whatever they say for music that is read',
    ]);
    expect(await said('solfege-chords-by-ear', 'Chords by ear')).toEqual([true, true, 'true', 'Modes: this page is answered with the buttons above, not played']);
    // Changed while there, still nothing said of them.
    runtime.controller.updateSettings({ readAheadSteps: null });
    runtime.controller.updateSettings({ readAheadSteps: 1 });
    expect([element('focus-play-frame').hidden, element('score-modes').hidden]).toEqual([true, true]);
    // And back on music they play, said again.
    expect(await said('solfege-progressions-open', '')).toEqual([false, false, undefined, 'Modes']);
  });

  it('says on a page of music played back that Play sounds it and the keys answer it, and nothing on music that is read', async () => {
    // Such a page looked like any score with notes missing: nothing on it
    // said what sounds the question, nor that it is answered on the
    // keyboard rather than on the screen as a round of naming is.
    const { view, runtime } = createRig();
    await view.initialize();
    const pad = element('score-answers');
    const said = async (button: string, title: string): Promise<(string | boolean | undefined)[]> => {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      element<HTMLButtonElement>(button).click();
      await vi.waitFor(() => {
        expect(runtime.controller.openedExercise?.title).toContain(title);
      });
      return [pad.hidden, element('score').dataset['asking'], pad.hidden ? undefined : element('score-answers-asks').textContent];
    };

    // From a round of naming left with its choices up, which the keys do not answer.
    await said('solfege-intervals-name-them', 'Intervals by name');
    const choicesOfTheRound = pad.querySelectorAll('[data-choice]').length;
    expect(await said('solfege-intervals-open', 'Intervals played back')).toEqual([
      false,
      'played-back',
      'Press ▶ to hear it, then play it back on the keys from the note given.',
    ]);
    expect([choicesOfTheRound, pad.querySelectorAll('[data-choice]').length]).toEqual([5, 0]);
    expect(await said('solfege-rhythm-open', 'Rhythmic dictation')).toEqual([
      false,
      'tapped-back',
      'Press ▶ to hear each bar, then tap its rhythm back in time - on any key, or on Tap.',
    ]);
    expect(await said('solfege-transpose-open', 'major')).toEqual([
      false,
      'played-back',
      'Press ▶ and play each phrase as written, then again in the new key.',
    ]);
    // Music that is read is played as it is written, and asks nothing.
    expect(await said('solfege-complex-open', 'major')).toEqual([true, undefined, undefined]);
  });

  it('asks chords to be named by their quality and their position, judged once both are picked', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const asks = element<HTMLSelectElement>('solfege-chords-asks');
    expect([...asks.options].map((option) => `${option.value} ${option.label}`)).toEqual([
      'quality Their quality',
      'positions Their quality and position',
      'sevenths Triads and sevenths',
    ]);
    asks.value = 'positions';
    element<HTMLButtonElement>('solfege-chords-open').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Chords by name', true]);
    });
    const pad = element('score-answers');
    const chips = (): string[] => [...pad.querySelectorAll<HTMLButtonElement>('[data-choice]')].map((chip) => chip.textContent);
    const given = (): string[] =>
      [...pad.querySelectorAll<HTMLElement>('.score__answers-given .solfege__chip')].map(
        (chip) => `${chip.textContent}${chip.dataset['verdict'] === undefined ? '' : `|${chip.dataset['verdict']}`}`,
      );
    const parts = runtime.controller.openedExercise?.byName?.[0]?.parts ?? [];
    // One part at a time: the quality first.
    expect([element('score-answers-asks').textContent, chips(), given()]).toEqual([
      '1 of 10 · bar 1: quality?',
      ['Major', 'Minor', 'Diminished', 'Augmented'],
      [],
    ]);
    // Picked, it is not judged yet; the position is asked under it.
    pad.querySelector<HTMLButtonElement>(`[data-part="0"][data-choice="${parts[0]?.answer ?? ''}"]`)?.click();
    expect([element('score-answers-asks').textContent, chips(), given()]).toEqual([
      '1 of 10 · bar 1: position?',
      ['Root position', 'First inversion', 'Second inversion'],
      [parts[0]?.answer ?? ''],
    ]);
    // With the position too, both judged.
    pad.querySelector<HTMLButtonElement>(`[data-part="1"][data-choice="${parts[1]?.answer ?? ''}"]`)?.click();
    expect([chips(), given()]).toEqual([[], [`${parts[0]?.answer ?? ''}|right`, `${parts[1]?.answer ?? ''}|right`]]);
  });

  it('asks key signatures to be named as the keys chosen', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const as = element<HTMLSelectElement>('solfege-keys-as');
    expect([...as.options].map((option) => `${option.value} ${option.label}`)).toEqual(['major Major keys', 'minor Minor keys', 'either Either']);
    as.value = 'minor';
    element<HTMLButtonElement>('solfege-keys-open').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Keys by name', true]);
    });
    const round = runtime.controller.openedExercise;
    expect([round?.key.mode, ...(round?.keyChanges ?? []).map((change) => change.key.mode)]).toEqual(Array.from({ length: 10 }, () => 'minor'));
    expect(element('score-answers-asks').textContent).toBe('1 of 10 · bar 1: minor key?');
    expect(element('score-answers').querySelectorAll('[data-choice]').length).toBe(15);
  });

  it('asks the chords of progressions to be named by their numerals, in the key chosen', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const key = element<HTMLSelectElement>('solfege-functions-key');
    const mode = element<HTMLSelectElement>('solfege-functions-mode');
    expect([[...mode.options].map((option) => option.value), key.options.length, key.selectedOptions[0]?.label]).toEqual([['major', 'minor'], 15, 'C major']);
    key.value = '3';
    mode.value = 'minor';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    expect(key.selectedOptions[0]?.label).toBe('F♯ minor');
    element<HTMLButtonElement>('solfege-functions-open').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Functions by name', true]);
    });
    expect([runtime.controller.openedExercise?.key.fifths, runtime.controller.openedExercise?.key.mode]).toEqual([3, 'minor']);
    // A chord at a time, one row of the key's seven.
    expect(element('score-answers-asks').textContent).toBe('1 of 6 · bar 1: chord 1?');
    expect([...element('score-answers').querySelectorAll('[data-choice]')].map((chip) => chip.textContent)).toEqual(['i', 'ii°', 'III', 'iv', 'V', 'VI', 'vii°']);
    // And by ear, the same key.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('solfege-functions-by-ear').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.openedExercise?.namedByEar, runtime.controller.openedExercise?.key.fifths]).toEqual([
        'Functions by ear',
        true,
        3,
      ]);
    });
  });

  it('opens a progression to play from the Solfege list, named by its numerals in the mode chosen, in one key or through every key', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const which = element<HTMLSelectElement>('solfege-progressions-which');
    const key = element<HTMLSelectElement>('solfege-progressions-key');
    const mode = element<HTMLSelectElement>('solfege-progressions-mode');
    const where = element<HTMLSelectElement>('solfege-progressions-where');
    const said = (list: HTMLSelectElement): string[] => [...list.options].map((option) => `${option.value} ${option.label}`);
    expect([said(which), said(where), key.selectedOptions[0]?.label]).toEqual([
      ['cadence I–IV–V–I', 'dominantSeventh I–IV–V7–I', 'turnaround I–vi–ii–V–I', 'twoFiveOne ii7–V7–I', 'circle I–IV–vii°–iii–vi–ii–V–I'],
      ['one In this key', 'every Through every key'],
      'C major',
    ]);
    // Minor: the same progression chosen, named in minor; the key kept by its signature.
    which.value = 'twoFiveOne';
    key.value = '-1';
    mode.value = 'minor';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    expect([which.value, which.selectedOptions[0]?.label, key.selectedOptions[0]?.label]).toEqual(['twoFiveOne', 'iiø7–V7–i', 'D minor']);
    where.value = 'every';
    element<HTMLButtonElement>('solfege-progressions-open').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['iiø7–V7–i through every key', true]);
    });
    const opened = runtime.controller.openedExercise;
    expect([opened?.key.fifths, opened?.key.mode, opened?.keyChanges.length, opened?.playedBack, opened?.byName]).toEqual([-1, 'minor', 11, undefined, undefined]);
    // Played, as a score is: the modes as they are.
    expect(element('focus-modes').dataset['idle']).toBeUndefined();
  });

  it('opens phrases to transpose from the Solfege list, by the interval chosen, found and not heard', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const key = element<HTMLSelectElement>('solfege-transpose-key');
    const by = element<HTMLSelectElement>('solfege-transpose-by');
    expect([...by.options].map((option) => `${option.value} ${option.label}`)).toEqual([
      'upASecond Up a major second',
      'downASecond Down a major second',
      'upAThird Up a minor third',
      'downAThird Down a minor third',
      'upAFourth Up a fourth',
      'downAFourth Down a fourth',
    ]);
    key.value = '-1';
    by.value = 'downAFourth';
    element<HTMLButtonElement>('solfege-transpose-open').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Down a fourth: F major to C major', true]);
    });
    // Played back, so the modes are dimmed; found from what is written, so there is nothing to hear again.
    expect([element('focus-modes').dataset['idle'], element('score-hear-again').hidden]).toEqual(['true', true]);
  });

  it('asks chords to be named by ear: each heard as it is asked and again when asked, shown once answered', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const asks = element<HTMLSelectElement>('solfege-chords-asks');
    expect([...asks.options].map((option) => option.value)).toEqual(['quality', 'positions', 'sevenths']);
    asks.value = 'sevenths';
    const heard = vi.spyOn(runtime.controller.questions, 'hearTheBarNamed');
    const shown = vi.spyOn(runtime.controller.questions, 'showTheBarNamed');
    element<HTMLButtonElement>('solfege-chords-by-ear').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.openedExercise?.namedByEar]).toEqual(['Chords by ear', true]);
    });
    const pad = element('score-answers');
    const answer = runtime.controller.openedExercise?.byName?.[0]?.parts[0]?.answer ?? '';
    // Heard as it is asked, once; the button to hear it again on the page; the modes dimmed, nothing being played.
    expect(heard.mock.calls).toEqual([[0]]);
    expect([element('score-hear-again').hidden, element('focus-modes').dataset['idle']]).toEqual([false, 'true']);
    element<HTMLButtonElement>('score-hear-again').click();
    expect(heard.mock.calls).toEqual([[0], [0]]);
    // Answered: shown on the page; moved on, the next heard.
    pad.querySelector<HTMLButtonElement>(`[data-choice="${answer}"]`)?.click();
    expect(shown.mock.calls).toEqual([[0]]);
    pad.click();
    expect(heard.mock.calls).toEqual([[0], [0], [1]]);
  });

  it('asks cadences to be named, heard or read, in the key chosen', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const key = element<HTMLSelectElement>('solfege-cadences-key');
    const mode = element<HTMLSelectElement>('solfege-cadences-mode');
    key.value = '-3';
    mode.value = 'minor';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    expect(key.selectedOptions[0]?.label).toBe('C minor');
    element<HTMLButtonElement>('solfege-cadences-by-ear').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.openedExercise?.namedByEar]).toEqual(['Cadences by ear', true]);
    });
    expect([runtime.controller.openedExercise?.key.fifths, runtime.controller.openedExercise?.key.mode]).toEqual([-3, 'minor']);
    expect([...element('score-answers').querySelectorAll('[data-choice]')].map((chip) => chip.textContent)).toEqual(['Authentic', 'Plagal', 'Half', 'Deceptive']);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('solfege-cadences-open').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.openedExercise?.namedByEar]).toEqual(['Cadences by name', undefined]);
    });
  });

  it('opens a round of rhythmic dictation from the Solfege list, at the level chosen, heard and tapped back', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    const level = element<HTMLSelectElement>('solfege-rhythm-level');
    expect([...level.options].map((option) => `${option.value} ${option.label}`)).toEqual([
      'simple Crotchets, quavers and minims',
      'dotted Dotted notes and semiquavers too',
    ]);
    level.value = 'dotted';
    element<HTMLButtonElement>('solfege-rhythm-open').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Rhythmic dictation', true]);
    });
    const lengths = new Set(
      (runtime.controller.openedExercise?.staves[0]?.measures ?? []).flatMap((measure) => measure.entries.map((entry) => entry.duration.ticks)),
    );
    expect([...lengths].some((ticks) => ticks === Duration.SIXTEENTH.ticks || ticks === Duration.DOTTED_QUARTER.ticks || ticks === Duration.DOTTED_HALF.ticks)).toBe(true);
    expect([element('score-hear-again').hidden, element('focus-modes').dataset['idle'], runtime.controller.openedExercise?.playedBack?.inTime]).toEqual([
      false,
      'true',
      'each-bar',
    ]);
  });

  it('begins a rhythm read through counted in at the first tap, where a key begins a run, the tap a hit and its key let go of only when lifted', async () => {
    const { view, runtime, instrument, hitSound, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ immediateStart: true, countInBars: 0, previewSeconds: 0 });
    // The ticks before the music begins: none where the tap begins it, a bar's and one where it is counted in.
    const ticksToTheMusic = (): number => {
      let ticks = 0;
      for (; ticks < 64 && runtime.controller.session?.status === 'counting-in'; ticks += 1) {
        metronome.advanceSubdivisions(1);
      }
      return ticks;
    };
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-rhythm-read').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Rhythm reading');
    });
    const tap = element<HTMLButtonElement>('score-answers-tap');
    // The tap's own note let go of, not the notes a question was played with, which are let go of at a moment of their own.
    const stopped = (): number => instrument.stopped.filter((note) => note.midi === 71 && note.atMs === undefined).length;
    tap.dispatchEvent(new Event('pointerdown'));
    // Begun, and counted in: one tap gives no tempo. A hit, its key still down as the run comes in.
    expect([hitSound.hits.length, instrument.played.some((note) => note.midi === 71), stopped(), ticksToTheMusic()]).toEqual([
      1,
      false,
      0,
      metronome.currentConfig.subdivisionsPerPulse * 4 + 1,
    ]);
    tap.dispatchEvent(new Event('pointerup'));
    expect(stopped()).toBe(1);
    runtime.controller.stop();

    // Heard a bar at a time, the first tap begins the run as ever, a hit as well - and there, on
    // the tap itself, with no tick waited for.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLButtonElement>('solfege-rhythm-open').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Rhythmic dictation');
    });
    tap.dispatchEvent(new Event('pointerdown'));
    expect([hitSound.hits.length, stopped(), ticksToTheMusic()]).toEqual([2, 1, 0]);
    tap.dispatchEvent(new Event('pointerup'));
    expect(stopped()).toBe(2);
  });

  it('opens rhythms to read from the Solfege list, at the level chosen, on the page from the first and tapped through after a bar counted in', async () => {
    const { view, runtime, renderer, metronome, midi, clock } = createRig();
    await view.initialize();
    // The click off: the count-in is heard all the same, being the one place the tempo is given.
    runtime.controller.updateSettings({ clickOn: false, countInBars: 0, previewSeconds: 0 });
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-solfege').click();
    element<HTMLSelectElement>('solfege-rhythm-level').value = 'dotted';
    element<HTMLButtonElement>('solfege-rhythm-read').click();
    await vi.waitFor(() => {
      expect([runtime.controller.openedExercise?.title, runtime.controller.theScoreOpenStandsAlone]).toEqual(['Rhythm reading', true]);
    });
    const lengths = new Set(
      (runtime.controller.openedExercise?.staves[0]?.measures ?? []).flatMap((measure) => measure.entries.map((entry) => entry.duration.ticks)),
    );
    expect([...lengths].some((ticks) => ticks === Duration.SIXTEENTH.ticks || ticks === Duration.DOTTED_QUARTER.ticks || ticks === Duration.DOTTED_HALF.ticks)).toBe(true);
    // Nothing heard and nothing kept off the page; answered on the keys or on Tap, the modes dimmed.
    expect([
      element('score-hear-again').hidden,
      renderer.concealed.size,
      element('focus-modes').dataset['idle'],
      element('score-answers-tap').hidden,
      element('score-answers-asks').textContent,
    ]).toEqual([true, 0, 'true', false, 'Press ▶ and, after a bar counted in, tap the rhythm through in time - on any key, or on Tap.']);
    // Begun: a bar counted in, and then the music goes on by the pulse, through the bar line, whatever is tapped.
    const session = runtime.controller.start();
    // Counted in, and heard: a click the reader turned off is silent from the music on, not before it.
    expect([session?.status, metronome.currentConfig.muted, metronome.currentConfig.bars.length > 0]).toEqual(['counting-in', false, true]);
    let counted = 0;
    for (; counted < 64 && session?.status === 'counting-in'; counted += 1) {
      metronome.advanceSubdivisions(1);
    }
    // The four beats of a bar counted, and the music begun on the next.
    const beatsCounted = metronome.currentConfig.subdivisionsPerPulse * 4;
    expect([session?.status, counted]).toEqual(['running', beatsCounted + 1]);
    midi.noteOn(MIDI.G2, clock.now());
    for (let guard = 0; guard < 200 && (session?.currentStep?.measureIndex ?? 0) < 2; guard += 1) {
      metronome.advanceSubdivisions(1);
    }
    expect([session?.status, session?.currentStep?.measureIndex]).toEqual(['running', 2]);
    runtime.controller.stop();
    expect(runtime.controller.lastPlayedWith).toEqual({ modeId: FLOW_MODE_ID, modes: ['rhythm'] });
  });
});
