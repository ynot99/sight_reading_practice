// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  theNotesOnTheClipboard,
  theChangeOnTheClipboard,
  theClipboardTextOfTheChange,
} from '../../src/application/session/RunRoll.js';
import { Duration } from '../../src/domain/model/Duration.js';
import { DYNAMIC_VELOCITY } from '../../src/domain/model/Exercise.js';
import { theKeyChangesOf, type MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { createRig, tapTheDrawing, element, headAt, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the flags over the ruler', () => {
  it('takes the pace of a bar from the beat tapped in the sheet, in the beat the bar is felt in, as far as the field goes', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Tapped',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-mark').click();
    const tap = element<HTMLButtonElement>('roll-mark-tap');
    const tempo = element<HTMLInputElement>('roll-mark-tempo');
    const metre = element<HTMLSelectElement>('roll-mark-metre');
    // A finger: down, then the click its letting go makes, which is not a second tap.
    const tapped = (afterMs: number): void => {
      clock.advance(afterMs);
      tap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
      tap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    };

    expect(tempo.value).toBe('120');
    expect(tap.title).toBe(tap.getAttribute('aria-label'));
    // One tap is no pace yet; a second is.
    tapped(0);
    expect(tempo.value).toBe('120');
    tapped(750);
    expect(tempo.value).toBe('80');
    // Read from the gaps together, one late tap moving it less.
    tapped(750);
    tapped(850);
    expect(tempo.value).toBe(String(Math.round(60_000 / ((750 + 750 + 850) / 3))));
    // After a pause, counted again.
    tapped(3_000);
    tapped(500);
    expect(tempo.value).toBe('120');
    // In 6/8 the beat tapped is a dotted crotchet: a second each is 90 crotchets.
    metre.value = '6/8';
    metre.dispatchEvent(new Event('change'));
    tapped(3_000);
    tapped(1_000);
    expect(tempo.value).toBe('90');
    metre.value = '4/4';
    metre.dispatchEvent(new Event('change'));
    // From the keyboard, a click with no pointer behind it.
    clock.advance(3_000);
    tap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    clock.advance(1_000);
    tap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(tempo.value).toBe('60');
    // No faster or slower than the field takes.
    tapped(3_000);
    tapped(100);
    expect(tempo.value).toBe(tempo.max);
    // In 3/8 the beat tapped is a quaver: two seconds each would be 15 crotchets.
    metre.value = '3/8';
    metre.dispatchEvent(new Event('change'));
    tapped(3_000);
    tapped(1_990);
    expect(tempo.value).toBe(tempo.min);
    metre.value = '4/4';
    metre.dispatchEvent(new Event('change'));
    // Asked for, the bar takes it.
    tapped(3_000);
    tapped(1_000);
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect((view.rollScene?.marks ?? []).map((each) => each.says)).toEqual(['C major 4/4 \u2669=60']);
  });

  it('changes the metre and the pace from the bar the cursor is in, asked in a sheet, and marks it over the bar', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Marked',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const mark = element<HTMLButtonElement>('roll-mark');
    const sheet = element('sheet-roll-mark');
    const metre = element<HTMLSelectElement>('roll-mark-metre');
    const tempo = element<HTMLInputElement>('roll-mark-tempo');
    const remove = element<HTMLButtonElement>('roll-mark-remove');
    const undo = element<HTMLButtonElement>('roll-undo');
    const marks = (): string[] => (view.rollScene?.marks ?? []).map((each) => `${each.after}: ${each.says}`);
    const struck = (): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [Math.round(event.atMs)] : []));
    // A click alone each time, and never the second of two, which writes a note.
    const cursorAt = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
    };
    const asked = (): void => {
      mark.click();
    };

    // There while the sketch is edited; the start marked as it is.
    expect([mark.hidden, mark.dataset['away']]).toEqual([false, undefined]);
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120']);

    // Asked a moment into the third bar: from its first beat, as it is there.
    cursorAt(4_200);
    asked();
    expect(sheet.hidden).toBe(false);
    expect(element('roll-mark-title').textContent).toBe('From bar 3, until the next change');
    expect([metre.value, tempo.value]).toEqual(['4/4', '120']);
    expect(remove.hidden).toBe(true);
    // Nothing changed, nothing done.
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(sheet.hidden).toBe(true);
    expect(undo.dataset['idle']).toBe('true');

    asked();
    metre.value = '3/4';
    tempo.value = '60';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: 3/4 \u2669=60']);
    // Before the bar the notes stay; from it each crotchet is twice as long.
    expect(struck().slice(6, 10)).toEqual([3_000, 3_500, 4_000, 5_000]);
    // One change, put back as one.
    undo.click();
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120']);
    expect(struck().slice(6, 10)).toEqual([3_000, 3_500, 4_000, 4_500]);

    // The metre only, by Enter in the pace; then taken away.
    cursorAt(4_200);
    asked();
    metre.value = '3/4';
    tempo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: 3/4']);
    // The first bar's metre changed from the drawer leaves the change after it.
    const firstMetre = element<HTMLSelectElement>('roll-metre');
    firstMetre.value = '2/4';
    firstMetre.dispatchEvent(new Event('change'));
    expect(marks()).toEqual(['1: C major 2/4 \u2669=120', '5: 3/4']);
    cursorAt(4_200);
    asked();
    expect(element('roll-mark-title').textContent).toBe('From bar 5, until the next change');
    expect(remove.hidden).toBe(false);
    remove.click();
    expect(sheet.hidden).toBe(true);
    expect(marks()).toEqual(['1: C major 2/4 \u2669=120']);

    // Cancelled, nothing changes; and a pace past a metronome's is held to it.
    cursorAt(4_200);
    asked();
    tempo.value = '900';
    element<HTMLButtonElement>('roll-mark-no').click();
    expect(sheet.hidden).toBe(true);
    expect(marks()).toEqual(['1: C major 2/4 \u2669=120']);
    asked();
    tempo.value = '900';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(marks()).toEqual(['1: C major 2/4 \u2669=120', '5: \u2669=400']);
    // A change of pace alone is taken away as well, asked on its beat - the bar's beats come quicker now.
    cursorAt(4_050);
    asked();
    expect(remove.hidden).toBe(false);
    remove.click();
    expect(marks()).toEqual(['1: C major 2/4 \u2669=120']);
  });

  it('changes the key from the bar the cursor is in, marked over the bar, its chords and its keys followed by the cursor', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Keyed',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const tonic = element<HTMLSelectElement>('roll-mark-key');
    const scale = element<HTMLSelectElement>('roll-mark-scale');
    const remove = element<HTMLButtonElement>('roll-mark-remove');
    const marks = (): string[] => (view.rollScene?.marks ?? []).map((each) => `${each.after}: ${each.says}`);
    // A click alone each time, and never the second of two, which writes a note.
    const cursorAt = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
    };
    const change = (pitchClass: string, name: string): void => {
      element<HTMLButtonElement>('roll-mark').click();
      tonic.value = pitchClass;
      scale.value = name;
      element<HTMLButtonElement>('roll-mark-yes').click();
    };
    const firstChord = (): string | null =>
      element('roll-chords-list').querySelector('[data-chord]')?.textContent ?? null;
    const inScale = (midi: number): boolean =>
      element('roll-body').querySelector<HTMLElement>(`.roll__key[data-midi='${String(midi)}']`)?.dataset['inScale'] === 'true';
    element<HTMLButtonElement>('roll-chords-open').click();

    // Asked in the third bar: the key there, in both lists.
    cursorAt(4_200);
    element<HTMLButtonElement>('roll-mark').click();
    expect([tonic.value, scale.value]).toEqual(['0', 'major']);
    // Another scale in the sheet names the tonics as it spells them.
    scale.value = 'minor';
    scale.dispatchEvent(new Event('change'));
    expect(tonic.options[1]?.textContent).toBe('C\u266f');
    element<HTMLButtonElement>('roll-mark-no').click();

    change('7', 'major');
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: G major']);
    // Asked there again, the lists say the key the bar is in now.
    element<HTMLButtonElement>('roll-mark').click();
    expect([tonic.value, scale.value]).toEqual(['7', 'major']);
    element<HTMLButtonElement>('roll-mark-no').click();
    expect(theKeyChangesOf(sketches.find(sketch.id)?.events ?? [])).toEqual([{ atMs: 4_000, fifths: 1, scale: 'major' }]);
    expect(view.rollScene?.scaleSpans.map((span) => span.fromMs)).toEqual([Number.NEGATIVE_INFINITY, 4_000]);
    // The cursor in it: G's chords, and F sharp on the strip rather than F.
    expect(firstChord()).toBe('GI');
    expect([inScale(66), inScale(65)]).toEqual([true, false]);
    // The cursor back in the first bar: C's.
    cursorAt(1_000);
    expect(firstChord()).toBe('CI');
    expect([inScale(66), inScale(65)]).toEqual([false, true]);
    // Carried past the change by a playback, they follow it there; still short of it, they wait.
    vi.useFakeTimers();
    try {
      element<HTMLButtonElement>('roll-play').click();
      const playOn = (ms: number): void => {
        for (let gone = 0; gone < ms; gone += 100) {
          clock.advance(100);
          vi.advanceTimersByTime(100);
        }
      };
      // Nothing marked again on the strip while it stays in one key.
      const marking = new MutationObserver(() => undefined);
      marking.observe(element('roll-body'), { subtree: true, attributeFilter: ['data-in-scale'] });
      playOn(2_800);
      expect([inScale(66), inScale(65), firstChord()]).toEqual([false, true, 'CI']);
      expect(marking.takeRecords()).toEqual([]);
      marking.disconnect();
      playOn(400);
      expect([inScale(66), inScale(65), firstChord()]).toEqual([true, false, 'GI']);
      element<HTMLButtonElement>('roll-stop').click();
    } finally {
      vi.useRealTimers();
    }
    // Put back as one change.
    element<HTMLButtonElement>('roll-undo').click();
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120']);

    // A change taken away where it alone changes there.
    cursorAt(4_200);
    change('7', 'major');
    cursorAt(4_200);
    element<HTMLButtonElement>('roll-mark').click();
    expect(remove.hidden).toBe(false);
    remove.click();
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120']);

    // The first bar's key is the sketch's own: the drawer's lists say it, and
    // a later change to the same key changes nothing any more.
    change('7', 'major');
    cursorAt(200);
    change('7', 'major');
    expect(sketches.find(sketch.id)?.key).toEqual({ fifths: 1, mode: 'major' });
    expect([element<HTMLSelectElement>('roll-key').value, element<HTMLSelectElement>('roll-scale').value]).toEqual(['7', 'major']);
    expect(marks()).toEqual(['1: G major 4/4 \u2669=120']);
    change('2', 'dorian');
    expect(sketches.find(sketch.id)?.key).toEqual({ fifths: 0, mode: 'minor', scale: 'dorian' });
    expect(marks()).toEqual(['1: D dorian 4/4 \u2669=120']);
    // A key spelt its own way stays so where only the metre changes: C sharp, not D flat.
    sketches.changeTheKey(sketch.id, { fifths: 7, mode: 'major' });
    cursorAt(200);
    element<HTMLButtonElement>('roll-mark').click();
    element<HTMLSelectElement>('roll-mark-metre').value = '3/4';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(sketches.find(sketch.id)?.key).toEqual({ fifths: 7, mode: 'major' });
    expect(marks()).toEqual(['1: C\u266f major 3/4 \u2669=120']);
  });

  it('changes the key and the pace from a beat inside a bar, a flag of its own there, and the metre from the bar it is in', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Beats',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const metre = element<HTMLSelectElement>('roll-mark-metre');
    const tempo = element<HTMLInputElement>('roll-mark-tempo');
    const remove = element<HTMLButtonElement>('roll-mark-remove');
    const title = element('roll-mark-title');
    const marks = (): string[] => (view.rollScene?.marks ?? []).map((each) => `${each.after}: ${each.says}`);
    const struck = (): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [Math.round(event.atMs)] : []));
    const askedAt = (ms: number): void => {
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
      element<HTMLButtonElement>('roll-mark').click();
    };

    // On the third bar's first beat, the key; the metre as it always was.
    askedAt(4_200);
    expect(title.textContent).toBe('From bar 3, until the next change');
    expect(metre.dataset['idle']).toBeUndefined();
    element<HTMLSelectElement>('roll-mark-key').value = '7';
    element<HTMLButtonElement>('roll-mark-yes').click();

    // On its third beat, the pace: a flag of its own in the same bar, over no bar line.
    askedAt(5_200);
    expect(title.textContent).toBe('From bar 3, beat 3, until the next change. The score shows a key changed here from the next bar.');
    expect([metre.value, tempo.value, remove.hidden]).toEqual(['4/4', '120', true]);
    expect(metre.dataset['idle']).toBe('true');
    expect(metre.title).toBe('A metre begins a bar: chosen here, it changes from the start of bar 3');
    tempo.value = '60';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: G major', ': \u2669=60']);
    // The beats before it as they were; from it each crotchet twice as long.
    expect(struck().slice(8, 12)).toEqual([4_000, 4_500, 5_000, 6_000]);
    const flags = [...element('roll-body').querySelectorAll<HTMLElement>('.roll__mark')];
    expect(flags.map((flag) => flag.title)).toEqual([
      'Bar 1: C major 4/4 \u2669=120. Tap to choose it, and again to change it.',
      'Bar 3: G major. Tap to choose it, and again to change it.',
      'Bar 3, beat 3: \u2669=60. Tap to choose it, and again to change it.',
    ]);

    // Its key too, on the same beat: still the one flag there. Each tap a
    // little way from the last, or two would be a double tap, which writes a note.
    askedAt(5_450);
    element<HTMLSelectElement>('roll-mark-key').value = '2';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: G major', ': D major \u2669=60']);

    // Taken away there, both go, and the bar's own change stays.
    askedAt(5_150);
    expect(remove.hidden).toBe(false);
    remove.click();
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: G major']);
    expect(struck().slice(8, 12)).toEqual([4_000, 4_500, 5_000, 5_500]);

    // A metre chosen inside a bar is counted from that bar's first beat.
    askedAt(5_400);
    metre.value = '3/4';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: G major 3/4']);
  });

  it('begins a section from a beat in the sheet of a flag, flagged over the ruler and named on the chart, and takes it away', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        // Begun two seconds into the run, click and all: the drawing begins at its first bar.
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: 2_000 + at * 500, midi: 60 + (at % 3) * 4, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 2_000 + at * 500 + 400, midi: 60 + (at % 3) * 4 },
        ]).flat(),
        beats: [2_000, 2_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Parts',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const section = element<HTMLInputElement>('roll-mark-section');
    const remove = element<HTMLButtonElement>('roll-mark-remove');
    const marks = (): string[] => (view.rollScene?.marks ?? []).map((each) => each.says);
    const kept = (): string[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'section' ? [`${String(event.atMs)} ${event.name}`] : []));
    const ask = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
      element<HTMLButtonElement>('roll-mark').click();
    };

    // None yet: the field empty, nothing to take away.
    ask(4_200);
    expect([section.value, remove.hidden]).toEqual(['', true]);
    // Named and Enter pressed: begun on that beat, kept, flagged boxed.
    section.value = ' Chorus ';
    section.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(element('sheet-roll-mark').hidden).toBe(true);
    // On the run's own clock, two seconds on from where it is in the drawing.
    expect(kept()).toEqual(['6000 Chorus']);
    expect(marks()).toContain('[Chorus]');
    // On the chart, over the bar it begins in.
    element<HTMLButtonElement>('roll-chords-open').click();
    element<HTMLButtonElement>('roll-chart-open').click();
    expect(
      [...element('roll-chart').querySelectorAll<HTMLElement>('.roll-chart__bar[data-section]')].map(
        (bar) => `${bar.querySelector('.roll-chart__number')?.textContent ?? ''} ${bar.querySelector('.roll-chart__section')?.textContent ?? ''}`,
      ),
    ).toEqual(['3 Chorus']);
    element<HTMLButtonElement>('roll-chart-open').click();
    element<HTMLButtonElement>('roll-chords-open').click();
    // Asked again: the field says it, and it may be renamed by the button.
    ask(4_200);
    expect([section.value, remove.hidden]).toEqual(['Chorus', false]);
    section.value = 'B';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(kept()).toEqual(['6000 B']);
    // Nothing changed is no change: the same name again keeps the undo where it was.
    const undoBefore = element<HTMLButtonElement>('roll-undo').dataset['idle'];
    ask(4_200);
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBe(undoBefore);
    // Taken away with the change; and put back by undo.
    ask(4_200);
    remove.click();
    expect([kept(), marks().some((mark) => mark.includes('['))]).toEqual([[], false]);
    element<HTMLButtonElement>('roll-undo').click();
    expect(kept()).toEqual(['6000 B']);
    // Emptied in the field, it is taken away too.
    ask(4_200);
    section.value = '  ';
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(kept()).toEqual([]);
  });

  it('copies a section with its flag and pastes it on another beat, and a change pasted with none leaves the one there', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          ...Array.from({ length: 16 }, (_, at) => [
            { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
          ]).flat(),
          { kind: 'section' as const, atMs: 2_000, name: 'Chorus' },
          { kind: 'section' as const, atMs: 6_000, name: 'Bridge' },
          { kind: 'dynamic' as const, atMs: 4_000, level: 'f' as const },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Parts',
      1,
    );
    const written: string[] = [];
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          written.push(text);
          return Promise.resolve();
        },
        readText: (): Promise<string> => Promise.resolve(written.at(-1) ?? ''),
      },
    });
    try {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const body = element('roll-body');
      const sections = (): string[] =>
        (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'section' ? [`${String(event.atMs)} ${event.name}`] : []));
      const across = (ms: number): number =>
        (ms / 1000) * zoom - (Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0);
      const init = { bubbles: true, cancelable: true, pointerId: 83, pointerType: 'mouse', button: 0 };
      const copyTheFlagSaying = (says: string): void => {
        const flag = [...body.querySelectorAll<HTMLElement>('.roll__mark')].find((each) => each.textContent?.includes(says) === true);
        flag?.dispatchEvent(new PointerEvent('pointerdown', init));
        body.dispatchEvent(new PointerEvent('pointerup', init));
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', ctrlKey: true, bubbles: true, cancelable: true }));
      };
      const pasteAt = (ms: number): void => {
        clock.advance(1_000);
        tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(ms), clientY: 20 });
        const pasted = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(pasted, 'clipboardData', {
          value: { getData: (type: string): string => (type === 'text/plain' ? (written.at(-1) ?? '') : '') },
        });
        document.body.dispatchEvent(pasted);
      };

      copyTheFlagSaying('[Chorus]');
      expect(JSON.parse(written.at(-1) ?? '{}')).toMatchObject({ change: { section: 'Chorus' } });
      pasteAt(5_200);
      expect(sections()).toEqual(['2000 Chorus', '5000 Chorus', '6000 Bridge']);
      // The dynamic's flag, copied with no section, pasted where Bridge begins: Bridge stays.
      copyTheFlagSaying(' f');
      expect((JSON.parse(written.at(-1) ?? '{}') as { change?: { section?: string } }).change?.section).toBeUndefined();
      pasteAt(6_200);
      expect(sections()).toEqual(['2000 Chorus', '5000 Chorus', '6000 Bridge']);
    } finally {
      Reflect.deleteProperty(window.navigator, 'clipboard');
    }
  });

  it('marks a dynamic from a beat in the sheet of a flag, prints it in the sketch written down, and copies it with the flag', async () => {
    const { view, sketches, clock, runtime } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Dynamics',
      1,
    );
    const written: string[] = [];
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          written.push(text);
          return Promise.resolve();
        },
        readText: (): Promise<string> => Promise.resolve(written.at(-1) ?? ''),
      },
    });
    try {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const body = element('roll-body');
      const dynamic = element<HTMLSelectElement>('roll-mark-dynamic');
      const remove = element<HTMLButtonElement>('roll-mark-remove');
      const marks = (): string[] => (view.rollScene?.marks ?? []).map((each) => `${each.after}: ${each.says}`);
      const marked = (): string[] =>
        (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'dynamic' ? [`${String(event.atMs)} ${event.level}`] : []));
      const across = (ms: number): number =>
        (ms / 1000) * zoom - (Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0);
      const cursorAt = (ms: number): void => {
        clock.advance(1_000);
        tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(ms), clientY: 20 });
      };
      const ask = (ms: number): void => {
        cursorAt(ms);
        element<HTMLButtonElement>('roll-mark').click();
      };
      const yes = (): void => {
        element<HTMLButtonElement>('roll-mark-yes').click();
      };
      const key = (init: KeyboardEventInit): void => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      };

      // Marked nowhere yet: the list says none, on any beat.
      ask(4_200);
      expect([dynamic.value, [...dynamic.options].map((option) => option.value)]).toEqual([
        '',
        ['', 'pp', 'p', 'mp', 'mf', 'f', 'ff'],
      ]);
      // Forte from the third bar's first beat, marked on its flag.
      dynamic.value = 'f';
      yes();
      expect(marked()).toEqual(['4000 f']);
      expect(marks()).toEqual(['1: C major 4/4 ♩=120', '3: f']);
      // Further on it is in forte, marked there by nothing to take away.
      ask(6_200);
      expect([dynamic.value, remove.hidden]).toEqual(['f', true]);
      element<HTMLButtonElement>('roll-mark-no').click();
      // On the first beat, piano, beside the sketch's own key, metre and pace.
      ask(100);
      expect([dynamic.value, remove.hidden]).toEqual(['', true]);
      dynamic.value = 'p';
      yes();
      expect(marks()).toEqual(['1: C major 4/4 ♩=120 p', '3: f']);
      // Taken away on the first beat by its button, which has nothing else to give back there.
      ask(100);
      expect(remove.hidden).toBe(false);
      remove.click();
      expect(marked()).toEqual(['4000 f']);
      // And by none in the list, on the third bar.
      ask(4_200);
      expect(remove.hidden).toBe(false);
      dynamic.value = '';
      yes();
      expect(marked()).toEqual([]);
      // Each one change, put back as one.
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      expect(marked()).toEqual(['4000 f']);
      // Its button there gives the beat back what the beat before it is in: none.
      ask(4_200);
      remove.click();
      expect(marked()).toEqual([]);
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      expect(marked()).toEqual(['4000 f']);

      // Copied with its flag and pasted on another beat: forte there too.
      const flag = [...body.querySelectorAll<HTMLElement>('.roll__mark')].find((each) => each.textContent === '3 f');
      const init = { bubbles: true, cancelable: true, pointerId: 82, pointerType: 'mouse', button: 0 };
      flag?.dispatchEvent(new PointerEvent('pointerdown', init));
      body.dispatchEvent(new PointerEvent('pointerup', init));
      key({ key: 'c', code: 'KeyC', ctrlKey: true });
      expect(JSON.parse(written.at(-1) ?? '{}')).toMatchObject({ change: { dynamic: 'f' } });
      // Piano in between, so forte pasted after it is a change again.
      ask(5_200);
      dynamic.value = 'p';
      yes();
      cursorAt(7_200);
      const pasted = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(pasted, 'clipboardData', {
        value: { getData: (type: string): string => (type === 'text/plain' ? (written.at(-1) ?? '') : '') },
      });
      document.body.dispatchEvent(pasted);
      expect(marked()).toEqual(['4000 f', '5000 p', '7000 f']);
      // A flag of another change, on a beat only in the dynamic before it,
      // is copied without one.
      ask(6_200);
      element<HTMLSelectElement>('roll-mark-key').value = '7';
      yes();
      const keyFlag = [...body.querySelectorAll<HTMLElement>('.roll__mark')].find((each) => each.textContent === '4 G major');
      keyFlag?.dispatchEvent(new PointerEvent('pointerdown', init));
      body.dispatchEvent(new PointerEvent('pointerup', init));
      key({ key: 'c', code: 'KeyC', ctrlKey: true });
      expect((JSON.parse(written.at(-1) ?? '{}') as { change?: object }).change).toEqual({ key: { fifths: 1, scale: 'major' } });
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });

      // Shut, the page it is written down on prints them on their beats.
      const before = runtime.controller.openedExercise;
      element<HTMLButtonElement>('roll-close').click();
      await vi.waitFor(() => {
        expect(runtime.controller.openedExercise).not.toBe(before);
      });
      expect(
        runtime.controller.openedExercise?.dynamicMarks.map(({ measureIndex, offsetTicks, level }) => [measureIndex, offsetTicks / Duration.QUARTER.ticks, level]),
      ).toEqual([
        [2, 0, 'f'],
        [2, 2, 'p'],
        [3, 2, 'f'],
      ]);
    } finally {
      Reflect.deleteProperty(window.navigator, 'clipboard');
    }
  });

  it("asks about the beat under two taps on the ruler of a sketch being edited, as the flag's button does", async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: Array.from({ length: 12 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Ruled',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const sheet = element('sheet-roll-mark');
    const across = (ms: number): number =>
      (ms / 1000) * zoom - (Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0);
    const onTheRuler = (ms: number, afterMs: number): void => {
      clock.advance(afterMs);
      body.querySelector('.roll__ruler')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: across(ms), clientY: 5 }));
    };

    // One puts the marker on the beat, and asks nothing.
    onTheRuler(4_620, 1_000);
    expect(headAt(body)).toBe('4.500');
    expect(sheet.hidden).toBe(true);
    // The second, soon after, asks about that beat.
    onTheRuler(4_620, 100);
    expect(sheet.hidden).toBe(false);
    expect(element('roll-mark-title').textContent).toBe('From bar 3, beat 2, until the next change. The score shows a key changed here from the next bar.');
    element<HTMLButtonElement>('roll-mark-no').click();
    // Two a second apart are two taps.
    onTheRuler(2_100, 1_000);
    onTheRuler(2_100, 1_000);
    expect([headAt(body), sheet.hidden]).toEqual(['2.000', true]);
    // Listening, nothing to ask.
    element<HTMLButtonElement>('roll-edit').click();
    onTheRuler(2_100, 1_000);
    onTheRuler(2_100, 100);
    expect(sheet.hidden).toBe(true);
  });

  it('puts an empty bar in before the bar of the beat asked about, as one change, and none before the first', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          ...Array.from({ length: 12 }, (_, at) => [
            { kind: 'noteOn' as const, atMs: at * 500, midi: 60 + at, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 + at },
          ]).flat(),
          { kind: 'dynamic' as const, atMs: 4_000, level: 'f' as const },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Room',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const insert = element<HTMLButtonElement>('roll-mark-insert');
    const struck = (): number[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' || event.kind === 'dynamic' ? [event.atMs] : []));
    const across = (ms: number): number =>
      (ms / 1000) * zoom - (Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0);
    const ask = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(ms), clientY: 20 });
      element<HTMLButtonElement>('roll-mark').click();
    };
    const was = struck();

    // Before the first bar: dimmed, saying why, and nothing done.
    ask(1_200);
    expect([insert.dataset['idle'], insert.title]).toEqual([
      'true',
      'A sketch begins at the bar its first note is in: there is no bar before it to put an empty one after',
    ]);
    insert.click();
    expect(struck()).toEqual(was);
    expect(element('sheet-roll-mark').hidden).toBe(true);
    // Asked on the third bar's second beat: before the third bar.
    ask(4_600);
    expect([insert.dataset['idle'], insert.title]).toEqual([
      undefined,
      'Insert an empty bar before bar 3, moving everything from it on by a bar',
    ]);
    insert.click();
    expect(element('sheet-roll-mark').hidden).toBe(true);
    expect(struck()).toEqual([...was.slice(0, 8), ...was.slice(8).map((atMs) => atMs + 2_000)].sort((one, other) => one - other));
    // One change, put back as one.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', code: 'KeyZ', ctrlKey: true }));
    expect(struck()).toEqual(was);
  });

  it('deletes the bar of the beat asked about and everything in it, as one change, and not a bar every note is in', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          ...Array.from({ length: 12 }, (_, at) => [
            { kind: 'noteOn' as const, atMs: at * 500, midi: 60 + at, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 + at },
          ]).flat(),
          { kind: 'dynamic' as const, atMs: 4_000, level: 'f' as const },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Fewer',
      1,
    );
    sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 1_500, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'One bar',
      2,
    );
    const edit = async (name: string): Promise<void> => {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch(
        [...element('sketches-list').querySelectorAll('li')]
          .find((row) => row.textContent?.includes(name) === true)
          ?.querySelector<HTMLButtonElement>('button[title="Edit this sketch"]'),
      );
    };
    await edit('Fewer');
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const remove = element<HTMLButtonElement>('roll-mark-delete-bar');
    const struck = (id: string): number[] =>
      (sketches.find(id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' || event.kind === 'dynamic' ? [event.atMs] : []));
    const across = (ms: number): number =>
      (ms / 1000) * zoom - (Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0);
    const ask = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(ms), clientY: 20 });
      element<HTMLButtonElement>('roll-mark').click();
    };
    const was = struck(sketch.id);

    // Asked on the second bar's second beat: that bar, the forte after it from where it began.
    ask(2_600);
    expect([remove.dataset['idle'], remove.title]).toEqual([
      undefined,
      'Delete bar 2 and everything in it, moving everything after it back by a bar',
    ]);
    remove.click();
    expect(element('sheet-roll-mark').hidden).toBe(true);
    expect(struck(sketch.id)).toEqual(
      was.flatMap((atMs) => (atMs < 2_000 ? [atMs] : atMs >= 4_000 ? [atMs - 2_000] : [])).sort((one, other) => one - other),
    );
    // One change, put back as one.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', code: 'KeyZ', ctrlKey: true }));
    expect(struck(sketch.id)).toEqual(was);

    // A sketch whose every note is in the bar: dimmed, saying why, and nothing done.
    element<HTMLButtonElement>('roll-close').click();
    await edit('One bar');
    const alone = sketches.list().find((each) => each.title === 'One bar')?.id ?? '';
    ask(600);
    expect([remove.dataset['idle'], remove.title]).toEqual(['true', 'Every note of the sketch is in this bar: deleting it would leave none']);
    remove.click();
    expect(struck(alone)).toEqual([0]);
    expect(element('sheet-roll-mark').hidden).toBe(true);
  });

  it('reaches a dynamic gradually from the one marked before, says so on its flag, copies it so, and prints a hairpin', async () => {
    const { view, sketches, clock, runtime } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Swelling',
      1,
    );
    const written: string[] = [];
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          written.push(text);
          return Promise.resolve();
        },
        readText: (): Promise<string> => Promise.resolve(written.at(-1) ?? ''),
      },
    });
    try {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const body = element('roll-body');
      const dynamic = element<HTMLSelectElement>('roll-mark-dynamic');
      const reached = element<HTMLSelectElement>('roll-mark-reached');
      const marks = (): string[] => (view.rollScene?.marks ?? []).map((each) => `${each.after}: ${each.says}`);
      const marked = (): string[] =>
        (sketches.find(sketch.id)?.events ?? []).flatMap((event) =>
          event.kind === 'dynamic' ? [`${String(event.atMs)} ${event.level}${event.gradually === true ? ' gradually' : ''}`] : [],
        );
      const across = (ms: number): number =>
        (ms / 1000) * zoom - (Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0);
      const ask = (ms: number): void => {
        clock.advance(1_000);
        tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(ms), clientY: 20 });
        element<HTMLButtonElement>('roll-mark').click();
      };
      const choose = (level: string): void => {
        dynamic.value = level;
        dynamic.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const yes = (): void => {
        element<HTMLButtonElement>('roll-mark-yes').click();
      };
      const idle = (): [boolean, string] => [reached.dataset['idle'] === 'true', reached.title];
      const key = (init: KeyboardEventInit): void => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      };

      // Nothing marked before the first beat to come from: at once, and dimmed saying why.
      ask(100);
      expect([reached.value, [...reached.options].map((option) => option.label)]).toEqual(['at once', ['at once', 'gradually']]);
      expect(idle()).toEqual([true, 'Nothing is marked before this beat to come from gradually: the dynamic is reached at once']);
      choose('p');
      reached.value = 'gradually';
      yes();
      expect(marked()).toEqual(['0 p']);
      // On the third bar, in piano already: no change, and undoing undoes the piano before it.
      ask(4_200);
      expect([reached.value, [...reached.options].map((option) => option.label)]).toEqual(['at once', ['already', 'held to here']]);
      expect(idle()[0]).toBe(false);
      yes();
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      expect(marked()).toEqual([]);
      ask(100);
      choose('p');
      yes();
      ask(4_200);
      choose('f');
      expect(idle()).toEqual([false, 'Whether f is reached at once here, or gradually from p']);
      reached.value = 'gradually';
      yes();
      expect(marked()).toEqual(['0 p', '4000 f gradually']);
      expect(marks()).toEqual(['1: C major 4/4 ♩=120 p', '3: < f']);
      // Asked again, the sheet says so; further on, at once, which it is only in.
      ask(4_200);
      expect([dynamic.value, reached.value]).toEqual(['f', 'gradually']);
      element<HTMLButtonElement>('roll-mark-no').click();
      ask(6_200);
      expect([dynamic.value, reached.value]).toEqual(['f', 'at once']);
      element<HTMLButtonElement>('roll-mark-no').click();
      // Only how it is reached changed is a change, put back as one.
      ask(4_200);
      reached.value = 'at once';
      yes();
      expect(marks()).toEqual(['1: C major 4/4 ♩=120 p', '3: f']);
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      expect(marks()).toEqual(['1: C major 4/4 ♩=120 p', '3: < f']);

      // Copied so, and pasted after a forte: softer gradually from it.
      const flag = [...body.querySelectorAll<HTMLElement>('.roll__mark')].find((each) => each.textContent === '3 < f');
      const init = { bubbles: true, cancelable: true, pointerId: 83, pointerType: 'mouse', button: 0 };
      flag?.dispatchEvent(new PointerEvent('pointerdown', init));
      body.dispatchEvent(new PointerEvent('pointerup', init));
      key({ key: 'c', code: 'KeyC', ctrlKey: true });
      expect((JSON.parse(written.at(-1) ?? '{}') as { change?: object }).change).toEqual({ dynamic: 'f', gradually: true });
      ask(5_200);
      choose('ff');
      yes();
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(7_200), clientY: 20 });
      const pasted = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(pasted, 'clipboardData', {
        value: { getData: (type: string): string => (type === 'text/plain' ? (written.at(-1) ?? '') : '') },
      });
      document.body.dispatchEvent(pasted);
      expect(marked()).toEqual(['0 p', '4000 f gradually', '5000 ff', '7000 f gradually']);
      expect(marks()).toEqual(['1: C major 4/4 ♩=120 p', '3: < f', ': ff', ': > f']);

      // Shut, the page it is written down on has each a hairpin from the dynamic before it.
      const before = runtime.controller.openedExercise;
      element<HTMLButtonElement>('roll-close').click();
      await vi.waitFor(() => {
        expect(runtime.controller.openedExercise).not.toBe(before);
      });
      expect(
        runtime.controller.openedExercise?.hairpins.map(({ measureIndex, offsetTicks, kind, untilMeasureIndex, untilOffsetTicks }) => [
          measureIndex,
          offsetTicks / Duration.QUARTER.ticks,
          kind,
          untilMeasureIndex,
          untilOffsetTicks / Duration.QUARTER.ticks,
        ]),
      ).toEqual([
        [0, 0, 'crescendo', 2, 0],
        [2, 2, 'diminuendo', 3, 2],
      ]);
    } finally {
      Reflect.deleteProperty(window.navigator, 'clipboard');
    }
  });

  it('holds the dynamic before to a beat, for the next to be reached gradually from there: said on a flag, copied, and taken away as one', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'dynamic', atMs: 0, level: 'p' },
          ...Array.from({ length: 16 }, (_, at): MidiFileEvent[] => [
            ...(at === 12 ? [{ kind: 'dynamic' as const, atMs: 6_000, level: 'f' as const, gradually: true as const }] : []),
            { kind: 'noteOn', atMs: at * 500, midi: 60, velocity: 0.5, loudness: { level: null, shade: 0 } },
            { kind: 'noteOff', atMs: at * 500 + 400, midi: 60 },
          ]).flat(),
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Holding',
      1,
    );
    const written: string[] = [];
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          written.push(text);
          return Promise.resolve();
        },
        readText: (): Promise<string> => Promise.resolve(written.at(-1) ?? ''),
      },
    });
    try {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const body = element('roll-body');
      const dynamic = element<HTMLSelectElement>('roll-mark-dynamic');
      const reached = element<HTMLSelectElement>('roll-mark-reached');
      const remove = element<HTMLButtonElement>('roll-mark-remove');
      const events = (): readonly MidiFileEvent[] => sketches.find(sketch.id)?.events ?? [];
      const marks = (): string[] => (view.rollScene?.marks ?? []).map((each) => `${each.after}: ${each.says}`);
      const heldTo = (): number[] => events().flatMap((event) => (event.kind === 'dynamicHeld' ? [event.atMs] : []));
      const softest = DYNAMIC_VELOCITY.p;
      /** The notes louder than piano, by when they are struck. */
      const louder = (): number[] => events().flatMap((event) => (event.kind === 'noteOn' && event.velocity > softest + 0.001 ? [event.atMs] : []));
      const across = (ms: number): number =>
        (ms / 1000) * zoom - (Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0);
      const putTheCursorOn = (ms: number): void => {
        clock.advance(1_000);
        tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(ms), clientY: 20 });
      };
      const ask = (ms: number): void => {
        putTheCursorOn(ms);
        element<HTMLButtonElement>('roll-mark').click();
      };
      const choose = (level: string): void => {
        dynamic.value = level;
        dynamic.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const yes = (): void => {
        element<HTMLButtonElement>('roll-mark-yes').click();
      };
      const key = (init: KeyboardEventInit): void => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      };

      // On its way from the beginning, until piano is held to the third bar.
      expect(louder()[0]).toBe(500);
      ask(4_200);
      expect([dynamic.value, reached.value, remove.hidden]).toEqual(['p', 'at once', true]);
      reached.value = 'held';
      yes();
      expect([heldTo(), louder()[0]]).toEqual([[4_000], 4_500]);
      expect(marks()).toEqual(['1: C major 4/4 ♩=120 p', '3: p', '4: < f']);

      // Asked again it says so, and may be taken away; nothing changed, nothing is.
      ask(4_200);
      expect([dynamic.value, reached.value, remove.hidden]).toEqual(['p', 'held', false]);
      // Another dynamic is not held, and the way it is reached is asked afresh; none is reached no way at all.
      choose('mf');
      expect([reached.value, [...reached.options].map((option) => option.label)]).toEqual(['at once', ['at once', 'gradually']]);
      choose('');
      expect([reached.dataset['idle'], reached.title]).toEqual(['true', 'With none marked here, the music stays in p']);
      choose('p');
      reached.value = 'held';
      yes();
      remove.click();
      expect(heldTo()).toEqual([4_000]);
      ask(4_200);
      remove.click();
      expect([heldTo(), louder()[0]]).toEqual([[], 500]);
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      expect(heldTo()).toEqual([4_000]);
      // The key alone changed on its beat, it is held there still.
      ask(4_200);
      element<HTMLSelectElement>('roll-mark-key').value = '7';
      yes();
      expect([heldTo(), marks()[1]]).toEqual([[4_000], '3: G major p']);
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });

      // Its flag cut, and pasted a bar earlier: the dynamic there is held, whichever it is.
      const flag = [...body.querySelectorAll<HTMLElement>('.roll__mark')].find((each) => each.textContent === '3 p');
      const init = { bubbles: true, cancelable: true, pointerId: 84, pointerType: 'mouse', button: 0 };
      flag?.dispatchEvent(new PointerEvent('pointerdown', init));
      body.dispatchEvent(new PointerEvent('pointerup', init));
      key({ key: 'x', code: 'KeyX', ctrlKey: true });
      expect((JSON.parse(written.at(-1) ?? '{}') as { change?: object }).change).toEqual({ held: true });
      expect(heldTo()).toEqual([]);
      const paste = (ms: number): void => {
        putTheCursorOn(ms);
        const pasted = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(pasted, 'clipboardData', {
          value: { getData: (type: string): string => (type === 'text/plain' ? (written.at(-1) ?? '') : '') },
        });
        document.body.dispatchEvent(pasted);
      };
      paste(2_200);
      expect([heldTo(), louder()[0]]).toEqual([[2_000], 2_500]);
      // On the first beat there is none before to hold: the one marked there stays.
      paste(100);
      expect([heldTo(), marks()[0]]).toEqual([[2_000], '1: C major 4/4 ♩=120 p']);
      // A key pasted where it is held leaves it held.
      written.push(theClipboardTextOfTheChange({ key: { fifths: 1, scale: 'major' } }));
      paste(2_200);
      expect([heldTo(), marks()[1]]).toEqual([[2_000], '2: G major p']);
      // Forte reached gradually, pasted into forte, is no change: undoing undoes the key.
      written.push(theClipboardTextOfTheChange({ dynamic: 'f', gradually: true }));
      paste(7_200);
      key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      expect(marks()).toEqual(['1: C major 4/4 ♩=120 p', '2: p', '4: < f']);
      // Pasted where another dynamic is marked, in its place: there is nothing left to grow to.
      written.push(theClipboardTextOfTheChange({ held: true }));
      paste(6_200);
      expect([heldTo(), louder()]).toEqual([[2_000, 6_000], []]);
    } finally {
      Reflect.deleteProperty(window.navigator, 'clipboard');
    }
  });

  it('copies and cuts a flag by the keys or its buttons, and pastes what it changes on the beat the cursor is on', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Copied',
      1,
    );
    const written: string[] = [];
    let readBack = (): Promise<string> => Promise.resolve(written.at(-1) ?? '');
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          written.push(text);
          return Promise.resolve();
        },
        readText: (): Promise<string> => readBack(),
      },
    });
    try {
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
      const body = element('roll-body');
      const marks = (): string[] => (view.rollScene?.marks ?? []).map((each) => `${each.after}: ${each.says}`);
      const flag = (text: string): HTMLElement | undefined =>
        [...body.querySelectorAll<HTMLElement>('.roll__mark')].find((each) => each.textContent === text);
      const pressed = (): (string | null)[] =>
        [...body.querySelectorAll<HTMLElement>('.roll__mark')].filter((each) => each.getAttribute('aria-pressed') === 'true').map((each) => each.textContent);
      // Pressed and let go, as a real press is: a press never let go of is a
      // finger still down. Let go of over the drawing, which a flag chosen
      // has drawn afresh under the pointer.
      const pressAndLetGo = (on: Element | null | undefined): void => {
        const init = { bubbles: true, cancelable: true, pointerId: 81, pointerType: 'mouse', button: 0 };
        on?.dispatchEvent(new PointerEvent('pointerdown', init));
        body.dispatchEvent(new PointerEvent('pointerup', init));
      };
      const press = (text: string): void => {
        pressAndLetGo(flag(text));
      };
      const tool = (name: string): HTMLButtonElement | null => body.querySelector<HTMLButtonElement>(`.roll__mark-tools .roll__mark-${name}`);
      const key = (init: KeyboardEventInit): KeyboardEvent => {
        const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
        document.body.dispatchEvent(event);
        return event;
      };
      const pasteEvent = (text: string): Event => {
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', {
          value: { getData: (type: string): string => (type === 'text/plain' ? text : '') },
        });
        document.body.dispatchEvent(event);
        return event;
      };
      // The drawing follows the cursor across, so a tap is aimed where it is scrolled to.
      const across = (ms: number): number =>
        (ms / 1000) * zoom - (Number.parseFloat(body.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0') || 0);
      const cursorAt = (ms: number): void => {
        tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(ms), clientY: 20 });
      };
      // And down, to the row of middle C, which every note is on.
      const onTheNoteAt = (ms: number): void => {
        const scrolledDown =
          Number.parseFloat(body.querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0') || 0;
        const highest = view.rollScene?.highest ?? 0;
        tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: across(ms), clientY: (highest - 60 + 0.5) * 13 - scrolledDown });
      };
      const chosenNotes = (): number[] => (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
      const undo = (): void => {
        key({ key: 'z', code: 'KeyZ', ctrlKey: true });
      };

      // The third bar in G major and 3/4.
      cursorAt(4_200);
      element<HTMLButtonElement>('roll-mark').click();
      element<HTMLSelectElement>('roll-mark-key').value = '7';
      element<HTMLSelectElement>('roll-mark-metre').value = '3/4';
      element<HTMLButtonElement>('roll-mark-yes').click();
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: G major 3/4']);

      // A note chosen, then the flag: the note let go of; and back.
      onTheNoteAt(100);
      expect(chosenNotes()).toEqual([0]);
      press('3 G major 3/4');
      expect([pressed(), chosenNotes()]).toEqual([['3 G major 3/4'], []]);
      onTheNoteAt(600);
      expect([pressed(), chosenNotes()]).toEqual([[], [500]]);

      // Ctrl+C copies what the flag changes, and nothing it does not: no pace.
      press('3 G major 3/4');
      expect(key({ key: 'c', code: 'KeyC', ctrlKey: true }).defaultPrevented).toBe(true);
      expect(written.map((text) => theChangeOnTheClipboard(text))).toEqual([
        { key: { fifths: 1, scale: 'major' }, metre: { beatsInBar: 3, beatType: 4 } },
      ]);
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: G major 3/4']);
      expect(tool('copy')?.title).toBe('Copy the change at bar 3, to paste where the cursor is');
      expect(tool('cut')?.title).toBe('Cut the change at bar 3, to paste where the cursor is');

      // Pasted on the second bar: the change there, the third bar's now nothing new; the pasted flag chosen.
      cursorAt(2_100);
      expect(pasteEvent(written[0] ?? '').defaultPrevented).toBe(true);
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '2: G major 3/4']);
      expect(pressed()).toEqual(['2 G major 3/4']);
      // One change, put back as one.
      undo();
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: G major 3/4']);

      // Pasted on a beat inside a bar: the key from that beat, the metre from its bar.
      cursorAt(1_000);
      pasteEvent(written[0] ?? '');
      expect(marks()).toEqual(['1: C major 3/4 \u2669=120', ': G major']);
      undo();

      // Ctrl+X copies it and takes it away. The drawer's button pastes what
      // the clipboard holds, before what was copied here.
      press('3 G major 3/4');
      expect(key({ key: 'x', code: 'KeyX', metaKey: true }).defaultPrevented).toBe(true);
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120']);
      expect(theChangeOnTheClipboard(written.at(-1) ?? '')).toEqual({ key: { fifths: 1, scale: 'major' }, metre: { beatsInBar: 3, beatType: 4 } });
      readBack = (): Promise<string> => Promise.resolve(theClipboardTextOfTheChange({ key: { fifths: 2, scale: 'major' } }));
      cursorAt(6_100);
      element<HTMLButtonElement>('roll-chords-open').click();
      const pasteButton = element<HTMLButtonElement>('roll-paste');
      const pasted = async (): Promise<void> => {
        pasteButton.click();
        await Promise.resolve();
        await Promise.resolve();
      };
      await pasted();
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '4: D major']);

      // Its buttons: the copy copies, and the cut takes away. Copied after
      // notes were, and with something else on the clipboard, the button
      // pastes it rather than the notes.
      onTheNoteAt(1_100);
      key({ key: 'c', code: 'KeyC', ctrlKey: true });
      expect(theNotesOnTheClipboard(written.at(-1) ?? '')).toHaveLength(1);
      press('4 D major');
      pressAndLetGo(tool('copy'));
      expect(theChangeOnTheClipboard(written.at(-1) ?? '')).toEqual({ key: { fifths: 2, scale: 'major' } });
      expect(marks()).toHaveLength(2);
      pressAndLetGo(tool('cut'));
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120']);
      readBack = (): Promise<string> => Promise.resolve('G major');
      cursorAt(4_100);
      const notesStruck = (): number => (sketches.find(sketch.id)?.events ?? []).filter((event) => event.kind === 'noteOn').length;
      const notesBefore = notesStruck();
      await pasted();
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: D major']);
      expect(notesStruck()).toBe(notesBefore);

      // Only what a flag changes is copied: a scale alone, on the signature
      // of the bar before, is still a change of key; and a pace alone.
      cursorAt(6_100);
      element<HTMLButtonElement>('roll-mark').click();
      element<HTMLSelectElement>('roll-mark-key').value = '11';
      element<HTMLSelectElement>('roll-mark-scale').value = 'minor';
      element<HTMLButtonElement>('roll-mark-yes').click();
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: D major', '4: B minor']);
      press('4 B minor');
      key({ key: 'c', code: 'KeyC', ctrlKey: true });
      expect(theChangeOnTheClipboard(written.at(-1) ?? '')).toEqual({ key: { fifths: 2, scale: 'minor' } });
      undo();
      cursorAt(6_200);
      element<HTMLButtonElement>('roll-mark').click();
      element<HTMLInputElement>('roll-mark-tempo').value = '90';
      element<HTMLButtonElement>('roll-mark-yes').click();
      press('4 \u2669=90');
      key({ key: 'c', code: 'KeyC', ctrlKey: true });
      expect(theChangeOnTheClipboard(written.at(-1) ?? '')).toEqual({ crotchetsPerMinute: 90 });
      undo();
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: D major']);

      // The first flag is copied whole, and cut never: Ctrl+X and its dimmed button leave it.
      press('1 C major 4/4 \u2669=120');
      key({ key: 'c', code: 'KeyC', ctrlKey: true });
      expect(theChangeOnTheClipboard(written.at(-1) ?? '')).toEqual({
        key: { fifths: 0, scale: 'major' },
        metre: { beatsInBar: 4, beatType: 4 },
        crotchetsPerMinute: 120,
      });
      const copies = written.length;
      key({ key: 'x', code: 'KeyX', ctrlKey: true });
      expect(tool('cut')?.dataset['idle']).toBe('true');
      pressAndLetGo(tool('cut'));
      expect([written.length, marks()]).toEqual([copies, ['1: C major 4/4 \u2669=120', '3: D major']]);

      // With no clipboard to cut to, a cut takes nothing away - but what it
      // copied here is there for the paste button, which says so.
      Reflect.deleteProperty(window.navigator, 'clipboard');
      press('3 D major');
      key({ key: 'x', code: 'KeyX', ctrlKey: true });
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: D major']);
      expect(pasteButton.dataset['idle']).toBeUndefined();

      // A change on the clipboard is not pasted onto a sketch only listened to.
      element<HTMLButtonElement>('roll-edit').click();
      cursorAt(6_300);
      expect(pasteEvent(written[0] ?? '').defaultPrevented).toBe(false);
      expect(marks()).toEqual(['1: C major 4/4 \u2669=120', '3: D major']);
    } finally {
      Reflect.deleteProperty(window.navigator, 'clipboard');
    }
  });

  it('chooses a flag over the ruler by a tap, changes it by a second or the pencil under it, and takes it away by the bin or Delete', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: Array.from({ length: 16 }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 },
        ]).flat(),
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Flagged',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const body = element('roll-body');
    const flags = (): HTMLButtonElement[] => [...body.querySelectorAll<HTMLButtonElement>('.roll__mark')];
    const pressed = (): (string | null)[] => flags().map((flag) => flag.getAttribute('aria-pressed'));
    const tools = (): HTMLElement | null => body.querySelector<HTMLElement>('.roll__mark-tools');
    const bin = (): HTMLButtonElement | null => body.querySelector<HTMLButtonElement>('.roll__mark-delete');
    const sheet = element('sheet-roll-mark');
    const key = (init: KeyboardEventInit): void => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    };
    // A change of key at the third bar, asked from the cursor there.
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 4.2 * zoom, clientY: 20 });
    element<HTMLButtonElement>('roll-mark').click();
    element<HTMLSelectElement>('roll-mark-key').value = '7';
    element<HTMLButtonElement>('roll-mark-yes').click();

    // A flag over each bar that changes, naming the bar, none chosen;
    // placed at its moment, and zoomed and scrolled as the heads are.
    expect(flags().map((flag) => flag.textContent)).toEqual(['1 C major 4/4 \u2669=120', '3 G major']);
    expect(flags().map((flag) => flag.style.getPropertyValue('--roll-at'))).toEqual(['0.000', '4.000']);
    const together = body.querySelector<HTMLElement>('.roll__marks');
    const head = body.querySelector<HTMLElement>('.roll__head-mark');
    expect(together?.style.getPropertyValue('--roll-second')).toBe(`${String(zoom)}px`);
    expect(together?.style.getPropertyValue('--roll-x')).toBe(head?.style.getPropertyValue('--roll-x'));
    expect(together?.style.getPropertyValue('--roll-x')).not.toBe('');
    expect(pressed()).toEqual(['false', 'false']);
    expect(tools()?.hidden).toBe(true);

    // Pressed with a finger: chosen as it goes down - the drawing would take
    // the pointer for a drag, and the click with it - and the click after
    // it is not a second tap.
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 1.2 * zoom, clientY: 20 });
    flags()[1]?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 81, pointerType: 'touch', button: 0 }));
    expect(pressed()).toEqual(['false', 'true']);
    flags()[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(sheet.hidden).toBe(true);
    expect(pressed()).toEqual(['false', 'true']);
    expect(tools()?.hidden).toBe(false);
    expect(tools()?.style.getPropertyValue('--roll-at')).toBe('4.000');
    expect(flags()[1]?.title).toBe('Bar 3: G major. Tap to choose it, and again to change it.');
    expect(bin()?.dataset['idle']).toBeUndefined();
    expect(bin()?.title).toBe('Take the change at bar 3 away');
    element<HTMLButtonElement>('roll-mark').click();
    expect(element('roll-mark-title').textContent).toBe('From bar 3, until the next change');
    element<HTMLButtonElement>('roll-mark-no').click();
    // Still chosen when the drawing is drawn again.
    element<HTMLInputElement>('roll-slips').dispatchEvent(new Event('change'));
    expect(pressed()).toEqual(['false', 'true']);
    expect(tools()?.hidden).toBe(false);
    // Tapped again: asked about in the sheet; so is the pencil.
    flags()[1]?.click();
    expect(sheet.hidden).toBe(false);
    expect(element('roll-mark-title').textContent).toBe('From bar 3, until the next change');
    element<HTMLButtonElement>('roll-mark-no').click();
    body.querySelector<HTMLButtonElement>('.roll__mark-change')?.click();
    expect(sheet.hidden).toBe(false);
    element<HTMLButtonElement>('roll-mark-no').click();

    // The bin takes it away, and nothing is chosen any more.
    bin()?.click();
    expect(flags().map((flag) => flag.textContent)).toEqual(['1 C major 4/4 \u2669=120']);
    expect(tools()?.hidden).toBe(true);
    // Put back, chosen again, and Delete takes it away; Escape lets go of it first.
    element<HTMLButtonElement>('roll-undo').click();
    flags()[1]?.click();
    key({ key: 'Escape' });
    expect(pressed()).toEqual(['false', 'false']);
    expect(element('sheet-roll').hidden).toBe(false);
    flags()[1]?.click();
    key({ key: 'Delete' });
    expect(flags()).toHaveLength(1);

    // The first bar's flag is chosen, but its bin is dimmed with the reason, and takes nothing.
    element<HTMLButtonElement>('roll-undo').click();
    flags()[0]?.click();
    expect(bin()?.dataset['idle']).toBe('true');
    expect(bin()?.title).toBe("Take this change away. The first bar's key, metre and pace are the sketch's own: change them instead.");
    bin()?.click();
    key({ key: 'Delete' });
    expect(flags()).toHaveLength(2);
    // A tap anywhere else on the drawing lets go of it.
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 6.2 * zoom, clientY: 20 });
    expect(pressed()).toEqual(['false', 'false']);

    // Listening, a flag only puts the cursor on its bar.
    element<HTMLButtonElement>('roll-edit').click();
    flags()[1]?.click();
    expect(pressed()).toEqual(['false', 'false']);
    element<HTMLButtonElement>('roll-edit').click();
    element<HTMLButtonElement>('roll-mark').click();
    expect(element('roll-mark-title').textContent).toBe('From bar 3, until the next change');
    element<HTMLButtonElement>('roll-mark-no').click();

    // Taken away, a flag is chosen no more: the next Escape is the sheet's.
    flags()[1]?.click();
    bin()?.click();
    key({ key: 'Escape' });
    expect(element('sheet-roll').hidden).toBe(true);
  });

  it('offers in the sheet a metre its list does not, where the bar is in one', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 3_000, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 3_400, midi: 60 },
        ],
        // Begun a second into the click: the drawing's clock begins at its first bar.
        beats: [1_000, 1_500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 7 })),
      },
      'Seven',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    expect((view.rollScene?.marks ?? []).map((mark) => [mark.atMs, mark.after, mark.says])).toEqual([[0, '1', 'C major 7/4 \u2669=120']]);
    // The cursor a moment into the second bar, three and a half seconds into the drawing.
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 3.6 * zoom, clientY: 20 });
    element<HTMLButtonElement>('roll-mark').click();
    expect(element('roll-mark-title').textContent).toBe('From bar 2, until the next change');
    expect(element<HTMLSelectElement>('roll-mark-metre').value).toBe('7/4');
    // Kept as it is, nothing changes.
    element<HTMLButtonElement>('roll-mark-yes').click();
    expect(element<HTMLButtonElement>('roll-undo').dataset['idle']).toBe('true');
    expect((view.rollScene?.marks ?? []).map((mark) => mark.says)).toEqual(['C major 7/4 \u2669=120']);
  });
});
