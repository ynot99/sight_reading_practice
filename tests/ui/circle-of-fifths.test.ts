// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { aKeyInTheScale } from '../../src/application/SketchLibrary.js';
import { createRig, tapTheDrawing, element, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the circle of fifths and the chart', () => {
  it("opens the circle of fifths with the chords, the key's own lit with their numerals and the chord at the cursor more, to write any chord from", async () => {
    const { view, sketches, clock, instrument } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((midi) => [
        { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi },
      ]);
    // C for a bar, then A minor, in C major.
    const sketch = sketches.begin(
      {
        events: [...held([60, 64, 67], 0, 2_000), ...held([57, 60, 64], 2_000, 4_000)],
        beats: Array.from({ length: 8 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Round',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const cursorAt = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
    };
    const circle = element('roll-circle');
    const slice = (ring: string, place: number): Element | null => circle.querySelector(`[data-ring="${ring}"][data-place="${String(place)}"]`);
    // What a slice says, which is drawn in the layer of names: the name drawn in the same turn as it.
    const said = (each: Element): string => {
      const turn = [...circle.querySelectorAll('[data-ring]')].indexOf(each);
      const label = circle.querySelectorAll('.roll-circle__label')[turn];
      return `${label?.querySelector('.roll-circle__name')?.textContent ?? ''} ${label?.querySelector('.roll-circle__numeral')?.textContent ?? ''}`.trim();
    };
    const lit = (): string[] => [...circle.querySelectorAll('[data-ring][data-in-the-key]')].map(said).sort();
    const here = (): string[] => [...circle.querySelectorAll('[data-ring][data-here]')].map(said);
    // Each name lit as its slice is.
    const litNames = (): number => circle.querySelectorAll('.roll-circle__label[data-in-the-key]').length;
    const hereNames = (): number => circle.querySelectorAll('.roll-circle__label[data-here]').length;
    const struck = (): string[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' ? [String(event.midi)] : []));

    // Away until the chords are open, then every chord round it, the key's own lit.
    expect(element('roll-side').hidden).toBe(true);
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(element('roll-side').hidden).toBe(false);
    expect(circle.querySelectorAll('[data-ring]')).toHaveLength(36);
    expect(lit()).toEqual(['B° vii°', 'C I', 'Dm ii', 'Em iii', 'F IV', 'G V', 'Am vi'].sort());
    expect([litNames(), hereNames()]).toEqual([7, 1]);
    // The chord the music makes where the cursor is, and the next as it is put there.
    expect(here()).toEqual(['C I']);
    cursorAt(2_600);
    expect(here()).toEqual(['Am vi']);

    // Tapped, a chord is written where the cursor is and heard: D minor, the key's own.
    cursorAt(5_000);
    expect(here()).toEqual([]);
    expect(hereNames()).toBe(0);
    instrument.played.length = 0;
    slice('minor', 11)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(struck().slice(-3).sort()).toEqual(['62', '65', '69']);
    expect(instrument.played.map((note) => note.midi).sort()).toEqual([62, 65, 69]);
    // And from a key, D major, which is not.
    slice('major', 2)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(struck().slice(-3).sort()).toEqual(['62', '66', '69']);
    expect(slice('major', 2)?.getAttribute('aria-label')).toBe('Write D where the cursor is');

    // In another key, the circle follows the cursor into it, on the same
    // chord, and names every chord as that key spells it.
    cursorAt(1_000);
    expect(here()).toEqual(['C I']);
    expect(said(slice('minor', 3) ?? circle)).toBe('F♯m');
    sketches.changeTheKey(sketch.id, aKeyInTheScale(-1, 'major'));
    cursorAt(1_000);
    expect(lit()).toEqual(['B♭ IV', 'C V', 'Dm vi', 'E° vii°', 'F I', 'Gm ii', 'Am iii'].sort());
    expect(here()).toEqual(['C V']);
    expect(said(slice('minor', 3) ?? circle)).toBe('G♭m');
    expect(slice('minor', 3)?.getAttribute('aria-label')).toBe('Write G♭m where the cursor is');
    // Put away with the chords.
    element<HTMLButtonElement>('roll-chords-open').click();
    expect(element('roll-side').hidden).toBe(true);
  });

  it('names the chord sounding in the middle of the circle with its numeral - the keys held where they make one, the cursor\'s otherwise - and lights its slice', async () => {
    const { view, sketches, clock, midi, runtime } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((key) => [
        { kind: 'noteOn' as const, atMs, midi: key, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi: key },
      ]);
    // C for a bar, then A minor, in C major.
    const sketch = sketches.begin(
      {
        events: [...held([60, 64, 67], 0, 2_000), ...held([57, 60, 64], 2_000, 4_000)],
        beats: Array.from({ length: 8 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Middle',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const cursorAt = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
    };
    const circle = element('roll-circle');
    const middle = (): string => circle.querySelector('.roll-circle__sounding-name')?.textContent ?? '';
    const numeral = (): string => circle.querySelector('.roll-circle__sounding-numeral')?.textContent ?? '';
    const sizeInTheMiddle = (): number => Number(circle.querySelector('.roll-circle__sounding-name')?.getAttribute('font-size'));
    const numeralSize = (): number => Number(circle.querySelector('.roll-circle__sounding-numeral')?.getAttribute('font-size'));
    const here = (): string[] =>
      [...circle.querySelectorAll('[data-ring][data-here]')].map((slice) => `${slice.getAttribute('data-ring') ?? ''} ${slice.getAttribute('data-place') ?? ''}`);
    const steps = (): number => circle.querySelectorAll('.roll-circle__step').length;
    // The octave under the circle: the keys lit, the root marked.
    const onTheKeys = (): string[] =>
      [...element('roll-circle-keys').querySelectorAll<HTMLElement>('[data-shade]')].map(
        (key) => `${key.dataset['midi'] ?? ''}${key.dataset['root'] === 'true' ? ' root' : ''}`,
      );
    const pill = element<HTMLOutputElement>('roll-chord-held');
    const down = (...keys: number[]): void => {
      for (const key of keys) {
        midi.noteOn(key, clock.now());
      }
    };
    const up = (...keys: number[]): void => {
      for (const key of keys) {
        midi.noteOff(key, clock.now());
      }
    };

    element<HTMLButtonElement>('roll-chords-open').click();
    cursorAt(2_600);
    // The cursor's chord, with nothing held.
    expect([middle(), numeral(), here()]).toEqual(['Am', 'vi', ['minor 0']]);
    expect(onTheKeys()).toEqual(['60', '64', '69 root']);
    expect(element('roll-circle-keys').querySelectorAll('[data-midi]')).toHaveLength(12);
    // The numeral under the name, smaller.
    expect(numeralSize()).toBeLessThan(sizeInTheMiddle());
    const wayBefore = steps();
    // Held, the keys' chord instead, spelt in the key, its slice lit, the way as it was; and not over the drawing too.
    down(62, 66, 69);
    expect([middle(), numeral(), here(), steps()]).toEqual(['D', 'II', ['major 2'], wayBefore]);
    // On the keys of their names, wherever they are played.
    expect(onTheKeys()).toEqual(['62 root', '66', '69']);
    expect(pill.hidden).toBe(true);
    // A suspended one on its root's slice; an augmented one, which has no place, named in the middle and no slice lit.
    up(66);
    down(67);
    expect([middle(), numeral(), here()]).toEqual(['Dsus4', 'IIsus4', ['major 2']]);
    up(67, 69);
    down(66, 70);
    expect([middle(), numeral(), here()]).toEqual(['D+', 'II+', []]);
    // Keys that make none leave the cursor's.
    up(62, 66, 70);
    down(61);
    expect([middle(), numeral(), here()]).toEqual(['Am', 'vi', ['minor 0']]);
    up(61);
    // A long name smaller, to fit the hole, and a long numeral.
    const [short, shortNumeral] = [sizeInTheMiddle(), numeralSize()];
    down(61, 64, 67, 70);
    expect([middle(), numeral()]).toEqual(['C♯dim7', '♯i°7']);
    expect(sizeInTheMiddle()).toBeLessThan(short);
    up(61, 64, 67, 70);
    // The same chord with its fifth let go of: the same name, one key fewer.
    down(60, 64, 67, 71);
    expect(onTheKeys()).toEqual(['60 root', '64', '67', '71']);
    up(67);
    expect([middle(), onTheKeys()]).toEqual(['Cmaj7', ['60 root', '64', '71']]);
    up(60, 64, 71);
    down(59, 62, 66, 69);
    expect([middle(), numeral()]).toEqual(['Bm7', 'vii7']);
    expect(numeralSize()).toBe(shortNumeral);
    up(59, 62, 66, 69);
    down(56, 59, 63, 67);
    expect([middle(), numeral()]).toEqual(['A♭m(maj7)', '♭vi(maj7)']);
    expect(numeralSize()).toBeLessThan(shortNumeral);
    up(56, 59, 63, 67);
    // Spelt and numbered as the key the sketch is in: in D major, with sharps.
    sketches.changeTheKey(sketch.id, aKeyInTheScale(2, 'major'));
    const notesBefore = sketches.find(sketch.id)?.events.length;
    down(63, 66, 70);
    expect([middle(), numeral()]).toEqual(['D♯m', '♯i']);
    up(63, 66, 70);
    down(62, 66, 69);
    expect([middle(), numeral()]).toEqual(['D', 'I']);
    up(62, 66, 69);
    down(63, 66, 70);
    // Put away with the chords, the pill names the keys held again; nowhere, nothing.
    // Switched in the circle's corner, the middle is empty, the slice still lit, and nothing written; switched again, named.
    const switched = element<HTMLButtonElement>('roll-circle-names');
    expect([switched.getAttribute('aria-pressed'), switched.title, switched.getAttribute('aria-label')]).toEqual([
      'true',
      'The chord sounding is named in the middle: press to hide it',
      'The chord sounding is named in the middle: press to hide it',
    ]);
    const litAsHeld = here();
    switched.click();
    expect([middle(), numeral(), here(), runtime.controller.settings.circleNamesTheChord]).toEqual(['', '', litAsHeld, false]);
    expect([switched.getAttribute('aria-pressed'), switched.title]).toEqual([
      'false',
      'The chord sounding is not named in the middle: press to name it',
    ]);
    expect(sketches.find(sketch.id)?.events.length).toBe(notesBefore);
    // Hidden still as the keys change.
    up(63, 66, 70);
    down(62, 66, 69);
    expect(middle()).toBe('');
    up(62, 66, 69);
    down(63, 66, 70);
    switched.click();
    expect([middle(), numeral(), runtime.controller.settings.circleNamesTheChord]).toEqual(['D♯m', '♯i', true]);
    // The keys are hidden by a switch of their own, the name left as it is; shown again, on the chord sounding then.
    const keysSwitched = element<HTMLButtonElement>('roll-circle-keys-shown');
    expect([keysSwitched.getAttribute('aria-pressed'), keysSwitched.title, element('roll-circle-keys').hidden]).toEqual([
      'true',
      'The chord sounding is shown on the keys under the circle: press to hide them',
      false,
    ]);
    keysSwitched.click();
    expect([element('roll-circle-keys').hidden, runtime.controller.settings.circleShowsTheKeys, middle()]).toEqual([true, false, 'D♯m']);
    expect(circle.dataset['keys']).toBe('false');
    expect([keysSwitched.getAttribute('aria-pressed'), keysSwitched.getAttribute('aria-label')]).toEqual([
      'false',
      'The keys under the circle are hidden: press to show the chord sounding on them',
    ]);
    up(63, 66, 70);
    down(62, 66, 69);
    keysSwitched.click();
    expect([element('roll-circle-keys').hidden, onTheKeys(), circle.dataset['keys']]).toEqual([false, ['62 root', '66', '69'], 'true']);
    up(62, 66, 69);
    down(63, 66, 70);
    element<HTMLButtonElement>('roll-chords-open').click();
    expect([pill.hidden, (pill.textContent ?? '').trim()]).toEqual([false, 'D♯m']);
    up(63, 66, 70);
    cursorAt(5_000);
    element<HTMLButtonElement>('roll-chords-open').click();
    expect([middle(), numeral(), here(), onTheKeys()]).toEqual(['', '', [], []]);
  });

  it('opens the chords as a chart over the drawing, bar by bar, a chord pressed there chosen, heard and the cursor on it', async () => {
    const { view, sketches, clock, instrument } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((key) => [
        { kind: 'noteOn' as const, atMs, midi: key, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi: key },
      ]);
    // C for a bar, then F minor and G7 a half each, in C major.
    sketches.begin(
      {
        events: [...held([60, 64, 67], 0, 2_000), ...held([65, 68, 72], 2_000, 3_000), ...held([55, 59, 62, 65], 3_000, 4_000)],
        beats: Array.from({ length: 12 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Charted',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    const open = element<HTMLButtonElement>('roll-chart-open');
    const chart = element('roll-chart');
    const bars = (): string[] =>
      [...chart.querySelectorAll('.roll-chart__bar')].map(
        (bar) =>
          `${bar.querySelector('.roll-chart__number')?.textContent ?? ''}: ${[...bar.querySelectorAll<HTMLElement>('.roll-chart__chord')]
              .map((chord) => `${chord.querySelector('.roll-chart__name')?.textContent ?? ''} ${chord.dataset['function'] ?? ''}`)
              .join(', ')}`,
      );
    const here = (): string[] =>
      [...chart.querySelectorAll<HTMLElement>('.roll-chart__chord[data-here]')].map((chord) => chord.querySelector('.roll-chart__name')?.textContent ?? '');

    // Only with the chords open.
    expect(open.hidden).toBe(true);
    element<HTMLButtonElement>('roll-chords-open').click();
    expect([open.hidden, chart.hidden, open.getAttribute('aria-pressed')]).toEqual([false, true, 'false']);
    open.click();
    expect([chart.hidden, open.getAttribute('aria-pressed'), open.title]).toEqual([false, 'true', 'Back to the notes']);
    expect(bars().slice(0, 2)).toEqual(['1: C tonic', '2: Fm subdominant, G7 dominant']);
    expect(here()).toEqual(['C']);
    // Pressed, a chord takes the cursor, and the circle shows it; its notes
    // are chosen, as one tapped in the lane is, and it is heard.
    clock.advance(1_000);
    instrument.played.length = 0;
    [...chart.querySelectorAll<HTMLElement>('.roll-chart__chord')][2]?.click();
    expect(here()).toEqual(['G7']);
    expect(element('roll-circle').querySelector('.roll-circle__sounding-name')?.textContent).toBe('G7');
    expect(instrument.played.map((note) => note.midi).sort((a, b) => a - b)).toEqual([55, 59, 62, 65]);
    const drawerSays = [...element('roll-chords-list').querySelectorAll<HTMLButtonElement>('[data-chord]')].find(
      (button) => button.querySelector('.roll-chords__name')?.textContent === 'F',
    )?.title;
    expect(drawerSays).toBe('Make the chosen G7 F (IV), moving its notes as little as they can');
    // So a chord of the circle is written over it, and the chart says so at once.
    element('roll-circle').querySelector('[data-ring="major"][data-place="11"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    // Its notes moved as little as they can, as the lane's are: the seventh's four make D minor over F.
    expect(bars()[1]).toBe('2: Fm subdominant, Dm7/F subdominant');
    // Pressed on the curves over the chart, the cursor goes where it was pressed along the piece: a fifth of it, in the C.
    const curves = chart.querySelector('.roll-chart__curves svg');
    if (curves === null) {
      throw new Error('expected the curves');
    }
    curves.getBoundingClientRect = () => ({ left: 0, width: 1_000, top: 0, height: 72, right: 1_000, bottom: 72, x: 0, y: 0, toJSON: () => ({}) });
    clock.advance(1_000);
    curves.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 200 }));
    expect(here()).toEqual(['C']);
    expect(chart.querySelector('.roll-chart__cursor')?.getAttribute('x1')).toBe('200.00');
    // Back to the notes, the cursor put in the third bar and a chord written from the circle there.
    open.click();
    expect([chart.hidden, open.getAttribute('aria-pressed'), open.title]).toEqual([true, 'false', 'The chart of the chords']);
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 4.6 * zoom, clientY: 20 });
    element('roll-circle').querySelector('[data-ring="minor"][data-place="3"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    open.click();
    // F sharp minor's root is no degree of C major: it does nothing there by this reading.
    expect(bars()[2]).toBe('3: F♯m none');
    // Written while the chart is open, on it at once - D, outside C major, edged so.
    element('roll-circle').querySelector('[data-ring="major"][data-place="2"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(bars()[2]).toBe('3: F♯m none, D subdominant');
    expect([...chart.querySelectorAll<HTMLElement>('.roll-chart__chord')].map((chord) => chord.dataset['ofTheKey'])).toEqual([
      'true',
      'false',
      'true',
      'false',
      'false',
    ]);
    // The cursor gone on past it is still in the stretch the lane names D.
    expect(here()).toEqual(['D']);
    // With a key held, a chord pressed is added to those chosen, as in the lane.
    const pressedOnTheChart = (at: number, init: MouseEventInit = {}): void => {
      clock.advance(1_000);
      [...chart.querySelectorAll<HTMLElement>('.roll-chart__chord')][at]?.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
    };
    pressedOnTheChart(0);
    expect(element('roll-chord').textContent).toBe('C');
    pressedOnTheChart(3, { ctrlKey: true });
    expect(element('roll-chord').textContent).not.toMatch(/^(C|F♯m)$/);
    pressedOnTheChart(3);
    expect(element('roll-chord').textContent).toBe('F♯m');
    // And away with the chords.
    element<HTMLButtonElement>('roll-chords-open').click();
    expect([open.hidden, chart.hidden]).toEqual([true, true]);
  });

  it('rings on the circle the chords that would do what is asked of the next one, after the chord before it, and says why there are none', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((key) => [
        { kind: 'noteOn' as const, atMs, midi: key, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi: key },
      ]);
    // C for a bar, then G seventh, in C major; the third bar empty.
    const sketch = sketches.begin(
      {
        events: [...held([60, 64, 67], 0, 2_000), ...held([55, 59, 62, 65], 2_000, 4_000)],
        beats: Array.from({ length: 12 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Aimed',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const cursorAt = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
    };
    const circle = element('roll-circle');
    const goal = (name: string): HTMLButtonElement => {
      const found = [...document.querySelectorAll<HTMLButtonElement>('.roll-goals__goal')].find((button) => button.dataset['goal'] === name);
      if (found === undefined) {
        throw new Error(`no goal ${name}`);
      }
      return found;
    };
    const says = element('roll-goals-says');
    // The slices ringed, by the names drawn in the same turn as them.
    const ringed = (): string[] => {
      const slices = [...circle.querySelectorAll('[data-ring]')];
      const labels = circle.querySelectorAll('.roll-circle__label');
      return slices.flatMap((slice, turn) =>
        slice.hasAttribute('data-hint') ? [labels[turn]?.querySelector('.roll-circle__name')?.textContent ?? ''] : [],
      );
    };
    const slice = (ring: string, place: number): Element | null => circle.querySelector(`[data-ring="${ring}"][data-place="${String(place)}"]`);

    // Nothing asked, nothing ringed or said.
    cursorAt(4_500);
    expect([ringed(), says.hidden]).toEqual([[], true]);
    // After G seventh, home first: rung, each saying what it would do.
    goal('release').click();
    expect([goal('release').getAttribute('aria-pressed'), says.hidden, says.textContent]).toEqual(['true', false, 'After G7:']);
    expect(ringed().sort()).toEqual(['C', 'Dm', 'Em']);
    expect(slice('major', 0)?.getAttribute('aria-label')).toBe(
      'Write C where the cursor is. Tension 3.8 to 0.0, brightness 1.3 to 1.7.',
    );
    expect(slice('major', 1)?.getAttribute('aria-label')).toBe('Write G where the cursor is');
    // Pressed, a ringed chord is written as any is; after it, the next is offered from it.
    slice('major', 0)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect((sketches.find(sketch.id)?.events ?? []).filter((event) => event.kind === 'noteOn' && event.atMs === 4_500).map((event) => event.kind === 'noteOn' && event.midi).sort()).toEqual([60, 64, 67]);
    expect([ringed(), says.textContent]).toEqual([[], 'Nothing to let go: C is at rest already.']);
    // Another goal instead; the same again lets it go.
    goal('darker').click();
    expect([goal('release').getAttribute('aria-pressed'), goal('darker').getAttribute('aria-pressed')]).toEqual(['false', 'true']);
    expect(ringed().sort()).toEqual(['Am', 'F', 'Fm']);
    goal('darker').click();
    expect([ringed(), says.hidden, goal('darker').getAttribute('aria-pressed')]).toEqual([[], true, 'false']);
    // Nothing tenser than the dominant seventh: after it, said so.
    cursorAt(4_000);
    goal('tension').click();
    expect([ringed(), says.textContent]).toEqual([[], 'No chord of the circle makes it tenser after G7.']);
    // With the cursor before any chord, nothing to go on from.
    cursorAt(0);
    expect([ringed(), says.textContent]).toEqual([[], 'No chord before the cursor to go on from.']);
    // A chord chosen in the lane is the one replaced: the next goes on from the chord before it.
    goal('release').click();
    element<HTMLButtonElement>('roll-chart-open').click();
    clock.advance(1_000);
    [...element('roll-chart').querySelectorAll<HTMLElement>('.roll-chart__chord')][1]?.click();
    expect(says.textContent).toBe('Nothing to let go: C is at rest already.');
    // And stays so with the cursor put elsewhere, the chord still chosen to be written over.
    const curves = element('roll-chart').querySelector('.roll-chart__curves svg');
    if (curves === null) {
      throw new Error('expected the curves');
    }
    curves.getBoundingClientRect = () => ({ left: 0, width: 1_000, top: 0, height: 72, right: 1_000, bottom: 72, x: 0, y: 0, toJSON: () => ({}) });
    clock.advance(1_000);
    // Into the G seventh itself, three fifths of the way along the piece.
    curves.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 600 }));
    expect(says.textContent).toBe('Nothing to let go: C is at rest already.');
  });

  it('drafts on the keys under the circle by the keyboard too, each key a button saying whether its note is in the chord', async () => {
    const { view, sketches, clock, runtime } = createRig();
    await view.initialize();
    sketches.begin(
      {
        events: [60, 64, 67].flatMap((key) => [
          { kind: 'noteOn' as const, atMs: 0, midi: key, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 2_000, midi: key },
        ]),
        beats: Array.from({ length: 4 }, (_, beat) => ({ atMs: beat * 500, beat, beatsInBar: 4 })),
      },
      'By keys',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    element<HTMLButtonElement>('roll-chart-open').click();
    const keys = element('roll-circle-keys');
    const theKey = (midi: number): HTMLElement | null => keys.querySelector<HTMLElement>(`[data-midi="${String(midi)}"]`);
    const said = (midi: number): (string | null)[] => ['tabindex', 'role', 'aria-pressed', 'aria-label'].map((name) => theKey(midi)?.getAttribute(name) ?? null);
    // Nothing chosen: no stop for a key.
    expect(said(64)).toEqual([null, null, null, null]);
    // C chosen: E in it, E flat not.
    clock.advance(1_000);
    element('roll-chart').querySelector<HTMLElement>('.roll-chart__chord')?.click();
    expect(said(64)).toEqual(['0', 'button', 'true', 'E, in the chord: press to leave it out']);
    expect(said(63)).toEqual(['0', 'button', 'false', 'E♭: press to put it in the chord']);
    // The space bar on E flat puts it in, and does not play the drawing; Enter on E leaves E out.
    theKey(63)?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
    expect(runtime.takePlayer.playing).toBeNull();
    theKey(64)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect([element('roll-circle').querySelector('.roll-circle__sounding-name')?.textContent, said(63)[2], said(64)[2]]).toEqual(['Cm', 'true', 'false']);
  });

  it('writes from a slice of the circle by Enter or the space bar, the space bar not playing the drawing, and leaves its buttons their keys', async () => {
    const { view, sketches, runtime } = createRig();
    await view.initialize();
    const sketch = sketches.begin(
      {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      },
      'Circled',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    const notes = (): number => (sketches.find(sketch.id)?.events ?? []).filter((event) => event.kind === 'noteOn').length;
    const press = (target: Element | null, key: string): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key, code: key === ' ' ? 'Space' : key, bubbles: true, cancelable: true });
      target?.dispatchEvent(event);
      return event;
    };
    const slice = element('roll-circle').querySelector('[data-ring="major"][data-place="0"]');
    const before = notes();
    press(slice, ' ');
    expect([notes() > before, runtime.takePlayer.playing]).toEqual([true, null]);
    const written = notes();
    press(slice, 'Enter');
    expect(notes()).toBeGreaterThan(written);
    // A button in the circle keeps its keys: not taken, nothing written.
    const afterSlices = notes();
    expect(press(element('roll-circle-names'), 'Enter').defaultPrevented).toBe(false);
    expect(notes()).toBe(afterSlices);
  });

  it('drafts another chord over the one chosen on the keys under the circle, heard as it changes, written or left', async () => {
    const { view, sketches, clock, instrument } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((key) => [
        { kind: 'noteOn' as const, atMs, midi: key, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi: key },
      ]);
    // C for a bar, then A minor, in C major.
    sketches.begin(
      {
        events: [...held([60, 64, 67], 0, 2_000), ...held([57, 60, 64], 2_000, 4_000)],
        beats: Array.from({ length: 8 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Drafted',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    element<HTMLButtonElement>('roll-chart-open').click();
    const chart = element('roll-chart');
    const keys = element('roll-circle-keys');
    const draft = element('roll-circle-draft');
    const yes = element<HTMLButtonElement>('roll-circle-draft-yes');
    const no = element<HTMLButtonElement>('roll-circle-draft-no');
    const middle = (): string => element('roll-circle').querySelector('.roll-circle__sounding-name')?.textContent ?? '';
    const numeral = (): string => element('roll-circle').querySelector('.roll-circle__sounding-numeral')?.textContent ?? '';
    const lit = (): string[] =>
      [...keys.querySelectorAll<HTMLElement>('[data-shade]')].map((key) => `${key.dataset['midi'] ?? ''}${key.dataset['root'] === 'true' ? ' root' : ''}`);
    const press = (midi: number): void => {
      keys.querySelector(`[data-midi="${String(midi)}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    };
    const onTheChart = (at: number): void => {
      clock.advance(1_000);
      [...chart.querySelectorAll<HTMLElement>('.roll-chart__chord')][at]?.click();
    };
    const firstBar = (): string => chart.querySelector('.roll-chart__bar .roll-chart__name')?.textContent ?? '';
    const heard = (): number[] => [...new Set(instrument.played.map((note) => note.midi))].sort((a, b) => a - b);

    // With no chord chosen, the keys only show.
    expect([keys.dataset['drafts'], draft.hidden]).toEqual(['false', true]);
    press(63);
    expect([keys.dataset['draft'], draft.hidden, middle()]).toEqual(['false', true, 'C']);

    // C chosen on the chart: the keys take a draft, begun as C. E pressed away: C and G, a fifth, heard so.
    onTheChart(0);
    expect([keys.dataset['drafts'], keys.title]).toEqual(['true', 'Press keys to make the chosen chord another, heard as it changes']);
    instrument.played.length = 0;
    press(64);
    expect([keys.dataset['draft'], draft.hidden, middle(), lit()]).toEqual(['true', false, 'C5', ['60 root', '67']]);
    expect(heard()).toEqual([60, 67]);
    // E flat pressed in: C minor, the key's tonic minor.
    instrument.played.length = 0;
    keys.querySelector('[data-midi="63"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect([middle(), numeral(), lit()]).toEqual(['Cm', 'i', ['60 root', '63', '67']]);
    expect(heard()).toEqual([60, 63, 67]);
    expect(firstBar()).toBe('C');
    // Written: over the C, on the chart at once; the draft gone, the chord still chosen.
    yes.click();
    expect([firstBar(), keys.dataset['draft'], draft.hidden, keys.dataset['drafts']]).toEqual(['Cm', 'false', true, 'true']);
    expect(lit()).toEqual(['60 root', '63', '67']);

    // Down to one note, the draft is no chord: shown without a root, the keep idle with why.
    press(60);
    press(63);
    expect([lit(), middle(), yes.dataset['idle'], yes.title]).toEqual([
      ['67'],
      '',
      'true',
      'Write this chord over the chosen one. A chord has two notes at least.',
    ]);
    yes.click();
    expect([firstBar(), draft.hidden, lit()]).toEqual(['Cm', false, ['67']]);
    // Left: the chosen chord shown again, and the draft heard last silenced.
    instrument.stopped.length = 0;
    no.click();
    expect(instrument.stopped.map((note) => note.midi)).toEqual([67]);
    expect([keys.dataset['draft'], draft.hidden, middle(), lit()]).toEqual(['false', true, 'Cm', ['60 root', '63', '67']]);
    // Another chord chosen leaves no draft behind.
    press(62);
    expect(draft.hidden).toBe(false);
    onTheChart(1);
    expect([draft.hidden, middle()]).toEqual([true, 'Am']);
    // A draft is voiced from the chosen chord's root: A minor with a G is A minor seventh, not over C.
    instrument.played.length = 0;
    press(67);
    expect(middle()).toBe('Am7');
    expect(instrument.played.map((note) => note.midi).sort((a, b) => a - b)).toEqual([69, 72, 76, 79]);
  });

  it('strikes a chord of the circle as a pointer goes down on it and writes the one it is let go of on, the middle the chord sounding', async () => {
    const { view, sketches, clock, instrument, midi } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((key) => [
        { kind: 'noteOn' as const, atMs, midi: key, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi: key },
      ]);
    // C for a bar, then A minor, in C major.
    const sketch = sketches.begin(
      {
        events: [...held([60, 64, 67], 0, 2_000), ...held([57, 60, 64], 2_000, 4_000)],
        beats: Array.from({ length: 8 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Struck',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    clock.advance(1_000);
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 2.6 * zoom, clientY: 20 });
    const circle = element('roll-circle');
    const slice = (ring: string, place: number): Element => {
      const found = circle.querySelector(`[data-ring="${ring}"][data-place="${String(place)}"] path`);
      if (found === null) {
        throw new Error('expected a slice');
      }
      return found;
    };
    const theMiddle = circle.querySelector('.roll-circle__middle');
    if (theMiddle === null) {
      throw new Error('expected the middle');
    }
    const highest = view.rollScene?.highest ?? 0;
    const ahead = (): number[] => view.rollNotesShownAhead.map((note) => highest - note.row).sort((a, b) => a - b);
    const written = (): number[] =>
      (sketches.find(sketch.id)?.events ?? [])
        .flatMap((event) => (event.kind === 'noteOn' && event.atMs !== 0 && event.atMs !== 2_000 ? [event.midi] : []))
        .sort((a, b) => a - b);
    const heard = (): number[] => [...new Set(instrument.played.map((note) => note.midi))].sort((a, b) => a - b);
    let under: Element | null = null;
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => under });
    try {
      const mouse = { bubbles: true, pointerId: 52, pointerType: 'mouse', button: 0 };
      // Down on G: heard and not yet written; slid onto D minor, that instead.
      instrument.played.length = 0;
      under = slice('major', 1);
      slice('major', 1).dispatchEvent(new PointerEvent('pointerdown', mouse));
      expect(heard()).toEqual([67, 71, 74]);
      expect(written()).toEqual([]);
      // Moved about on it, it is not struck again.
      instrument.played.length = 0;
      document.dispatchEvent(new PointerEvent('pointermove', mouse));
      expect(heard()).toEqual([]);
      under = slice('minor', 11);
      document.dispatchEvent(new PointerEvent('pointermove', mouse));
      expect(heard()).toEqual([62, 65, 69]);
      // Let go of there, D minor is written, once: the click after it writes nothing.
      document.dispatchEvent(new PointerEvent('pointerup', mouse));
      slice('minor', 11).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      expect(written()).toEqual([62, 65, 69]);
      // The right button is no press.
      instrument.played.length = 0;
      slice('major', 1).dispatchEvent(new PointerEvent('pointerdown', { ...mouse, button: 2 }));
      expect(heard()).toEqual([]);

      // The middle is the chord sounding: at the cursor, A minor from middle C, shown, struck and written.
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 3.6 * zoom, clientY: 20 });
      theMiddle.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
      expect(ahead()).toEqual([69, 72, 76]);
      instrument.played.length = 0;
      under = theMiddle;
      theMiddle.dispatchEvent(new PointerEvent('pointerdown', mouse));
      expect(heard()).toEqual([69, 72, 76]);
      document.dispatchEvent(new PointerEvent('pointerup', mouse));
      expect(written()).toEqual([62, 65, 69, 69, 72, 76]);
      // The keys held, as they are held.
      theMiddle.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: null }));
      expect(ahead()).toEqual([]);
      midi.noteOn(50, clock.now());
      midi.noteOn(65, clock.now());
      midi.noteOn(69, clock.now());
      theMiddle.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
      expect(ahead()).toEqual([50, 65, 69]);
      // From a key, as a slice is.
      theMiddle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(written()).toEqual([50, 62, 65, 65, 69, 69, 69, 72, 76]);
    } finally {
      Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });

  it('shows the notes a slice of the circle would write while the pointer rests on it, and writes those', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    // C for a bar, in C major.
    const sketch = sketches.begin(
      {
        events: [60, 64, 67].flatMap((midi) => [
          { kind: 'noteOn' as const, atMs: 0, midi, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 2_000, midi },
        ]),
        beats: Array.from({ length: 8 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Pointed',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    clock.advance(1_000);
    // The cursor in the second bar, past the C.
    tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 2.6 * zoom, clientY: 20 });
    const circle = element('roll-circle');
    const slice = (ring: string, place: number): Element => {
      const found = circle.querySelector(`[data-ring="${ring}"][data-place="${String(place)}"] path`);
      if (found === null) {
        throw new Error('expected a slice');
      }
      return found;
    };
    const over = (on: Element): void => {
      on.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
    };
    const out = (from: Element, to: Element | null): void => {
      from.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: to }));
    };
    const highest = view.rollScene?.highest ?? 0;
    const ahead = (): string[] =>
      view.rollNotesShownAhead.map((note) => `${String(note.fromMs)}-${String(note.untilMs)}:${String(highest - note.row)}`).sort();
    const struck = (): string[] =>
      (sketches.find(sketch.id)?.events ?? []).flatMap((event) => (event.kind === 'noteOn' && event.atMs > 0 ? [String(event.midi)] : [])).sort();

    expect(ahead()).toEqual([]);
    // D minor: its keys, from the cursor's line to the next.
    over(slice('minor', 11));
    expect(ahead()).toEqual(['2500-3000:62', '2500-3000:65', '2500-3000:69']);
    // Onto G: its keys instead; off the circle, none.
    out(slice('minor', 11), slice('major', 1));
    over(slice('major', 1));
    expect(ahead()).toEqual(['2500-3000:67', '2500-3000:71', '2500-3000:74']);
    out(slice('major', 1), element('roll-body'));
    expect(ahead()).toEqual([]);
    // Out of the window altogether, none either.
    over(slice('major', 1));
    out(slice('major', 1), null);
    expect(ahead()).toEqual([]);
    // Pressed, exactly what was shown is written, and the next place shown.
    over(slice('major', 1));
    slice('major', 1).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(struck()).toEqual(['67', '71', '74']);
    expect(ahead()).toEqual(['3000-3500:67', '3000-3500:71', '3000-3500:74']);
    // The drawer deleting the chords it keeps leaves the circle as it is: a press there still writes.
    sketches.keepTheChord([60, 63, 67]);
    element<HTMLButtonElement>('roll-chords-forget').click();
    expect(element('roll-chords-forget').getAttribute('aria-pressed')).toBe('true');
    out(slice('major', 1), element('roll-body'));
    over(slice('minor', 11));
    expect(ahead()).toEqual(['3000-3500:62', '3000-3500:65', '3000-3500:69']);
  });

  it('draws the way the music came round the circle to the cursor, the older steps fainter, four chords at most', async () => {
    const { view, sketches, clock } = createRig();
    await view.initialize();
    const held = (midis: readonly number[], atMs: number, upAtMs: number) =>
      midis.flatMap((midi) => [
        { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: upAtMs, midi },
      ]);
    // C, A minor, F, G and C again, a bar each.
    sketches.begin(
      {
        events: [
          ...held([60, 64, 67], 0, 2_000),
          ...held([57, 60, 64], 2_000, 4_000),
          ...held([53, 57, 60], 4_000, 6_000),
          ...held([55, 59, 62], 6_000, 8_000),
          ...held([60, 64, 67], 8_000, 10_000),
        ],
        beats: Array.from({ length: 20 }, (_, beat) => ({ atMs: beat * 500, beat: beat % 4, beatsInBar: 4 })),
      },
      'Way',
      1,
    );
    element<HTMLButtonElement>('focus-scores').click();
    element<HTMLButtonElement>('scores-show-sketches').click();
    await editTheSketch();
    element<HTMLButtonElement>('roll-chords-open').click();
    const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
    const cursorAt = (ms: number): void => {
      clock.advance(1_000);
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: (ms / 1000) * zoom, clientY: 20 });
    };
    const steps = (): string[] =>
      [...element('roll-circle').querySelectorAll('.roll-circle__step')].map(
        (step) => `${step.getAttribute('data-from') ?? ''} > ${step.getAttribute('data-to') ?? ''} ${step.getAttribute('stroke-opacity') ?? ''}`,
      );

    expect(steps()).toEqual([]);
    // Over the slices, and under their names, which it never hides; the chord sounding in the middle over all.
    const layers = [...(element('roll-circle').querySelector('.roll-circle__drawing')?.children ?? [])].map((layer) => layer.getAttribute('class'));
    expect(layers.slice(-4)).toEqual(['roll-circle__middle', 'roll-circle__way', 'roll-circle__names', 'roll-circle__sounding']);
    expect(layers.slice(0, -4).every((layer) => layer === 'roll-circle__chord')).toBe(true);
    cursorAt(2_600);
    expect(steps()).toEqual(['major 0 > minor 0 0.90']);
    cursorAt(6_600);
    expect(steps()).toEqual(['major 0 > minor 0 0.40', 'minor 0 > major 11 0.65', 'major 11 > major 1 0.90']);
    // Four chords at most: the first C left behind as the last comes.
    cursorAt(8_600);
    expect(steps()).toEqual(['minor 0 > major 11 0.40', 'major 11 > major 1 0.65', 'major 1 > major 0 0.90']);
    // Back, and the way goes back with the cursor.
    cursorAt(1_000);
    expect(steps()).toEqual([]);
  });
});
