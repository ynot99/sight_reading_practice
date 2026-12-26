// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { WAIT_MODE_ID } from '../../src/application/modes/WaitMode.js';
import { FREE_PLAY_MODE_ID } from '../../src/application/modes/FreePlayFrame.js';
import { BAR_MODE_ID } from '../../src/application/modes/BarMode.js';
import { NOTE_MODE_ID } from '../../src/application/modes/NoteMode.js';
import { LISTEN_MODE_ID } from '../../src/application/modes/ListenFrame.js';
import { MIDI, longExercise, twoBarExercise } from '../support/fixtures.js';
import { type Rig, createRig, element, frameButton, tapOutside, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the modes a run is played in', () => {
  it('closes the modes on a tap outside them, like every other sheet', async () => {
    // It was bound its own opening and its own ×, which made it the one
    // sheet a tap on the dimmed ground did not close.
    const { view } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    expect(element('sheet-modes').hidden).toBe(false);

    tapOutside(element('sheet-modes'));

    expect(element('sheet-modes').hidden).toBe(true);
  });

  it('offers each frame as a button of its own, one lit at a time', async () => {
    // His, after the mods of a rhythm game: a button for each frame, first in
    // the squares' own row and dressed as they are, and one of them lit at
    // most. Flowing in time has no button - it is what none lit means.
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    const buttons = [...element('modes-grid').querySelectorAll<HTMLButtonElement>('button[data-frame]')];
    expect(buttons.map((button) => button.dataset['frame'])).toEqual(['bar', 'note', 'wait', 'listen', 'free']);
    expect(element('modes-grid').firstElementChild).toBe(buttons[0]);
    expect(buttons.every((button) => button.classList.contains('mode-card'))).toBe(true);
    const lit = (): string[] =>
      buttons
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map((button) => button.dataset['frame'] ?? '');
    // Each says what it is, drawn and in words.
    expect(frameButton('bar').querySelector('.frame__what')?.textContent).toContain('bar line');
    expect(frameButton('note').querySelector('.frame__name')?.textContent).toBe('Wait each note');
    expect(frameButton('listen').querySelector('.frame__what')?.textContent).toContain('machine');
    expect(frameButton('free').querySelector('.frame__name')?.textContent).toBe('Free play');
    expect(new Set(buttons.map((button) => button.querySelector('path')?.getAttribute('d'))).size).toBe(5);
    // The rig starts where it waits.
    expect(lit()).toEqual(['wait']);

    frameButton('listen').click();

    expect(runtime.controller.settings.modeId).toBe(LISTEN_MODE_ID);
    expect(lit()).toEqual(['listen']);

    // Pressed again, it goes out, and the run flows in time.
    frameButton('listen').click();

    expect(runtime.controller.settings.modeId).toBe(FLOW_MODE_ID);
    expect(lit()).toEqual([]);

    frameButton('bar').click();
    frameButton('note').click();

    expect(runtime.controller.settings.modeId).toBe(NOTE_MODE_ID);
    expect(lit()).toEqual(['note']);
  });

  it('puts out what a frame cannot go with, and a frame what a square cannot', async () => {
    // Each button knows what it cannot go with, and whichever is pressed
    // last wins: nothing is refused, the other simply goes out.
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    const square = (mode: string): HTMLButtonElement =>
      element('modes-grid').querySelector<HTMLButtonElement>(`[data-mode="${mode}"]`) as HTMLButtonElement;

    // Listening asks nothing of the reader, so nothing that makes the
    // reading harder has anything to act on.
    square('survival').click();
    square('cursor').click();
    frameButton('listen').click();

    expect(runtime.controller.settings.modeId).toBe(LISTEN_MODE_ID);
    expect(runtime.controller.settings.survival).toBe(false);
    expect(square('cursor').getAttribute('aria-pressed')).toBe('false');

    square('blind').click();

    expect(runtime.controller.settings.modeId).toBe(FLOW_MODE_ID);
    expect(square('blind').getAttribute('aria-pressed')).toBe('true');

    // Rhythm only asks for the time the frame that waits for the reader
    // never keeps.
    square('rhythm').click();
    frameButton('wait').click();

    expect(runtime.controller.settings.modeId).toBe(WAIT_MODE_ID);
    expect(runtime.controller.settings.rhythmOnly).toBe(false);
    // The blind square goes with waiting, and stays.
    expect(square('blind').getAttribute('aria-pressed')).toBe('true');

    // Asked for again, the frame that keeps time comes back with it.
    square('rhythm').click();

    expect(runtime.controller.settings.rhythmOnly).toBe(true);
    expect(runtime.controller.settings.modeId).toBe(FLOW_MODE_ID);
  });

  it('offers a third frame, in which the machine plays and nothing is judged', async () => {
    // His: not a playback beside the modes but a mode of its own - the one
    // where you sit back and watch the machine play. Start is what plays
    // it; there is no second transport.
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    frameButton('listen').click();

    expect(runtime.controller.machinePlays).toBe(true);
    expect(frameButton('listen').getAttribute('aria-pressed')).toBe('true');

    element<HTMLButtonElement>('focus-play').click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Start played it rather than beginning a run nobody asked for.
    expect(runtime.controller.isListening).toBe(true);
    expect(runtime.controller.session?.status).not.toBe('running');
  });

  it('says in the corner when the frame is not the plain one', async () => {
    // Start means something different in each frame, and a reader can be
    // left in one. Unsaid, they could sit down to practise and have the
    // machine play at them. The frame the app opens in is the run nobody
    // has to be told about; the corner is for the other two.
    const { view, runtime } = createRig();
    await view.initialize();
    const marks = (): string[] =>
      [...element('score-modes').querySelectorAll('[data-mode]')].map(
        (mark) => mark.getAttribute('data-mode') ?? '',
      );
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });
    element<HTMLButtonElement>('focus-modes').click();
    expect(element('score-modes').hidden).toBe(true);

    runtime.controller.updateSettings({ modeId: LISTEN_MODE_ID });
    element<HTMLButtonElement>('focus-modes').click();

    expect(marks()).toEqual(['listen']);
    expect(element('score-modes').hidden).toBe(false);

    // And the frame leads whatever else is on.
    runtime.controller.updateSettings({ modeId: BAR_MODE_ID });
    (element('modes-grid').querySelector('[data-mode="blind"]') as HTMLButtonElement).click();

    expect(marks()).toEqual(['bar', 'blind']);

    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });
    element<HTMLButtonElement>('focus-modes').click();

    expect(marks()).toEqual(['blind']);
  });

  it('turns a mode on from the squares in front of the reader', async () => {
    // His shape and his reasons: four lines apart in a drawer are four
    // things to remember, and four squares are a state you can see. Each
    // square is the setting it names - there is one answer to "am I playing
    // survival", and this is another way of reading and writing it.
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    expect(element('sheet-modes').hidden).toBe(false);
    const survival = element('modes-grid').querySelector('[data-mode="survival"]');

    (survival as HTMLButtonElement).click();

    expect(runtime.controller.settings.survival).toBe(true);
    expect(survival?.getAttribute('aria-pressed')).toBe('true');

    (survival as HTMLButtonElement).click();

    expect(runtime.controller.settings.survival).toBe(false);
  });

  it('turns off whatever a square empties, either way round', async () => {
    // His: both squares answer. "One wrong note ends the run" says nothing
    // while "any note counts", so each of the two turns the other off -
    // which the reader watches happen, rather than pressing a square that
    // refuses and explains itself.
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    const square = (mode: string): HTMLButtonElement =>
      element('modes-grid').querySelector(`[data-mode="${mode}"]`) as HTMLButtonElement;

    square('strict').click();

    expect(runtime.controller.settings.stopAtAMistake).toBe(true);

    square('rhythm').click();

    expect(runtime.controller.settings.rhythmOnly).toBe(true);
    expect(runtime.controller.settings.stopAtAMistake).toBe(false);
    expect(square('strict').getAttribute('aria-pressed')).toBe('false');

    // And back the other way, which is the half that used to refuse.
    square('strict').click();

    expect(runtime.controller.settings.stopAtAMistake).toBe(true);
    expect(runtime.controller.settings.rhythmOnly).toBe(false);
    expect(square('rhythm').getAttribute('aria-pressed')).toBe('false');
    expect(square('strict').getAttribute('aria-pressed')).toBe('true');
  });

  it('takes the marker away as a square, reading the setting backwards', async () => {
    // The fifth square, and the one where the square and the setting point
    // opposite ways: the square is the challenge and the setting is the
    // comfort, so pressing it turns the cursor *off*. It owns the cursor
    // for the reader's own run and nothing else - the one while the
    // machine plays is not a challenge, it is a convenience.
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    const square = element('modes-grid').querySelector('[data-mode="cursor"]') as HTMLButtonElement;
    expect(square.getAttribute('aria-pressed')).toBe('false');

    square.click();

    expect(runtime.controller.settings.cursorWhileRunning).toBe(false);
    expect(square.getAttribute('aria-pressed')).toBe('true');
    // Untouched, both of them.
    expect(runtime.controller.settings.cursorWhileListening).toBe(true);
    expect(runtime.controller.settings.cursorAtRest).toBe(true);

    square.click();

    expect(runtime.controller.settings.cursorWhileRunning).toBe(true);
    expect(square.getAttribute('aria-pressed')).toBe('false');
  });

  it('reads the squares back from the settings, however they were set', async () => {
    // One answer, two ways of asking it: a mode set from the drawer has to
    // show on the square, or the two would disagree about the same thing.
    const { view, runtime } = createRig();
    await view.initialize();
    const blind = element('modes-grid').querySelector('[data-mode="blind"]');
    expect(blind?.getAttribute('aria-pressed')).toBe('false');

    // Set from the drawer, where the same thing is called "notes disappear".
    const veil = element<HTMLSelectElement>('read-ahead');
    veil.value = '1';
    veil.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.readAheadSteps).toBe(1);
    expect(blind?.getAttribute('aria-pressed')).toBe('true');
  });

  it('lets the reader say whether beating the other hand counts', async () => {
    // His: late is allowed, early is not - but a penalty nobody asked for
    // is a surprise, so it is a switch, and it sits with the hand it is
    // about. Inert without that hand, which is the controller's rule and
    // not this one's.
    const { view, runtime } = createRig();
    await view.initialize();
    const rushing = element<HTMLInputElement>('rushing-counts');
    expect(rushing.checked).toBe(true);

    rushing.checked = false;
    rushing.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.rushingCounts).toBe(false);

    rushing.checked = true;
    rushing.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.rushingCounts).toBe(true);
  });

  it('empties what describes material the program writes, once a score is on the stand', async () => {
    // Which of the two is being read is a fact rather than a mode, so
    // nobody declares it: open a score and the settings that write
    // exercises have nothing to describe. This is what a separate window
    // for each would have been for, without the window.
    const rig = createRig();
    await rig.view.initialize();
    const carrier = (id: string): HTMLElement =>
      element(id).closest('label, .control-group') as HTMLElement;
    expect(carrier('preset').dataset['idle']).toBeUndefined();

    const kept = await rig.runtime.scores.keep(longExercise({ bars: 8 }), 1_000);
    await rig.runtime.controller.openScore((await rig.runtime.scores.open(kept.id)) as never);
    element<HTMLButtonElement>('focus-settings').click();

    for (const id of ['preset', 'rhythm', 'key', 'time-signature', 'measures']) {
      expect(carrier(id).dataset['idle']).toBe('true');
    }
    expect(carrier('preset').getAttribute('title')).toContain('on the stand');
  });

  it('dims a control that another setting has emptied', async () => {
    // His: dim what is incompatible. A switch standing at full strength
    // while it does nothing whatever it is set to is the program offering
    // the reader a choice with no content in it.
    const { view } = createRig();
    await view.initialize();
    const carrier = (id: string): HTMLElement =>
      element(id).closest('label, .control-group') as HTMLElement;

    // Both hands are being read, so there is no other one to hear - and
    // nothing of it to be ahead of either.
    expect(carrier('hear-other-hand').dataset['idle']).toBe('true');
    expect(carrier('hear-other-hand').getAttribute('title')).toContain('no other one');
    expect(carrier('rushing-counts').dataset['idle']).toBe('true');

    element<HTMLButtonElement>('focus-hands').click();

    expect(carrier('hear-other-hand').dataset['idle']).toBeUndefined();
    expect(carrier('hear-other-hand').hasAttribute('title')).toBe(false);
    // One question at a time: a hand has been chosen, but the other one is
    // still silent, so there is still nothing to be early against.
    expect(carrier('rushing-counts').dataset['idle']).toBe('true');

    const hear = element<HTMLInputElement>('hear-other-hand');
    hear.checked = true;
    hear.dispatchEvent(new Event('change'));

    expect(carrier('rushing-counts').dataset['idle']).toBeUndefined();
  });

  it('offers the music to hear where only the rhythm is read, both hands of it', async () => {
    // A tap plays none of the notes, so with both hands read there is still
    // a hand the reader is not playing: all of it.
    const { view, runtime } = createRig();
    await view.initialize();
    const carrier = (id: string): HTMLElement =>
      element(id).closest('label, .control-group') as HTMLElement;
    element<HTMLButtonElement>('modes-grid').querySelector<HTMLButtonElement>('[data-mode="rhythm"]')?.click();

    expect([runtime.controller.settings.rhythmOnly, runtime.controller.settings.handStaff]).toEqual([true, null]);
    expect(carrier('hear-other-hand').dataset['idle']).toBeUndefined();
    expect(carrier('rushing-counts').dataset['idle']).toBe('true');

    const hear = element<HTMLInputElement>('hear-other-hand');
    hear.checked = true;
    hear.dispatchEvent(new Event('change'));

    expect(carrier('rushing-counts').dataset['idle']).toBeUndefined();
  });

  it('asks each mode in one place: its square, and no box in the settings', async () => {
    // A square and a box were two editors of one setting, and the box had
    // to be taught the squares' rules so it could not make a pair they
    // would not. The squares alone now.
    const { view } = createRig();
    await view.initialize();

    // Nor the size of the keyboard: an exercise is written for the range its
    // level asks, and whether the instrument has those keys is the reader's
    // to know.
    for (const id of ['survival', 'rhythm-only', 'stop-at-mistake', 'cursor-running', 'keyboard']) {
      expect({ id, there: document.getElementById(id) !== null }).toEqual({ id, there: false });
    }
    for (const mode of ['survival', 'rhythm', 'strict', 'cursor']) {
      expect(element('modes-grid').querySelector(`[data-mode="${mode}"]`)).not.toBeNull();
    }
  });

  it('says in the corner which modes are on, with the sheet shut', async () => {
    // His: the sheet that sets them is closed by the time the reader is at
    // the keys, and a mode turned on three pieces ago is otherwise
    // invisible until it does something.
    const { view, runtime } = createRig();
    await view.initialize();
    // In the plain frame, which the corner says nothing about, so what it
    // shows here is the squares alone.
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });
    element<HTMLButtonElement>('focus-modes').click();
    expect(element('score-modes').hidden).toBe(true);

    // Set from the drawer rather than from the square, because the corner
    // answers the setting and not the button that happened to write it.
    const veil = element<HTMLSelectElement>('read-ahead');
    veil.value = '1';
    veil.dispatchEvent(new Event('change'));

    const marks = () => [...element('score-modes').querySelectorAll('[data-mode]')];
    expect(element('score-modes').hidden).toBe(false);
    expect(marks().map((mark) => mark.getAttribute('data-mode'))).toEqual(['blind']);
    // The square's own drawing, cloned - not a second one kept in here,
    // which would be a second answer to the same question.
    expect(marks()[0]?.querySelector('svg')).not.toBeNull();
    expect(marks()[0]?.getAttribute('title')).toBe('Blind');
    expect(element('score-modes').getAttribute('aria-label')).toContain('Blind');

    element<HTMLButtonElement>('focus-modes').click();
    (element('modes-grid').querySelector('[data-mode="survival"]') as HTMLButtonElement).click();

    expect(marks().map((mark) => mark.getAttribute('data-mode'))).toEqual([
      'survival',
      'blind',
    ]);

    // And nothing on is nothing said, rather than an empty strip of
    // furniture standing over the music.
    (element('modes-grid').querySelector('[data-mode="survival"]') as HTMLButtonElement).click();
    veil.value = 'off';
    veil.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.readAheadSteps).toBeNull();
    expect(element('score-modes').hidden).toBe(true);
  });

  describe('the bar in a mode that waits', () => {
    /**
     * Time passing for both clocks at once.
     *
     * The page owns the timer that drives the drain; the moment it drains
     * *to* is read off the application's own clock, which in here is manual.
     * A test that moved only one of them would prove nothing about either.
     */
    async function waitFor(rig: Rig, ms: number): Promise<void> {
      for (let at = 0; at < ms; at += 100) {
        rig.clock.advance(100);
        await vi.advanceTimersByTimeAsync(100);
      }
    }

    it('falls while the page waits', async () => {
      // The application layer owns no timer - the whole practice loop runs
      // headlessly on a manual clock - so the page has to drive this one.
      vi.useFakeTimers();
      try {
        const rig = createRig();
        await rig.view.initialize();
        rig.runtime.controller.updateSettings({ survival: true });
        rig.runtime.controller.start();
        const drained: number[] = [];
        rig.runtime.controller.events.on('healthChanged', ({ health }) => drained.push(health));

        await waitFor(rig, 1_000);

        expect(drained.length).toBeGreaterThan(1);
        expect(rig.runtime.controller.survival.health).toBeLessThan(1);
        expect(element('focus-health').hidden).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('stops falling once the run is over', async () => {
      vi.useFakeTimers();
      try {
        const rig = createRig();
        await rig.view.initialize();
        rig.runtime.controller.updateSettings({ survival: true });
        const session = rig.runtime.controller.start();
        await waitFor(rig, 500);
        session?.abort();
        const health = rig.runtime.controller.survival.health;
        expect(health).toBeLessThan(1);

        await waitFor(rig, 3_000);

        expect(rig.runtime.controller.survival.health).toBe(health);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('a key in rhythm only', () => {
    const tapped = (rig: Rig, key: number): void => {
      rig.clock.advance(400);
      rig.midi.noteOn(key, rig.clock.now(), 0.6);
      rig.midi.noteOff(key, rig.clock.now() + 50);
    };

    it('is a hit before a run, through it, and after it, on the music it is played on', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      rig.runtime.controller.updateSettings({ rhythmOnly: true, hearTheOtherHand: false });
      tapped(rig, MIDI.G4);
      rig.runtime.controller.start();
      const steps = rig.runtime.controller.currentTimeline?.playableSteps.length ?? 0;

      for (let step = 0; step < steps; step += 1) {
        tapped(rig, MIDI.G4);
      }
      expect([rig.runtime.controller.session?.status, rig.hitSound.hits.length]).toEqual(['completed', steps + 1]);
      tapped(rig, MIDI.G4);
      expect([rig.hitSound.hits, rig.instrument.played]).toEqual([Array.from({ length: steps + 2 }, () => 0.6), []]);
    });

    it('is a hit from the first, where a key begins the run, while one is counted in, and while one is paused', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      rig.runtime.controller.updateSettings({ rhythmOnly: true, hearTheOtherHand: false, immediateStart: true });

      tapped(rig, MIDI.G4);
      expect([rig.runtime.controller.session?.status, rig.hitSound.hits.length]).toEqual(['running', 1]);

      rig.runtime.controller.stop();
      rig.runtime.controller.updateSettings({ immediateStart: false, countInBars: 1 });
      rig.runtime.controller.start();
      tapped(rig, MIDI.G4);
      expect([rig.runtime.controller.session?.status, rig.hitSound.hits.length]).toEqual(['counting-in', 2]);

      rig.runtime.controller.pause();
      tapped(rig, MIDI.G4);
      expect([rig.runtime.controller.session?.status, rig.hitSound.hits.length, rig.instrument.played]).toEqual(['paused', 3, []]);
    });

    it('is itself where the key is asked for, in free play, where the machine plays, and on music answered by name', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      rig.runtime.controller.updateSettings({ hearTheOtherHand: false });
      rig.runtime.controller.start();
      tapped(rig, MIDI.C4);
      rig.runtime.controller.stop();
      const heardAsItself = (): unknown => [rig.hitSound.hits, rig.instrument.played.at(-1)?.midi];
      expect(heardAsItself()).toEqual([[], MIDI.C4]);

      rig.runtime.controller.updateSettings({ rhythmOnly: true, modeId: FREE_PLAY_MODE_ID });
      tapped(rig, MIDI.D4);
      expect(heardAsItself()).toEqual([[], MIDI.D4]);

      rig.runtime.controller.updateSettings({ modeId: LISTEN_MODE_ID });
      tapped(rig, MIDI.E4);
      expect(heardAsItself()).toEqual([[], MIDI.E4]);

      rig.runtime.controller.updateSettings({ modeId: WAIT_MODE_ID });
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-solfege').click();
      element<HTMLButtonElement>('solfege-intervals-name-them').click();
      await vi.waitFor(() => {
        expect(rig.runtime.controller.openedExercise?.title).toBe('Intervals by name');
      });
      tapped(rig, MIDI.F4);
      expect([rig.runtime.controller.settings.rhythmOnly, heardAsItself()]).toEqual([true, [[], MIDI.F4]]);
    });

    it('is nothing with the monitor off', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      rig.runtime.controller.updateSettings({ rhythmOnly: true, hearTheOtherHand: false });
      const monitor = element<HTMLInputElement>('audio-feedback');
      monitor.checked = false;
      monitor.dispatchEvent(new Event('change', { bubbles: true }));
      rig.runtime.controller.start();
      tapped(rig, MIDI.G4);
      expect([rig.runtime.controller.session?.status, rig.hitSound.hits, rig.instrument.played]).toEqual(['running', [], []]);
    });
  });
});
