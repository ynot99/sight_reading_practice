// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { aKeyInTheScale } from '../../src/application/SketchLibrary.js';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { A_SCALE_ARRIVES_MS, A_SCALE_NOTE_MS, BEATS_A_PACE_IS_HEARD_BY } from '../../src/ui/keyMetreAndPace.js';
import { createRig, tapTheDrawing, element, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the key, the metre and the pace of a sketch', () => {
  it('sets the pace of a sketch, its notes keeping their beats, and puts a pace or a metre back as one change', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const played: MidiFileEvent[] = [
      { kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.5 },
      { kind: 'noteOff', atMs: 400, midi: 60 },
      { kind: 'noteOn', atMs: 500, midi: 64, velocity: 0.5 },
      { kind: 'noteOff', atMs: 900, midi: 64 },
    ];
    const sketch = sketches.begin(
      { events: played, beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })) },
      'At 120',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const scrolledDown = (): number =>
      Number.parseFloat(
        element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
      ) || 0;
    const tapOn = (fromMs: number): void => {
      const note = view.rollScene?.notes.find((each) => each.fromMs === fromMs);
      tapTheDrawing({ clientX: ((fromMs + 100) / 1000) * zoom, clientY: ((note?.row ?? 0) + 0.5) * 13 - scrolledDown(), shiftKey: true });
    };
    const chosen = (): number[] =>
      (view.rollScene?.notes ?? []).filter((note) => note.chosen === true).map((note) => note.fromMs);
    const tempo = element<HTMLInputElement>('roll-tempo');
    const set = (value: string): void => {
      tempo.value = value;
      tempo.dispatchEvent(new Event('change'));
    };
    const struck = (): number[] =>
      (sketches.find(sketch.id)?.events ?? []).filter((event) => event.kind === 'noteOn').map((event) => event.atMs);
    expect(tempo.value).toBe('120');

    // The E chosen, and the sketch at half the pace: twice as far apart, the E still chosen.
    tapOn(500);
    expect(chosen()).toEqual([500]);
    set('60');
    expect(struck()).toEqual([0, 1_000]);
    expect(chosen()).toEqual([1_000]);
    expect(sketches.find(sketch.id)?.beats.slice(0, 2).map((beat) => beat.atMs)).toEqual([0, 1_000]);
    expect(tempo.value).toBe('60');

    // Out of the metronome's range, it is the nearest end of it; not a number, nothing.
    set('1000');
    expect(tempo.value).toBe('400');
    expect(struck()).toEqual([0, 150]);
    set('');
    expect(tempo.value).toBe('400');
    expect(struck()).toEqual([0, 150]);

    // Each put back as one change, the beats with the notes.
    element<HTMLButtonElement>('roll-undo').click();
    expect(struck()).toEqual([0, 1_000]);
    expect(tempo.value).toBe('60');
    element<HTMLButtonElement>('roll-undo').click();
    expect(struck()).toEqual([0, 500]);
    expect(tempo.value).toBe('120');

    // And a metre the same way.
    const metre = element<HTMLSelectElement>('roll-metre');
    metre.value = '3/4';
    metre.dispatchEvent(new Event('change'));
    expect(sketches.find(sketch.id)?.beats[0]?.beatsInBar).toBe(3);
    element<HTMLButtonElement>('roll-undo').click();
    expect(sketches.find(sketch.id)?.beats[0]?.beatsInBar).toBe(4);
    expect(metre.value).toBe('4/4');
  });

  it('writes a sketch in a tonic and a scale chosen apart, its notes\' rows lit, its tonics spelt as the scale on each is', async () => {
    const { view, sketches } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 62, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 62 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Modes',
      1,
      { fifths: 7, mode: 'major' },
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const tonic = element<HTMLSelectElement>('roll-key');
    const scale = element<HTMLSelectElement>('roll-scale');
    const tonics = (): string[] => [...tonic.options].map((option) => option.textContent ?? '');
    const lit = (): number[] =>
      [...element('roll-body').querySelectorAll<HTMLElement>(".roll__key[data-in-scale='true']")].map((key) =>
        Number(key.dataset['midi']) % 12,
      );
    const choose = (pitchClass: string, name: string): void => {
      tonic.value = pitchClass;
      scale.value = name;
      scale.dispatchEvent(new Event('change'));
    };

    // Begun in C sharp major, spelt as it is, the other tonics as their major keys are.
    expect([...scale.options].map((option) => option.textContent)).toEqual([
      'major',
      'minor',
      'harmonic minor',
      'melodic minor',
      'dorian',
      'phrygian',
      'lydian',
      'mixolydian',
      'locrian',
    ]);
    expect(scale.getAttribute('aria-label')).toBe('Scale');
    expect([tonic.value, scale.value]).toEqual(['1', 'major']);
    expect(tonics()).toEqual(['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']);
    expect(new Set(lit())).toEqual(new Set([1, 3, 5, 6, 8, 10, 0]));

    // D dorian: the signature of C, the mode kept, its rows and its chords.
    choose('2', 'dorian');
    expect(sketches.find(sketch.id)?.key).toEqual({ fifths: 0, mode: 'minor', scale: 'dorian' });
    expect(new Set(lit())).toEqual(new Set([2, 4, 5, 7, 9, 11, 0]));
    expect(view.rollScene?.scaleSpans[0]?.rows.length).toBeGreaterThan(0);
    // The tonics, as each dorian is spelt.
    expect(tonics()).toEqual(['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']);
    const drawn = (): (string | null)[] =>
      [...element('roll-chords-list').querySelectorAll('[data-chord]')].slice(0, 7).map((chord) => chord.textContent);
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(drawn()).toEqual(['Dmi', 'Emii', 'FIII', 'GIV', 'Amv', 'Bdimvi°', 'CVII']);
    // Another scale with the same signature: other chords.
    choose('0', 'major');
    expect(drawn()).toEqual(['CI', 'Dmii', 'Emiii', 'FIV', 'GV', 'Amvi', 'Bdimvii°']);
    // In minor, C sharp rather than D flat; the tonic kept as the scale changes.
    choose('2', 'minor');
    expect(tonics()[1]).toBe('C♯');
    expect(sketches.find(sketch.id)?.key).toEqual({ fifths: -1, mode: 'minor' });
    choose('9', 'harmonicMinor');
    expect(sketches.find(sketch.id)?.key).toEqual({ fifths: 0, mode: 'minor', scale: 'harmonicMinor' });
    expect(new Set(lit())).toEqual(new Set([9, 11, 0, 2, 4, 5, 8]));

    // Another sketch opened says its own key in both lists.
    sketches.begin(
      { events: [], beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })) },
      'Mixolydian',
      2,
      aKeyInTheScale(-2, 'mixolydian'),
    );
    element<HTMLButtonElement>('roll-close').click();
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    expect([tonic.value, scale.value]).toEqual(['5', 'mixolydian']);
  });

  describe('hearing a pace before it is chosen', () => {
    // Beside each box a pace is written in: the sketch's own, and a change of pace over a bar.
    for (const [where, tempoId, metreId, buttonId] of [
      ['the sketch', 'roll-tempo', 'roll-metre', 'roll-hear-pace'],
      ['a change over a bar', 'roll-mark-tempo', 'roll-mark-metre', 'roll-mark-hear-pace'],
    ] as const) {
      it(`clicks four beats at the pace written for ${where}, the first the bar's, in the beat it is felt in`, async () => {
        const { view, metronome, clock, sketches } = createRig();
        await view.initialize();
        sketches.begin(
          {
            events: [
              { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
              { kind: 'noteOff' as const, atMs: 400, midi: 60 },
            ],
            beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
          },
          'Paced',
          1,
        );
        element<HTMLButtonElement>('focus-scores').click();
        element<HTMLButtonElement>('scores-show-sketches').click();
        await editTheSketch();
        element<HTMLButtonElement>('roll-mark').click();
        const tempo = element<HTMLInputElement>(tempoId);
        const metre = element<HTMLSelectElement>(metreId);
        const button = element<HTMLButtonElement>(buttonId);
        const heard = (): [number, string][] => {
          const clicks = metronome.clicks.map((click): [number, string] => [(click.atMs ?? 0) - clock.now(), click.weight ?? '']);
          metronome.clicks.length = 0;
          return clicks;
        };
        heard();
        expect(button.title).toBe(button.getAttribute('aria-label'));

        tempo.value = '120';
        metre.value = '4/4';
        button.click();
        expect(BEATS_A_PACE_IS_HEARD_BY).toBe(4);
        expect(heard()).toEqual([
          [0, 'downbeat'],
          [500, 'beat'],
          [1_000, 'beat'],
          [1_500, 'beat'],
        ]);
        // In six-eight a beat is a dotted crotchet: at sixty crotchets, a second and a half.
        tempo.value = '60';
        metre.value = '6/8';
        button.click();
        expect(heard().map(([at]) => at)).toEqual([0, 1_500, 3_000, 4_500]);
        // No faster or slower than the box goes, and nothing with no pace in it.
        tempo.value = '1000';
        metre.value = '4/4';
        button.click();
        expect(heard().map(([at]) => at)).toEqual([0, 150, 300, 450]);
        tempo.value = '5';
        button.click();
        expect(heard().map(([at]) => at)).toEqual([0, 3_000, 6_000, 9_000]);
        tempo.value = '';
        button.click();
        expect(heard()).toEqual([]);
      });
    }
  });

  describe('hearing the scale a key is chosen in', () => {
    // Beside each pair of lists a key is chosen with: the sketch's own, and a
    // change of key over a bar. Heard whether or not editing sounds.
    for (const [where, tonicId, scaleId, buttonId] of [
      ['the sketch', 'roll-key', 'roll-scale', 'roll-hear-scale'],
      ['a change over a bar', 'roll-mark-key', 'roll-mark-scale', 'roll-mark-hear-scale'],
    ] as const) {
      it(`runs up the scale chosen for ${where}, a note at a time, the top one held`, async () => {
        const { view, runtime, instrument } = createRig();
        await view.initialize();
        runtime.controller.updateSettings({ rollSounds: false });
        vi.useFakeTimers();
        try {
          element<HTMLSelectElement>(tonicId).value = '2';
          element<HTMLSelectElement>(scaleId).value = 'dorian';
          element<HTMLButtonElement>(buttonId).click();
          const heard = (): number[] => instrument.played.map((note) => note.midi);

          // The tonic at once, and each note after it a step later.
          vi.advanceTimersByTime(0);
          expect(heard()).toEqual([62]);
          vi.advanceTimersByTime(A_SCALE_NOTE_MS * 3);
          expect(heard()).toEqual([62, 64, 65, 67]);
          vi.advanceTimersByTime(A_SCALE_NOTE_MS * 10);
          expect(heard()).toEqual([62, 64, 65, 67, 69, 71, 72, 74]);
          // Each let go of as the next comes, and the top one held longer.
          const lengths = instrument.played.map((note, at) => (instrument.stopped[at]?.atMs ?? 0) - (note.atMs ?? 0));
          expect(lengths).toEqual([...Array.from({ length: 7 }, () => A_SCALE_NOTE_MS), A_SCALE_ARRIVES_MS]);
        } finally {
          vi.useRealTimers();
        }
      });
    }

    it('begins again when asked again, letting go of the one running', async () => {
      const { view, instrument } = createRig();
      await view.initialize();
      vi.useFakeTimers();
      try {
        element<HTMLSelectElement>('roll-key').value = '2';
        element<HTMLSelectElement>('roll-scale').value = 'dorian';
        element<HTMLButtonElement>('roll-hear-scale').click();
        vi.advanceTimersByTime(A_SCALE_NOTE_MS);
        const stoppedBefore = instrument.stopped.length;

        element<HTMLSelectElement>('roll-scale').value = 'major';
        element<HTMLButtonElement>('roll-hear-scale').click();

        // The key sounding let go of at once, and nothing more of the first.
        expect(instrument.stopped.slice(stoppedBefore)).toEqual([{ midi: 64, velocity: 0, atMs: undefined }]);
        vi.advanceTimersByTime(A_SCALE_NOTE_MS * 20);
        expect(instrument.played.map((note) => note.midi)).toEqual([62, 64, 62, 64, 66, 67, 69, 71, 73, 74]);

        // Over, nothing is let go of when one is asked for again.
        const stoppedAfter = instrument.stopped.length;
        element<HTMLButtonElement>('roll-hear-scale').click();
        expect(instrument.stopped.length).toBe(stoppedAfter);
      } finally {
        vi.useRealTimers();
      }
    });

    it('lets go of the scale running when the page goes', async () => {
      const { view, instrument } = createRig();
      await view.initialize();
      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('roll-hear-scale').click();
        vi.advanceTimersByTime(0);
        view.dispose();
        vi.advanceTimersByTime(A_SCALE_NOTE_MS * 20);
        expect([instrument.played.map((note) => note.midi), instrument.stopped.at(-1)?.atMs]).toEqual([[60], undefined]);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
