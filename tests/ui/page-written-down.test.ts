// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Duration } from '../../src/domain/model/Duration.js';
import { buildTimeline } from '../../src/domain/timeline/Timeline.js';
import { readMidiFile } from '../../src/domain/midi/readMidiFile.js';
import { compoundBarExercise, twoBarExercise } from '../support/fixtures.js';
import {
  createRig,
  tapTheDrawing,
  element,
  frameButton,
  headAt,
  rowButton,
  editTheSketch,
  waitFor,
  confirmDeletion,
  confirmByTyping,
  onAFreshPage,
  holdTheMetronome,
} from '../support/theView.js';

onAFreshPage();

describe('a page written down from a recording or a sketch', () => {
  it('writes a sketch on the page without keeping a copy, looks at it as the sketch, and writes it again when it changes', async () => {
    const { view, runtime, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [0, 500, 1_000, 1_500].flatMap((atMs, at) => [
          { kind: 'noteOn' as const, atMs, midi: 60 + at, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: atMs + 400, midi: 60 + at },
        ]),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Waltz',
      1,
    );
    const kept = runtime.scores.list().length;
    const pencil = element<HTMLButtonElement>('focus-sketch');
    expect(pencil.hidden).toBe(true);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Write this sketch down as a score').click();
    await waitFor(() => runtime.controller.openedExercise?.title === 'Waltz');
    const written = runtime.controller.openedExercise;
    expect(written?.tempoBpm).toBe(120);
    expect(runtime.scores.list()).toHaveLength(kept);

    // A pencil beside the pills, named, opens the sketch to be edited.
    expect(pencil.hidden).toBe(false);
    expect([pencil.title, pencil.getAttribute('aria-label')]).toEqual(['Edit this sketch', 'Edit this sketch']);
    pencil.click();
    expect(element('roll-title').textContent).toBe('Waltz');
    expect(element('roll-edit').getAttribute('aria-pressed')).toBe('true');
    element<HTMLButtonElement>('roll-close').click();

    // The viewer of the page is the sketch too, being edited.
    element<HTMLButtonElement>('focus-roll').click();
    expect(element('roll-title').textContent).toBe('Waltz');
    expect(element('roll-edit').getAttribute('aria-pressed')).toBe('true');
    expect(element('roll-velocity').hidden).toBe(false);
    // Where it begins - its key, metre and pace - is in the options, set
    // once, and not in the row of what is pressed while editing; listened
    // to, it is not there at all.
    const start = element('roll-sketch-start');
    expect(start.hidden).toBe(false);
    expect(start.closest('#sheet-roll-options')).not.toBeNull();
    for (const id of ['roll-key', 'roll-scale', 'roll-metre', 'roll-tempo']) {
      expect(start.contains(element(id)), id).toBe(true);
      expect(element('roll-velocity').contains(element(id)), id).toBe(false);
    }
    element<HTMLButtonElement>('roll-edit').click();
    expect(start.hidden).toBe(true);
    element<HTMLButtonElement>('roll-edit').click();
    expect(start.hidden).toBe(false);

    // Shut unchanged, the page stays as it was written.
    element<HTMLButtonElement>('roll-close').click();
    await Promise.resolve();
    expect(runtime.controller.openedExercise).toBe(written);

    // Changed, the page is written again from it.
    element<HTMLButtonElement>('focus-roll').click();
    const tempo = element<HTMLInputElement>('roll-tempo');
    tempo.value = '90';
    tempo.dispatchEvent(new Event('change'));
    element<HTMLButtonElement>('roll-close').click();
    await waitFor(() => runtime.controller.openedExercise !== written);
    expect(runtime.controller.openedExercise?.tempoBpm).toBe(90);
    expect(runtime.scores.list()).toHaveLength(kept);
    expect(pencil.hidden).toBe(false);
    // And looked at again, it is still the sketch.
    element<HTMLButtonElement>('focus-roll').click();
    expect(element('roll-title').textContent).toBe('Waltz');
    element<HTMLButtonElement>('roll-close').click();

    // Another score on the page is looked at as itself, and has no pencil.
    await runtime.controller.openScore(compoundBarExercise({ title: 'In six' }));
    expect(pencil.hidden).toBe(true);
    element<HTMLButtonElement>('focus-roll').click();
    expect(element('roll-title').textContent).toBe('In six');
    element<HTMLButtonElement>('roll-close').click();

    // And a page whose sketch was deleted is looked at as the score it is.
    rowButton('sketches-list', 'Write this sketch down as a score').click();
    await waitFor(() => runtime.controller.openedExercise?.title === 'Waltz');
    expect(pencil.hidden).toBe(false);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Delete this sketch').click();
    await confirmByTyping();
    expect(sketches.find(sketch.id)).toBeNull();
    expect(pencil.hidden).toBe(true);
    element<HTMLButtonElement>('scores-close').click();
    element<HTMLButtonElement>('focus-roll').click();
    expect(element('sheet-roll').hidden).toBe(false);
    expect(element('roll-title').textContent).toBe('Waltz');
    expect(element('roll-edit').getAttribute('aria-pressed')).toBe('false');
    expect(element('roll-edit').title).toBe('Begin a sketch of this score to edit; the score stays as it is written');
  });

  it('names the sections of a sketch written down as a score where they begin', async () => {
    const { view, runtime, sketches } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          ...[0, 500, 1_000, 1_500, 2_000, 2_500, 3_000, 3_500].flatMap((atMs) => [
            { kind: 'noteOn' as const, atMs, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: atMs + 400, midi: 60 },
          ]),
          { kind: 'section' as const, atMs: 2_000, name: 'Chorus' },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'In parts',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Write this sketch down as a score').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('In parts');
    });
    // Its second bar, as it was named from there.
    expect(runtime.controller.openedExercise?.rehearsalMarks).toEqual([{ measureIndex: 1, offsetTicks: 0, text: 'Chorus' }]);
  });

  it('writes a sketch opened from the list down on the page under the editor, so its sections are named there once it is shut', async () => {
    const { view, runtime, sketches, clock } = createRig();
    await view.initialize();
    const opened = runtime.controller.openedExercise;
    sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60 + (at % 3) * 4, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 + (at % 3) * 4 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Parts',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    // Under the editor, the sketch written down, in place of what the page was.
    expect([opened?.title === 'Parts', runtime.controller.openedExercise?.title]).toEqual([false, 'Parts']);
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const section = element<HTMLInputElement>('roll-mark-section');
    for (const [ms, name] of [
      [100, 'A'],
      [4_200, 'B'],
    ] as const) {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
      element<HTMLButtonElement>('roll-mark').click();
      section.value = name;
      element<HTMLButtonElement>('roll-mark-yes').click();
    }
    const before = runtime.controller.openedExercise;
    element<HTMLButtonElement>('roll-close').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(before);
    });
    expect(runtime.controller.openedExercise?.rehearsalMarks).toEqual([
      { measureIndex: 0, offsetTicks: 0, text: 'A' },
      { measureIndex: 2, offsetTicks: 0, text: 'B' },
    ]);
    // One with nothing in it has nothing to write down: opened over the
    // page as it is, and nothing said about it.
    sketches.begin({ events: [], beats: [] }, 'Blank', 2);
    const written = runtime.controller.openedExercise;
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch(
      [...element('sketches-list').querySelectorAll('li')]
        .find((row) => row.textContent?.includes('Blank') === true)
        ?.querySelector<HTMLButtonElement>('button[title="Edit this sketch"]'),
    );
    expect([element('roll-title').textContent, runtime.controller.openedExercise === written, element('result').textContent]).toEqual([
      'Blank',
      true,
      '',
    ]);
  });

  it('carries the marker put in a sketch to where the page written down from it begins, and back', async () => {
    const { view, sketches, clock, runtime } = createRig();
    await view.initialize();
    sketches.begin(
      {
        // Begun two seconds into the run, click and all: the drawing begins at its first bar.
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: 2_000 + at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 2_000 + at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [2_000, 2_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Carried',
      1,
    );
    const elsewhere = sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Elsewhere',
      2,
    );
    const ofTheSketch = (name: string, does: string): HTMLButtonElement | null | undefined =>
      [...element('sketches-list').querySelectorAll('li')]
        .find((row) => row.textContent?.includes(name) === true)
        ?.querySelector<HTMLButtonElement>(`button[title="${does}"]`);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    ofTheSketch('Carried', 'Write this sketch down as a score')?.click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Carried');
    });
    const body = element('roll-body');
    const ruler = (ms: number): void => {
      clock.advance(1_000);
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const scrolled = Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0;
      body.querySelector('.roll__ruler')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: (ms / 1000) * zoom - scrolled, clientY: 5 }));
    };

    element<HTMLButtonElement>('focus-sketch').click();
    ruler(5_200);
    expect(headAt(body)).toBe('5.000');
    element<HTMLButtonElement>('roll-close').click();
    expect(runtime.controller.barARunBeginsAt).toBe(2);
    element<HTMLButtonElement>('focus-sketch').click();
    expect(headAt(body)).toBe('4.000');
    // Changed, the page is written again, and begins there once it is.
    ruler(2_200);
    element<HTMLButtonElement>('roll-mark').click();
    element<HTMLSelectElement>('roll-mark-dynamic').value = 'f';
    element<HTMLButtonElement>('roll-mark-yes').click();
    const before = runtime.controller.openedExercise;
    element<HTMLButtonElement>('roll-close').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(before);
    });
    await vi.waitFor(() => {
      expect(runtime.controller.barARunBeginsAt).toBe(1);
    });
    // A new one, with nothing to write down, is not the page's, and carries nothing to it.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    element<HTMLButtonElement>('sketches-new').click();
    ruler(6_200);
    element<HTMLButtonElement>('roll-close').click();
    expect([runtime.controller.openedExercise?.title, runtime.controller.barARunBeginsAt]).toEqual(['Carried', 1]);
    // Another opened to be edited is written down on the page in its place.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch(ofTheSketch(elsewhere.title, 'Edit this sketch'));
    expect([element('roll-title').textContent, runtime.controller.openedExercise?.title]).toEqual(['Elsewhere', 'Elsewhere']);
  });

  it('keeps the page of a sketch where it began when a change in the drawing writes it again, the marker left alone', async () => {
    const { view, sketches, clock, runtime } = createRig();
    await view.initialize();
    const notes = (lastLengthMs: number) =>
      Array.from({ length: 16 }, (_, at) => [
        { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: at * 500 + (at === 15 ? lastLengthMs : 400), midi: 60 },
      ]).flat();
    const sketch = sketches.begin({ events: notes(400), beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })) }, 'Kept', 1);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Write this sketch down as a score').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise?.title).toBe('Kept');
    });
    const body = element('roll-body');
    const ruler = (ms: number, init: MouseEventInit = {}): void => {
      clock.advance(1_000);
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const scrolled = Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0;
      body.querySelector('.roll__ruler')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: (ms / 1000) * zoom - scrolled, clientY: 5, ...init }));
    };
    element<HTMLButtonElement>('focus-sketch').click();
    ruler(4_200);
    element<HTMLButtonElement>('roll-close').click();
    expect(runtime.controller.barARunBeginsAt).toBe(2);

    // Opened again at the third bar, a note made longer and nothing else, and shut: written again, still there.
    element<HTMLButtonElement>('focus-sketch').click();
    sketches.changeTheNotes(sketch.id, notes(250));
    const before = runtime.controller.openedExercise;
    element<HTMLButtonElement>('roll-close').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(before);
    });
    await vi.waitFor(() => {
      expect(runtime.controller.barARunBeginsAt).toBe(2);
    });

    // Changed and a passage chosen round it to be practised: written again, at the passage's beginning.
    element<HTMLButtonElement>('focus-sketch').click();
    sketches.changeTheNotes(sketch.id, notes(300));
    ruler(2_200, { ctrlKey: true });
    ruler(7_200, { altKey: true });
    const unchanged = runtime.controller.openedExercise;
    element<HTMLButtonElement>('roll-practise').click();
    await vi.waitFor(() => {
      expect(runtime.controller.openedExercise).not.toBe(unchanged);
    });
    await vi.waitFor(() => {
      expect(runtime.controller.barARunBeginsAt).toBe(1);
    });
  });

  it('writes a take played to the click down in its bars, and one played without in common time at 120', async () => {
    const { view, runtime, metronome, clock, midi, takes, files, sketches } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    frameButton('free').click();
    element<HTMLButtonElement>('free-beats-fewer').click();
    holdTheMetronome();
    // Bars of three at the click's 100 bpm, a note struck on each beat.
    for (const pitch of [60, 62, 64, 65]) {
      metronome.advanceBeats(1);
      midi.noteOn(pitch, clock.now());
      clock.advance(300);
      midi.noteOff(pitch, clock.now());
    }
    holdTheMetronome();
    expect(metronome.isRunning).toBe(false);
    element<HTMLButtonElement>('focus-keep').click();
    // Looked at, it is drawn in the same bars, counted from its first.
    rowButton('takes-list', 'Look at this take').click();
    expect(view.rollScene?.bars).toEqual([
      { atMs: 0, name: '1' },
      { atMs: 1_800, name: '2' },
    ]);
    element<HTMLButtonElement>('focus-takes').click();
    expect(element('sheet-takes').hidden).toBe(false);

    const write = 'Write this take down as a score, in the bars of the click it was played to';
    rowButton('takes-list', write).click();
    await waitFor(() => runtime.controller.openedExercise?.title.startsWith('Take ') === true);

    const exercise = runtime.controller.openedExercise;
    expect(exercise?.timeSignature.toString()).toBe('3/4');
    const steps = exercise === null ? [] : buildTimeline(exercise).steps.filter((step) => step.expectedMidi.length > 0);
    expect(steps.map((step) => step.expectedMidi)).toEqual([[60], [62], [64], [65]]);
    expect(steps.map((step) => step.onsetTicks)).toEqual([0, 1, 2, 3].map((at) => at * Duration.QUARTER.ticks));
    // Not among the scores, the take being what is kept; the takes out of its way.
    expect(runtime.scores.list().map((score) => score.title)).not.toContain(exercise?.title);
    expect(element('sheet-takes').hidden).toBe(true);
    // The pencil beside the pills begins a sketch of it, opened to be
    // edited, in the bars of the page.
    const pencil = element<HTMLButtonElement>('focus-sketch');
    expect(pencil.hidden).toBe(false);
    expect(pencil.title).toBe('Begin a sketch of this recording to edit; the recording stays as it was played');
    expect(pencil.getAttribute('aria-label')).toBe(pencil.title);
    pencil.click();
    expect(sketches.list()).toHaveLength(1);
    expect(element('sheet-roll').hidden).toBe(false);
    expect(element('roll-edit').getAttribute('aria-pressed')).toBe('true');
    expect(view.rollScene?.bars.slice(0, 2)).toEqual([
      { atMs: 0, name: '1' },
      { atMs: 1_800, name: '2' },
    ]);
    // From then on the page is the sketch's: the pencil edits it, and the
    // page unchanged is not written again.
    element<HTMLButtonElement>('roll-close').click();
    expect(pencil.hidden).toBe(false);
    expect(pencil.title).toBe('Edit this sketch');
    expect(pencil.getAttribute('aria-label')).toBe(pencil.title);
    expect(runtime.controller.openedExercise).toBe(exercise);
    pencil.click();
    expect(sketches.list()).toHaveLength(1);
    element<HTMLButtonElement>('roll-close').click();
    // And saved as a file, in the same bars at the click's tempo.
    rowButton('takes-list', 'Save this take as a MIDI file').click();
    const saved = readMidiFile(files.saved[0]?.bytes ?? new Uint8Array());
    expect([saved.beats, saved.tempoBpm]).toEqual([3, 100]);
    expect(saved.notes.map((note) => note.startTicks)).toEqual([0, 1, 2, 3].map((at) => at * saved.division));

    // Played with the click stopped: written in common time at 120 from its
    // first note, the bars a sketch of it begins in, and saved so.
    clock.advance(10_000);
    for (const pitch of [67, 69]) {
      midi.noteOn(pitch, clock.now());
      clock.advance(500);
      midi.noteOff(pitch, clock.now());
    }
    element<HTMLButtonElement>('focus-keep').click();
    expect(takes.list()).toHaveLength(2);
    const without = element('takes-list').querySelectorAll<HTMLButtonElement>('button.takes__score')[0];
    expect(without?.dataset['idle']).toBeUndefined();
    expect(without?.title).toBe(
      'Write this take down as a score, in common time at 120 from its first note: it was played without the click',
    );
    expect(without?.getAttribute('aria-label')).toBe(without?.title);
    const opened = runtime.controller.openedExercise;
    without?.click();
    await waitFor(() => runtime.controller.openedExercise !== opened);
    const free = runtime.controller.openedExercise;
    expect([free?.timeSignature.toString(), free?.tempoBpm]).toEqual(['4/4', 120]);
    const freeSteps = free === null ? [] : buildTimeline(free).steps.filter((step) => step.expectedMidi.length > 0);
    expect(freeSteps.map((step) => [step.expectedMidi, step.onsetTicks])).toEqual([
      [[67], 0],
      [[69], Duration.QUARTER.ticks],
    ]);
    element<HTMLButtonElement>('focus-takes').click();
    element('takes-list').querySelectorAll<HTMLButtonElement>('button[title="Save this take as a MIDI file"]')[0]?.click();
    const freeFile = readMidiFile(files.saved.at(-1)?.bytes ?? new Uint8Array());
    expect([freeFile.beats, freeFile.beatType, freeFile.tempoBpm]).toEqual([4, 4, 120]);
    expect(freeFile.notes.map((note) => note.startTicks)).toEqual([0, freeFile.division]);
    // Another take's page is that take's, to begin a sketch of; deleted, the pencil goes.
    expect([pencil.hidden, pencil.title]).toEqual([false, 'Begin a sketch of this recording to edit; the recording stays as it was played']);
    rowButton('takes-list', 'Delete this take').click();
    await confirmDeletion();
    expect(takes.list()).toHaveLength(1);
    expect(pencil.hidden).toBe(true);
    // Another score opened over a take's page, the page is no take's.
    rowButton('takes-list', write).click();
    await waitFor(() => !pencil.hidden);
    const writtenAgain = runtime.controller.openedExercise;
    await runtime.scores.keep(twoBarExercise({ title: 'Kept' }), 1_000);
    element<HTMLButtonElement>('focus-scores').click();
    [...element('scores-list').querySelectorAll('button')].find((button) => button.textContent === 'Open')?.click();
    await waitFor(() => runtime.controller.openedExercise !== writtenAgain);
    expect(pencil.hidden).toBe(true);
  });

  it('says so in the middle of the page when a take played to the click cannot be written down', async () => {
    const { view, runtime, metronome, clock, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    frameButton('free').click();
    holdTheMetronome();
    // Struck and let go at once on two beats: too short for any value to write.
    for (const pitch of [60, 62]) {
      metronome.advanceBeats(1);
      midi.noteOn(pitch, clock.now());
      midi.noteOff(pitch, clock.now() + 1);
    }
    element<HTMLButtonElement>('focus-keep').click();
    const opened = runtime.controller.openedExercise;

    rowButton('takes-list', 'Write this take down as a score, in the bars of the click it was played to').click();
    await waitFor(() => element('result').textContent.startsWith('Could not write'));

    expect(element('result').textContent).toContain('too short to write down');
    expect(runtime.controller.openedExercise).toBe(opened);
  });
});
