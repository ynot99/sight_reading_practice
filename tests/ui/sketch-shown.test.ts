// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Duration } from '../../src/domain/model/Duration.js';
import { DYNAMIC_VELOCITY } from '../../src/domain/model/Exercise.js';
import { KeySignature } from '../../src/domain/model/KeySignature.js';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { buildTimeline } from '../../src/domain/timeline/Timeline.js';
import { readMidiFile } from '../../src/domain/midi/readMidiFile.js';
import { ScoreFileImporter } from '../../src/infrastructure/notation/ScoreFileImporter.js';
import { compoundBarExercise, twoBarExercise } from '../support/fixtures.js';
import {
  createRig,
  tapTheDrawing,
  element,
  headAt,
  rowButton,
  editTheSketch,
  waitFor,
  confirmDeletion,
  confirmByTyping,
  onAFreshPage,
} from '../support/theView.js';
import { SKETCH_METRE_CHOICES } from '../support/theDrawing.js';

onAFreshPage();

describe('the sketches being written', () => {
  it('begins a sketch of a recording, takes a note out of it where it is drawn, and puts it back', async () => {
    const { view, runtime, midi, clock, takes, sketches } = createRig();
    await view.initialize();
    // Not on a run: what was read is not changed, nor begun from.
    element<HTMLButtonElement>('focus-play').click();
    midi.noteOn(runtime.controller.session?.currentStep?.expectedMidi[0] ?? 60, clock.now());
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    const edit = element<HTMLButtonElement>('roll-edit');
    const remove = element<HTMLButtonElement>('roll-delete');
    const undo = element<HTMLButtonElement>('roll-undo');
    const redo = element<HTMLButtonElement>('roll-redo');
    expect(edit.dataset['idle']).toBe('true');
    expect(edit.title).toBe('Edit the notes. Only a sketch is edited: begin one from a recording or a score.');
    edit.click();
    expect(edit.getAttribute('aria-pressed')).toBe('false');
    expect(sketches.list()).toHaveLength(0);
    expect([remove.hidden, undo.hidden, redo.hidden]).toEqual([true, true, true]);
    element<HTMLButtonElement>('roll-close').click();

    // Three notes half a second apart, played freely and kept.
    clock.advance(10_000);
    for (const pitch of [60, 64, 67]) {
      midi.noteOn(pitch, clock.now());
      clock.advance(300);
      midi.noteOff(pitch, clock.now());
      clock.advance(200);
    }
    element<HTMLButtonElement>('focus-keep').click();
    const kept = takes.list()[0];
    expect(kept?.noteCount).toBe(3);
    rowButton('takes-list', 'Look at this take').click();
    // Nothing judged in it: its notes filled by the hand their pitch is in.
    expect(view.rollScene?.notes.map((note) => note.shade)).toEqual(['right', 'right', 'right']);
    // A recording is a record of what was played: the pencil begins a sketch.
    expect(edit.dataset['idle']).toBeUndefined();
    expect(edit.title).toBe('Begin a sketch of this recording to edit; the recording stays as it was played');
    expect(edit.getAttribute('aria-label')).toBe(edit.title);
    expect([remove.hidden, undo.hidden, redo.hidden]).toEqual([true, true, true]);
    const highest = view.rollScene?.highest ?? 0;
    edit.click();
    const sketch = sketches.list()[0];
    expect(sketches.list()).toHaveLength(1);
    expect(sketch?.title).toMatch(/^Sketch of a take, \d\d\.\d\d\.\d{4}$/);
    expect(element('roll-title').textContent).toBe(sketch?.title);
    // Opened being edited, in common time at 120 from its first note, since
    // it was played without the click: a bar line every two seconds, with
    // eight bars of room after it.
    expect(edit.getAttribute('aria-pressed')).toBe('true');
    expect(edit.title).toBe('Back to listening: a tap puts the marker');
    expect(view.rollScene?.bars.map((bar) => bar.atMs)).toEqual([0, 2_000, 4_000, 6_000, 8_000, 10_000, 12_000, 14_000, 16_000, 18_000]);
    expect([view.rollScene?.highest, view.rollScene?.rows]).toEqual([108, 88]);
    expect([remove.hidden, undo.hidden, redo.hidden]).toEqual([false, false, false]);
    expect([remove.dataset['away'], undo.dataset['away'], redo.dataset['away']]).toEqual([undefined, undefined, undefined]);
    expect(remove.dataset['idle']).toBe('true');
    expect(remove.title).toBe('Delete a note (Delete). Tap one to choose it.');
    expect(remove.getAttribute('aria-label')).toBe(remove.title);
    expect(undo.dataset['idle']).toBe('true');
    expect(undo.title).toBe('Undo (Ctrl+Z). Nothing has been changed to put back.');
    expect(redo.dataset['idle']).toBe('true');
    expect(redo.title).toBe('Redo (Shift+Ctrl+Z). Nothing has been put back to bring back.');
    expect(redo.getAttribute('aria-label')).toBe(redo.title);

    // A finger on a note, a little into it, on its row; the grid stands at
    // the drawing's corner, and a row is thirteen pixels until it is drawn.
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    // Less however far the drawing has been scrolled down.
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const tapOn = (fromMs: number): void => {
      const note = view.rollScene?.notes.find((each) => each.fromMs === fromMs);
      tapTheDrawing({
        clientX: ((fromMs + 100) / 1000) * zoom,
        clientY: ((note?.row ?? 0) + 0.5) * 13 - scrolledDown(),
        shiftKey: true,
      });
    };
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    // Editing: the tap chooses, and the marker stays where it was.
    tapOn(1_000);
    expect(chosen()).toEqual([1_000]);
    expect(headAt(element('roll-body'))).toBe('0.000');
    // The ruler still puts it somewhere to listen from, and writes nothing.
    tapTheDrawing({ clientX: 0.6 * zoom, clientY: 0 }, element('roll-body').querySelector('.roll__ruler') ?? undefined);
    expect(headAt(element('roll-body'))).toBe('0.500');
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(3);
    expect(chosen()).toEqual([1_000]);
    // Another tapped with Shift is chosen as well; tapped again, let go of.
    tapOn(500);
    expect(chosen()).toEqual([500, 1_000]);
    expect(remove.dataset['idle']).toBeUndefined();
    expect(remove.title).toBe('Delete the 2 chosen notes (Delete)');
    tapOn(1_000);
    expect(chosen()).toEqual([500]);
    expect(remove.title).toBe('Delete the chosen note, E4 (Delete)');

    // A playback going is of the sketch before the change, so it is held.
    element<HTMLButtonElement>('roll-play').click();
    expect(runtime.takePlayer.playing).not.toBeNull();
    remove.click();
    expect(runtime.takePlayer.playing).toBeNull();
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(2);
    expect(view.rollScene?.notes.map((note) => note.fromMs)).toEqual([0, 1_000]);
    // Drawn again with its room after it.
    expect(view.rollScene?.bars.map((bar) => bar.atMs)).toEqual([0, 2_000, 4_000, 6_000, 8_000, 10_000, 12_000, 14_000, 16_000, 18_000]);
    // The recording it was begun from is as it was played, and the list of
    // sketches says what this one now holds.
    expect(takes.find(kept?.id ?? '')?.events).toEqual(kept?.events);
    expect(element('sketches-list').textContent).toContain(`${sketch?.title ?? ''} · 2 notes`);
    expect(chosen()).toEqual([]);
    // Nothing is chosen once it has gone.
    expect(remove.dataset['idle']).toBe('true');
    expect(remove.title).toBe('Delete a note (Delete). Tap one to choose it.');
    expect(undo.dataset['idle']).toBeUndefined();
    expect(undo.title).toBe('Put back the last change (Ctrl+Z; again with Shift)');

    // The last one out, then the one before it, comes back.
    tapOn(0);
    remove.click();
    // Still in its bars, which begin where they began.
    expect(view.rollScene?.notes.map((note) => note.fromMs)).toEqual([1_000]);
    // The last one too: a sketch may be emptied, to be written again.
    tapOn(1_000);
    expect(remove.dataset['idle']).toBeUndefined();
    remove.click();
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(0);
    expect(view.rollScene?.notes).toEqual([]);
    undo.click();
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(1);
    undo.click();
    expect(view.rollScene?.notes.map((note) => note.fromMs)).toEqual([0, 1_000]);
    undo.click();
    expect(sketches.find(sketch?.id ?? '')?.events).toEqual(kept?.events);
    expect(view.rollScene?.notes.map((note) => note.fromMs)).toEqual([0, 500, 1_000]);
    expect(undo.dataset['idle']).toBe('true');
    undo.click();
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(3);
    // Brought back one at a time by the button beside it, with no keyboard.
    expect(redo.dataset['idle']).toBeUndefined();
    expect(redo.title).toBe('Bring back the last change put back (Shift+Ctrl+Z)');
    redo.click();
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(2);
    // With what was chosen when it was put back.
    expect(chosen()).toEqual([0]);
    redo.click();
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(1);
    undo.click();
    undo.click();
    expect(sketches.find(sketch?.id ?? '')?.events).toEqual(kept?.events);
    // As it was before the first was taken out, that one chosen again.
    expect(chosen()).toEqual([500]);

    // The chosen one tapped again is let go of.
    tapOn(500);
    expect(chosen()).toEqual([]);
    // Two taps where there is no note write one: on the key of its row, in
    // the cell of the grid tapped in, a beat long, as loud as the flag over
    // it says - none marked, mezzo-forte - following it, and chosen.
    const onTheRowOf = view.rollScene?.notes.find((note) => note.fromMs === 500)?.row ?? 0;
    tapTheDrawing({ clientX: 1.4 * zoom, clientY: (onTheRowOf + 0.5) * 13 - scrolledDown() });
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(3);
    tapTheDrawing({ clientX: 1.4 * zoom, clientY: (onTheRowOf + 0.5) * 13 - scrolledDown() });
    const written = (sketches.find(sketch?.id ?? '')?.events ?? []).filter(
      (event) => (event.kind === 'noteOn' || event.kind === 'noteOff') && event.midi === 64 && event.atMs >= 1_000,
    );
    expect(written).toEqual([
      { kind: 'noteOn', atMs: 1_000, midi: 64, velocity: DYNAMIC_VELOCITY.mf, loudness: { level: null, shade: 0 } },
      { kind: 'noteOff', atMs: 1_500, midi: 64 },
    ]);
    expect(chosen()).toEqual([1_000]);
    // Something else done, there is nothing to bring back.
    expect(redo.dataset['idle']).toBe('true');
    undo.click();
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(3);
    // Below the lowest key there is nothing to write.
    tapTheDrawing({ clientX: 1.4 * zoom, clientY: 88.5 * 13 - scrolledDown() });
    tapTheDrawing({ clientX: 1.4 * zoom, clientY: 88.5 * 13 - scrolledDown() });
    expect(sketches.find(sketch?.id ?? '')?.noteCount).toBe(3);
    // And listening lets go of what was chosen, and of the keys nobody
    // played; the trash and the undo keep their places, out of sight, and a
    // tap puts the marker on the nearest beat.
    tapOn(500);
    edit.click();
    expect(edit.getAttribute('aria-pressed')).toBe('false');
    expect(edit.title).toBe('Edit the notes: a tap chooses one, a drag moves it');
    expect(chosen()).toEqual([]);
    expect(view.rollScene?.highest).toBe(highest);
    expect(scrolledDown()).toBe(0);
    expect([remove.dataset['away'], undo.dataset['away']]).toEqual(['true', 'true']);
    tapOn(1_000);
    expect(chosen()).toEqual([]);
    expect(headAt(element('roll-body'))).toBe('1.000');
    // Nor is a note taken hold of: a finger on one moves the drawing.
    const onIt = { clientX: (1.1 * zoom), clientY: ((view.rollScene?.notes.find((note) => note.fromMs === 1_000)?.row ?? 0) + 0.5) * 13 };
    for (const [type, along] of [['pointerdown', 0], ['pointermove', 0.3 * zoom], ['pointerup', 0.3 * zoom]] as const) {
      element('roll-body').dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 4, pointerType: 'mouse', clientX: onIt.clientX + along, clientY: onIt.clientY }),
      );
    }
    expect(sketches.find(sketch?.id ?? '')?.events).toEqual(kept?.events);
    expect(chosen()).toEqual([]);
  });

  it('says the writer wrote a sketch begun here, a score\'s composer a sketch of it, changed in the options and written as the composer', async () => {
    const { view, runtime, sketches, files } = createRig();
    await view.initialize();
    const name = element<HTMLInputElement>('your-name');
    const author = element<HTMLInputElement>('roll-author');
    const group = element('roll-author-group');
    const typed = (into: HTMLInputElement, text: string): void => {
      into.value = text;
      into.dispatchEvent(new Event('change'));
    };

    // The writer's name, as typed less its ends.
    typed(name, '  Clara  ');
    expect([runtime.controller.settings.yourName, name.value]).toEqual(['Clara', 'Clara']);

    // A sketch begun here is theirs, and says so in its options while it is edited.
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    element<HTMLButtonElement>('sketches-new').click();
    const begun = sketches.list()[0];
    expect(begun?.author).toBe('Clara');
    expect([group.hidden, author.value]).toEqual([false, 'Clara']);
    element<HTMLButtonElement>('roll-edit').click();
    expect(group.hidden).toBe(true);
    element<HTMLButtonElement>('roll-edit').click();
    typed(author, ' Robert ');
    expect([sketches.find(begun?.id ?? '')?.author, author.value]).toEqual(['Robert', 'Robert']);

    // Written as the composer of the score it is saved as, once there is a note to write.
    element<HTMLButtonElement>('roll-close').click();
    sketches.changeTheNotes(begun?.id ?? '', [
      { kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.5 },
      { kind: 'noteOff', atMs: 500, midi: 60 },
    ]);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Save this sketch as a MusicXML file, as its score is written').click();
    await waitFor(() => files.saved.length > 0);
    expect(new TextDecoder().decode(files.saved[0]?.bytes)).toContain('<creator type="composer">Robert</creator>');

    // A sketch of a score is its composer's, and nobody's where the score says nobody.
    element<HTMLButtonElement>('scores-close').click();
    await runtime.controller.openScore({ ...twoBarExercise({ title: 'Borrowed' }), composer: 'Joe Hisaishi' });
    element<HTMLButtonElement>('focus-roll').click();
    element<HTMLButtonElement>('roll-edit').click();
    expect(sketches.list()[0]?.author).toBe('Joe Hisaishi');
    element<HTMLButtonElement>('roll-close').click();
    await runtime.controller.openScore(twoBarExercise({ title: 'Unsigned' }));
    element<HTMLButtonElement>('focus-roll').click();
    element<HTMLButtonElement>('roll-edit').click();
    const unsigned = sketches.list()[0];
    expect([unsigned?.title, unsigned === undefined ? null : 'author' in unsigned]).toEqual(['Sketch of Unsigned', false]);
    expect(author.value).toBe('');
  });

  it('begins a sketch of the score open, in its own bars, and leaves the score as it is written', async () => {
    const { view, runtime, sketches, files } = createRig();
    await view.initialize();
    await runtime.controller.openScore(compoundBarExercise({ title: 'In six', key: KeySignature.minor(-2) }));
    const written = runtime.controller.openedExercise;
    element<HTMLButtonElement>('focus-roll').click();
    const edit = element<HTMLButtonElement>('roll-edit');
    expect(edit.dataset['idle']).toBeUndefined();
    expect(edit.title).toBe('Begin a sketch of this score to edit; the score stays as it is written');

    edit.click();

    const sketch = sketches.list()[0];
    expect(sketch?.title).toBe('Sketch of In six');
    // In the score's key, which the editor shows and changes.
    expect(sketch?.key).toEqual({ fifths: written?.key.fifths, mode: written?.key.mode });
    // G minor: its tonic among the twelve, and its scale.
    expect(element<HTMLSelectElement>('roll-key').value).toBe('7');
    expect(element<HTMLSelectElement>('roll-scale').value).toBe('minor');
    expect(element<HTMLSelectElement>('roll-key').options).toHaveLength(12);
    element<HTMLSelectElement>('roll-key').value = '0';
    element<HTMLSelectElement>('roll-key').dispatchEvent(new Event('change'));
    expect(sketches.find(sketch?.id ?? '')?.key).toEqual({ fifths: -3, mode: 'minor' });
    expect(sketch?.noteCount).toBe(7);
    expect(sketch?.beats.map((beat) => beat.beatType)).toEqual([8, 8, 8, 8, 8, 8]);
    // In the score's metre, which the editor shows and changes: the notes
    // stay, the bars are counted afresh, and the drawing is in them.
    const metre = element<HTMLSelectElement>('roll-metre');
    expect(metre.value).toBe('6/8');
    expect([...metre.options].map((option) => option.value)).toEqual([...SKETCH_METRE_CHOICES]);
    const quavers = sketch?.beats.map((beat) => beat.atMs) ?? [];
    metre.value = '3/4';
    metre.dispatchEvent(new Event('change'));
    const counted = sketches.find(sketch?.id ?? '');
    expect(counted?.events).toEqual(sketch?.events);
    expect(counted?.beats.map((beat) => [beat.atMs, beat.beat, beat.beatsInBar, beat.beatType])).toEqual(
      // The last of the score's notes is let go of a quaver after its bar, so the click runs on to a beat there.
      [0, 2, 4, 6].map((quaver, at) => [quavers[quaver] ?? 3_000, at % 3, 3, 4]),
    );
    const barsDrawn = (): (string | number)[][] => view.rollScene?.bars.map((bar) => [bar.name, bar.atMs]) ?? [];
    expect(barsDrawn().slice(0, 3)).toEqual([
      ['1', 0],
      ['2', 3_000],
      ['3', 6_000],
    ]);
    metre.value = '2/4';
    metre.dispatchEvent(new Event('change'));
    expect(barsDrawn().slice(0, 3)).toEqual([
      ['1', 0],
      ['2', 2_000],
      ['3', 4_000],
    ]);
    expect(element('roll-title').textContent).toBe('Sketch of In six');
    expect(edit.getAttribute('aria-pressed')).toBe('true');
    expect(runtime.controller.openedExercise).toBe(written);

    // And saved in its key.
    element<HTMLButtonElement>('roll-close').click();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Save this sketch as a MIDI file').click();
    const saved = readMidiFile(files.saved[0]?.bytes ?? new Uint8Array());
    expect([saved.fifths, saved.minor]).toEqual([-3, true]);
    // And in the metre it was last counted in.
    expect([saved.beats, saved.beatType]).toEqual([2, 4]);
  });

  it('saves a sketch as a MusicXML file of the score it is written down as', async () => {
    const { view, sketches, files, runtime } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [60, 64, 67].flatMap((midi, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 500, midi },
        ]),
        beats: [0, 500, 1_000].map((atMs, beat) => ({ atMs, beat, beatsInBar: 3 })),
      },
      'Waltz',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Write this sketch down as a score').click();
    await waitFor(() => runtime.controller.openedExercise !== null);
    const written = runtime.controller.openedExercise;

    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    rowButton('sketches-list', 'Save this sketch as a MusicXML file, as its score is written').click();
    await waitFor(() => files.saved.length > 0);

    const saved = files.saved[0];
    expect([saved?.fileName, saved?.mimeType]).toEqual(['Waltz.musicxml', 'application/vnd.recordare.musicxml+xml']);
    const text = new TextDecoder().decode(saved?.bytes);
    // The score the page shows, note for note, and read back as one.
    expect(written).not.toBeNull();
    expect(text).toBe(runtime.serializer.serialize(written ?? twoBarExercise()));
    const read = new ScoreFileImporter().read(text).exercise;
    expect([read.timeSignature.beats, read.timeSignature.beatType]).toEqual([3, 4]);
    expect(read.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.entries)).filter((entry) => entry.kind === 'note')).toHaveLength(3);

    // One that cannot be written down says why, and saves nothing.
    sketches.begin(
      {
        events: [60, 62].flatMap((midi, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 1, midi },
        ]),
        beats: [0, 500, 1_000].map((atMs, beat) => ({ atMs, beat, beatsInBar: 3 })),
      },
      'Grains',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    [...element('sketches-list').querySelectorAll('li')]
      .find((row) => row.textContent.startsWith('Grains'))
      ?.querySelector<HTMLButtonElement>('button[title="Save this sketch as a MusicXML file, as its score is written"]')
      ?.click();
    await waitFor(() => element('result').textContent.startsWith('Could not save Grains as MusicXML.'));
    expect(element('result').textContent).toContain('too short to write down');
    expect(files.saved).toHaveLength(1);
  });

  it('names a sketch by the day it was begun, without the time, so the name fits on a phone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // A day and a month of one figure each, at a minute to midnight.
      vi.setSystemTime(new Date(2026, 8, 3, 23, 59, 30));
      const { view, sketches } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      element<HTMLButtonElement>('sketches-new').click();

      expect(sketches.list()[0]?.title).toBe('Sketch, 03.09.2026');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renames a sketch where its name is written, keeping it on Enter or a tap elsewhere and not on Escape', async () => {
    const { view, sketches, files, midi, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff', atMs: 400, midi: 60 },
        ],
        beats: [],
      },
      'Sketch, 14.10.2026',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const title = element('roll-title');
    const field = element<HTMLInputElement>('roll-rename');
    const write = (name: string, key: string): void => {
      title.click();
      field.value = name;
      field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    };
    expect(title.dataset['renamable']).toBe('true');
    expect(title.title).toBe('Rename this sketch');
    expect(field.hidden).toBe(true);

    // A tap on the name puts the field in its place, the name in it to write over.
    title.click();
    expect([title.hidden, field.hidden]).toEqual([true, false]);
    expect(field.value).toBe('Sketch, 14.10.2026');
    expect(document.activeElement).toBe(field);
    field.value = '  Waltz in A  ';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect([title.hidden, field.hidden]).toEqual([false, true]);
    expect(title.textContent).toBe('Waltz in A');
    expect(sketches.find(sketch.id)?.title).toBe('Waltz in A');
    expect(sketches.find(sketch.id)?.events).toHaveLength(2);

    // Opened again, the new name is the one to write over.
    title.click();
    expect(field.value).toBe('Waltz in A');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    // Escape leaves the name as it was, and the viewer open.
    write('Not this', 'Escape');
    expect(title.textContent).toBe('Waltz in A');
    expect(sketches.find(sketch.id)?.title).toBe('Waltz in A');
    expect(element('sheet-roll').hidden).toBe(false);
    // A name of nothing is no name.
    write('   ', 'Enter');
    expect(sketches.find(sketch.id)?.title).toBe('Waltz in A');
    // A tap elsewhere keeps what was written.
    title.click();
    field.value = 'Waltz';
    field.dispatchEvent(new FocusEvent('blur'));
    expect(sketches.find(sketch.id)?.title).toBe('Waltz');
    // The keys typed into it are letters, not the editor's.
    title.click();
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
    expect(sketches.find(sketch.id)?.events).toHaveLength(2);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    // The list and the file go by the new name.
    element<HTMLButtonElement>('roll-close').click();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    expect(element('sketches-list').textContent).toContain('Waltz');
    rowButton('sketches-list', 'Save this sketch as a MIDI file').click();
    expect(files.saved.at(-1)?.fileName).toBe('Waltz.mid');
    element<HTMLButtonElement>('scores-close').click();

    // A recording is not renamed: it is what was played.
    midi.noteOn(60, clock.now());
    clock.advance(300);
    midi.noteOff(60, clock.now());
    element<HTMLButtonElement>('focus-keep').click();
    rowButton('takes-list', 'Look at this take').click();
    expect(title.dataset['renamable']).toBeUndefined();
    expect(title.hasAttribute('title')).toBe(false);
    title.click();
    expect(field.hidden).toBe(true);
  });

  it('keeps a sketch as it was before the first change since it was opened, and once', async () => {
    const { view, sketches, sketchVersions, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'drumOn', atMs: 0, midi: 36, velocity: 0.75 },
          { kind: 'drumOff', atMs: 100, midi: 36 },
        ],
        beats: [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Versioned',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-drums').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const kept = (): unknown[] => sketchVersions.of(sketch.id).map((version) => [version.why, version.sketch.events.length]);
    const write = (seconds: number, midi: number): void => {
      clock.advance(1_000);
      const highest = view.rollScene?.highest ?? 0;
      for (let tap = 0; tap < 2; tap += 1) {
        tapTheDrawing({ pointerType: 'mouse', button: 0, isPrimary: true, clientX: seconds * zoom, clientY: (highest - midi + 0.5) * 13 });
      }
    };
    // Opened and looked at, nothing is kept.
    expect(kept()).toEqual([]);
    write(0.6, 37);
    expect(sketches.find(sketch.id)?.events).toHaveLength(4);
    // As it was before: the one kick.
    expect(kept()).toEqual([['editing', 2]]);
    write(1.1, 38);
    expect(kept()).toEqual([['editing', 2]]);
    // Every change put back and one made again: it was already kept so.
    element<HTMLButtonElement>('roll-undo').click();
    element<HTMLButtonElement>('roll-undo').click();
    expect(sketches.find(sketch.id)?.events).toHaveLength(2);
    write(0.6, 39);
    expect(kept()).toEqual([['editing', 2]]);
  });

  it('lists the versions kept of a sketch in a sheet of its own, to be looked at and put back', async () => {
    const { view, sketches, sketchVersions } = createRig();
    await view.initialize();
    const kicks = (count: number): MidiFileEvent[] =>
      Array.from({ length: count }, (_, at) => [
        { kind: 'noteOn' as const, atMs: at * 500, midi: 60 + at, velocity: 0.75 },
        { kind: 'noteOff' as const, atMs: at * 500 + 100, midi: 60 + at },
      ]).flat();
    const beats = [0, 500, 1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 }));
    const sketch = sketches.begin({ events: kicks(3), beats }, 'Versioned', 1);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    const versionsOf = (): HTMLButtonElement => {
      const found = element('sketches-list').querySelector<HTMLButtonElement>('button[aria-label="Earlier versions of Versioned"]');
      if (found === null) {
        throw new Error('No Versions button on the row.');
      }
      return found;
    };
    // None yet: dimmed, saying when one is kept, and opening on that.
    expect([versionsOf().dataset['idle'], versionsOf().title]).toEqual([
      'true',
      "Earlier versions of this sketch. None yet: one is kept before it is edited, before the drive's copy is taken over it, and before a version is put back.",
    ]);
    versionsOf().click();
    expect([element('sheet-versions').hidden, element('versions-empty').hidden, element('versions-list').hidden]).toEqual([false, false, true]);
    element<HTMLButtonElement>('versions-close').click();
    expect(element('sheet-versions').hidden).toBe(true);

    // The drive's copy taken over it: what was here is a version.
    const aHit: MidiFileEvent[] = [
      { kind: 'drumOn', atMs: 3_000, midi: 36, velocity: 0.75 },
      { kind: 'drumOff', atMs: 3_100, midi: 36 },
    ];
    sketches.takeFromTheDrive({ ...sketch, events: [...kicks(5), ...aHit] }, 2);
    element<HTMLButtonElement>('scores-show-sketches').click();
    expect(element('sketches-list').textContent).toContain('Versioned · 5 notes, 1 drum hit');
    expect(versionsOf().dataset['idle']).toBeUndefined();
    versionsOf().click();
    const rows = (): string[] => [...element('versions-list').querySelectorAll('li')].map((row) => row.querySelector('.takes__name')?.textContent ?? '');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatch(/ · before the drive's copy · 3 notes$/);
    expect(element('versions-text').textContent).toBe('Earlier versions of “Versioned”, kept on this device');

    // Looked at: over the sheet it was asked from, and not to be edited there.
    element('versions-list').querySelector<HTMLButtonElement>('button[title="Look at it as it was"]')?.click();
    expect(element('sheet-roll').hidden).toBe(false);
    expect(Number(element('sheet-roll').dataset['over'])).toBeGreaterThan(Number(element('sheet-versions').dataset['over']));
    expect(view.rollScene?.lengthMs).toBeGreaterThan(0);
    expect([element('roll-edit').dataset['idle'], element('roll-edit').title]).toEqual([
      'true',
      'Edit the notes. This is a version kept of a sketch: put it back first.',
    ]);
    element<HTMLButtonElement>('roll-close').click();
    expect(element('sheet-versions').hidden).toBe(false);

    // Put back: its notes, and what it was a moment ago kept as a version too.
    element('versions-list').querySelector<HTMLButtonElement>('button[aria-label^="Put Versioned back"]')?.click();
    expect(sketches.find(sketch.id)?.noteCount).toBe(3);
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toMatch(/ · before a version was put back · 5 notes, 1 drum hit$/);
    expect(sketchVersions.of(sketch.id).map((version) => version.why)).toEqual(['restoring', 'drive']);
    // The list of sketches says it too.
    expect(element('sketches-list').textContent).toContain('Versioned · 3 notes');

    // Put back while it is open in the editor, the drawing is of what was put back.
    element<HTMLButtonElement>('versions-close').click();
    await editTheSketch();
    const drawn = (): number => view.rollScene?.notes.length ?? -1;
    expect(drawn()).toBe(3);
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    versionsOf().click();
    element('versions-list').querySelector<HTMLButtonElement>('button[aria-label^="Put Versioned back"]')?.click();
    expect(sketches.find(sketch.id)?.noteCount).toBe(5);
    expect(drawn()).toBe(5);
    // Looked at with the editor open beneath the sheets, the drawing is
    // raised over them: the innermost, which Escape shuts first.
    element('versions-list').querySelector<HTMLButtonElement>('button[title="Look at it as it was"]')?.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }));
    expect([element('sheet-roll').hidden, element('sheet-versions').hidden]).toEqual([true, false]);
    // Shut by Escape, as every sheet is.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }));
    expect(element('sheet-versions').hidden).toBe(true);
  });

  it('shows a sketch in a metre the list does not offer as it is', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          { kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff', atMs: 400, midi: 60 },
        ],
        beats: [
          { atMs: 0, beat: 0, beatsInBar: 11, beatType: 16 },
          { atMs: 125, beat: 1, beatsInBar: 11, beatType: 16 },
        ],
      },
      'In eleven',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();

    const metre = element<HTMLSelectElement>('roll-metre');
    expect(metre.value).toBe('11/16');
    expect([...metre.options].map((option) => option.value)).toEqual(['11/16', ...SKETCH_METRE_CHOICES]);
  });

  it('lists the sketches beside the scores, switched to in the title, each to be edited, read, saved or deleted', async () => {
    const { view, runtime, midi, clock, sketches, files } = createRig();
    await view.initialize();
    const scoresShown = element<HTMLButtonElement>('scores-show-scores');
    const sketchesShown = element<HTMLButtonElement>('scores-show-sketches');
    const ofTheScores = ['scores-tools', 'scores-fresh-row', 'scores-list'];
    const shown = (): boolean[] => ofTheScores.map((id) => !element(id).hidden);

    element<HTMLButtonElement>('focus-scores').click();
    expect([scoresShown.getAttribute('aria-pressed'), sketchesShown.getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    expect(shown().every(Boolean)).toBe(true);
    expect([element('sketches-list').hidden, element('sketches-empty').hidden]).toEqual([true, true]);
    expect(element('sketches-new').hidden).toBe(true);

    sketchesShown.click();
    expect(element('sketches-new').hidden).toBe(false);
    expect([scoresShown.getAttribute('aria-pressed'), sketchesShown.getAttribute('aria-pressed')]).toEqual(['false', 'true']);
    expect(shown().some(Boolean)).toBe(false);
    expect([element('scores-empty').hidden, element('sketches-list').hidden, element('sketches-empty').hidden]).toEqual([
      true,
      false,
      false,
    ]);
    element<HTMLButtonElement>('scores-close').click();

    // Four notes on the beats of the assumed 120, played freely; a sketch of them.
    for (const pitch of [60, 62, 64, 65]) {
      midi.noteOn(pitch, clock.now());
      clock.advance(250);
      midi.noteOff(pitch, clock.now());
      clock.advance(250);
    }
    element<HTMLButtonElement>('focus-keep').click();
    rowButton('takes-list', 'Look at this take').click();
    element<HTMLButtonElement>('roll-edit').click();
    element<HTMLButtonElement>('roll-close').click();
    const sketch = sketches.list()[0];

    // The list it was left on is the one it opens on.
    element<HTMLButtonElement>('focus-scores').click();
    expect(sketchesShown.getAttribute('aria-pressed')).toBe('true');
    expect(element('sketches-empty').hidden).toBe(true);
    expect(element('sketches-list').textContent).toContain(`${sketch?.title ?? ''} · 4 notes`);

    await editTheSketch();
    expect(element('sheet-scores').hidden).toBe(true);
    expect(element('roll-title').textContent).toBe(sketch?.title);
    expect(element('roll-edit').getAttribute('aria-pressed')).toBe('true');
    element<HTMLButtonElement>('roll-close').click();

    element<HTMLButtonElement>('focus-scores').click();
    rowButton('sketches-list', 'Save this sketch as a MIDI file').click();
    expect(files.saved[0]?.fileName).toBe(`${sketch?.title ?? ''}.mid`);
    const saved = readMidiFile(files.saved[0]?.bytes ?? new Uint8Array());
    expect([saved.beats, saved.tempoBpm]).toEqual([4, 120]);

    rowButton('sketches-list', 'Write this sketch down as a score').click();
    await waitFor(() => runtime.controller.openedExercise?.title === sketch?.title);
    expect(element('sheet-scores').hidden).toBe(true);
    const written = runtime.controller.openedExercise;
    const steps = written === null ? [] : buildTimeline(written).steps.filter((step) => step.expectedMidi.length > 0);
    expect(steps.map((step) => step.onsetTicks)).toEqual([0, 1, 2, 3].map((at) => at * Duration.QUARTER.ticks));

    element<HTMLButtonElement>('focus-scores').click();
    rowButton('sketches-list', 'Delete this sketch').click();
    // Music written by hand and kept nowhere else: the word has to be typed.
    expect(element('confirm-text').textContent).toBe(`Delete ${sketch?.title ?? ''}? Type DELETE to confirm.`);
    await confirmDeletion();
    expect(sketches.list()).toHaveLength(1);
    await confirmByTyping();
    expect(sketches.list()).toHaveLength(0);
    expect(element('sketches-empty').hidden).toBe(false);

    // One begun with nothing in it, opened to be written, in common time.
    element<HTMLButtonElement>('sketches-new').click();
    const empty = sketches.list()[0];
    expect(empty?.title).toMatch(/^Sketch, \d\d\.\d\d\.\d{4}$/);
    expect(empty?.noteCount).toBe(0);
    expect(empty?.beats.map((beat) => [beat.atMs, beat.beatsInBar])).toEqual([
      [0, 4],
      [500, 4],
    ]);
    expect(element('sheet-scores').hidden).toBe(true);
    expect(element('roll-title').textContent).toBe(empty?.title);
    expect(element('roll-edit').getAttribute('aria-pressed')).toBe('true');
    expect(view.rollScene?.bars.map((bar) => bar.atMs)).toEqual([0, 2_000, 4_000, 6_000, 8_000, 10_000, 12_000, 14_000, 16_000]);
    element<HTMLButtonElement>('roll-close').click();

    element<HTMLButtonElement>('focus-scores').click();
    scoresShown.click();
    expect(shown().every(Boolean)).toBe(true);
    expect([element('sketches-list').hidden, element('sketches-empty').hidden]).toEqual([true, true]);
    expect(element('sketches-new').hidden).toBe(true);
  });
});
