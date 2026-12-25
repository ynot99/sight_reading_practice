// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { WaitMode } from '../../src/application/modes/WaitMode.js';
import { CLICK_PATTERNS, CLICK_WHEN_CHOICES } from '../../src/application/ports/IMetronome.js';
import { LISTEN_MODE_ID } from '../../src/application/modes/ListenFrame.js';
import { BUILT_IN_PRESETS } from '../../src/domain/generation/presets.js';
import { BUILT_IN_RHYTHM_PROFILES } from '../../src/domain/generation/rhythmProfiles.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { mountRealMarkup, createRig, element, frameButton, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the controls that are each one setting', () => {
  it('fills the selectors from the registries', async () => {
    const { view } = createRig();
    await view.initialize();

    expect(element<HTMLSelectElement>('preset').options).toHaveLength(BUILT_IN_PRESETS.length);
    expect(element<HTMLSelectElement>('rhythm').options).toHaveLength(
      BUILT_IN_RHYTHM_PROFILES.length,
    );
    expect(element<HTMLSelectElement>('key').options.length).toBeGreaterThan(5);
    expect(element('preset-description').textContent).not.toBe('');
    expect(element('rhythm-description').textContent).not.toBe('');
    expect(element<HTMLSelectElement>('click').options).toHaveLength(CLICK_PATTERNS.length);
    expect(element('click-description').textContent).not.toBe('');
    // The list rather than a number kept by hand: a count written out here goes
    // stale the first time a choice is added, quietly checking less.
    expect(element<HTMLSelectElement>('dropout').options).toHaveLength(CLICK_WHEN_CHOICES.length);
    expect(element('dropout-description').textContent).not.toBe('');

    // Each choice says what it does, and none of them falls through to a
    // sentence meant for another: "with me" used to be described as a cycle
    // and came out promising to leave the reader alone for nought bars.
    for (const choice of CLICK_WHEN_CHOICES) {
      const dropout = element<HTMLSelectElement>('dropout');
      dropout.value = choice;
      dropout.dispatchEvent(new Event('change'));
      const said = element('dropout-description').textContent ?? '';
      expect(said, choice).not.toBe('');
      expect(said, choice).not.toContain('0 bar');
    }
  });

  it('regenerates when the level changes', async () => {
    const { view, renderer, runtime } = createRig();
    await view.initialize();

    const select = element<HTMLSelectElement>('preset');
    select.value = 'triads-left-hand';
    select.dispatchEvent(new Event('change'));
    await Promise.resolve();
    await Promise.resolve();

    expect(runtime.controller.settings.presetId).toBe('triads-left-hand');
    expect(renderer.loadCount).toBe(2);
  });

  it('changes the click without touching the music', async () => {
    const { view, renderer, runtime } = createRig();
    await view.initialize();
    const before = renderer.loadCount;

    const select = element<HTMLSelectElement>('click');
    select.value = 'downbeat';
    select.dispatchEvent(new Event('change'));
    await Promise.resolve();

    expect(runtime.controller.settings.clickPattern).toBe('downbeat');
    expect(element('click-description').textContent).toContain('One click per bar');
    // The click is not part of the exercise, so nothing is regenerated.
    expect(renderer.loadCount).toBe(before);
  });

  it('lets the click drop out for whole bars', async () => {
    const { view, renderer, runtime } = createRig();
    await view.initialize();
    const before = renderer.loadCount;

    const select = element<HTMLSelectElement>('dropout');
    select.value = 'cycle-2';
    select.dispatchEvent(new Event('change'));
    await Promise.resolve();

    expect(runtime.controller.settings.clickWhen).toBe('cycle-2');
    expect(element('dropout-description').textContent).toContain('2 bars');
    expect(renderer.loadCount).toBe(before);
  });

  it('offers a click that stops once the count-in is over', async () => {
    const { view, runtime } = createRig();
    await view.initialize();

    const select = element<HTMLSelectElement>('dropout');
    select.value = 'count-in-only';
    select.dispatchEvent(new Event('change'));
    await Promise.resolve();

    expect(runtime.controller.settings.clickWhen).toBe('count-in-only');
    // This rig starts with no count-in, so the choice asks for pure silence.
    expect(element('dropout-description').textContent).toContain('nothing will sound');

    const countIn = element<HTMLInputElement>('count-in');
    countIn.value = '1';
    countIn.dispatchEvent(new Event('input'));

    // The other control changes what the line means, so it has to follow.
    expect(element('dropout-description').textContent).toContain('left with it');
  });

  it('regenerates when the rhythm changes', async () => {
    const { view, renderer, runtime } = createRig();
    await view.initialize();

    const select = element<HTMLSelectElement>('rhythm');
    select.value = 'sixteenths';
    select.dispatchEvent(new Event('change'));
    await Promise.resolve();
    await Promise.resolve();

    expect(runtime.controller.settings.rhythmProfileId).toBe('sixteenths');
    expect(element('rhythm-description').textContent).toContain('Sixteenths');
    expect(renderer.loadCount).toBe(2);
  });

  it('opens the ruler from its own button, and turns it down', async () => {
    // At the desk with everything else the page is set up by: it had a
    // sheet of its own reached from the drawer, and the drawer is for what
    // a reader presses with their hands on the keys.
    const { view, runtime } = createRig();
    await view.initialize();

    const strength = element<HTMLInputElement>('ruler-strength');
    strength.value = '30';
    strength.dispatchEvent(new Event('input'));

    expect(runtime.controller.settings.rulerStrength).toBeCloseTo(0.3, 5);
    // Said to the stylesheet, which scales all three weights by it at once.
    expect(element('score').style.getPropertyValue('--ruler-strength')).toBe('0.3');
  });

  it('pushes control changes into the settings', async () => {
    const { view, runtime } = createRig();
    await view.initialize();

    const tolerance = element<HTMLInputElement>('tolerance');
    tolerance.value = '120';
    tolerance.dispatchEvent(new Event('input'));
    expect(runtime.controller.settings.matchToleranceMs).toBe(120);

    const octaves = element<HTMLInputElement>('pitch-class');
    octaves.checked = true;
    octaves.dispatchEvent(new Event('change'));
    expect(runtime.controller.settings.pitchClassOnly).toBe(true);

    // The frame is not a control at the desk any more: it is the button in
    // the Modes sheet, and what it says of itself is said there.
    frameButton('listen').click();
    expect(runtime.controller.settings.modeId).toBe(LISTEN_MODE_ID);
    expect(frameButton('listen').querySelector('.frame__what')?.textContent).toContain('machine');
  });

  it('hides the score cursor from the checkbox', async () => {
    const { view, runtime, renderer } = createRig();
    await view.initialize();
    expect(renderer.cursor.visible).toBe(true);

    const toggle = element<HTMLInputElement>('cursor-rest');
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.cursorAtRest).toBe(false);
    expect(renderer.cursor.visible).toBe(false);

    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(renderer.cursor.visible).toBe(true);
  });

  describe('layout and score settings', () => {
    it('sets the bar count by typing as well as by dragging', async () => {
      const { view, runtime, renderer } = createRig();
      await view.initialize();
      const loadsBefore = renderer.loadCount;

      const box = element<HTMLInputElement>('measures-value');
      box.value = '24';
      box.dispatchEvent(new Event('change'));
      await Promise.resolve();
      await Promise.resolve();

      expect(runtime.controller.settings.measures).toBe(24);
      expect(element<HTMLInputElement>('measures').value).toBe('24');
      expect(renderer.loadCount).toBe(loadsBefore + 1);
    });

    it('keeps the slider and the box in step', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      const slider = element<HTMLInputElement>('measures');
      slider.value = '12';
      slider.dispatchEvent(new Event('input'));
      expect(element<HTMLInputElement>('measures-value').value).toBe('12');

      slider.dispatchEvent(new Event('change'));
      expect(runtime.controller.settings.measures).toBe(12);
    });

    it('refuses a typed value the generator could not use', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      const box = element<HTMLInputElement>('measures-value');

      box.value = '900';
      box.dispatchEvent(new Event('change'));
      expect(runtime.controller.settings.measures).toBe(32);
      expect(box.value).toBe('32');

      box.value = '0';
      box.dispatchEvent(new Event('change'));
      expect(runtime.controller.settings.measures).toBe(1);

      box.value = '';
      box.dispatchEvent(new Event('change'));
      // Nonsense leaves the setting where it was, and the box is put back.
      expect(runtime.controller.settings.measures).toBe(1);
      expect(box.value).toBe('1');
    });

    it('gives the engraver a container of its own', () => {
      // A page is laid out as wide as the container's clientWidth, which
      // counts its padding. Drawing into the framed element would make the
      // page wider than the space it has, and put a horizontal scrollbar
      // under it.
      const surface = document.getElementById('score-surface');
      expect(surface).not.toBeNull();
      expect(surface?.id).not.toBe('score');
      expect(surface?.children).toHaveLength(0);
      // Inside the box that scrolls, which is inside the framed one. The
      // cover sits over the frame instead, so it cannot drift with the
      // scroll or miss the border at the corners.
      expect(surface?.parentElement?.id).toBe('score-scroll');
      expect(surface?.parentElement?.parentElement?.id).toBe('score');
      expect(document.getElementById('score-cover')?.parentElement?.id).toBe('score');
    });

    it('resizes the notes on release, not on every drag step', async () => {
      const { view, runtime, renderer } = createRig();
      await view.initialize();

      const zoom = element<HTMLInputElement>('zoom');
      zoom.value = '150';
      zoom.dispatchEvent(new Event('input'));

      expect(element<HTMLOutputElement>('zoom-value').value).toBe('150');
      expect(renderer.zoom).toBe(0.85);

      zoom.dispatchEvent(new Event('change'));

      expect(runtime.controller.settings.zoom).toBe(1.5);
      expect(renderer.zoom).toBe(1.5);
    });

    it('keeps the screen up while there is a run, and lets it go after', async () => {
      // His: a tablet on a music stand is looked at and not touched. A piece
      // played through sends every note as MIDI and nothing at all to the
      // screen, so the device decides nobody is there and turns the page off
      // mid-bar. A pause counts - a reader who has stopped to work something
      // out is still at the keyboard.
      const { view, runtime, screenWake } = createRig();
      await view.initialize();
      expect(screenWake.held).toBe(false);

      element<HTMLButtonElement>('focus-play').click();
      expect(screenWake.held).toBe(true);

      element<HTMLButtonElement>('focus-play').click();
      expect(runtime.controller.session?.status).toBe('paused');
      expect(screenWake.held).toBe(true);

      element<HTMLButtonElement>('focus-stop').click();

      expect(screenWake.held).toBe(false);
    });

    it('says in the corner when it is listening for the first notes', async () => {
      // His: a run can begin by playing, and until it does there is nothing on
      // the page to say so - a reader who has just opened the app cannot tell
      // whether it is waiting for them or ignoring them. A state, not an
      // instruction, so it goes the moment it stops being true.
      const { view, runtime, audioWaking } = createRig();
      await view.initialize();
      expect(element('score-listening').hidden).toBe(true);

      runtime.controller.updateSettings({ immediateStart: true });

      expect(element('score-listening').hidden).toBe(false);
      // And what it says depends on whether the device can answer at once.
      expect(element('score-listening-text').textContent).toBe('Play to start');

      // Asleep, it asks for the one thing only a person can give - and it is
      // itself the thing to press, because a browser will start audio inside a
      // gesture it believes in and the page cannot manufacture one.
      //
      // Asked only where a run begun now would wait on the device. A frame
      // that keeps time waits for the pulse's first tick and a sleeping device
      // never gives one; that is flow, and the bar line with it.
      audioWaking.asleep();
      runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });
      expect(element('score-listening-text').textContent).toBe('Tap once, then play');

      // And not where nothing would wait on it: the cursor waiting for the
      // reader, with no count in front of it and no click. Asking that reader
      // to tap the screen is asking for nothing.
      runtime.controller.updateSettings({
        modeId: new WaitMode().id,
        countInBars: 0,
        clickOn: false,
      });
      expect(element('score-listening-text').textContent).toBe('Play to start');
      runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });

      element<HTMLButtonElement>('score-listening').click();

      // Woken, and saying so without anything else on the page changing.
      expect(element('score-listening-text').textContent).toBe('Play to start');

      element<HTMLButtonElement>('focus-play').click();

      // Nothing to listen for while a run is going.
      expect(element('score-listening').hidden).toBe(true);

      element<HTMLButtonElement>('focus-stop').click();

      expect(element('score-listening').hidden).toBe(false);
    });

    it('says in the corner that playing starts nothing where Listen is chosen', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ immediateStart: true });
      expect(element('score-listening').dataset['refused']).toBeUndefined();

      runtime.controller.updateSettings({ modeId: LISTEN_MODE_ID });

      const pill = element('score-listening');
      expect(pill.hidden).toBe(false);
      expect(pill.dataset['refused']).toBe('true');
      expect(element('score-listening-text').textContent).toBe('Listening');
      expect(pill.title).toContain('playing starts nothing');

      // Gone while the machine plays, as the listening goes during a run.
      element<HTMLButtonElement>('focus-play').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(runtime.controller.isListening).toBe(true);
      expect(pill.hidden).toBe(true);
      element<HTMLButtonElement>('focus-stop').click();
      expect(pill.hidden).toBe(false);

      // Back in a frame a run is played in, it is listening again.
      runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });
      expect(pill.dataset['refused']).toBeUndefined();
      expect(pill.hasAttribute('title')).toBe(false);
      expect(element('score-listening-text').textContent).not.toBe('Listening');

      // And nothing at all said of it where the reader did not ask to start by playing.
      runtime.controller.updateSettings({ modeId: LISTEN_MODE_ID, immediateStart: false });
      expect(pill.hidden).toBe(true);
    });

    it('asks for the keyboard before it asks for the music', async () => {
      // The music is the slow half - a database, then an engraving - and the
      // keyboard waits on neither. Asked for afterwards, the instrument was
      // deaf for as long as the page took to draw, which is exactly when a
      // reader with their hands already on the keys plays the first chord.
      const order: string[] = [];
      const rig = createRig();
      const realConnect = rig.runtime.webMidi.connect.bind(rig.runtime.webMidi);
      rig.runtime.webMidi.connect = async () => {
        order.push('keyboard');
        return realConnect();
      };
      rig.runtime.controller.events.on('exerciseLoaded', () => order.push('music'));

      await rig.view.initialize();

      expect(order[0]).toBe('keyboard');
      expect(order).toContain('music');
    });

    it('waits for the opening chord on a page that has only just opened', async () => {
      // His: "старт гри по нотам працює, але не при старті сторінки якось".
      // The watch is armed wherever the answer to "is there music on the page
      // with nothing happening to it" can change - and the first time it can
      // change is the page opening with music already on it.
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      const box = element<HTMLInputElement>('immediate-start');
      box.checked = true;
      box.dispatchEvent(new Event('change'));

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();
      expect(second.runtime.controller.settings.immediateStart).toBe(true);
      expect(second.runtime.controller.session).toBeNull();

      const opening = second.runtime.controller.currentTimeline?.at(0)?.expectedMidi ?? [];
      expect(opening.length).toBeGreaterThan(0);
      for (const note of opening) {
        second.midi.noteOn(note, second.clock.now());
      }

      expect(second.runtime.controller.session).not.toBeNull();
    });

    it('remembers the input switches, which used to reset every reload', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      expect(first.runtime.computerKeyboard.isEnabled).toBe(true);

      const keyboard = element<HTMLInputElement>('computer-keyboard');
      keyboard.checked = false;
      keyboard.dispatchEvent(new Event('change'));
      const monitor = element<HTMLInputElement>('audio-feedback');
      monitor.checked = false;
      monitor.dispatchEvent(new Event('change'));

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      // Both were view state and nothing else, so every reload turned the
      // computer keyboard back on underneath the reader.
      expect(element<HTMLInputElement>('computer-keyboard').checked).toBe(false);
      expect(element<HTMLInputElement>('audio-feedback').checked).toBe(false);
      expect(second.runtime.computerKeyboard.isEnabled).toBe(false);
    });

    it('chooses when the played notes appear', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      const select = element<HTMLSelectElement>('show-played');
      select.value = 'hidden';
      select.dispatchEvent(new Event('change'));
      expect(runtime.controller.settings.playedNotes).toBe('hidden');

      select.value = 'at-end';
      select.dispatchEvent(new Event('change'));
      expect(runtime.controller.settings.playedNotes).toBe('at-end');
      expect(element('show-played-description').textContent).toContain('when you stop');
    });

    it('sets where the notes disappear, and remembers it', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      expect(first.runtime.controller.settings.readAheadSteps).toBeNull();

      const select = element<HTMLSelectElement>('read-ahead');
      select.value = '1';
      select.dispatchEvent(new Event('change'));
      expect(first.runtime.controller.settings.readAheadSteps).toBe(1);
      expect(element('read-ahead-description').textContent).toContain('under your fingers');

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(element<HTMLSelectElement>('read-ahead').value).toBe('1');
      expect(second.runtime.controller.settings.readAheadSteps).toBe(1);
    });

    it('keeps "never" apart from "once I have played them"', async () => {
      // Both are the quiet end of one scale, and 0 is not off.
      const { view, runtime } = createRig();
      await view.initialize();

      const select = element<HTMLSelectElement>('read-ahead');
      select.value = '0';
      select.dispatchEvent(new Event('change'));
      expect(runtime.controller.settings.readAheadSteps).toBe(0);

      select.value = 'off';
      select.dispatchEvent(new Event('change'));
      expect(runtime.controller.settings.readAheadSteps).toBeNull();
    });

    it('remembers the note size on this device', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      const zoom = element<HTMLInputElement>('zoom');
      zoom.value = '120';
      zoom.dispatchEvent(new Event('change'));
      await Promise.resolve();

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(second.runtime.controller.settings.zoom).toBe(1.2);
      expect(element<HTMLInputElement>('zoom').value).toBe('120');
    });
  });

  it('shows and hides the cursor from the desk', async () => {
    // It had a button in the drawer that moved whichever of the three
    // applied at that moment, which is how it came to overwrite the square
    // the reader had just set. Each of the three is asked for by name now.
    const { view, runtime, renderer } = createRig();
    await view.initialize();
    const box = element<HTMLInputElement>('cursor-rest');
    expect(box.checked).toBe(true);

    box.checked = false;
    box.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.cursorAtRest).toBe(false);
    expect(renderer.cursor.visible).toBe(false);
    // And the square, which owns a different one of the three, is untouched.
    expect(runtime.controller.settings.cursorWhileRunning).toBe(true);

    box.checked = true;
    box.dispatchEvent(new Event('change'));

    expect(renderer.cursor.visible).toBe(true);
  });

  it('puts away what a repeat says it was called, keeping where it is', async () => {
    // His: knowing a bar is being read again is worth having and worth
    // putting away. What goes is the writer own number and the turning
    // arrow; the number in the corner stays, being where in the playing
    // this bar is and what everything else counts by. Said on the page
    // rather than drawn again - a checkbox must not cost a re-engraving.
    const { view, runtime } = createRig();
    await view.initialize();
    const box = element<HTMLInputElement>('repeat-numbers');
    expect(box.checked).toBe(true);
    expect(document.body.dataset['repeats']).toBe('shown');

    box.checked = false;
    box.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.showRepeatNumbers).toBe(false);
    expect(document.body.dataset['repeats']).toBe('hidden');

    box.checked = true;
    box.dispatchEvent(new Event('change'));

    expect(document.body.dataset['repeats']).toBe('shown');
  });

  it('reads the score as pages unless the reader says otherwise', async () => {
    // A score is a thing with pages, so that is what the app opens with -
    // and the switch is at the desk, being set once and left alone rather
    // than pressed with hands on the keys.
    const { view, runtime, renderer } = createRig();
    await view.initialize();
    const box = element<HTMLInputElement>('paged-score');
    expect(box.checked).toBe(true);
    expect(renderer.isPaged).toBe(true);

    box.checked = false;
    box.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.pagedScore).toBe(false);
    expect(renderer.isPaged).toBe(false);

    box.checked = true;
    box.dispatchEvent(new Event('change'));

    expect(renderer.isPaged).toBe(true);

    // And it shows what the settings say, however they were changed: the
    // sheet is opened onto whatever the run has left behind.
    runtime.controller.updateSettings({ pagedScore: false });
    element<HTMLButtonElement>('focus-settings').click();

    expect(box.checked).toBe(false);
  });

  it('asks at the desk when the notes are coloured', async () => {
    // Four answers - as I play, wrong ones while held, when the run ends,
    // never - so one control with four of them rather than a button that
    // cycled. The drawer's copy is gone; this is the whole of it now.
    const { view, runtime } = createRig();
    await view.initialize();
    const select = element<HTMLSelectElement>('show-played');

    select.value = 'at-end';
    select.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.playedNotes).toBe('at-end');

    select.value = 'hidden';
    select.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.playedNotes).toBe('hidden');
  });
});
