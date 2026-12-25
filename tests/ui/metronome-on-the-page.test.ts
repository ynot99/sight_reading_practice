// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { TEMPO_STEP_PERCENT } from '../../src/application/PracticeController.js';
import { HOLD_MS } from '../../src/shared/holding.js';
import { p, twoBarExercise } from '../support/fixtures.js';
import {
  type Rig,
  createRig,
  element,
  frameButton,
  waitFor,
  onAFreshPage,
  holdTheMetronome,
} from '../support/theView.js';

onAFreshPage();

describe('the metronome on the page', () => {
  /** Through the settings control, so the view hears about it as it would. */
  function setClickWhen(value: string): void {
    const select = element<HTMLSelectElement>('dropout');
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }

  /** Opens everything about the click, as its button does. */
  function openTheMetronome(): void {
    element<HTMLButtonElement>('focus-metronome').click();
  }

  it('runs the marker along the ruler, beat by beat', async () => {
    // The run says which beats are about to pass and when; the timing is
    // the view's, because the application layer has no timer. Under a held
    // note this is the only thing that moves.
    vi.useFakeTimers();
    try {
      const { view, runtime, renderer, midi, clock } = createRig();
      await view.initialize();
      await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      runtime.controller.updateSettings({
        handStaff: 2,
        rhythmRuler: 'quarter',
        rulerCursor: true,
      });
      runtime.controller.start();
      clock.set(5_000);

      midi.noteOn(p('C3').midi, 5_000);

      // The beat he played, at once.
      vi.advanceTimersByTime(0);
      const first = renderer.beatMark;
      expect(first).not.toBeNull();

      // And the next one a quarter later, with nothing else moving.
      vi.advanceTimersByTime(1_000);
      expect(renderer.beatMark).not.toBe(first);
      expect(renderer.beatMark).not.toBeNull();

      // Stopping takes it off the page, and the beats still to come with it.
      element<HTMLButtonElement>('focus-stop').click();
      expect(renderer.beatMark).toBeNull();
      vi.advanceTimersByTime(5_000);
      expect(renderer.beatMark).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the metronome the pill opens, rather than a copy of it', async () => {
    // Two sets of the same controls are two editors of one setting, and
    // they disagree the moment one of them is wired up wrong.
    const { view } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-settings').click();

    element<HTMLButtonElement>('settings-metronome').click();

    expect(element('sheet-metronome').hidden).toBe(false);
    // One panel: the controls exist once in the document.
    expect(document.querySelectorAll('#count-in')).toHaveLength(1);
  });

  it('opens the metronome over the settings, and closing it goes back to them', async () => {
    const { view } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-settings').click();

    element<HTMLButtonElement>('settings-metronome').click();

    // Drawn above the settings, which stay where they were underneath.
    expect(element('sheet-settings').hidden).toBe(false);
    expect(Number(element('sheet-metronome').dataset['over'])).toBeGreaterThan(
      Number(element('sheet-settings').dataset['over'] ?? '1'),
    );

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(element('sheet-metronome').hidden).toBe(true);
    expect(element('sheet-settings').hidden).toBe(false);
  });

  describe('the click a piece asks for', () => {
    /** The Open button on the row for one title. */
    function openRow(title: string): HTMLButtonElement {
      const rows = [...element('scores-list').querySelectorAll('li')];
      const row = rows.find(
        (each) => each.querySelector('.takes__name')?.getAttribute('title') === title,
      );
      const open = [...(row?.querySelectorAll('button') ?? [])].find(
        (button) => button.textContent === 'Open',
      );
      if (!(open instanceof HTMLButtonElement)) {
        throw new Error(`no Open button for ${title}`);
      }
      return open;
    }

    async function shelved(rig: Rig, titles: readonly string[]): Promise<void> {
      let at = 1_000;
      for (const title of titles) {
        await rig.runtime.scores.keep(twoBarExercise({ title }), at);
        at += 1_000;
      }
      await rig.view.initialize();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    it('shuts the shelf the moment a score is asked for', async () => {
      // Engraving a long score takes the thread for seconds and nothing can be
      // drawn or pressed while it does, so the shelf stayed up over music the
      // reader had already asked for until the browser offered to kill the
      // page. His: "у scores кнопку open мабуть зробити асинхронною, зачиняти
      // сам діалог, та показувати loading".
      const rig = createRig();
      await shelved(rig, ['Choral Chambers']);
      element<HTMLButtonElement>('focus-scores').click();
      expect(element('sheet-scores').hidden).toBe(false);

      openRow('Choral Chambers').click();

      // Shut before the waiting starts, not after it ends.
      expect(element('sheet-scores').hidden).toBe(true);
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'Choral Chambers');
    });

    it('puts back the click the piece was last read with', async () => {
      // His: "choral chambers has two clicks in a base metronome setting, and I
      // need to choose to hear more clicks, and when I switch to another song -
      // I don't want to hear that many ticks - and I need to switch again".
      const rig = createRig();
      await shelved(rig, ['Choral Chambers']);
      const kept = rig.runtime.scores.list().find((score) => score.title === 'Choral Chambers');
      await rig.runtime.scores.keepTheClick(kept?.id ?? '', 'subdivision', 1_000);
      rig.runtime.controller.updateSettings({ clickPattern: 'pulse' });

      openRow('Choral Chambers').click();
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'Choral Chambers');

      expect(rig.runtime.controller.settings.clickPattern).toBe('subdivision');
      // And the control says so, rather than the setting and the page
      // disagreeing until something else redraws it.
      expect(element<HTMLSelectElement>('click').value).toBe('subdivision');
    });

    it('leaves the click alone for a piece nobody has chosen for', async () => {
      // Nothing remembered is the instruction to leave the reader's own setting
      // where it is. A default here would have every score ever imported
      // quietly override it.
      const rig = createRig();
      await shelved(rig, ['Something Borrowed']);
      rig.runtime.controller.updateSettings({ clickPattern: 'division' });

      openRow('Something Borrowed').click();
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'Something Borrowed');

      expect(rig.runtime.controller.settings.clickPattern).toBe('division');
    });

    it('gives the piece the click chosen while it is open', async () => {
      const rig = createRig();
      await shelved(rig, ['Choral Chambers']);
      openRow('Choral Chambers').click();
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'Choral Chambers');

      const control = element<HTMLSelectElement>('click');
      control.value = 'subdivision';
      control.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => rig.runtime.scores.theClickFor('Choral Chambers') === 'subdivision');

      expect(rig.runtime.scores.theClickFor('Choral Chambers')).toBe('subdivision');
    });

    it('keeps one piece out of another', async () => {
      // The whole complaint: two pieces wanting different clicks, and switching
      // between them meaning a trip to the settings each way.
      const rig = createRig();
      await shelved(rig, ['Choral Chambers', 'City of Tears']);
      openRow('Choral Chambers').click();
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'Choral Chambers');
      const control = element<HTMLSelectElement>('click');
      control.value = 'subdivision';
      control.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => rig.runtime.scores.theClickFor('Choral Chambers') === 'subdivision');

      openRow('City of Tears').click();
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'City of Tears');
      control.value = 'downbeat';
      control.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => rig.runtime.scores.theClickFor('City of Tears') === 'downbeat');

      openRow('Choral Chambers').click();
      await waitFor(() => rig.runtime.controller.openedExercise?.title === 'Choral Chambers');

      expect(rig.runtime.controller.settings.clickPattern).toBe('subdivision');
    });

    it('writes it to the piece being read, not to the top of the shelf', async () => {
      // The list is ordered by what was opened last, so for most of a session
      // the piece being read *is* the first row - and a version that wrote to
      // the first row would pass every test above. Here it is opened without
      // the shelf being told, so the two come apart.
      const rig = createRig();
      await shelved(rig, ['Choral Chambers', 'City of Tears']);
      expect(rig.runtime.scores.list()[0]?.title).toBe('City of Tears');
      const older = await rig.runtime.scores.open(
        rig.runtime.scores.list().find((score) => score.title === 'Choral Chambers')?.id ?? '',
      );
      await rig.runtime.controller.openScore(older ?? twoBarExercise());

      const control = element<HTMLSelectElement>('click');
      control.value = 'subdivision';
      control.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => rig.runtime.scores.theClickFor('Choral Chambers') === 'subdivision');

      expect(rig.runtime.scores.theClickFor('City of Tears')).toBeNull();
    });

    it('remembers nothing for a piece that was never kept', async () => {
      // A generated exercise is not a piece anybody comes back to.
      const { view, runtime } = createRig();
      await view.initialize();
      expect(runtime.controller.openedExercise).toBeNull();

      const control = element<HTMLSelectElement>('click');
      control.value = 'subdivision';
      control.dispatchEvent(new Event('change', { bubbles: true }));

      expect(runtime.controller.settings.clickPattern).toBe('subdivision');
      expect(runtime.scores.list()).toEqual([]);
    });
  });

  it('puts everything about the click behind one button', async () => {
    // It was in three places: two cycle buttons under the drawer handle and
    // two sliders down the settings sheet, so "quieter, and give me two
    // bars of count-in" meant both of them and a scroll.
    const { view } = createRig();
    await view.initialize();
    expect(element('sheet-metronome').hidden).toBe(true);

    openTheMetronome();

    expect(element('sheet-metronome').hidden).toBe(false);
    for (const id of ['dropout', 'click', 'count-in', 'metronome-volume']) {
      expect(element(id).closest('#sheet-metronome')).not.toBeNull();
    }
    // And none of them is left in the settings sheet to disagree with.
    for (const id of ['dropout', 'click', 'count-in', 'metronome-volume']) {
      expect(element(id).closest('#sheet-settings')).toBeNull();
    }
  });

  it('opens the same sheet from the desk', async () => {
    // One sheet raised from two places, the way the lists are: in
    // fullscreen the desk panel is not on the page at all.
    const { view } = createRig();
    await view.initialize();

    openTheMetronome();
    expect(element('sheet-metronome').hidden).toBe(false);

    element<HTMLButtonElement>('metronome-close').click();
    expect(element('sheet-metronome').hidden).toBe(true);
  });

  it('says what the metronome is set to without being opened', async () => {
    // A reader glancing at the row wants to know whether the click is on at
    // all, and that answer is one short line rather than a sheet.
    const { view, runtime } = createRig();
    await view.initialize();
    // On, as the app starts it; the rig keeps the click off.
    runtime.controller.updateSettings({ clickOn: true });
    setClickWhen('always');
    const button = element<HTMLButtonElement>('focus-metronome');

    expect(button.dataset['click']).toBe('on');
    expect(button.title).toContain('all the way through');

    openTheMetronome();
    element<HTMLButtonElement>('metronome-on').click();
    expect(button.dataset['click']).toBe('off');
    expect(button.title).toContain('off');
    element<HTMLButtonElement>('metronome-on').click();

    // Lit whenever the click is on, however much of the run it sounds for:
    // when is said in words.
    setClickWhen('count-in-only');
    expect(button.dataset['click']).toBe('on');
    expect(button.title).toContain('count-in');
    setClickWhen('cycle-2');
    expect(button.dataset['click']).toBe('on');
  });

  it('turns the click off and on with the switch at the top of its sheet, keeping when it was to sound', async () => {
    // A tap that turned it off, with a hold for the rest, could not be
    // guessed: nothing on a button says it can be held. The button opens the
    // sheet, and the switch at the head of it says what it does by being one.
    const { view, runtime } = createRig();
    await view.initialize();
    // On, as the app starts it; the rig keeps the click off.
    runtime.controller.updateSettings({ clickOn: true });
    setClickWhen('count-in-only');
    const on = element<HTMLButtonElement>('metronome-on');

    openTheMetronome();

    expect(element('sheet-metronome').hidden).toBe(false);
    expect(runtime.controller.settings.clickOn).toBe(true);
    expect(on.getAttribute('aria-checked')).toBe('true');
    // At the top, over everything about how it sounds.
    expect(on.closest('.controls')?.firstElementChild?.contains(on)).toBe(true);

    on.click();

    expect(runtime.controller.settings.clickOn).toBe(false);
    expect(on.getAttribute('aria-checked')).toBe('false');

    on.click();

    expect(runtime.controller.settings.clickOn).toBe(true);
    expect(on.getAttribute('aria-checked')).toBe('true');
    expect(runtime.controller.settings.clickWhen).toBe('count-in-only');
  });

  it('turns the click off and on when its button is held, and opens the sheet on a tap', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    // On, as the app starts it; the rig keeps the click off.
    runtime.controller.updateSettings({ clickOn: true });
    setClickWhen('always');
    const button = element<HTMLButtonElement>('focus-metronome');
    expect(button.title).toContain('Tap for its settings, hold to turn it off.');

    // Not yet a hold a moment short of one.
    vi.useFakeTimers();
    try {
      button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      vi.advanceTimersByTime(HOLD_MS - 1);
      expect(runtime.controller.settings.clickOn).toBe(true);
      button.dispatchEvent(new Event('pointerup', { bubbles: true }));
      vi.advanceTimersByTime(HOLD_MS);
      expect(runtime.controller.settings.clickOn).toBe(true);
    } finally {
      vi.useRealTimers();
    }
    // Let go that soon, it was a tap.
    button.click();
    expect(element('sheet-metronome').hidden).toBe(false);
    element<HTMLButtonElement>('metronome-close').click();

    holdTheMetronome();

    expect(runtime.controller.settings.clickOn).toBe(false);
    expect(element('sheet-metronome').hidden).toBe(true);
    expect(button.dataset['click']).toBe('off');
    expect(button.title).toContain('hold to turn it on.');

    holdTheMetronome();

    expect(runtime.controller.settings.clickOn).toBe(true);
    expect(element('sheet-metronome').hidden).toBe(true);
  });

  it('lays the bar of the click in free play out in dots, a tap on one turning it round', async () => {
    const { view, runtime, metronome, clock } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-modes').click();
    frameButton('free').click();
    // The tap as it is set at first, which is the same choice for runs: it
    // opens the sheet, and a hold starts the click.
    expect(element('focus-metronome').title).toContain('Tap for its settings, hold to start it.');
    element<HTMLButtonElement>('focus-metronome').click();
    expect(element('sheet-metronome').hidden).toBe(false);
    expect(metronome.isRunning).toBe(false);
    element<HTMLButtonElement>('metronome-close').click();
    holdTheMetronome();
    expect(metronome.isRunning).toBe(true);
    expect(element('sheet-metronome').hidden).toBe(true);
    element<HTMLButtonElement>('focus-metronome').click();
    const dots = (): HTMLElement[] => [...element('free-beats-dots').querySelectorAll<HTMLElement>('.free-beats__dot')];

    expect(dots().map((dot) => dot.dataset['sound'])).toEqual(['accent', 'beat', 'beat', 'beat']);
    expect(element<HTMLOutputElement>('free-beats-count').value).toBe('4');
    expect(dots()[1]?.title).toBe('Beat 2: plain. Tap to leave it out.');

    dots()[1]?.click();
    expect(dots()[1]?.dataset['sound']).toBe('silent');
    expect(dots()[1]?.getAttribute('aria-label')).toBe('Beat 2: left out. Tap to mark it.');
    expect(metronome.currentConfig.beatsOfTheBar).toEqual(['accent', 'silent', 'beat', 'beat']);

    element<HTMLButtonElement>('free-beats-fewer').click();
    expect(dots()).toHaveLength(3);
    expect(element<HTMLOutputElement>('free-beats-count').value).toBe('3');
    element<HTMLButtonElement>('free-beats-more').click();
    element<HTMLButtonElement>('free-beats-more').click();
    expect(runtime.controller.settings.freePlayBeats).toEqual(['accent', 'silent', 'beat', 'beat', 'beat']);
    expect(element('focus-metronome').title).toContain('5 beats a bar');

    // Each beat's dot lit on the first frame at its moment, the one left
    // out as well, and none once the click stops. Frames are run by hand.
    const frames: FrameRequestCallback[] = [];
    const ask = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const runTheFrames = (): void => {
      for (const frame of frames.splice(0)) {
        frame(0);
      }
    };
    const lit = (): number[] => dots().flatMap((dot, at) => (dot.dataset['now'] === 'true' ? [at] : []));
    try {
      expect(lit()).toEqual([]);
      metronome.advanceSubdivisions(1);
      runTheFrames();
      expect(lit()).toEqual([0]);
      // Placed ahead of being heard, as the device places it: not lit early.
      const [second] = metronome.placeAhead(1);
      runTheFrames();
      expect(lit()).toEqual([0]);
      clock.set((second?.scheduledTimeMs ?? 0) - 1);
      runTheFrames();
      expect(lit()).toEqual([0]);
      clock.set(second?.scheduledTimeMs ?? 0);
      runTheFrames();
      expect(lit()).toEqual([1]);
      // Nothing more coming, the frames stop being asked for.
      expect(frames).toHaveLength(0);
      // Heard, it is not lit a second time.
      metronome.advanceSubdivisions(1);
      runTheFrames();
      expect(lit()).toEqual([1]);
      // Drawn again, the dots keep the beat.
      element<HTMLButtonElement>('free-beats-more').click();
      expect(lit()).toEqual([1]);
      metronome.advanceSubdivisions(5);
      runTheFrames();
      expect(lit()).toEqual([0]);
    } finally {
      ask.mockRestore();
    }
    // Each beat heard ruled across the lane, rising as time goes: the one
    // just heard, the first of a bar, a bar line at the keys, and the beats
    // before it higher up.
    expect(view.fallingLane.fallingBarLines.at(-1)).toEqual({ label: '', at: 1 });
    // And the lane moving to carry them, though nothing has been played.
    expect(document.body.dataset['notesFalling']).toBe('true');
    expect(view.fallingLane.fallingRuling.length).toBeGreaterThan(0);
    expect(view.fallingLane.fallingRuling.every((line) => line.weight === 'beat' && line.at < 1)).toBe(true);
    clock.advance(1_000);
    expect(view.fallingLane.fallingBarLines.at(-1)?.at).toBeLessThan(1);
    element<HTMLButtonElement>('metronome-on').click();
    expect(metronome.isRunning).toBe(false);
    expect(lit()).toEqual([]);

    // The tempo tapped: on the finger going down, the click of letting go
    // not a tap of its own, and the keyboard's press a tap.
    const tap = element<HTMLButtonElement>('free-tap');
    tap.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    tap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    clock.advance(500);
    tap.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    tap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(runtime.controller.settings.freePlayBpm).toBe(120);
    expect(element<HTMLOutputElement>('focus-tempo').value).toBe('120');
    clock.advance(1_000);
    tap.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(runtime.controller.settings.freePlayBpm).toBe(80);

    // The bar and the tempo of the score on the page, said before they are taken.
    runtime.controller.setTempoBpm(72);
    element<HTMLButtonElement>('free-beats-fewer').click();
    const fromScore = element<HTMLButtonElement>('free-from-score');
    const piece = runtime.controller.theFreeClickOfThePiece();
    expect(piece?.bpm).toBe(72);
    expect(fromScore.title).toBe(`Beat as the score on the page does: ${String(piece?.beats.length)} beats a bar at 72`);
    expect(fromScore.getAttribute('aria-label')).toBe(fromScore.title);
    fromScore.click();
    expect(runtime.controller.settings.freePlayBpm).toBe(72);
    expect(element<HTMLOutputElement>('focus-tempo').value).toBe('72');
    expect(element<HTMLOutputElement>('free-beats-count').value).toBe(String(piece?.beats.length));
    expect(runtime.controller.settings.freePlayBeats).toEqual(piece?.beats);
  });

  it('starts and stops the click in free play on a tap, at a tempo of its own the speed buttons set', async () => {
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    // A tap set to turn the metronome off and on, which in free play is
    // starting and stopping the click.
    runtime.controller.updateSettings({ metronomeTap: 'turns-it-off-and-on' });
    element<HTMLButtonElement>('focus-modes').click();
    frameButton('free').click();
    const button = element<HTMLButtonElement>('focus-metronome');
    const tempo = element<HTMLOutputElement>('focus-tempo');
    const percent = runtime.controller.tempoPercent;
    const clickOn = runtime.controller.settings.clickOn;

    expect(tempo.value).toBe('100');
    // A crotchet drawn before the number, so it reads as a tempo.
    expect(tempo.querySelector('svg.focus-bar__note')).not.toBeNull();
    expect(button.title).toContain('Tap to start it, hold for its settings.');
    button.click();
    expect(metronome.isRunning).toBe(true);
    expect(metronome.currentConfig.bpm).toBe(100);
    expect(element('sheet-metronome').hidden).toBe(true);
    expect(button.dataset['click']).toBe('on');
    expect(button.title).toContain('Tap to stop it');

    // Faster from the next beat, and the piece's own speed left alone.
    element<HTMLButtonElement>('focus-faster').click();
    expect(metronome.currentConfig.bpm).toBe(101);
    expect(tempo.value).toBe('101');
    expect(tempo.title).toBe('The metronome: 101 bpm');
    element<HTMLButtonElement>('focus-slower').click();
    element<HTMLButtonElement>('focus-slower').click();
    expect(runtime.controller.settings.freePlayBpm).toBe(99);
    expect(runtime.controller.tempoPercent).toBe(percent);

    // Held, a bpm a step and the steps closing up; let go, it stops, and
    // the click of letting go is not one more.
    const faster = element<HTMLButtonElement>('focus-faster');
    let reached = 0;
    vi.useFakeTimers();
    try {
      faster.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      vi.advanceTimersByTime(HOLD_MS - 1);
      expect(runtime.controller.settings.freePlayBpm).toBe(99);
      vi.advanceTimersByTime(1);
      expect(runtime.controller.settings.freePlayBpm).toBe(100);
      // The next after 150 ms, then 138, then 126.
      vi.advanceTimersByTime(150);
      expect(runtime.controller.settings.freePlayBpm).toBe(101);
      vi.advanceTimersByTime(137);
      expect(runtime.controller.settings.freePlayBpm).toBe(101);
      vi.advanceTimersByTime(1);
      expect(runtime.controller.settings.freePlayBpm).toBe(102);
      vi.advanceTimersByTime(126);
      expect(runtime.controller.settings.freePlayBpm).toBe(103);
      // Seconds later, thirty milliseconds a step.
      vi.advanceTimersByTime(3_000);
      reached = runtime.controller.settings.freePlayBpm;
      expect(reached).toBeGreaterThan(160);
      faster.dispatchEvent(new Event('pointerup', { bubbles: true }));
      faster.click();
      vi.advanceTimersByTime(1_000);
      expect(runtime.controller.settings.freePlayBpm).toBe(reached);
    } finally {
      vi.useRealTimers();
    }
    faster.click();
    expect(runtime.controller.settings.freePlayBpm).toBe(reached + 1);

    // Held, it opens the sheet and leaves the click going - and the switch
    // at its head stops and starts it, saying which.
    holdTheMetronome();
    expect(element('sheet-metronome').hidden).toBe(false);
    expect(metronome.isRunning).toBe(true);
    const on = element<HTMLButtonElement>('metronome-on');
    expect(on.getAttribute('aria-checked')).toBe('true');
    on.click();
    expect(metronome.isRunning).toBe(false);
    expect(on.getAttribute('aria-checked')).toBe('false');
    expect(runtime.controller.settings.clickOn).toBe(clickOn);
    on.click();
    expect(metronome.isRunning).toBe(true);
    element<HTMLButtonElement>('metronome-close').click();

    button.click();
    expect(metronome.isRunning).toBe(false);
    expect(button.dataset['click']).toBe('off');

    // Out of free play it goes with the keys, and the button is the run's
    // again: a tap turns the runs' click off and on.
    button.click();
    frameButton('free').click();
    expect(metronome.isRunning).toBe(false);
    expect(runtime.controller.clicksFreely).toBe(false);
    expect(tempo.value).toBe(`${String(percent)}%`);
    button.click();
    expect(runtime.controller.settings.clickOn).toBe(!clickOn);
    expect(metronome.isRunning).toBe(false);
    holdTheMetronome();
    expect(element('sheet-metronome').hidden).toBe(false);

    // Outside free play a held button is a tap, and the piece's speed moves
    // by its own step once.
    element<HTMLButtonElement>('metronome-close').click();
    vi.useFakeTimers();
    try {
      faster.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      vi.advanceTimersByTime(2_000);
      expect(runtime.controller.tempoPercent).toBe(percent);
      faster.dispatchEvent(new Event('pointerup', { bubbles: true }));
      faster.click();
      expect(runtime.controller.tempoPercent).toBe(percent + TEMPO_STEP_PERCENT);
    } finally {
      vi.useRealTimers();
    }
  });

  it('swaps what a tap and a hold do at the foot of its sheet', async () => {
    // A reader who has set the click once and only turns it off and on can
    // have that on the tap; the sheet is then a hold, or a right click, away.
    const { view, runtime } = createRig();
    await view.initialize();
    // On, as the app starts it; the rig keeps the click off.
    runtime.controller.updateSettings({ clickOn: true });
    const button = element<HTMLButtonElement>('focus-metronome');
    const tap = element<HTMLSelectElement>('metronome-tap');
    // Folded under the rest of the sheet, and opening it as it stands.
    expect(tap.closest('#sheet-metronome details.sheet__more')).not.toBeNull();
    expect(tap.value).toBe('opens-its-sheet');

    openTheMetronome();
    tap.value = 'turns-it-off-and-on';
    tap.dispatchEvent(new Event('change'));
    element<HTMLButtonElement>('metronome-close').click();

    expect(runtime.controller.settings.metronomeTap).toBe('turns-it-off-and-on');
    expect(element('metronome-tap-description').textContent).toContain('opens this sheet');
    expect(button.title).toContain('Tap to turn it off, hold for its settings.');

    button.click();

    expect(runtime.controller.settings.clickOn).toBe(false);
    expect(element('sheet-metronome').hidden).toBe(true);

    holdTheMetronome();

    expect(element('sheet-metronome').hidden).toBe(false);
    expect(runtime.controller.settings.clickOn).toBe(false);
    element<HTMLButtonElement>('metronome-close').click();

    button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    expect(element('sheet-metronome').hidden).toBe(false);
    expect(runtime.controller.settings.clickOn).toBe(false);
  });

  it('asks whose notes only once the click is on the notes, shown rather than dimmed', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    const group = element('click-notes-group');
    const click = element<HTMLSelectElement>('click');
    const whose = element<HTMLSelectElement>('click-notes');
    openTheMetronome();
    expect(group.hidden).toBe(true);
    expect(whose.closest('#sheet-metronome')).not.toBeNull();

    click.value = 'notes';
    click.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.clickPattern).toBe('notes');
    expect(group.hidden).toBe(false);
    expect(group.dataset['idle']).toBeUndefined();
    expect([...whose.options].map((option) => option.value)).toEqual(['my-hand', 'both-hands']);
    expect(whose.value).toBe('my-hand');

    whose.value = 'both-hands';
    whose.dispatchEvent(new Event('change'));
    expect(runtime.controller.settings.clickNotesOf).toBe('both-hands');

    click.value = 'pulse';
    click.dispatchEvent(new Event('change'));
    expect(group.hidden).toBe(true);
    // Kept for when it is asked again.
    expect(runtime.controller.settings.clickNotesOf).toBe('both-hands');

    // And says what it is set to, however it was set.
    runtime.controller.updateSettings({ clickNotesOf: 'my-hand' });
    openTheMetronome();
    expect(whose.value).toBe('my-hand');
  });

  it('dims when the click sounds while it is off, and says why', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    // On, as the app starts it; the rig keeps the click off.
    runtime.controller.updateSettings({ clickOn: true });
    const carrier = element('dropout').closest<HTMLElement>('.control-group');

    openTheMetronome();
    element<HTMLButtonElement>('metronome-on').click();

    expect(carrier?.dataset['idle']).toBe('true');
    expect(carrier?.title).toContain('switch at the top');
    // Never among the answers: off is the switch's.
    expect([...element<HTMLSelectElement>('dropout').options].map((option) => option.value)).not.toContain('never');
  });

  it('names the pattern on the same button, that being the same subject', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    // On, as the app starts it; the rig keeps the click off.
    runtime.controller.updateSettings({ clickOn: true });
    const select = element<HTMLSelectElement>('click');
    select.value = 'downbeat';
    select.dispatchEvent(new Event('change'));

    expect(element('focus-metronome').title).toContain('first beat of the bar');
  });
});
