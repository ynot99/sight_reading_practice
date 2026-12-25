// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createRig, tapTheDrawing, element, editTheSketch, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the list of every chord there is', () => {
  describe('the list of all chords in the drawer', () => {
    /** A sketch with C4, E4 and D4 one after another, open in the editor with the drawer and the list open. */
    const openTheList = async () => {
      const rig = createRig();
      await rig.view.initialize();
      const sketch = rig.sketches.begin(
        {
          events: [
            [2_000, 2_400, 60],
            [2_500, 2_900, 64],
            [3_000, 3_400, 62],
          ].flatMap(([atMs = 0, upAtMs = 0, midi = 0]) => [
            { kind: 'noteOn' as const, atMs, midi, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: upAtMs, midi },
          ]),
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'All chords',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      element<HTMLButtonElement>('roll-chords-open').click();
      element<HTMLButtonElement>('chord-finder-open').click();
      const buttons = (): HTMLButtonElement[] => [
        ...element('chord-finder-list').querySelectorAll<HTMLButtonElement>('[data-found]'),
      ];
      const nameOf = (button: HTMLElement): string => button.querySelector('.roll-chords__name')?.textContent ?? '';
      return {
        ...rig,
        written: () => rig.sketches.find(sketch.id)?.events ?? [],
        chosen: () => (rig.view.rollScene?.notes ?? []).filter((note) => note.chosen === true).length,
        choose: (ms: number, midi: number, adding = true): void => {
          const zoom = Number(element<HTMLInputElement>('roll-zoom').value);
          const highest = rig.view.rollScene?.highest ?? 0;
          const scrolledDown =
            Number.parseFloat(
              element('roll-body').querySelector<HTMLElement>('.roll__keys-strip')?.style.getPropertyValue('--roll-y') ?? '0',
            ) || 0;
          tapTheDrawing({
            pointerType: 'mouse',
            button: 0,
            shiftKey: adding,
            clientX: (ms / 1000) * zoom,
            clientY: (highest - midi + 0.5) * 13 - scrolledDown,
          });
        },
        narrowTo: (size: string): void => {
          element('chord-finder').querySelector<HTMLButtonElement>(`[data-size="${size}"]`)?.click();
        },
        names: () => buttons().map(nameOf),
        chord: (name: string): HTMLButtonElement => {
          const found = buttons().find((button) => nameOf(button) === name);
          if (found === undefined) {
            throw new Error(`No ${name} in the list.`);
          }
          return found;
        },
        marked: () => buttons().filter((button) => button.getAttribute('aria-pressed') === 'true').map(nameOf),
        says: () => element('chord-finder-says').textContent,
        keep: element<HTMLButtonElement>('roll-chords-keep'),
        write: element<HTMLButtonElement>('chord-finder-write'),
        /** The keys of the sketch as pitch, start and end, but for the three it began with. */
        added: (): string[] => {
          const events = rig.sketches.find(sketch.id)?.events ?? [];
          return events
            .flatMap((event, index) => {
              const off = events.slice(index + 1).find((later) => later.kind === 'noteOff' && 'midi' in event && later.midi === event.midi);
              return event.kind === 'noteOn' ? [`${String(event.midi)}@${String(event.atMs)}-${String(off?.atMs)}`] : [];
            })
            .filter((key) => !['60@2000-2400', '64@2500-2900', '62@3000-3400'].includes(key))
            .sort();
        },
      };
    };

    it('takes the place of the key\'s chords, and lists those that have every note chosen, of the size asked for', async () => {
      const { choose, chord, names, narrowTo, says } = await openTheList();
      const open = element<HTMLButtonElement>('chord-finder-open');
      const sizes = (): string[] =>
        [...element('chord-finder').querySelectorAll('.chord-finder__size')].map((size) => size.getAttribute('aria-pressed') ?? '');
      expect([element('roll-chords-of-the-key').hidden, element('chord-finder').hidden]).toEqual([true, false]);
      expect(open.getAttribute('aria-pressed')).toBe('true');
      expect(names()).toHaveLength(252);
      expect(says()).toBe('Choose notes to see only the chords that have them.');

      // Scrolled down, and narrowed: another list, read from its top.
      const list = element('chord-finder-list');
      list.scrollTop = 300;
      choose(2_100, 60, false);
      expect(list.scrollTop).toBe(0);
      choose(2_600, 64);
      expect(says()).toBe('With C E');
      expect(sizes()).toEqual(['true', 'false', 'false', 'false']);
      narrowTo('triads');
      expect(sizes()).toEqual(['false', 'true', 'false', 'false']);
      expect(names()).toEqual(['C', 'Am', 'C+', 'E+', 'A♭+']);
      // The key's own told from the rest, and each says what it is.
      expect(names().map((name) => chord(name).dataset['ofTheKey'])).toEqual(['true', 'true', 'false', 'false', 'false']);
      expect(chord('Am').title).toBe('Hear Am (vi): A C E');
      expect(chord('E+').title).toBe('Hear E+ (III+, outside the key): E G♯ B♯');

      // A third note, which no triad has with them.
      choose(3_100, 62);
      expect(names()).toEqual([]);
      expect(says()).toBe('None of this size has C D E together. Choose fewer notes, or All.');
      narrowTo('');
      expect(names()).toContain('Cadd9');
      expect(says()).toBe('With C D E');

      open.click();
      expect([element('roll-chords-of-the-key').hidden, element('chord-finder').hidden]).toEqual([false, true]);
      expect(open.getAttribute('aria-pressed')).toBe('false');
    });

    it('sounds a chord pressed and marks it, writing nothing, even while the editing is silent', async () => {
      const { choose, chosen, chord, instrument, marked, names, narrowTo, runtime, says, written } = await openTheList();
      runtime.controller.updateSettings({ rollSounds: false });
      choose(2_100, 60, false);
      choose(2_600, 64);
      const [before, listed] = [written(), names()];
      const [heardBefore, chosenBefore] = [instrument.played.length, chosen()];

      const pressed = chord('Am7');
      element('chord-finder-list').scrollTop = 40;
      pressed.click();
      expect(element('chord-finder-list').scrollTop).toBe(40);

      expect(instrument.played.slice(heardBefore).map(({ midi }) => midi)).toEqual([69, 72, 76, 79]);
      expect(marked()).toEqual(['Am7']);
      expect(says()).toBe('Am7: A C E G');
      expect(written()).toEqual(before);
      expect(chosen()).toBe(chosenBefore);
      // The same list, its buttons with it: nothing under the finger was built again.
      expect(names()).toEqual(listed);
      expect(chord('Am7')).toBe(pressed);
      // Another pressed is the one marked.
      chord('Cmaj7').click();
      expect(marked()).toEqual(['Cmaj7']);
      // Still marked in a list that has it, and in one that does not, none.
      narrowTo('sevenths');
      expect(marked()).toEqual(['Cmaj7']);
      narrowTo('triads');
      expect(marked()).toEqual([]);
      expect(says()).toBe('With C E');
      narrowTo('');
      expect(marked()).toEqual([]);
    });

    it('keeps the chord marked, to be written from the drawer, and lets go of it', async () => {
      const { choose, chord, keep, sketches, written } = await openTheList();
      const kept = (): string[] =>
        [...document.querySelectorAll<HTMLElement>('.roll-chords__chord--kept .roll-chords__name')].map((name) => name.textContent ?? '');
      // The notes chosen are what narrows the list here, not what is kept.
      choose(2_100, 60, false);
      choose(2_600, 64);
      expect(keep.dataset['idle']).toBe('true');
      expect(keep.title).toBe('Keep a chord of the list, to write it from the chords of the key. Press one first.');
      keep.click();
      expect(sketches.keptChords()).toEqual([]);

      // The key's own triad is in the drawer already.
      chord('Am').click();
      expect(keep.dataset['idle']).toBe('true');
      expect(keep.title).toBe("Am is the key's own vi, among its chords already.");

      chord('Am7').click();
      expect(keep.dataset['idle']).toBeUndefined();
      expect(keep.title).toBe('Keep Am7, to write it from the chords of the key');
      keep.click();
      expect(sketches.keptChords()).toEqual([[69, 72, 76, 79]]);
      expect([keep.textContent, keep.title]).toEqual(['−', 'Take Am7 out of the chords kept']);
      expect(chord('Am7').classList.contains('roll-chords__chord--kept')).toBe(true);
      keep.click();
      expect(sketches.keptChords()).toEqual([]);
      expect(chord('Am7').classList.contains('roll-chords__chord--kept')).toBe(false);
      keep.click();

      // The ones kept are deleted where they are listed, with the chords of the key.
      const forget = element<HTMLButtonElement>('roll-chords-forget');
      expect(forget.dataset['idle']).toBe('true');
      expect(forget.title).toBe('Delete chords you kept. They are with the chords of the key: go back to them first.');
      forget.click();
      expect(forget.getAttribute('aria-pressed')).toBe('false');

      element<HTMLButtonElement>('chord-finder-open').click();
      expect(forget.dataset['idle']).toBeUndefined();
      // Back there, the keep is of the notes chosen again.
      expect(keep.title).toBe('Keep C E, the chosen notes, as a chord');
      const before = written().length;
      const drawer = [...element('roll-chords-list').querySelectorAll<HTMLButtonElement>('.roll-chords__chord--kept')];
      expect(drawer.map((button) => button.textContent)).toEqual(['Am7A4']);
      drawer[0]?.click();
      expect(written().length).toBe(before + 8);
      expect(kept()).toContain('Am7');
    });

    it('writes the chord marked under the notes chosen, which stay chosen, and another in its place', async () => {
      const { added, choose, chosen, chord, instrument, names, runtime, write } = await openTheList();
      const cursorAt = (): string | undefined =>
        element('roll-body').querySelector<HTMLElement>('.roll__place-mark')?.style.getPropertyValue('--roll-at');
      runtime.controller.updateSettings({ rollSounds: true });
      expect([write.dataset['idle'], write.title]).toEqual([
        'true',
        'Write a chord of the list under the chosen notes. Press one first.',
      ]);
      chord('Am').click();
      expect([write.dataset['idle'], write.title]).toEqual(['true', 'Write Am under the chosen notes. Choose the notes first.']);
      write.click();
      expect(added()).toEqual([]);

      choose(2_100, 60, false);
      choose(2_600, 64);
      const [listed, cursor] = [names(), cursorAt()];
      expect(cursor).toBeDefined();
      expect([write.dataset['idle'], write.title]).toEqual([
        undefined,
        'Write Am under the chosen notes, for as long as they last',
      ]);
      let heard = instrument.played.length;
      write.click();
      // From C, where the first of them begins, to the end of E, all of it under C.
      expect(added()).toEqual(['45@2000-2900', '48@2000-2900', '52@2000-2900']);
      expect(instrument.played.slice(heard).map(({ midi }) => midi)).toEqual([45, 48, 52]);
      expect(chosen()).toBe(2);
      expect(names()).toEqual(listed);
      expect(cursorAt()).toBe(cursor);

      // Again, it is there: only heard, and no step to put back.
      heard = instrument.played.length;
      write.click();
      expect(added()).toHaveLength(3);
      expect(instrument.played.slice(heard).map(({ midi }) => midi)).toEqual([45, 48, 52]);

      chord('C').click();
      write.click();
      expect(added()).toEqual(['48@2000-2900', '52@2000-2900', '55@2000-2900']);

      // Each one change, put back as one, the notes still chosen; and what an undo brings back is replaced as well.
      const undo = element<HTMLButtonElement>('roll-undo');
      undo.click();
      expect(added()).toEqual(['45@2000-2900', '48@2000-2900', '52@2000-2900']);
      expect(chosen()).toBe(2);
      chord('C6').click();
      write.click();
      expect(added()).toEqual(['48@2000-2900', '52@2000-2900', '55@2000-2900', '57@2000-2900']);
      undo.click();
      undo.click();
      expect(added()).toEqual([]);
      expect(undo.dataset['idle']).toBe('true');
    });

    it('takes the place of no chord of another sketch, though it stands where one written from the list did', async () => {
      const { added, choose, chord, sketches, written, write } = await openTheList();
      choose(2_100, 60, false);
      choose(2_600, 64);
      chord('C').click();
      write.click();
      expect(added()).toEqual(['48@2000-2900', '52@2000-2900', '55@2000-2900']);
      // The same notes and the same chord, there by the writer's own hand.
      const other = sketches.begin({ events: written(), beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })) }, 'Another', 9);
      element<HTMLButtonElement>('roll-close').click();
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      const row = [...element('sketches-list').querySelectorAll('li')].find((each) => each.textContent?.includes('Another') === true);
      await editTheSketch(row?.querySelector<HTMLButtonElement>('button[title="Edit this sketch"]'));
      choose(2_100, 60, false);
      choose(2_600, 64);
      chord('Am').click();
      write.click();
      const pitches = (sketches.find(other.id)?.events ?? []).flatMap((event) =>
        event.kind === 'noteOn' && event.midi < 60 ? [event.midi] : [],
      );
      expect(pitches.sort((low, high) => low - high)).toEqual([45, 48, 52, 55]);
    });

    it('writes from the list only while it is open, and only where there is room under the notes', async () => {
      const { added, choose, chord, view, write } = await openTheList();
      const open = element<HTMLButtonElement>('chord-finder-open');
      expect(write.hidden).toBe(false);
      open.click();
      expect(write.hidden).toBe(true);
      open.click();
      expect(write.hidden).toBe(false);
      choose(2_100, 60, false);
      chord('C').click();
      // Moved down to where no chord fits under it.
      const down = (): void => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowDown', code: 'ArrowDown', shiftKey: true }),
        );
      };
      down();
      down();
      down();
      expect((view.rollScene?.notes ?? []).filter((note) => note.chosen === true)).toHaveLength(1);
      expect([write.dataset['idle'], write.title]).toEqual([
        'true',
        'Write C under the chosen notes. They are too low for it: choose higher ones.',
      ]);
      const before = added();
      write.click();
      expect(added()).toEqual(before);
    });

    it('follows the key: its chords first, called as it calls them', async () => {
      const { chord, marked, names, narrowTo } = await openTheList();
      narrowTo('triads');
      expect(names().slice(0, 4)).toEqual(['C', 'Csus4', 'Csus2', 'C5']);
      chord('D♭').click();
      const tonic = element<HTMLSelectElement>('roll-key');
      const scale = element<HTMLSelectElement>('roll-scale');
      scale.value = 'minor';
      scale.dispatchEvent(new Event('change'));
      tonic.value = '6';
      tonic.dispatchEvent(new Event('change'));
      // F sharp minor, where the chord marked is its dominant, C sharp.
      expect(names()[0]).toBe('F♯m');
      expect(marked()).toEqual(['C♯']);
    });
  });
});
