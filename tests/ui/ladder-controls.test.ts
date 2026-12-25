// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { twoBarExercise } from '../support/fixtures.js';
import { createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the ladder', () => {
  describe('the sheet of what a fresh exercise is made of', () => {
    it('opens from beside the button that makes one, over the scores', async () => {
      const { view } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-scores').click();

      element<HTMLButtonElement>('scores-exercise').click();

      const sheet = element('sheet-exercise');
      expect(sheet.hidden).toBe(false);
      // Over the scores, so shutting it goes back to them.
      expect(element('sheet-scores').hidden).toBe(false);
      expect(Number(sheet.dataset['over'])).toBeGreaterThan(Number(element('sheet-scores').dataset['over']));
      // Beside the button, in one row with it.
      expect(element('scores-exercise').parentElement).toBe(element('scores-fresh').parentElement);
    });

    it('holds everything a fresh exercise is made of, and the settings no longer do', () => {
      const sheet = element('sheet-exercise');
      for (const id of ['grades', 'ladder-up', 'measures', 'tempo', 'preset', 'rhythm', 'key', 'time-signature']) {
        expect({ id, here: sheet.contains(element(id)) }).toEqual({ id, here: true });
      }
      // What steps off the route is folded away under the rest.
      for (const id of ['preset', 'rhythm', 'key', 'time-signature']) {
        expect({ id, folded: element(id).closest('details') !== null }).toEqual({ id, folded: true });
      }
      const settings = element('sheet-settings');
      expect(settings.querySelector('[data-chooses="exercise"]')).toBeNull();
      expect(settings.querySelector('[data-pane~="exercise"]')).toBeNull();
      // And the judging log is for finding out why, with the timings, not
      // beside the backup a reader saves their scores with.
      for (const id of ['copy-judging', 'save-judging']) {
        expect({ id, pane: element(id).closest('[data-pane]')?.getAttribute('data-pane') }).toEqual({
          id,
          pane: 'developers',
        });
      }
    });

    it('offers each grade, lights the one being read, and puts a reader on its first rung', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      const grades = [...element('grades').querySelectorAll<HTMLButtonElement>('.grades__grade')];
      expect(grades.map((button) => button.textContent)).toEqual(['Initial', '1', '2', '3', '4', '5']);
      expect(grades.map((button) => button.getAttribute('aria-label'))).toContain('Grade 3');
      // Off the route, nothing is lit and nothing is said of a grade.
      expect(grades.filter((button) => button.getAttribute('aria-pressed') === 'true')).toEqual([]);
      expect(element('grade-new').textContent).toBe('');

      const before = runtime.controller.currentExercise;
      grades[3]?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runtime.controller.ladderStep?.id).toBe('grade-3.wide');
      expect(grades.map((button) => button.getAttribute('aria-pressed'))).toEqual([
        'false',
        'false',
        'false',
        'true',
        'false',
        'false',
      ]);
      expect(element('grade-new').textContent).toContain('New at Grade 3');
      expect(element<HTMLSelectElement>('preset').value).toBe('wide-grand-staff');
      // A grade chosen is a page to read now.
      expect(runtime.controller.currentExercise).not.toBe(before);

      // A rhythm chosen by hand leaves the route, and the grade with it.
      const rhythm = element<HTMLSelectElement>('rhythm');
      rhythm.value = 'triplets';
      rhythm.dispatchEvent(new Event('change'));
      await Promise.resolve();
      expect(grades.filter((button) => button.getAttribute('aria-pressed') === 'true')).toEqual([]);
      expect(element('grade-new').textContent).toBe('');
      expect(element('grade-not-yet').textContent).toBe('');
    });
  });

  describe('the readings in a row at a rung', () => {
    /** Puts the reader on a rung, with a page from it on the stand. */
    async function onARung(rig: ReturnType<typeof createRig>): Promise<void> {
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ modeId: 'mode.wait', countInBars: 0 });
      rig.runtime.controller.selectLadderStep('grade-1.three');
      element<HTMLButtonElement>('ladder-up').click();
      element<HTMLButtonElement>('ladder-down').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    /** Plays every step of the page as written, to the end. */
    function readItCleanly(rig: ReturnType<typeof createRig>): void {
      element<HTMLButtonElement>('focus-play').click();
      const session = rig.runtime.controller.session;
      for (let guard = 400; session?.status === 'running' && guard > 0; guard -= 1) {
        const step = session.currentStep;
        if (step === null) {
          break;
        }
        for (const midi of step.expectedMidi) {
          rig.midi.noteOn(midi, rig.clock.now());
        }
      }
    }

    /** The marks of a track as `.` for each place and `|` where the reader is. */
    function marksIn(within: HTMLElement): string {
      return [...within.querySelectorAll('.ladder-track__mark')]
        .map((mark) => (mark.classList.contains('ladder-track__mark--here') ? '|' : '.'))
        .join('');
    }

    /** The rungs a track names at its two ends. */
    function endsIn(within: HTMLElement): (string | null)[] {
      return [...within.querySelectorAll('.ladder-track__end')].map((end) => end.textContent);
    }

    /** What the page was told to print after its title, marks as in `marksIn`. */
    function printedAfterTheTitle(rig: ReturnType<typeof createRig>): string | null {
      const rung = rig.renderer.rung;
      return rung === null ? null : `${rung.label} ${rung.marks.map((mark) => (mark.here ? '|' : '.')).join('')}`;
    }

    it('prints the rung after the title only while a generated page is on it', async () => {
      const rig = createRig();
      await rig.view.initialize();
      // Off the route, which is where a first visit begins.
      expect(rig.renderer.rung).toBeNull();

      await onARung(rig);
      expect(printedAfterTheTitle(rig)).toBe('Grade 1 · b ..|..');
      // And the sheet that sets it, under the arrows.
      expect(marksIn(element('ladder-track'))).toBe('..|..');

      // A score is not on the ladder.
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      expect(rig.renderer.rung).toBeNull();
    });

    it('names the rungs either side under the arrows, so a step by hand shows', async () => {
      // Arriving at a rung starts its readings afresh, so on their own the
      // marks look the same on every rung.
      const rig = createRig();
      await onARung(rig);
      expect(endsIn(element('ladder-track'))).toEqual(['Grade 1 · a', 'Grade 1 · c']);

      element<HTMLButtonElement>('ladder-up').click();

      expect(endsIn(element('ladder-track'))[0]).toBe('Grade 1 · b');
      expect(printedAfterTheTitle(rig)).toBe('Grade 1 · c ..|..');
    });

    it('moves the mark for a clean reading, and draws the track under the verdict', async () => {
      const rig = createRig();
      await onARung(rig);

      readItCleanly(rig);

      expect(rig.runtime.controller.settings.ladderStreak).toBe(1);
      expect(printedAfterTheTitle(rig)).toBe('Grade 1 · b ...|.');
      const track = element('result').querySelector<HTMLElement>('.ladder-track');
      expect(track).not.toBeNull();
      expect(marksIn(track ?? element('result'))).toBe('...|.');
      // Under the verdict, the two rungs either way are named.
      expect(endsIn(track ?? element('result'))).toEqual(['Grade 1 · a', 'Grade 1 · c']);
    });

    it('draws no track under the verdict on a score', async () => {
      const rig = createRig();
      await onARung(rig);
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));

      readItCleanly(rig);

      expect(element('score-verdict').hidden).toBe(false);
      expect(element('result').querySelector('.ladder-track')).toBeNull();
    });
  });

  describe('the ladder arrows', () => {
    it('starts at the first rung and names it', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      element<HTMLButtonElement>('ladder-up').click();
      await Promise.resolve();

      expect(runtime.controller.ladderStep?.label).toBe('Initial · a');
      expect(element('ladder-step').textContent).toBe('Initial · a, 1 of 27');
      expect(element('ladder-description').textContent).toContain('five fingers from C');
      // What the grade adds, and what a test at it has that is not written yet.
      expect(element('grade-new').textContent).toContain('New at Initial: each hand alone');
      expect(element('grade-not-yet').textContent).toBe('Not written here yet: legato phrases under a slur.');
      // Nowhere below the bottom to go.
      expect(element<HTMLButtonElement>('ladder-down').disabled).toBe(true);
    });

    it('says where a rung draws its key and metre, and takes it back on a rung that does not', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      const key = element<HTMLSelectElement>('key');
      const time = element<HTMLSelectElement>('time-signature');

      runtime.controller.selectLadderStep('grade-1.keys');
      element<HTMLButtonElement>('ladder-up').click();
      element<HTMLButtonElement>('ladder-down').click();
      await Promise.resolve();
      expect(key.value).toBe('drawn');
      expect(key.selectedOptions[0]?.textContent).toBe('Drawn each time: G major, F major, A minor');
      // The new keys only: the metre is the route's own.
      expect(time.value).toBe('3/4');
      expect(time.querySelector('option[value="drawn"]')).toBeNull();

      element<HTMLButtonElement>('ladder-up').click();
      await Promise.resolve();
      expect(key.selectedOptions[0]?.textContent).toBe('Drawn each time from 5 keys');
      expect(time.selectedOptions[0]?.textContent).toBe('Drawn each time: 4/4, 3/4, 2/4');

      // Choosing the drawn answer again is staying where the route put you.
      key.dispatchEvent(new Event('change'));
      expect(runtime.controller.ladderStep?.id).toBe('grade-1.all');

      // The material too, where the rung draws it.
      const preset = element<HTMLSelectElement>('preset');
      expect(preset.querySelector('option[value="drawn"]')).toBeNull();
      runtime.controller.selectLadderStep('grade-5.all');
      element<HTMLButtonElement>('ladder-down').click();
      element<HTMLButtonElement>('ladder-up').click();
      await Promise.resolve();
      expect(preset.selectedOptions[0]?.textContent).toBe(
        'Drawn each time: Melody over intervals, Broken chords in both hands, Sequences',
      );
      preset.dispatchEvent(new Event('change'));
      expect(runtime.controller.ladderStep?.id).toBe('grade-5.all');
      runtime.controller.selectLadderStep('grade-1.all');
      element<HTMLButtonElement>('ladder-down').click();
      element<HTMLButtonElement>('ladder-up').click();
      await Promise.resolve();
      expect(preset.querySelector('option[value="drawn"]')).toBeNull();

      // And a rung of one key says that key, with nothing drawn left behind.
      element<HTMLButtonElement>('ladder-down').click();
      element<HTMLButtonElement>('ladder-down').click();
      await Promise.resolve();
      expect(key.value).toBe('0:major');
      expect(key.querySelectorAll('option[value="drawn"]')).toHaveLength(0);
      expect(time.querySelectorAll('option[value="drawn"]')).toHaveLength(0);
    });

    it('brings the selectors with it', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      element<HTMLButtonElement>('ladder-up').click();
      await Promise.resolve();
      element<HTMLButtonElement>('ladder-up').click();
      await Promise.resolve();

      expect(runtime.controller.ladderStep?.label).toBe('Initial · b');
      // The rung is what is being practised, so the controls have to agree.
      expect(element<HTMLSelectElement>('rhythm').value).toBe('calm');
      expect(element<HTMLSelectElement>('preset').value).toBe('left-hand-five');
    });

    it('says plainly when the reader has left the route', async () => {
      const { view } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('ladder-up').click();
      await Promise.resolve();

      const rhythm = element<HTMLSelectElement>('rhythm');
      rhythm.value = 'triplets';
      rhythm.dispatchEvent(new Event('change'));
      await Promise.resolve();

      expect(element('ladder-step').textContent).toBe('Off the ladder');
      expect(element('ladder-description').textContent).toContain('by hand');
      // Both arrows stay live: leaving is not a trap.
      expect(element<HTMLButtonElement>('ladder-down').disabled).toBe(false);
      expect(element<HTMLButtonElement>('ladder-up').disabled).toBe(false);
    });
  });

  it('says which rung the route has reached, where the material is chosen', async () => {
    // The ladder is the half of this program that is actually sight-reading
    // - music nobody has seen before - and from the sheet that asks what to
    // put on the stand it was invisible, which is most of why it goes
    // unused. Said beside the one row that puts fresh material there.
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();

    // Settings chosen by hand are said plainly, which is where the rig
    // starts and where a reader who set the level themselves stands.
    expect(element('scores-rung').textContent).toContain('Off the ladder');

    // On to the route the way a reader gets there: the arrows.
    element<HTMLButtonElement>('ladder-up').click();
    element<HTMLButtonElement>('focus-scores').click();

    const said = element('scores-rung').textContent ?? '';
    expect(said).toContain(runtime.controller.ladderStep?.label ?? 'nothing');
    expect(said).toContain('five fingers from C');
  });
});
