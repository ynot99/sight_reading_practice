// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { longExercise } from '../support/fixtures.js';
import { mountRealMarkup, createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the plan of a piece', () => {
  describe('learning a piece a section at a time', () => {
    it('says what to play, and sets it', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(longExercise({ bars: 8 }));
      // Started from the sheet of the ways to go about a run, not the settings.
      element<HTMLButtonElement>('focus-modes').click();
      expect(element('drill-start').closest('.sheet')?.id).toBe('sheet-modes');

      element<HTMLInputElement>('drill-bars').value = '4';
      element<HTMLButtonElement>('drill-start').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Said at the top, out of the music, and not in the middle of it.
      const pill = element<HTMLButtonElement>('drill-pill');
      expect(pill.hidden).toBe(false);
      expect(pill.textContent).toContain('Plan 1/');
      expect(pill.textContent).toContain('Bars 1-4');
      expect(element('score-card').hidden).toBe(true);
      // The ordinary passage, not a private one: the drawer says it too.
      expect(element<HTMLInputElement>('focus-to').value).toBe('4');
      // And it gets out of the way so the reader can play.
      expect(element('sheet-modes').hidden).toBe(true);
    });

    it('stays at the top through a run, and opens the whole plan when pressed', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(longExercise({ bars: 8 }));
      element<HTMLButtonElement>('drill-start').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      element<HTMLButtonElement>('focus-play').click();
      expect(element('drill-pill').hidden).toBe(false);
      element<HTMLButtonElement>('focus-stop').click();

      element<HTMLButtonElement>('drill-pill').click();

      expect(element('sheet-drill').hidden).toBe(false);
      const steps = [...element('drill-steps').querySelectorAll('li')];
      expect(steps).toHaveLength(rig.runtime.controller.drill.progress.of);
      expect(steps.map((step) => step.dataset['state'])).toEqual([
        'now',
        ...steps.slice(1).map(() => 'later'),
      ]);
      expect(steps[0]?.textContent).toBe(element('drill-pill').textContent?.replace(/^Plan 1\/\d+ · /, ''));
    });

    it('marks the steps played through, and says when the whole plan is', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(longExercise({ bars: 8 }));
      element<HTMLButtonElement>('drill-start').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const { of } = rig.runtime.controller.drill.progress;
      expect(of).toBeGreaterThan(2);

      for (let step = 0; step < of; step += 1) {
        const session = rig.runtime.controller.start();
        for (let guard = 0; guard < 500 && session?.status === 'running'; guard += 1) {
          for (const note of session.currentStep?.expectedMidi ?? []) {
            rig.midi.noteOn(note, rig.clock.now());
          }
        }
        if (step === 0) {
          element<HTMLButtonElement>('drill-pill').click();
          const states = [...element('drill-steps').querySelectorAll('li')].map((li) => li.dataset['state']);
          expect(states.slice(0, 2)).toEqual(['done', 'now']);
          element<HTMLButtonElement>('drill-close').click();
        }
      }

      // Said, and kept until put away.
      expect(element('drill-pill').hidden).toBe(false);
      expect(element('drill-pill').textContent).toContain('Plan done');
      element<HTMLButtonElement>('drill-pill').click();
      expect(element('drill-stop').textContent).toBe('Done');
      element<HTMLButtonElement>('drill-stop').click();
      expect(element('drill-pill').hidden).toBe(true);
      expect(element('sheet-drill').hidden).toBe(true);
    });

    it('goes back to a step played through, from the plan', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(longExercise({ bars: 8 }));
      element<HTMLButtonElement>('drill-start').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const session = rig.runtime.controller.start();
      for (let guard = 0; guard < 500 && session?.status === 'running'; guard += 1) {
        for (const note of session.currentStep?.expectedMidi ?? []) {
          rig.midi.noteOn(note, rig.clock.now());
        }
      }
      expect(element('drill-pill').textContent).toContain('Plan 2/');
      element<HTMLButtonElement>('drill-pill').click();
      // The step ahead is not one to press.
      expect(element('drill-steps').querySelectorAll('button')).toHaveLength(1);

      element('drill-steps').querySelector<HTMLButtonElement>('button')?.click();

      expect(rig.runtime.controller.drill.progress.at).toBe(0);
      expect(element('drill-pill').textContent).toContain('Plan 1/');
      expect(element<HTMLInputElement>('focus-to').value).toBe('4');
      expect(element('sheet-drill').hidden).toBe(true);
    });

    it('takes the plan up again when the piece is opened on another visit', async () => {
      const drillStore = new InMemorySettingsStore();
      const first = createRig(undefined, undefined, undefined, drillStore);
      await first.view.initialize();
      await first.runtime.controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));
      element<HTMLButtonElement>('drill-start').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const session = first.runtime.controller.start();
      for (let guard = 0; guard < 500 && session?.status === 'running'; guard += 1) {
        for (const note of session.currentStep?.expectedMidi ?? []) {
          first.midi.noteOn(note, first.clock.now());
        }
      }

      mountRealMarkup();
      const second = createRig(undefined, undefined, undefined, drillStore);
      await second.view.initialize();
      await second.runtime.controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));

      expect(element('drill-pill').hidden).toBe(false);
      expect(element('drill-pill').textContent).toContain('Plan 2/3');
      expect(element<HTMLInputElement>('focus-from').value).toBe('5');
      // And the sheet it is started from says where this piece is in it.
      expect(element('drill-description').textContent).toContain('step 2 of 3');
      expect(element('drill-start').textContent).toBe('Start over');
    });

    it('puts the plan away when asked', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(longExercise({ bars: 8 }));
      element<HTMLButtonElement>('drill-start').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      element<HTMLButtonElement>('drill-pill').click();
      element<HTMLButtonElement>('drill-stop').click();
      // Where it had got to goes with it, so it is asked first, and said so.
      expect(element('sheet-confirm').hidden).toBe(false);
      expect(element('confirm-yes').textContent).toBe('Stop the plan');
      element<HTMLButtonElement>('confirm-no').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(rig.runtime.controller.drill.task).not.toBeNull();

      element<HTMLButtonElement>('drill-stop').click();
      element<HTMLButtonElement>('confirm-yes').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(element('drill-pill').hidden).toBe(true);
      expect(element('sheet-drill').hidden).toBe(true);
      expect(rig.runtime.controller.drill.task).toBeNull();
    });
  });
});
