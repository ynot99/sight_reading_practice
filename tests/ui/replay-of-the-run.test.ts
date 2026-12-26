// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { WAIT_MODE_ID } from '../../src/application/modes/WaitMode.js';
import { BAR_MODE_ID } from '../../src/application/modes/BarMode.js';
import { clockTime } from '../../src/ui/scrubBar.js';
import { rollBeganAtMs } from '../../src/application/session/RunRoll.js';
import { MIDI, twoBarExercise } from '../support/fixtures.js';
import { theFallingRuling } from '../../src/ui/fallingNotes.js';
import { createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('a run played back on its page', () => {
  describe('shown again on the notes', () => {
    // His: "See replay щоб перейти у ноти та побачити гру на самих нотах, та
    // будуть ті самі кнопки будто я би почав гру".

    /** Two steps played in the frame that waits, a second apart, and stopped. */
    async function aRunPlayed(title?: string): Promise<ReturnType<typeof createRig>> {
      const rig = createRig();
      await rig.view.initialize();
      if (title !== undefined) {
        await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60, title }));
      }
      element<HTMLButtonElement>('focus-play').click();
      for (const _ of [1, 2]) {
        rig.clock.advance(1_000);
        for (const midi of rig.runtime.controller.session?.currentStep?.expectedMidi ?? []) {
          rig.midi.noteOn(midi, rig.clock.now());
        }
      }
      element<HTMLButtonElement>('focus-stop').click();
      return rig;
    }

    /**
     * Files the run just played as a reading, as the app does when a run
     * ends: the rig's controller keeps no history of its own.
     */
    const keepTheReading = (
      { runtime }: ReturnType<typeof createRig>,
      modes?: readonly string[],
    ): void => {
      const roll = runtime.controller.lastRoll;
      if (roll === null) {
        throw new Error('expected a run to have been written down');
      }
      runtime.history.record(runtime.controller.practiceKey(), {
        atMs: Date.now(),
        overall: 0.8,
        grade: 'B',
        completed: false,
        modeId: runtime.controller.settings.modeId,
        ...(modes === undefined ? {} : { modes }),
        roll,
      });
    };

    /** The marks in the page's corner, the frame first. */
    const cornerMarks = (): string[] =>
      [...element('score-modes').querySelectorAll('[data-mode]')].map(
        (mark) => mark.getAttribute('data-mode') ?? '',
      );

    const openTheReading = (): void => {
      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
    };

    it('plays the run on the notes from beside the picture of it, with the run’s own buttons', async () => {
      const { runtime, renderer, clock } = await aRunPlayed();
      const left = renderer.played.length;
      expect(left).toBeGreaterThan(0);

      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();

        expect(runtime.controller.replay.going).toBe(true);
        expect(element('score-verdict').hidden).toBe(true);
        expect(renderer.played).toEqual([]);
        // Going at once, as pressing the button asked. His: "коли я починаю
        // "see replay" - я думаю що варто запускати replay автоматично".
        expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');
        // Up to just past the first chord, a second in: its marks, and no more.
        clock.advance(1_100);
        vi.advanceTimersByTime(100);
        const first = renderer.played.length;
        expect(first).toBeGreaterThan(0);
        expect(renderer.played.every((mark) => mark.stepIndex === renderer.played[0]?.stepIndex)).toBe(true);

        clock.advance(1_000);
        vi.advanceTimersByTime(100);
        expect(renderer.played.length).toBeGreaterThan(first);

        element<HTMLButtonElement>('focus-play').click();
        expect(element('focus-play').getAttribute('aria-label')).toBe('Resume');
      } finally {
        vi.useRealTimers();
      }

      element<HTMLButtonElement>('focus-stop').click();

      expect(runtime.controller.replay.going).toBe(false);
      expect(renderer.played).toHaveLength(left);
    });

    it('puts the keyboard under the music while it is shown, lit with the keys down and the pedal', async () => {
      // His: "чи можна також малювати клавіатуру щоб візуалізовувати мої
      // натискання та десь мати індикатор педалі?".
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      rig.clock.advance(1_000);
      rig.midi.pedal(true, rig.clock.now());
      for (const midi of rig.runtime.controller.session?.currentStep?.expectedMidi ?? []) {
        rig.midi.noteOn(midi, rig.clock.now());
      }
      element<HTMLButtonElement>('focus-stop').click();
      const keys = element('replay-keys');
      expect(keys.hidden).toBe(true);

      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();

        expect(keys.hidden).toBe(false);
        expect(document.body.dataset['replaying']).toBe('true');
        expect(keys.querySelectorAll('[data-midi]')).toHaveLength(88);
        expect(keys.querySelector('[data-shade]')).toBeNull();

        rig.clock.advance(1_100);
        vi.advanceTimersByTime(100);

        const lit = [...keys.querySelectorAll<HTMLElement>('[data-shade]')].map((key) => Number(key.dataset['midi']));
        expect(lit.sort()).toEqual([...(rig.runtime.controller.lastRoll?.presses.map((press) => press.midi) ?? [])].sort());
        expect(keys.querySelector<HTMLElement>('.replay-keys__pedal')?.dataset['down']).toBe('true');
        // And down past its mark from there on, never having been let up.
        expect(rig.view.fallingLane.fallingPedal.map((press) => [press.lift, press.foot > 1])).toEqual([
          [Number.NEGATIVE_INFINITY, true],
        ]);
      } finally {
        vi.useRealTimers();
      }

      element<HTMLButtonElement>('focus-stop').click();

      expect(keys.hidden).toBe(true);
      expect(document.body.dataset['replaying']).toBeUndefined();
      expect(keys.querySelector('[data-shade]')).toBeNull();
    });

    it('goes round the falling notes, the keyboard alone and the score alone with the keyboard button', async () => {
      const { runtime } = await aRunPlayed();
      const toggle = element<HTMLButtonElement>('focus-keyboard');
      const keys = element('replay-keys');

      element<HTMLButtonElement>('run-replay').click();
      expect(keys.hidden).toBe(false);
      expect(keys.dataset['shows']).toBe('falling-notes');
      expect(document.body.dataset['keysHidden']).toBeUndefined();
      expect(document.body.dataset['notesFalling']).toBe('true');

      toggle.click();
      expect(runtime.controller.settings.keysShown).toBe('keys');
      expect(keys.hidden).toBe(false);
      expect(keys.dataset['shows']).toBe('keys');

      toggle.click();
      expect(runtime.controller.settings.keysShown).toBe('none');
      expect(keys.hidden).toBe(true);
      expect(document.body.dataset['keysHidden']).toBe('true');

      toggle.click();
      expect(runtime.controller.settings.keysShown).toBe('falling-notes');
      expect(keys.hidden).toBe(false);
      expect(document.body.dataset['keysHidden']).toBeUndefined();

      element<HTMLButtonElement>('focus-stop').click();
      expect(keys.hidden).toBe(true);
    });

    it('drops the run’s presses onto the keys in the colours they were judged, as slowly as it is played', async () => {
      const { view, runtime } = await aRunPlayed('Falling');
      const roll = runtime.controller.lastRoll;
      if (roll === null) {
        throw new Error('expected a run to have been written down');
      }
      const presses = roll.presses;
      // The run's own nought, which a replay begins at.
      const began = rollBeganAtMs(roll);
      expect(new Set(presses.map((press) => press.downAtMs - began))).toEqual(new Set([1_000, 2_000]));

      element<HTMLButtonElement>('run-replay').click();

      // At its own speed, both chords of the run are within the lane's three
      // seconds, the second a second further up it - each in the colour its
      // key is lit in once it is down.
      const scene = view.fallingLane.fallingScene;
      expect(scene.map((bar) => bar.midi).sort()).toEqual(presses.map((press) => press.midi).sort());
      for (const bar of scene) {
        const press = presses.find((one) => one.midi === bar.midi);
        const downAt = (press?.downAtMs ?? Number.NaN) - began;
        expect(bar.bottom, String(bar.midi)).toBeCloseTo(1 - downAt / 3_000, 6);
        expect(bar.shade, String(bar.midi)).toBe(runtime.controller.replay.keysAt(downAt)?.keys.get(bar.midi));
      }

      // At half speed a second of the run takes two of the screen's, and only
      // the first chord is within the lane's three.
      element<HTMLButtonElement>('focus-play').click();
      element<HTMLSelectElement>('roll-speed').value = '50';
      element<HTMLButtonElement>('focus-play').click();

      const first = presses.filter((press) => press.downAtMs - began === 1_000).map((press) => press.midi);
      expect(view.fallingLane.fallingScene.map((bar) => bar.midi).sort()).toEqual(first.sort());

      element<HTMLButtonElement>('focus-stop').click();
    });

    it('rules a run that kept its beats where it reached the lines', async () => {
      const { view, runtime, metronome, midi, clock } = createRig();
      await view.initialize();
      await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60, title: 'Ruled' }));
      runtime.controller.updateSettings({ modeId: 'mode.flow', countInBars: 0, rhythmRuler: 'eighth' });
      element<HTMLButtonElement>('focus-play').click();
      metronome.advanceSubdivisions(1);
      clock.advance(30);
      midi.noteOn(MIDI.C3, clock.now());
      midi.noteOn(MIDI.C4, clock.now());
      metronome.advanceSubdivisions(1);
      midi.noteOn(MIDI.D4, clock.now());
      metronome.advanceSubdivisions(1);
      element<HTMLButtonElement>('focus-stop').click();

      element<HTMLButtonElement>('run-replay').click();

      expect(view.fallingLane.fallingRuling.map((line) => line.weight)).toContain('beat');
      expect(view.fallingLane.fallingRuling).toEqual(
        theFallingRuling(
          runtime.controller.replay.rulingBetween(0, 3_000),
          0,
          3_000,
        ),
      );

      element<HTMLButtonElement>('focus-stop').click();
    });

    it('drops the run’s bar lines where it reached them', async () => {
      const { view, runtime } = await aRunPlayed('Bar lines');
      element<HTMLButtonElement>('run-replay').click();

      const reached = runtime.controller.replay.momentOfBar(0);
      expect(reached).not.toBeNull();
      expect(view.fallingLane.fallingBarLines.map((line) => [line.label, Number(line.at.toFixed(3))])).toEqual([
        ['1', Number((1 - (reached ?? 0) / 3_000).toFixed(3))],
      ]);

      element<HTMLButtonElement>('focus-stop').click();
    });

    it('plays a replay on from a bar held, and leaves the next run’s place and passage alone', async () => {
      const rig = await aRunPlayed('Seek');
      const { runtime } = rig;
      const player = runtime.takePlayer;
      const play = element<HTMLButtonElement>('focus-play');
      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();
        rig.clock.advance(1_500);
        vi.advanceTimersByTime(100);
        const reached = runtime.controller.replay.momentOfBar(0);
        expect(reached).not.toBeNull();
        expect(reached).not.toBe(player.positionMs);

        // Held twice: once on its own is the place the next run starts,
        // twice the near end of its passage - neither of them, here.
        rig.renderer.holdBar(0);
        rig.renderer.holdBar(0);
        expect(player.positionMs).toBe(reached);
        expect(play.getAttribute('aria-label')).toBe('Pause');
        expect(runtime.controller.settings.rangeFromBar).toBeNull();
        expect(runtime.controller.settings.rangeToBar).toBeNull();

        // Held, it stays held, and goes on from the bar when it is let go.
        rig.clock.advance(700);
        vi.advanceTimersByTime(100);
        play.click();
        rig.renderer.holdBar(0);
        expect(player.playing).toBeNull();
        // Held at its very start it is ready rather than held part way.
        expect(play.getAttribute('aria-label')).toBe((reached ?? 0) > 0 ? 'Resume' : 'Start');

        // A bar the run never got to says so, and moves nothing.
        rig.renderer.holdBar(1);
        expect(element('result').textContent).toBe('The run did not get to bar 2.');

        play.click();
        expect(player.positionMs).toBe(reached);
      } finally {
        vi.useRealTimers();
      }

      element<HTMLButtonElement>('focus-stop').click();
    });

    it('says where a replay stands on a slider over the keys, and goes to where it is dragged', async () => {
      const rig = await aRunPlayed('Slider');
      const { runtime, renderer } = rig;
      const player = runtime.takePlayer;
      const play = element<HTMLButtonElement>('focus-play');
      const bar = element('replay-on-keys');
      const scrub = element<HTMLInputElement>('replay-scrub');
      expect(bar.hidden).toBe(true);
      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();
        expect(bar.hidden).toBe(false);
        const lengthMs = player.durationMs;
        expect(lengthMs).toBeGreaterThan(1_000);
        expect(element('replay-duration').textContent).toBe(clockTime(lengthMs));

        rig.clock.advance(1_000);
        vi.advanceTimersByTime(100);
        expect(Number(scrub.value)).toBe(Math.round((player.positionMs / lengthMs) * 1_000));

        // Dragged while it plays: it plays on from there.
        scrub.value = '0';
        scrub.dispatchEvent(new Event('input'));
        expect(player.positionMs).toBe(0);
        expect(play.getAttribute('aria-label')).toBe('Pause');
        const marksAtTheStart = renderer.played.length;

        // Held and dragged, it stays held there.
        play.click();
        scrub.value = '500';
        scrub.dispatchEvent(new Event('input'));
        expect(play.getAttribute('aria-label')).toBe('Resume');
        expect(player.playing).toBeNull();
        expect(element('replay-position').textContent).toBe(clockTime(lengthMs / 2));

        // Dragged to its end: the page has every mark the run made.
        scrub.value = '1000';
        scrub.dispatchEvent(new Event('input'));
        expect(element('replay-position').textContent).toBe(clockTime(lengthMs));
        expect(renderer.played.length).toBeGreaterThan(marksAtTheStart);
        // And back again, the marks made later come off.
        scrub.value = '0';
        scrub.dispatchEvent(new Event('input'));
        expect(renderer.played.length).toBe(marksAtTheStart);
      } finally {
        vi.useRealTimers();
      }

      element<HTMLButtonElement>('focus-stop').click();
      expect(bar.hidden).toBe(true);
    });

    it('leaves nothing going behind it when the page is put away', async () => {
      const { view } = await aRunPlayed();
      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();
        expect(vi.getTimerCount()).toBeGreaterThan(0);

        view.dispose();

        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('folds the bar away to the run’s buttons while it is shown, held or going', async () => {
      // His: "я очікував побачити 3 кнопки посеред екрану як у грі коли
      // стартуєш грати". Stop among them: the stylesheet shows it only on a
      // bar folded away, so a replay under the whole bar had no Stop at all.
      const { clock } = await aRunPlayed();
      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();

        expect(element('focus-bar').dataset['playing']).toBe('true');
        expect(document.body.dataset['playing']).toBe('true');
        expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(false);

        clock.advance(500);
        vi.advanceTimersByTime(100);
        element<HTMLButtonElement>('focus-play').click();

        expect(element('focus-play').getAttribute('aria-label')).toBe('Resume');
        expect(element('focus-bar').dataset['playing']).toBe('true');

        element<HTMLButtonElement>('focus-stop').click();

        expect(element('focus-bar').dataset['playing']).toBe('false');
        expect(document.body.dataset['playing']).toBe('false');
      } finally {
        vi.useRealTimers();
      }
    });

    it('plays itself again from the top on Play it again, and begins no run', async () => {
      const { runtime, renderer, clock } = await aRunPlayed();
      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();
        clock.advance(2_100);
        vi.advanceTimersByTime(100);
        expect(renderer.played.length).toBeGreaterThan(0);
        const before = runtime.controller.session;

        element<HTMLButtonElement>('focus-replay').click();

        expect(runtime.controller.replay.going).toBe(true);
        expect(runtime.controller.session).toBe(before);
        expect(renderer.played).toEqual([]);
        expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');

        clock.advance(1_100);
        vi.advanceTimersByTime(100);

        expect(renderer.played.length).toBeGreaterThan(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('sounds a run tapped in rhythm only on the drum its keys were, and any other on the instrument', async () => {
      const heardOn = async (rhythmOnly: boolean): Promise<[number, number]> => {
        const rig = createRig();
        await rig.view.initialize();
        await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
        rig.runtime.controller.updateSettings({ rhythmOnly, hearTheOtherHand: false });
        element<HTMLButtonElement>('focus-play').click();
        for (const _ of [1, 2]) {
          rig.clock.advance(1_000);
          for (const midi of rig.runtime.controller.session?.currentStep?.expectedMidi ?? []) {
            rig.midi.noteOn(midi, rig.clock.now());
          }
        }
        element<HTMLButtonElement>('focus-stop').click();
        // Only what the replay hands over, not what the keys sounded as they were played.
        const drum = rig.hitSound.heardAt.length;
        const piano = rig.instrument.played.length;
        vi.useFakeTimers();
        try {
          element<HTMLButtonElement>('run-replay').click();
          rig.clock.advance(2_100);
          vi.advanceTimersByTime(100);
        } finally {
          vi.useRealTimers();
        }
        return [rig.hitSound.heardAt.slice(drum).filter((at) => at !== undefined).length, rig.instrument.played.length - piano];
      };
      const [tappedDrum, tappedPiano] = await heardOn(true);
      const [playedDrum, playedPiano] = await heardOn(false);
      expect([tappedDrum > 0, tappedPiano, playedDrum, playedPiano > 0]).toEqual([true, 0, 0, true]);
    });

    it('ends by itself once it has played out, and gives the page back', async () => {
      const { runtime, renderer, clock } = await aRunPlayed();
      const left = renderer.played.length;
      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();

        clock.advance(60_000);
        vi.advanceTimersByTime(100);

        expect(runtime.controller.replay.going).toBe(false);
        expect(element('replay-keys').hidden).toBe(true);
        expect(element('focus-bar').dataset['playing']).toBe('false');
        expect(renderer.played).toHaveLength(left);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps its speed in the row on a narrow screen, where the drawer is shut', async () => {
      // A phone keeps the speed in the drawer, which goes with the rest of the
      // bar while a replay is shown - and how fast to watch is its question.
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }),
      });
      try {
        await aRunPlayed();
        const speed = element('focus-speed');
        expect(speed.parentElement).toBe(element('focus-drawer'));

        element<HTMLButtonElement>('run-replay').click();

        expect(speed.parentElement).toBe(element('focus-row'));

        element<HTMLButtonElement>('focus-stop').click();

        expect(speed.parentElement).toBe(element('focus-drawer'));
      } finally {
        Reflect.deleteProperty(window, 'matchMedia');
      }
    });

    it('takes the keyboard away with the replay, whatever ended it', async () => {
      // Another piece opened ends one too, and the keyboard stayed up with
      // Stop greyed out. His: "як я вмикаю replay - то нема шляху позбутися
      // намальованого піаніно".
      const { runtime } = await aRunPlayed();
      element<HTMLButtonElement>('run-replay').click();
      expect(element('replay-keys').hidden).toBe(false);

      await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60, title: 'Another' }));

      expect(element('replay-keys').hidden).toBe(true);
      expect(document.body.dataset['replaying']).toBeUndefined();
    });

    it('sets how fast it is played back with the tempo buttons, and gives them back after', async () => {
      const { runtime } = await aRunPlayed();
      element<HTMLButtonElement>('run-replay').click();
      expect(element<HTMLOutputElement>('focus-tempo').value).toBe('100%');

      element<HTMLButtonElement>('focus-slower').click();

      expect(element<HTMLOutputElement>('focus-tempo').value).toBe('75%');
      expect(element<HTMLSelectElement>('roll-speed').value).toBe('75');
      expect(runtime.controller.tempoPercent).toBe(100);

      element<HTMLButtonElement>('focus-stop').click();

      expect(element<HTMLOutputElement>('focus-tempo').value).toBe(
        `${String(runtime.controller.tempoPercent)}%`,
      );
    });

    it('says in the corner what the run was played with while it is shown, not what is chosen now', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ modeId: WAIT_MODE_ID, cursorWhileRunning: false });
      element<HTMLButtonElement>('focus-play').click();
      for (const _ of [1, 2]) {
        rig.clock.advance(1_000);
        for (const midi of rig.runtime.controller.session?.currentStep?.expectedMidi ?? []) {
          rig.midi.noteOn(midi, rig.clock.now());
        }
      }
      element<HTMLButtonElement>('focus-stop').click();
      // Chosen afresh after the run.
      rig.runtime.controller.updateSettings({ modeId: BAR_MODE_ID, cursorWhileRunning: true });
      element<HTMLButtonElement>('focus-modes').click();
      element<HTMLButtonElement>('modes-close').click();
      expect(cornerMarks()).toEqual(['bar']);

      vi.useFakeTimers();
      try {
        element<HTMLButtonElement>('run-replay').click();

        expect(cornerMarks()).toEqual(['wait', 'cursor']);
        // Start plays the run shown again, and says so rather than the frame.
        expect(document.body.dataset['replaying']).toBe('true');
        expect(element('focus-play-replay').closest('#focus-play')).not.toBeNull();

        element<HTMLButtonElement>('focus-stop').click();
      } finally {
        vi.useRealTimers();
      }

      expect(rig.runtime.controller.replay.going).toBe(false);
      expect(cornerMarks()).toEqual(['bar']);
    });

    it('says in the corner what a kept reading was played with', async () => {
      const rig = await aRunPlayed('Kept');
      const { runtime } = rig;
      runtime.controller.updateSettings({ modeId: WAIT_MODE_ID });
      keepTheReading(rig, ['blind']);
      runtime.controller.updateSettings({ modeId: BAR_MODE_ID });
      openTheReading();

      element<HTMLButtonElement>('reading-replay').click();
      await vi.waitFor(() => {
        expect(runtime.controller.replay.going).toBe(true);
      });

      expect(cornerMarks()).toEqual(['wait', 'blind']);
    });

    it('shows a kept reading of the piece that is open', async () => {
      const rig = await aRunPlayed('Kept');
      const { runtime } = rig;
      keepTheReading(rig);
      openTheReading();

      expect(element('reading-replay').hidden).toBe(false);

      element<HTMLButtonElement>('reading-replay').click();
      await vi.waitFor(() => {
        expect(runtime.controller.replay.going).toBe(true);
      });
      expect(element('sheet-reading').hidden).toBe(true);
    });

    it('opens the piece a kept reading was of, and shows it there', async () => {
      const rig = await aRunPlayed('Kept');
      const { runtime } = rig;
      keepTheReading(rig);
      await runtime.scores.keep(twoBarExercise({ tempoBpm: 60, title: 'Kept' }), 1_000);
      await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60, title: 'Another' }));
      openTheReading();

      element<HTMLButtonElement>('reading-replay').click();

      await vi.waitFor(() => {
        expect(runtime.controller.replay.going).toBe(true);
      });
      expect(runtime.controller.pieceKey).toBe('score:Kept');
    });

    it('offers none for a piece that is not on this device', async () => {
      const kept = await aRunPlayed('Kept');
      keepTheReading(kept);
      await kept.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60, title: 'Another' }));
      openTheReading();

      expect(element('reading-roll').hidden).toBe(false);
      expect(element('reading-replay').hidden).toBe(true);
    });

    it('offers none for a reading of a level, which is generated afresh', async () => {
      const rig = await aRunPlayed();
      keepTheReading(rig);
      openTheReading();

      expect(element('reading-roll').hidden).toBe(false);
      expect(element('reading-replay').hidden).toBe(true);
    });
  });
});
