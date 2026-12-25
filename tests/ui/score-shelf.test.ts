// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { twoBarExercise } from '../support/fixtures.js';
import {
  mountRealMarkup,
  type Rig,
  createRig,
  element,
  rowButton,
  waitFor,
  confirmDeletion,
  confirmByTyping,
  onAFreshPage,
} from '../support/theView.js';

onAFreshPage();

describe('the shelf of scores', () => {
  describe('how hard a piece is said to be', () => {
    async function shelved(rig: Rig, titles: readonly string[]): Promise<void> {
      let at = 1_000;
      for (const title of titles) {
        await rig.runtime.scores.keep(twoBarExercise({ title }), at);
        at += 1_000;
      }
      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    function rowTitles(): readonly string[] {
      return [...element('scores-list').querySelectorAll('.takes__name')].map(
        (name) => name.getAttribute('title') ?? '',
      );
    }

    function marks(): readonly string[] {
      return [...element('scores-list').querySelectorAll('.scores__stars')].map(
        (mark) => mark.textContent ?? '',
      );
    }

    /** Presses a row's star and waits for the sheet: it asks the notes first. */
    async function askedHowHard(): Promise<void> {
      rowButton('scores-list', 'How hard is this score?').click();
      await waitFor(() => !element('sheet-stars').hidden);
    }

    const looksOf = (rig: Rig, title: string): number =>
      rig.runtime.scores.list().find((score) => score.title === title)?.howHardItLooks ?? Number.NaN;

    it('asks the reader, and keeps what they say on the row', async () => {
      // His: "кнопка щоб редагувати складність знаходиться у списку на кожному
      // itemі", and the number is his - "від 1 до 10 зірочок... 2.2 2.3 2.7".
      const rig = createRig();
      await shelved(rig, ['City of Tears']);
      expect(marks()).toEqual([`☆ ${looksOf(rig, 'City of Tears').toFixed(1)}`]);

      await askedHowHard();
      element<HTMLInputElement>('stars-value').value = '2.7';
      element<HTMLButtonElement>('stars-yes').click();
      await waitFor(() => rig.runtime.scores.theStarsFor('City of Tears') === 2.7);

      expect(marks()).toEqual(['★ 2.7']);
      expect(element('sheet-stars').hidden).toBe(true);
    });

    it('wears the colour of the star it falls in', async () => {
      // The page says which rung, and the sheet says what colour that is. His:
      // "чи можливо зірочку підсвічувати різними кольорами для кожного рівня?".
      const rig = createRig();
      await shelved(rig, ['Gentle', 'Brutal', 'Unjudged']);
      const idOf = (title: string): string =>
        rig.runtime.scores.list().find((score) => score.title === title)?.id ?? '';
      await rig.runtime.scores.keepTheStars(idOf('Gentle'), 2.7, 1_000);
      await rig.runtime.scores.keepTheStars(idOf('Brutal'), 9.4, 1_000);

      element<HTMLButtonElement>('focus-scores').click();
      const bands = [...element('scores-list').querySelectorAll('.scores__stars')].map(
        (mark) => mark.getAttribute('data-band'),
      );

      // Newest first, which is the order they were shelved in reverse; the
      // one nobody judged wears the band its notes put it in.
      expect(bands).toEqual([String(Math.floor(looksOf(rig, 'Unjudged'))), '9', '2']);
    });

    it('takes the reader mark off with Auto, which says and leaves what the notes say', async () => {
      const rig = createRig();
      await shelved(rig, ['City of Tears']);
      const kept = rig.runtime.scores.list()[0];
      await rig.runtime.scores.keepTheStars(kept?.id ?? '', 9.4, 1_000);
      const looks = looksOf(rig, 'City of Tears').toFixed(1);

      await askedHowHard();
      expect(element('stars-none').textContent).toBe(`Auto · ${looks}`);
      element<HTMLButtonElement>('stars-none').click();
      await waitFor(() => rig.runtime.scores.theStarsFor('City of Tears') === null);

      expect(marks()).toEqual([`☆ ${looks}`]);
    });

    it('works out how hard a piece kept before this looks as the box opens, and offers it', async () => {
      const rig = createRig();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'City of Tears' }), 1_000);
      const looks = looksOf(rig, 'City of Tears');
      const stored = await rig.scoreStore.read('score:City of Tears');
      if (stored === null) {
        throw new Error('kept');
      }
      const { howHardItLooks: _taken, ...older } = stored;
      await rig.scoreStore.write(older);
      await rig.runtime.scores.load();
      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(marks()).toEqual(['']);

      await askedHowHard();

      expect(element('stars-none').textContent).toBe(`Auto · ${looks.toFixed(1)}`);
      expect(element<HTMLInputElement>('stars-value').value).toBe(looks.toFixed(1));
    });

    it('leaves the mark alone when the reader backs out', async () => {
      // Which is the whole difference between Cancel and Auto. Two ways out
      // of a dialog that both do nothing would be one too many.
      const rig = createRig();
      await shelved(rig, ['City of Tears']);
      const kept = rig.runtime.scores.list()[0];
      await rig.runtime.scores.keepTheStars(kept?.id ?? '', 9.4, 1_000);

      await askedHowHard();
      element<HTMLInputElement>('stars-value').value = '1';
      element<HTMLButtonElement>('stars-no').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(rig.runtime.scores.theStarsFor('City of Tears')).toBe(9.4);
      expect(element('sheet-stars').hidden).toBe(true);
    });

    it('treats Set over an empty box as nothing to say, not as Auto', async () => {
      // Auto is a button of its own. Emptying the box and pressing Set is a
      // reader who has not decided, and the mark they had stands.
      const rig = createRig();
      await shelved(rig, ['City of Tears']);
      const kept = rig.runtime.scores.list()[0];
      await rig.runtime.scores.keepTheStars(kept?.id ?? '', 9.4, 1_000);

      await askedHowHard();
      element<HTMLInputElement>('stars-value').value = '';
      element<HTMLButtonElement>('stars-yes').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(rig.runtime.scores.theStarsFor('City of Tears')).toBe(9.4);
      expect(element('sheet-stars').hidden).toBe(true);
    });

    it('opens the box on the mark the piece already has', async () => {
      const rig = createRig();
      await shelved(rig, ['City of Tears']);
      const kept = rig.runtime.scores.list()[0];
      await rig.runtime.scores.keepTheStars(kept?.id ?? '', 9.4, 1_000);

      await askedHowHard();

      expect(element<HTMLInputElement>('stars-value').value).toBe('9.4');
    });

    it('opens the box on what the notes say, where the reader has said nothing', async () => {
      const rig = createRig();
      await shelved(rig, ['City of Tears']);

      await askedHowHard();

      expect(element<HTMLInputElement>('stars-value').value).toBe(looksOf(rig, 'City of Tears').toFixed(1));
    });

    it('orders the shelf by what the reader said, and remembers the order', async () => {
      // His: "мати можливість сортувати за складністю, та цей фільтр має
      // запамятовуватись".
      const rig = createRig();
      await shelved(rig, ['Gentle', 'Brutal']);
      const gentle = rig.runtime.scores.list().find((score) => score.title === 'Gentle');
      const brutal = rig.runtime.scores.list().find((score) => score.title === 'Brutal');
      await rig.runtime.scores.keepTheStars(gentle?.id ?? '', 2.2, 1_000);
      await rig.runtime.scores.keepTheStars(brutal?.id ?? '', 9.4, 1_000);

      const order = element<HTMLSelectElement>('scores-order');
      order.value = 'easiest';
      order.dispatchEvent(new Event('change', { bubbles: true }));

      expect(rowTitles()).toEqual(['Gentle', 'Brutal']);
      expect(rig.runtime.controller.settings.scoreOrder).toBe('easiest');

      order.value = 'hardest';
      order.dispatchEvent(new Event('change', { bubbles: true }));

      expect(rowTitles()).toEqual(['Brutal', 'Gentle']);
      expect(rig.runtime.controller.settings.scoreOrder).toBe('hardest');
    });

    it('opens the shelf in the order it was left in', async () => {
      // The point of remembering it: a shelf that went back to "recent" every
      // evening is a control nobody uses twice.
      const rig = createRig();
      rig.runtime.controller.updateSettings({ scoreOrder: 'hardest' });
      await shelved(rig, ['Gentle', 'Brutal']);
      const gentle = rig.runtime.scores.list().find((score) => score.title === 'Gentle');
      const brutal = rig.runtime.scores.list().find((score) => score.title === 'Brutal');
      await rig.runtime.scores.keepTheStars(gentle?.id ?? '', 2.2, 1_000);
      await rig.runtime.scores.keepTheStars(brutal?.id ?? '', 9.4, 1_000);

      element<HTMLButtonElement>('focus-scores').click();

      expect(element<HTMLSelectElement>('scores-order').value).toBe('hardest');
      expect(rowTitles()).toEqual(['Brutal', 'Gentle']);
    });
  });

  describe('the scores kept between visits', () => {
    async function keepOne(rig: Rig, title = 'Something Borrowed'): Promise<void> {
      await rig.runtime.scores.keep(twoBarExercise({ title }), 1_000);
      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    it('says nothing when the library is empty', async () => {
      const { view } = createRig();
      await view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(element('scores-empty').hidden).toBe(false);
    });

    it('lists what an earlier visit kept', async () => {
      const rig = createRig();
      await keepOne(rig);

      expect(element('scores-list').childElementCount).toBe(1);
      expect(element('scores-list').textContent).toContain('Something Borrowed');
      expect(element('scores-list').textContent).toContain('2 bars');
    });

    it('narrows the list to what was typed', async () => {
      // Thirty-odd arrangements is past the point where a list is read; and
      // what a reader remembers of a name is rarely its first word, so the
      // words are matched in any order.
      const rig = createRig();
      await keepOne(rig, 'Hollow Knight - City of Tears');
      await keepOne(rig, 'Clair de Lune');

      const search = element<HTMLInputElement>('scores-search');
      search.value = 'tears city';
      search.dispatchEvent(new Event('input'));

      expect(element('scores-list').childElementCount).toBe(1);
      expect(element('scores-list').textContent).toContain('City of Tears');

      search.value = 'nocturne';
      search.dispatchEvent(new Event('input'));

      // Said in the reader's own words rather than as "nothing kept yet",
      // which would be a lie about a library that has two scores in it.
      expect(element('scores-list').childElementCount).toBe(0);
      expect(element('scores-empty').hidden).toBe(false);
      expect(element('scores-empty').textContent).toContain('nocturne');
    });

    it('forgets what was typed when the sheet is raised again', async () => {
      const rig = createRig();
      await keepOne(rig, 'Clair de Lune');
      const search = element<HTMLInputElement>('scores-search');
      search.value = 'nothing like this';
      search.dispatchEvent(new Event('input'));
      expect(element('scores-list').childElementCount).toBe(0);

      element<HTMLButtonElement>('focus-scores').click();

      // A search left over from yesterday reads as a library that has lost
      // most of its scores.
      expect(search.value).toBe('');
      expect(element('scores-list').childElementCount).toBe(1);
    });

    it('says how long ago each one was read', async () => {
      // The list is ordered by that and by nothing else, and an order nobody
      // can see the reason for is read as no order at all.
      const rig = createRig();
      await keepOne(rig, 'Read Yesterday');
      await rig.runtime.scores.markRead('Read Yesterday', Date.now() - 86_400_000);

      element<HTMLButtonElement>('focus-scores').click();

      expect(element('scores-list').textContent).toContain('yesterday');
    });

    it('generates a new exercise unless it is told otherwise', async () => {
      const rig = createRig();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Kept Piece' }), 1_000);

      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // What opening this has always done, and still the default: the
      // library lives in a database that answers later than the page draws.
      expect(rig.runtime.controller.openedExercise).toBeNull();
    });

    it('puts back the piece that was being worked on', async () => {
      const rig = createRig();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Imported Later' }), 2_000);
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Read Later' }), 1_000);
      await rig.runtime.scores.markRead('Read Later', 3_000);
      rig.runtime.controller.updateSettings({ whatOpens: 'last' });

      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // The one he read last, not the one that arrived last.
      expect(rig.runtime.controller.openedExercise?.title).toBe('Read Later');
    });

    it('puts back the sketch worked on last, written down, and a new exercise where there is none', async () => {
      const played = {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      };
      const rig = createRig();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Read Later' }), 1_000);
      await rig.runtime.scores.markRead('Read Later', 3_000);
      const older = rig.sketches.begin(played, 'Older idea', 1);
      const idea = rig.sketches.begin(played, 'My idea', 2);
      rig.sketches.opened(older.id);
      rig.sketches.opened(idea.id);
      rig.runtime.controller.updateSettings({ whatOpens: 'lastSketch' });

      await rig.view.initialize();
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'My idea');
      // Open in the editor, over it written down.
      expect(element('sheet-roll').hidden).toBe(false);
      expect(element('roll-title').textContent).toBe('My idea');
      expect(element('roll-edit').getAttribute('aria-pressed')).toBe('true');
      element<HTMLButtonElement>('roll-close').click();
      expect(rig.runtime.controller.openedExercise?.title).toBe('My idea');
      // The scores sheet opens on the sketches, the list it came from.
      element<HTMLButtonElement>('focus-scores').click();
      expect([element('scores-show-sketches').getAttribute('aria-pressed'), element('sketches-list').hidden, element('scores-list').hidden]).toEqual(['true', false, true]);
      element<HTMLButtonElement>('scores-close').click();
      const options = [...element<HTMLSelectElement>('what-opens').options].map((option) => [option.value, option.textContent]);
      expect(options.slice(-2)).toEqual([
        ['lastSketch', 'The sketch I worked on last'],
        ['lastOfAll', 'Whatever I had open last'],
      ]);
      expect(element<HTMLSelectElement>('what-opens').value).toBe('lastSketch');
      // And none opened, a new exercise.
      mountRealMarkup();
      const empty = createRig();
      empty.sketches.begin(played, 'Never opened', 1);
      empty.runtime.controller.updateSettings({ whatOpens: 'lastSketch' });
      await empty.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(empty.runtime.controller.openedExercise).toBeNull();
    });

    it('puts back whatever was open last, the score read or the sketch worked on', async () => {
      const played = {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      };
      // The sketch opened after the score was read.
      const rig = createRig();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Read Earlier' }), 1_000);
      await rig.runtime.scores.markRead('Read Earlier', Date.now() - 60_000);
      rig.sketches.opened(rig.sketches.begin(played, 'Worked on since', 1).id);
      rig.runtime.controller.updateSettings({ whatOpens: 'lastOfAll' });
      await rig.view.initialize();
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'Worked on since');

      // The score read after the sketch was opened.
      mountRealMarkup();
      const later = createRig();
      later.sketches.opened(later.sketches.begin(played, 'Opened earlier', 1).id);
      await later.runtime.scores.keep(twoBarExercise({ title: 'Read Since' }), 1_000);
      await later.runtime.scores.markRead('Read Since', Date.now() + 60_000);
      later.runtime.controller.updateSettings({ whatOpens: 'lastOfAll' });
      await later.view.initialize();
      await waitFor(() => later.runtime.controller.openedExercise?.title === 'Read Since');
      // A score is read on the page: no editor over it, and the sheet on the scores.
      expect(element('sheet-roll').hidden).toBe(true);
      element<HTMLButtonElement>('focus-scores').click();
      expect(element('scores-show-scores').getAttribute('aria-pressed')).toBe('true');

      // Only a score, it; only a sketch, it.
      mountRealMarkup();
      const scoreOnly = createRig();
      await scoreOnly.runtime.scores.keep(twoBarExercise({ title: 'Only Read' }), 1_000);
      await scoreOnly.runtime.scores.markRead('Only Read', 3_000);
      scoreOnly.runtime.controller.updateSettings({ whatOpens: 'lastOfAll' });
      await scoreOnly.view.initialize();
      await waitFor(() => scoreOnly.runtime.controller.openedExercise?.title === 'Only Read');
      mountRealMarkup();
      const sketchOnly = createRig();
      sketchOnly.sketches.opened(sketchOnly.sketches.begin(played, 'Only Sketched', 1).id);
      sketchOnly.runtime.controller.updateSettings({ whatOpens: 'lastOfAll' });
      await sketchOnly.view.initialize();
      await waitFor(() => sketchOnly.runtime.controller.openedExercise?.title === 'Only Sketched');
      expect(element('roll-title').textContent).toBe('Only Sketched');
    });

    it('puts back the Solfege exercise opened last, asked as the list was left, where it was opened after the score and the sketch', async () => {
      // It opened the sketch instead: the list is on no shelf, and nothing
      // it opened was kept as having been opened.
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      first.runtime.controller.updateSettings({ whatOpens: 'lastOfAll' });
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      const choose = (id: string, value: string): void => {
        const list = element<HTMLSelectElement>(id);
        list.value = value;
        list.dispatchEvent(new Event('change', { bubbles: true }));
      };
      choose('solfege-dictation-mode', 'minor');
      choose('solfege-dictation-key', '-2');
      const before = Date.now();
      element<HTMLButtonElement>('solfege-dictation-open').click();
      await waitFor(() => first.runtime.controller.settings.solfegeAsked['opened'] === 'dictation-open');
      const openedAt = Number(first.runtime.controller.settings.solfegeAsked['opened-at']);
      expect(openedAt >= before && openedAt <= Date.now()).toBe(true);
      // A button that opened nothing is not what was opened last.
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      for (const chip of element('solfege-intervals-which').querySelectorAll<HTMLButtonElement>('[aria-pressed="true"]')) {
        chip.click();
      }
      element<HTMLButtonElement>('solfege-intervals-open').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(first.runtime.controller.settings.solfegeAsked['opened']).toBe('dictation-open');

      // Opened again as the app starts, after a score read before it: a round asked as the list was left.
      mountRealMarkup();
      const next = createRig(undefined, store);
      await next.runtime.scores.keep(twoBarExercise({ title: 'Read Before' }), 1_000);
      await next.runtime.scores.markRead('Read Before', before - 60_000);
      await next.view.initialize();
      await waitFor(() => next.runtime.controller.openedExercise?.title === 'Melodic dictation');
      expect([next.runtime.controller.openedExercise?.key.fifths, next.runtime.controller.openedExercise?.key.mode]).toEqual([-2, 'minor']);
      // The scores sheet opens on the Solfege list.
      element<HTMLButtonElement>('focus-scores').click();
      expect([element('scores-show-solfege').getAttribute('aria-pressed'), element('solfege').hidden]).toEqual(['true', false]);

      // Nor where a score was read since.
      mountRealMarkup();
      const read = createRig(undefined, store);
      await read.runtime.scores.keep(twoBarExercise({ title: 'Read Since' }), 1_000);
      await read.runtime.scores.markRead('Read Since', Date.now() + 60_000);
      await read.view.initialize();
      await waitFor(() => read.runtime.controller.openedExercise?.title === 'Read Since');

      // And not where a sketch was worked on since.
      mountRealMarkup();
      const sketched = createRig(undefined, store);
      sketched.sketches.opened(
        sketched.sketches.begin(
          {
            events: [
              { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
              { kind: 'noteOff' as const, atMs: 400, midi: 60 },
            ],
            beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
          },
          'Worked on since',
          1,
        ).id,
      );
      await sketched.view.initialize();
      await waitFor(() => sketched.runtime.controller.openedExercise?.title === 'Worked on since');
    });

    it('counts a sketch opened in the editor or written down as the one worked on last', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const played = {
        events: [
          { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: 400, midi: 60 },
        ],
        beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
      };
      const edited = rig.sketches.begin(played, 'Edited', 1);
      const written = rig.sketches.begin(played, 'Written', 2);
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      const row = (title: string): HTMLLIElement | undefined =>
        [...element('sketches-list').querySelectorAll('li')].find((each) => each.textContent?.includes(title) === true);
      row('Edited')?.querySelector<HTMLButtonElement>('button[title="Edit this sketch"]')?.click();
      expect(rig.sketches.openedLast?.sketch.id).toBe(edited.id);
      element<HTMLButtonElement>('roll-close').click();
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      row('Written')?.querySelector<HTMLButtonElement>('button[title="Write this sketch down as a score"]')?.click();
      expect(rig.sketches.openedLast?.sketch.id).toBe(written.id);
    });

    it('offers one of the kept scores at random', async () => {
      const rig = createRig();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'One' }), 1_000);
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Two' }), 2_000);
      rig.runtime.controller.updateSettings({ whatOpens: 'random' });

      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(['One', 'Two']).toContain(rig.runtime.controller.openedExercise?.title);
    });

    it('does not count its own choice as a reading', async () => {
      // Otherwise the random piece would push itself to the top of the
      // library on every visit, and the piece actually being worked on would
      // be somewhere down the list by the end of the week.
      const rig = createRig();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Older' }), 1_000);
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Newer' }), 2_000);
      await rig.runtime.scores.markRead('Older', 3_000);
      rig.runtime.controller.updateSettings({ whatOpens: 'random' });
      // Every stamp, and not merely the order: whichever of the two is
      // offered, none of them may move - and an order alone would pass by
      // luck on every run where the piece chosen was at the top already.
      const stamps = (): string[] =>
        rig.runtime.scores.list().map((score) => `${score.title} ${score.openedAtMs}`);
      const before = stamps();

      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(stamps()).toEqual(before);
      expect(before).toEqual(['Older 3000', 'Newer 2000']);
    });

    it('falls back to an exercise when there is nothing kept', async () => {
      const rig = createRig();
      rig.runtime.controller.updateSettings({ whatOpens: 'random' });

      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // There has to be something to read a moment from now, which is the
      // whole point of asking for a piece on opening.
      expect(rig.runtime.controller.openedExercise).toBeNull();
      expect(rig.runtime.controller.currentExercise).not.toBeNull();
    });

    it('counts playing a score as reading it', async () => {
      // The only way a score the program chose by itself can ever become the
      // piece being worked on.
      const rig = createRig();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Older' }), 1_000);
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Newer' }), 2_000);
      await rig.runtime.scores.markRead('Older', 3_000);
      rig.runtime.controller.updateSettings({ whatOpens: 'random' });
      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const opened = rig.runtime.controller.openedExercise?.title;
      const stampFor = (title: string | undefined): number =>
        rig.runtime.scores.list().find((score) => score.title === title)?.openedAtMs ?? 0;
      const before = stampFor(opened);

      rig.runtime.controller.start();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // The stamp and not the order: whichever of the two was offered, it is
      // read *now*, and a test that watched the order would pass by luck
      // whenever the piece chosen happened to be at the top already.
      expect(stampFor(opened)).toBeGreaterThan(before);
      expect(rig.runtime.scores.list()[0]?.title).toBe(opened);
    });

    it('shuts a rename with Escape, cancelling rather than applying', async () => {
      // A rename is a promise the page is holding. Hidden and not answered, the
      // await behind it never returns - which is what a list of sheets that
      // merely hid them would have done.
      const rig = createRig();
      await keepOne(rig, 'Imported score');
      rowButton('scores-list', 'Rename this score').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(element('sheet-rename').hidden).toBe(false);

      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(element('sheet-rename').hidden).toBe(true);
      // Unchanged: cancelling is not renaming to nothing, and it is not
      // renaming to the name that was already in the box either.
      expect(rig.runtime.scores.list()[0]?.title).toBe('Imported score');
    });

    it('gives a score the name the reader calls it by', async () => {
      // MuseScore arrangements arrive called things nobody says out loud.
      const rig = createRig();
      await keepOne(rig, 'Imported score');

      rowButton('scores-list', 'Rename this score').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(element('sheet-rename').hidden).toBe(false);
      // The name it has now, ready to be edited rather than retyped.
      expect(element<HTMLInputElement>('rename-name').value).toBe('Imported score');

      element<HTMLInputElement>('rename-name').value = 'Merry Christmas Mr Lawrence';
      element<HTMLButtonElement>('rename-yes').click();
      await waitFor(() => element('scores-list').textContent?.includes('Merry Christmas') === true);

      expect(element('sheet-rename').hidden).toBe(true);
      expect(rig.runtime.scores.list()[0]?.title).toBe('Merry Christmas Mr Lawrence');
    });

    it('has how a score was read follow it to the name it is given', async () => {
      // The controller carries the readings over, and is tested for that; the
      // rig's keeps none, so what is held here is that the shelf asks it to.
      const rig = createRig();
      await keepOne(rig, 'Imported score');
      const follow = vi.spyOn(rig.runtime.controller, 'followTheRename');

      rowButton('scores-list', 'Rename this score').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      element<HTMLInputElement>('rename-name').value = '  Merry Christmas Mr Lawrence ';
      element<HTMLButtonElement>('rename-yes').click();
      await waitFor(() => element('scores-list').textContent?.includes('Merry Christmas') === true);

      expect(follow.mock.calls).toEqual([['Imported score', 'Merry Christmas Mr Lawrence']]);
    });

    it('will not leave a score with no name at all', async () => {
      const rig = createRig();
      await keepOne(rig, 'Named');

      rowButton('scores-list', 'Rename this score').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      element<HTMLInputElement>('rename-name').value = '   ';
      element<HTMLButtonElement>('rename-yes').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Still asking, and saying why - a score with no name cannot be looked
      // for, and there is nothing sensible to fall back to.
      expect(element('sheet-rename').hidden).toBe(false);
      expect(element('rename-problem').hidden).toBe(false);
      expect(rig.runtime.scores.list()[0]?.title).toBe('Named');
    });

    it('refuses a name that would write over another score', async () => {
      const rig = createRig();
      await keepOne(rig, 'One');
      await keepOne(rig, 'Two');

      rowButton('scores-list', 'Rename this score').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      element<HTMLInputElement>('rename-name').value = 'One';
      element<HTMLButtonElement>('rename-yes').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // The title is the library's idea of identity, so obeying would delete
      // the other piece rather than rename this one.
      expect(rig.runtime.scores.list().map((score) => score.title).sort()).toEqual(['One', 'Two']);
    });

    it('adds a score from the sheet, through the one picker there is', async () => {
      const { view } = createRig();
      await view.initialize();
      const picker = element<HTMLInputElement>('score-file');
      let opened = 0;
      picker.addEventListener('click', () => {
        opened += 1;
      });

      element<HTMLButtonElement>('scores-add').click();

      // One way in, so a score opened from here is read and reported on
      // exactly as any other score is.
      expect(opened).toBe(1);
    });

    it('opens one without going back to the disk', async () => {
      const rig = createRig();
      await keepOne(rig);

      const open = element('scores-list').querySelector('button');
      (open as HTMLButtonElement | null)?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Which is the whole point: the file is chosen once and the piece is
      // afterwards simply there.
      expect(rig.runtime.controller.openedExercise?.title).toBe('Something Borrowed');
    });

    it('forgets one from its row', async () => {
      const rig = createRig();
      await keepOne(rig);

      rowButton('scores-list', 'Forget this score').click();
      await confirmDeletion();

      expect(rig.runtime.scores.isEmpty).toBe(true);
    });

    it('asks before forgetting one, because the row is a thumb wide', async () => {
      const rig = createRig();
      await keepOne(rig);

      rowButton('scores-list', 'Forget this score').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(element('sheet-confirm').hidden).toBe(false);

      element<HTMLButtonElement>('confirm-no').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(element('sheet-confirm').hidden).toBe(true);
      expect(rig.runtime.scores.isEmpty).toBe(false);
    });

    it('empties the shelf when the word is typed', async () => {
      const rig = createRig();
      await keepOne(rig);

      element<HTMLButtonElement>('scores-clear').click();
      await confirmByTyping();

      expect(rig.runtime.scores.isEmpty).toBe(true);
    });

    it('will not empty the shelf for a button press alone', async () => {
      // A row is one score and a mis-tap costs a file that is still on the
      // disk; this is the whole library, a thumb's width from that row.
      const rig = createRig();
      await keepOne(rig);

      element<HTMLButtonElement>('scores-clear').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(element<HTMLButtonElement>('confirm-yes').disabled).toBe(true);
      expect(element('confirm-typed').hidden).toBe(false);
      element<HTMLButtonElement>('confirm-yes').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(element('sheet-confirm').hidden).toBe(false);
      expect(rig.runtime.scores.isEmpty).toBe(false);
    });

    it('will not take a word that is not the word', async () => {
      const rig = createRig();
      await keepOne(rig);

      element<HTMLButtonElement>('scores-clear').click();
      await confirmByTyping('yes');

      expect(rig.runtime.scores.isEmpty).toBe(false);
    });

    it('says how much is about to go, and keeps the row question simple', async () => {
      const rig = createRig();
      await keepOne(rig, 'One');
      await keepOne(rig, 'Two');

      element<HTMLButtonElement>('scores-clear').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(element('confirm-text').textContent).toContain('2 kept scores');
      element<HTMLButtonElement>('confirm-no').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // One row is still one question with two buttons: what is lost there
      // is a row, and the file it came from is still on the disk.
      rowButton('scores-list', 'Forget this score').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(element('confirm-typed').hidden).toBe(true);
      expect(element<HTMLButtonElement>('confirm-yes').disabled).toBe(false);
    });
  });
});
