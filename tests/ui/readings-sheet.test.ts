// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { WAIT_MODE_ID } from '../../src/application/modes/WaitMode.js';
import { BAR_MODE_ID } from '../../src/application/modes/BarMode.js';
import { NOTE_MODE_ID } from '../../src/application/modes/NoteMode.js';
import type { PracticeAttempt } from '../../src/application/PracticeHistory.js';
import type { RunRoll } from '../../src/application/session/RunRoll.js';
import { Duration } from '../../src/domain/model/Duration.js';
import { twoBarExercise } from '../support/fixtures.js';
import { createRig, element, waitFor, confirmDeletion, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the readings there have been', () => {
  describe('the readings that have been played', () => {
    it('lists them, newest first, with how they were played', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:Clair de Lune bars:5-8', {
        atMs: Date.now(),
        overall: 0.82,
        grade: 'B',
        completed: true,
        tempoPercent: 70,
        hand: 2,
      });

      element<HTMLButtonElement>('focus-readings').click();

      expect(element('sheet-readings').hidden).toBe(false);
      const row = element('readings-list').textContent ?? '';
      expect(row).toContain('Clair de Lune');
      expect(row).toContain('bars 5-8');
      expect(row).toContain('82% B');
      // The score alone says little: at seventy with the left hand is a
      // different afternoon's work from full speed with both. The hand is a
      // mark rather than a word, and says which in full when it is pointed at.
      expect(row).toContain('70% speed');
      const hand = element('readings-list').querySelector('.pill--hand');
      expect(hand?.textContent).toBe('LH');
      expect(hand?.getAttribute('title')).toBe('Left hand alone');
      // And the row is the way in, rather than a button at the end of it.
      expect(
        element('readings-list')
          .querySelector('button')
          ?.getAttribute('aria-label'),
      ).toContain('Clair de Lune');
    });

    it('says what became of the notes, as four numbers in the colours of the page', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:Clair de Lune', {
        atMs: Date.now(),
        overall: 0.82,
        grade: 'B',
        completed: true,
        notes: { perfect: 312, good: 40, missed: 5, wrong: 3 },
      });
      rig.runtime.history.record('score:Arabesque', {
        atMs: Date.now() - 60_000,
        overall: 0.7,
        grade: 'C',
        completed: true,
      });

      element<HTMLButtonElement>('focus-readings').click();

      const [counted, older] = [...element('readings-list').querySelectorAll('.readings__row')];
      const counts = [...(counted?.querySelectorAll('.readings__count') ?? [])] as HTMLElement[];
      expect(counts.map((each) => [each.dataset['kind'], each.textContent])).toEqual([
        ['perfect', '312'],
        ['good', '40'],
        ['missed', '5'],
        ['wrong', '3'],
      ]);
      // In words where it is pointed at.
      expect(counted?.querySelector('.readings__notes')?.getAttribute('title')).toBe(
        '312 perfect · 40 good · 5 missed · 3 wrong',
      );
      // A reading kept before notes were counted says nothing rather than noughts.
      expect(older?.querySelector('.readings__notes')).toBeNull();
    });

    it('wears what was true of the run: the passage, how hard the piece is, where it stopped', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Clair de Lune' }), 1_000);
      const kept = rig.runtime.scores.list()[0];
      await rig.runtime.scores.keepTheStars(kept?.id ?? '', 4.5, Date.now());
      rig.runtime.history.record('score:Clair de Lune', {
        atMs: Date.now(),
        overall: 0.4,
        grade: 'D',
        completed: false,
        stoppedAtBar: 12,
      });

      element<HTMLButtonElement>('focus-readings').click();

      const row = element('readings-list');
      // The whole piece was asked for, even though it was not reached: what
      // was read and how far it got are different questions.
      expect(row.querySelector('.pill--slice')?.textContent).toBe('whole piece');
      expect(row.querySelector('.pill--stopped')?.textContent).toBe('stopped at bar 12');
      expect(row.querySelector('.scores__stars')?.textContent).toBe('★ 4.5');
      expect(row.querySelector('.scores__stars')?.getAttribute('data-band')).not.toBeNull();
    });

    it('wears how hard the notes say a piece is, hollow, where the reader has said nothing', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const kept = await rig.runtime.scores.keep(twoBarExercise({ title: 'Clair de Lune' }), 1_000);
      rig.runtime.history.record('score:Clair de Lune', { atMs: Date.now(), overall: 0.4, grade: 'D', completed: true });

      element<HTMLButtonElement>('focus-readings').click();

      const mark = element('readings-list').querySelector('.scores__stars');
      expect(mark?.textContent).toBe(`☆ ${(kept.howHardItLooks ?? Number.NaN).toFixed(1)}`);
      expect(mark?.getAttribute('title')).toContain('notes');
    });

    it('lists only the readings played through when asked, and says where one picked up partway began', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const read = (title: string, how: Partial<PracticeAttempt>): void => {
        rig.runtime.history.record(`score:${title}`, {
          atMs: Date.now(),
          overall: 0.8,
          grade: 'B',
          completed: true,
          startedAtBar: null,
          ...how,
        });
      };
      read('Through', {});
      read('Picked up', { startedAtBar: 30 });
      read('Stopped', { completed: false, stoppedAtBar: 4 });
      element<HTMLButtonElement>('focus-readings').click();
      const names = (): (string | null)[] =>
        [...element('readings-list').querySelectorAll('.readings__name')].map((name) => name.textContent);

      // Reaching the end from bar thirty is not the whole piece.
      const pickedUp = [...element('readings-list').querySelectorAll('li')].find((row) =>
        row.textContent?.includes('Picked up'),
      );
      expect(pickedUp?.querySelector('.pill--slice')?.textContent).toBe('from bar 30');
      expect(names()).toHaveLength(3);

      const through = element<HTMLInputElement>('readings-through');
      through.checked = true;
      through.dispatchEvent(new Event('change'));
      expect(names()).toEqual(['Through']);

      for (const id of ['readings-best', 'readings-this-piece']) {
        const box = element<HTMLInputElement>(id);
        box.checked = true;
        box.dispatchEvent(new Event('change'));
      }
      expect(element('readings-empty').hidden).toBe(false);
      expect(element('readings-empty').textContent).toContain('played through');
    });

    it('wears the squares it was played under, drawn as the squares themselves are', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:A', {
        atMs: Date.now(),
        overall: 0.9,
        grade: 'A',
        completed: true,
        modeId: WAIT_MODE_ID,
        modes: ['survival', 'blind'],
      });

      element<HTMLButtonElement>('focus-readings').click();

      const worn = [...element('readings-list').querySelectorAll('.readings__mode')];
      expect(worn.map((badge) => badge.getAttribute('data-mode'))).toEqual([
        'wait',
        'survival',
        'blind',
      ]);
      // Each carries the square's own icon rather than one drawn again here.
      expect(worn.every((badge) => badge.querySelector('svg') !== null)).toBe(true);
      expect(worn[1]?.getAttribute('title')).toBe('Survival');
    });

    it('says nothing about the plain way of playing', async () => {
      // Both hands, full speed, the frame the app opens in: marks for those
      // would be on every row and would say nothing about any of them.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:A', {
        atMs: Date.now(),
        overall: 0.9,
        grade: 'A',
        completed: true,
        tempoPercent: 100,
        hand: null,
        modeId: FLOW_MODE_ID,
        modes: [],
      });

      element<HTMLButtonElement>('focus-readings').click();

      const row = element('readings-list');
      expect(row.querySelector('.pill--hand')).toBeNull();
      expect(row.querySelector('.readings__mode')).toBeNull();
      expect(row.querySelector('.pill--stopped')).toBeNull();
      expect(row.textContent).not.toContain('speed');
    });

    it('gives the letter its own colour, on the row and at the head of the sheet', async () => {
      // His: "літери A/B/C мали свій особистий колір". The colour is the
      // stylesheet's; what this says is that both places hand it the letter.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:A', {
        atMs: Date.now(),
        overall: 0.55,
        grade: 'C',
        completed: true,
      });
      element<HTMLButtonElement>('focus-readings').click();

      expect(
        element('readings-list').querySelector('.pill--grade')?.getAttribute('data-grade'),
      ).toBe('C');

      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      expect(
        element('reading-what').querySelector('.result__grade')?.getAttribute('data-grade'),
      ).toBe('C');
    });

    it('opens a sheet wearing the same marks as the row it came from', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:A bars:2-6', {
        atMs: Date.now(),
        overall: 0.9,
        grade: 'A',
        completed: true,
        hand: 1,
        modeId: WAIT_MODE_ID,
      });
      element<HTMLButtonElement>('focus-readings').click();

      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      const marks = element('reading-what').querySelector('.reading__marks');
      expect(marks?.querySelector('.pill--slice')?.textContent).toBe('bars 2-6');
      expect(marks?.querySelector('.pill--hand')?.textContent).toBe('RH');
      expect(marks?.querySelector('.readings__mode')?.getAttribute('data-mode')).toBe('wait');
      expect(element('reading-what').querySelector('.result__grade')?.textContent).toContain('A');
    });

    it('shows the best ones when asked, the stopped ones below', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:Stopped', {
        atMs: Date.now(),
        overall: 1,
        grade: 'A',
        completed: false,
      });
      rig.runtime.history.record('score:Finished', {
        atMs: Date.now(),
        overall: 0.8,
        grade: 'B',
        completed: true,
      });
      element<HTMLButtonElement>('focus-readings').click();

      const best = element<HTMLInputElement>('readings-best');
      best.checked = true;
      best.dispatchEvent(new Event('change'));

      const names = [...element('readings-list').querySelectorAll('.readings__name')].map(
        (name) => name.textContent,
      );
      expect(names).toEqual(['Finished', 'Stopped']);
    });

    it('shows the best of this piece when none of it was finished', async () => {
      // His: with "this piece" and "best first" both ticked the list was empty,
      // because nothing of the piece had been played to the end.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record(rig.runtime.controller.pieceKey, {
        atMs: Date.now(),
        overall: 0.4,
        grade: 'D',
        completed: false,
        stoppedAtBar: 3,
      });
      element<HTMLButtonElement>('focus-readings').click();

      for (const id of ['readings-this-piece', 'readings-best']) {
        const box = element<HTMLInputElement>(id);
        box.checked = true;
        box.dispatchEvent(new Event('change'));
      }

      expect(element('readings-list').querySelectorAll('li')).toHaveLength(1);
      expect(element('readings-empty').hidden).toBe(true);
    });

    it('says the best of nothing is nothing read, not nothing finished', async () => {
      // Stopped readings are among the best now, so an empty best is an empty
      // history - and the old line would send the reader off to finish one.
      const { view } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-readings').click();

      const best = element<HTMLInputElement>('readings-best');
      best.checked = true;
      best.dispatchEvent(new Event('change'));

      expect(element('readings-empty').hidden).toBe(false);
      expect(element('readings-empty').textContent).toContain('Nothing read yet');
    });

    it('puts the hardest pieces first among the best, passages by their piece', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Easy' }), 1_000);
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Hard' }), 2_000);
      for (const kept of rig.runtime.scores.list()) {
        await rig.runtime.scores.keepTheStars(kept.id, kept.title === 'Hard' ? 8 : 2, 3_000);
      }
      rig.runtime.history.record('score:Easy', {
        atMs: Date.now(),
        overall: 0.95,
        grade: 'A',
        completed: true,
      });
      rig.runtime.history.record('score:Hard bars:3-6', {
        atMs: Date.now(),
        overall: 0.6,
        grade: 'C',
        completed: true,
      });
      element<HTMLButtonElement>('focus-readings').click();

      const best = element<HTMLInputElement>('readings-best');
      best.checked = true;
      best.dispatchEvent(new Event('change'));

      const names = [...element('readings-list').querySelectorAll('.readings__name')].map(
        (name) => name.textContent,
      );
      expect(names).toEqual(['Hard', 'Easy']);
    });

    /** A reading as a run records one, with the picture and roll it kept. */
    function readingKept(how: Partial<PracticeAttempt> = {}): PracticeAttempt {
      return {
        atMs: Date.now(),
        overall: 0.82,
        grade: 'B',
        completed: true,
        picture: {
          bars: 'cw.',
          waitedAtBars: [1],
          axes: [
            { name: 'Accuracy', of: 0.9, said: '9 of 10' },
            { name: 'Timing', of: 0.8, said: '20 ms' },
            { name: 'Evenness', of: 0.7, said: 'steady' },
          ],
          deviationsMs: [-20, -5, 0, 5, 20, 30],
          pressesJudged: 60,
          toleranceMs: 120,
          totals: {
            steps: 10,
            playableSteps: 12,
            correct: 9,
            incorrect: 1,
            missed: 0,
            skipped: 2,
            expectedNotes: 20,
            correctNotes: 18,
            perfectNotes: 15,
            goodNotes: 3,
            wrongNotes: 2,
            barsWaitedFor: 1,
          },
          meanDeviationMs: -4,
          meanAbsoluteDeviationMs: 13,
          deviationSpreadMs: 17,
          stoppedAtBar: null,
        },
        ...how,
      };
    }

    it('opens one reading over the list, drawn as the report after a run is', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:Clair de Lune', readingKept());
      element<HTMLButtonElement>('focus-readings').click();

      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      expect(element('sheet-reading').hidden).toBe(false);
      expect(element('reading-title').textContent).toContain('Clair de Lune');
      const what = element('reading-what');
      // The bars as they read, one cell each, the second of them waited at.
      const bars = [...what.querySelectorAll('.run-strip__bar')];
      expect(bars.map((bar) => bar.getAttribute('data-state'))).toEqual(['clean', 'wrong', 'unread']);
      expect(bars[1]?.getAttribute('data-waited')).toBe('true');
      // The shape of the playing, and the numbers under it.
      expect(what.querySelector('.profile-figure')).not.toBeNull();
      expect(what.textContent).toContain('18/20');
      expect(what.textContent).toContain('13 ms');
    });

    it('says how often the music waited, the way the reading was played', async () => {
      // A bar line's gate counts bars, a gate at every note counts notes - of
      // the notes asked for - and a frame with no gate says nothing about it.
      const said = async (modeId: string): Promise<string> => {
        const rig = createRig();
        await rig.view.initialize();
        rig.runtime.history.record('score:Gated', readingKept({ modeId }));
        element<HTMLButtonElement>('focus-readings').click();
        element('readings-list').querySelector('button')?.dispatchEvent(
          new MouseEvent('click', { bubbles: true }),
        );
        return element('reading-what').textContent ?? '';
      };

      expect(await said(NOTE_MODE_ID)).toMatch(/Notes it waited at\s*1 of 12/);
      expect(await said(BAR_MODE_ID)).toMatch(/Bars it waited at\s*1 of 3/);
      expect(await said(FLOW_MODE_ID)).not.toMatch(/waited at/);
    });

    it('says nothing of timing for a reading that timed no note', async () => {
      const said = async (pressesJudged: number): Promise<string> => {
        const rig = createRig();
        await rig.view.initialize();
        const kept = readingKept();
        rig.runtime.history.record('score:Waited', {
          ...kept,
          ...(kept.picture === undefined ? {} : { picture: { ...kept.picture, axes: [], pressesJudged } }),
        });
        element<HTMLButtonElement>('focus-readings').click();
        element('readings-list').querySelector('button')?.dispatchEvent(
          new MouseEvent('click', { bubbles: true }),
        );
        return element('reading-what').textContent ?? '';
      };

      expect(await said(1)).toMatch(/Timing13 ms.*Tendency/);
      expect(await said(0)).toContain('18/20');
      expect(await said(0)).not.toMatch(/Timing|Tendency/);
    });

    it('says when only some of the presses are drawn, rather than letting them be counted', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:Long', readingKept());
      element<HTMLButtonElement>('focus-readings').click();

      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      expect(element('reading-what').textContent).toContain('6 of the 60 presses drawn');
    });

    it('says so where a reading has given its picture up, rather than drawing an empty frame', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const { picture: _picture, ...bare } = readingKept();
      rig.runtime.history.record('score:Old', bare);
      element<HTMLButtonElement>('focus-readings').click();

      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      expect(element('reading-what').textContent).toContain('given up to make room');
      expect(element('reading-what').querySelector('.run-strip')).toBeNull();
    });

    it('opens the picture of what a reading played, titled with the reading', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record(
        'score:Clair de Lune',
        readingKept({
          roll: {
            presses: [{
              midi: 60,
              downAtMs: 0,
              upAtMs: 500,
              velocity: 0.6,
              verdict: null,
              stepIndex: null,
              deviationMs: null,
            }],
            beats: [],
            pedal: [],
            rushes: [],
            truncated: false,
          },
        }),
      );
      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      expect(element('reading-roll').hidden).toBe(false);
      element<HTMLButtonElement>('reading-roll').click();

      expect(element('sheet-roll').hidden).toBe(false);
      // The reading stays open underneath, and the picture stands over it:
      // nothing shuts until the reader shuts it.
      expect(element('sheet-reading').hidden).toBe(false);
      expect(Number(element('sheet-roll').dataset['over'])).toBeGreaterThan(
        Number(element('sheet-reading').dataset['over']),
      );
      expect(element('roll-title').textContent).toContain('Clair de Lune');
      // Not of the score in front of the reader, so there is nothing in it to
      // keep or to practise.
      expect(element<HTMLButtonElement>('roll-practise').disabled).toBe(true);
      expect(element('roll-keep').hidden).toBe(true);
    });

    /** A roll of one judged press on the first step, over a bar of four beats. */
    function aRollOnTheFirstStep(): RunRoll {
      return {
        presses: [{
          midi: 60,
          downAtMs: 0,
          upAtMs: 500,
          velocity: 0.6,
          verdict: 'correct',
          stepIndex: 0,
          deviationMs: 0,
        }],
        beats: [0, 1, 2, 3, 4].map((beat) => ({
          atMs: beat * 1_000,
          weight: beat % 4 === 0 ? ('downbeat' as const) : ('beat' as const),
          positionTicks: beat * Duration.QUARTER.ticks,
        })),
        pedal: [],
        rushes: [],
        truncated: false,
      };
    }

    it('draws none of the open score’s notes under a reading of another piece', async () => {
      // They were drawn from whatever was open, so a reading of Clair de Lune
      // looked at over another piece had that piece's notes as its outlines.
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      rig.runtime.history.record('score:Clair de Lune', readingKept({ roll: aRollOnTheFirstStep() }));
      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      element<HTMLButtonElement>('reading-roll').click();

      expect(rig.view.rollScene?.notes.length).toBeGreaterThan(0);
      expect(rig.view.rollScene?.ghosts).toHaveLength(0);
    });

    it('draws the notes asked for under a reading of the score that is open', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      rig.runtime.history.record(rig.runtime.controller.pieceKey, readingKept({ roll: aRollOnTheFirstStep() }));
      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      element<HTMLButtonElement>('reading-roll').click();

      expect(rig.view.rollScene?.ghosts.length).toBeGreaterThan(0);
    });

    it('draws none under a reading of a generated exercise, which is another one each time', async () => {
      // Filed under the level it came from, which is the level open now - and
      // still not the notes it was played on.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record(rig.runtime.controller.pieceKey, readingKept({ roll: aRollOnTheFirstStep() }));
      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      element<HTMLButtonElement>('reading-roll').click();

      expect(rig.view.rollScene?.ghosts).toHaveLength(0);
    });

    it('draws none under a reading the open score no longer fits, being changed since', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      const fitted = aRollOnTheFirstStep();
      const press = fitted.presses[0];
      if (press === undefined) {
        throw new Error('No press in the roll.');
      }
      // A step the two bars do not have.
      const roll = { ...fitted, presses: [{ ...press, stepIndex: 99 }] };
      rig.runtime.history.record(rig.runtime.controller.pieceKey, readingKept({ roll }));
      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      element<HTMLButtonElement>('reading-roll').click();

      expect(rig.view.rollScene?.ghosts).toHaveLength(0);
    });

    it('offers no picture of a reading that has none', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:Old', readingKept());
      element<HTMLButtonElement>('focus-readings').click();

      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      expect(element('reading-roll').hidden).toBe(true);
    });

    it('forgets one reading when the reader says so, and leaves the rest', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:A', readingKept({ atMs: 1_000 }));
      rig.runtime.history.record('score:A', readingKept({ atMs: 2_000 }));
      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );

      element<HTMLButtonElement>('reading-delete').click();
      await confirmDeletion();
      await waitFor(() => element('sheet-reading').hidden === true);

      expect(rig.runtime.history.lastReadings().map((reading) => reading.atMs)).toEqual([1_000]);
      expect(element('readings-list').querySelectorAll('li')).toHaveLength(1);
    });

    it('narrows the list to the piece in front of the reader when asked', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const here = rig.runtime.controller.pieceKey;
      rig.runtime.history.record(here, readingKept({ atMs: 1_000 }));
      rig.runtime.history.record('score:Somewhere else', readingKept({ atMs: 2_000 }));
      element<HTMLButtonElement>('focus-readings').click();
      expect(element('readings-list').textContent).toContain('Somewhere else');

      const thisPiece = element<HTMLInputElement>('readings-this-piece');
      thisPiece.checked = true;
      thisPiece.dispatchEvent(new Event('change'));

      expect(element('readings-list').textContent).not.toContain('Somewhere else');
      expect(element('readings-list').querySelectorAll('li')).toHaveLength(1);
    });
  });
});
