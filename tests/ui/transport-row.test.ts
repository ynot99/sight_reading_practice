// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { WaitMode } from '../../src/application/modes/WaitMode.js';
import { LISTEN_MODE_ID } from '../../src/application/modes/ListenFrame.js';
import { spanMs } from '../../src/domain/model/Exercise.js';
import { longExercise } from '../support/fixtures.js';
import { type Rig, createRig, element, pressListen, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the row a run is driven from', () => {
  it('gives the reader a look at the page before it starts', async () => {
    vi.useFakeTimers();
    try {
      const { view, runtime } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ previewSeconds: 3 });

      element<HTMLButtonElement>('focus-play').click();

      // Nothing is running yet: the look is the point, and it ends by itself.
      expect(runtime.controller.session).toBeNull();

      vi.advanceTimersByTime(3000);
      expect(runtime.controller.session).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('keeping the page back until the look', () => {
    /** Drives the slider the way a reader does, not the setting behind it. */
    function setPreview(seconds: number): void {
      const slider = element<HTMLInputElement>('preview');
      slider.value = String(seconds);
      slider.dispatchEvent(new Event('input'));
    }

    it('covers the music while a look is asked for', async () => {
      const { view } = createRig();
      await view.initialize();

      // Without a look there is nothing to keep back: the page is the page.
      expect(element('score-cover').hidden).toBe(true);

      setPreview(8);

      expect(element('score-cover').hidden).toBe(false);
      expect(element('score').classList.contains('is-covered')).toBe(true);
      expect(element('score-cover-text').textContent).toContain('8 seconds');
    });

    it('hands it over when the look begins, and not before', async () => {
      vi.useFakeTimers();
      try {
        const { view, runtime } = createRig();
        await view.initialize();
        setPreview(5);
        expect(element('score-cover').hidden).toBe(false);

        element<HTMLButtonElement>('focus-play').click();

        // The five seconds are now the whole time the reader gets with it,
        // which is the point: staring at it beforehand was the hole.
        expect(element('score-cover').hidden).toBe(true);
        expect(runtime.controller.session).toBeNull();

        vi.advanceTimersByTime(5000);
        expect(runtime.controller.session).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('puts the next exercise back under', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      setPreview(5);
      element<HTMLButtonElement>('focus-play').click();
      expect(element('score-cover').hidden).toBe(true);

      await runtime.controller.loadNewExercise();

      // A fresh page is a fresh page; the look already taken was for the last.
      expect(element('score-cover').hidden).toBe(false);
    });

    it('leaves it visible for the report once it has been read', async () => {
      vi.useFakeTimers();
      try {
        const { view, runtime } = createRig();
        await view.initialize();
        setPreview(2);
        element<HTMLButtonElement>('focus-play').click();
        vi.advanceTimersByTime(2000);
        runtime.controller.session?.abort();

        expect(element('score-cover').hidden).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('hands it over to hear it played', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      setPreview(6);

      await pressListen(runtime.controller);

      // The cursor would otherwise walk across a blank page.
      expect(element('score-cover').hidden).toBe(true);
    });
  });

  it('begins nothing from the keys while the page is face down, and begins once, by the first notes, once it is up', async () => {
    vi.useFakeTimers();
    try {
      const { view, runtime, midi, clock } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ immediateStart: true, previewSeconds: 5, countInBars: 0 });
      view.syncControlsFromSettings();
      const playTheFirstNotes = (): void => {
        midi.playChord(runtime.controller.currentTimeline?.at(0)?.expectedMidi ?? [], clock.now());
      };
      expect([element('score-cover').hidden, element('score-listening').hidden]).toEqual([false, true]);

      playTheFirstNotes();

      // Struck by chance: nobody has seen the page, and it stays as it was.
      expect([runtime.controller.session, element('score-cover').hidden]).toEqual([null, false]);

      element<HTMLButtonElement>('focus-play').click();
      expect([element('score-cover').hidden, view.transport.isPreviewing]).toEqual([true, true]);
      vi.advanceTimersByTime(2_000);
      playTheFirstNotes();

      // Seen enough: the run is theirs, and the look has nothing left to begin.
      const begun = runtime.controller.session;
      expect(begun).not.toBeNull();
      expect([view.transport.isPreviewing, element('score-count').hidden]).toEqual([false, true]);
      vi.advanceTimersByTime(10_000);
      expect(runtime.controller.session).toBe(begun);
    } finally {
      vi.useRealTimers();
    }
  });

  it('begins no run by the first notes while a sheet stands over the page', async () => {
    // Settings, where the keys are tried, or a sketch, where they are written in.
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ immediateStart: true });
    const playTheFirstNotes = (): void => {
      midi.playChord(runtime.controller.currentTimeline?.at(0)?.expectedMidi ?? [], clock.now());
    };
    element<HTMLButtonElement>('focus-settings').click();

    playTheFirstNotes();
    expect(runtime.controller.session).toBeNull();

    element<HTMLButtonElement>('settings-close').click();
    playTheFirstNotes();
    expect(runtime.controller.session).not.toBeNull();
  });

  it('asks nothing of a view that has gone whether its page is covered', async () => {
    const { view, runtime, midi, clock } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ immediateStart: true });
    element<HTMLButtonElement>('focus-settings').click();
    view.dispose();

    midi.playChord(runtime.controller.currentTimeline?.at(0)?.expectedMidi ?? [], clock.now());

    expect(runtime.controller.session).not.toBeNull();
  });

  it('keeps no score that was opened face down, nor counts a look before it', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ previewSeconds: 5 });
    view.syncControlsFromSettings();
    expect(element('score-cover').hidden).toBe(false);

    await runtime.controller.openScore(longExercise({ bars: 2 }));
    expect(element('score-cover').hidden).toBe(true);

    element<HTMLButtonElement>('focus-play').click();
    expect([view.transport.isPreviewing, runtime.controller.session !== null]).toEqual([false, true]);
  });

  it('leaves a page that has been looked at face up when it is drawn again', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ previewSeconds: 5 });
    element<HTMLButtonElement>('focus-play').click();
    element<HTMLButtonElement>('focus-stop').click();

    // Ruled, say: the music on it is the same.
    await runtime.controller.reloadExercise();

    expect(element('score-cover').hidden).toBe(true);
  });

  it('lets the reader cut the look short', async () => {
    vi.useFakeTimers();
    try {
      const { view, runtime } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ previewSeconds: 10 });
      element<HTMLButtonElement>('focus-play').click();

      element<HTMLButtonElement>('focus-stop').click();
      vi.advanceTimersByTime(20_000);

      // Stopping during the look means seen enough, not start in ten seconds.
      expect(runtime.controller.session).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('the keys the platform has outside this page', () => {
    it('hands them over while a performance plays, and names the piece', async () => {
      // They reach a page nobody is looking at, which is the whole point: a
      // piece going on a loop can be stopped without finding the tab again.
      const { view, runtime, mediaKeys } = createRig();
      await view.initialize();

      await pressListen(runtime.controller);

      expect(mediaKeys.now?.playing).toBe(true);
      expect(mediaKeys.now?.title).toBe(runtime.controller.currentExercise?.title);
    });

    it('holds a performance from the key, and picks it up from it', async () => {
      const { view, runtime, mediaKeys } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);

      mediaKeys.now?.pause();

      expect(runtime.controller.isListening).toBe(false);
      expect(runtime.controller.isListeningPaused).toBe(true);
      // And the panel says so, rather than going on offering Pause over music
      // that has stopped.
      expect(mediaKeys.now?.playing).toBe(false);
      // The page agrees, which is the thing two places drift apart on.
      expect(element('focus-play').getAttribute('aria-label')).toBe('Resume');

      mediaKeys.now?.play();

      expect(runtime.controller.isListening).toBe(true);
      expect(mediaKeys.now?.playing).toBe(true);
      expect(element('focus-play').getAttribute('aria-label')).not.toBe('Resume');
    });

    it('gives them back when the performance ends', async () => {
      // A page that keeps them after its music has ended swallows them from
      // whatever the reader plays next.
      const { view, runtime, mediaKeys } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);

      mediaKeys.now?.stop();

      expect(runtime.controller.isListening).toBe(false);
      expect(runtime.controller.isListeningPaused).toBe(false);
      expect(mediaKeys.now).toBeNull();
    });

    it('never takes them for a run', async () => {
      // A reader mid-run who presses pause on their headphones means the thing
      // they are listening to elsewhere. The run in front of them is not media,
      // and losing it to a key meant for something else is a practice thrown
      // away.
      const { view, runtime, mediaKeys } = createRig();
      await view.initialize();

      element<HTMLButtonElement>('focus-play').click();

      expect(runtime.controller.session?.status).toBe('running');
      expect(mediaKeys.now).toBeNull();
    });

    it('does not begin a performance from a key nobody is watching, nor hold one already held', async () => {
      // These are pressed by somebody who is not looking at this page, and a
      // fresh performance starting in a tab they have forgotten is not what
      // Play means to them.
      const { view, runtime, mediaKeys } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      const answering = mediaKeys.now;
      answering?.pause();
      answering?.pause();
      expect(runtime.controller.isListeningPaused).toBe(true);
      answering?.stop();

      answering?.play();
      // A start waits on the samples first, so a performance begun here would
      // be under way a turn later.
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(runtime.controller.isListening).toBe(false);
      expect(runtime.controller.isListeningPaused).toBe(false);
    });

    it('skips a playing performance to a moment of it, and a held one to be picked up there', async () => {
      const { view, runtime, mediaKeys, renderer } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      const place = mediaKeys.now?.placeNow();
      expect(place?.durationMs).toBeGreaterThan(0);
      const halfway = (place?.durationMs ?? 0) / 2;

      mediaKeys.now?.seekTo(halfway);

      // Playing on, from the step the moment falls in.
      expect(runtime.controller.isListening).toBe(true);
      const moved = runtime.controller.performancePlace?.positionMs ?? -1;
      expect(moved).toBeGreaterThan(0);
      expect(moved).toBeLessThanOrEqual(halfway);

      mediaKeys.now?.pause();
      expect(renderer.cursor.position).toBeGreaterThan(0);
      const toldBefore = mediaKeys.said.length;
      mediaKeys.now?.seekTo(0);
      expect(mediaKeys.said.length).toBeGreaterThan(toldBefore);

      // Still held, from the top now, the marker on it and the panel told.
      expect(runtime.controller.isListeningPaused).toBe(true);
      expect(renderer.cursor.position).toBe(0);
      expect(mediaKeys.now?.placeNow()?.positionMs).toBe(0);
      expect(mediaKeys.now?.playing).toBe(false);
    });

    it('plays on from a bar held on the page while the music plays, holds a held one there, and only places the start otherwise', async () => {
      const { view, runtime, mediaKeys, renderer } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      const firstOf = (bar: number): number =>
        runtime.controller.currentTimeline?.steps.find((step) => step.measureIndex === bar)?.index ?? -1;
      expect(firstOf(2)).toBeGreaterThan(firstOf(1));

      // Where the sound is, not only the marker: a moment of the performance.
      const heardAt = (): number => mediaKeys.now?.placeNow()?.positionMs ?? -1;
      const exercise = runtime.controller.currentExercise;
      const barAt = (bar: number): number => {
        const step = runtime.controller.currentTimeline?.steps.find((each) => each.measureIndex === bar);
        return exercise === null || step === undefined ? -1 : spanMs(exercise, 0, step.onsetTicks);
      };
      expect(heardAt()).toBe(0);

      // Playing: on from the bar at once, and no passage begun by the hold.
      renderer.holdBar(2);
      expect(runtime.controller.isListening).toBe(true);
      expect([renderer.cursor.position, heardAt()]).toEqual([firstOf(2), barAt(2)]);
      expect(runtime.controller.settings.rangeFromBar).toBeNull();

      // Held: picked up from there, the marker on it.
      mediaKeys.now?.pause();
      renderer.holdBar(1);
      expect([runtime.controller.isListeningPaused, renderer.cursor.position, heardAt()]).toEqual([true, firstOf(1), barAt(1)]);
      expect(runtime.controller.settings.rangeFromBar).toBeNull();
      // Hearing it from there is not where the next run begins.
      expect(runtime.controller.beginsAt).toBe(0);

      // Nothing played: the start is placed there, as it always was.
      mediaKeys.now?.stop();
      expect([runtime.controller.isListening, runtime.controller.isListeningPaused]).toEqual([false, false]);
      renderer.holdBar(2);
      expect(runtime.controller.beginsAt).toBe(firstOf(2));
    });

    it('tells the panel where the performance stands at every step', async () => {
      const { view, runtime, mediaKeys, metronome } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      const before = mediaKeys.said.length;

      metronome.advanceSubdivisions(16);

      expect(mediaKeys.said.length).toBeGreaterThan(before);
      expect(mediaKeys.now?.playing).toBe(true);
    });

    it('gives them back when the view goes', async () => {
      const { view, runtime, mediaKeys } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);

      view.dispose();

      expect(mediaKeys.now).toBeNull();
    });
  });

  it('ends what the old frame was doing when the frame changes', async () => {
    // One frame at a time, and one rule in one place. A performance belongs
    // to the listening frame and a session to the other two, so leaving a
    // frame ends what it had going. This used to be a fight between the
    // transport buttons: a run was *taken away* by a playback and had no
    // session left to say so with, so Start stayed disabled for good.
    const { view, runtime } = createRig();
    await view.initialize();

    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.session?.status).toBe('running');

    // Which is what the listen button does now: it says "that frame" first.
    await pressListen(runtime.controller);

    expect(runtime.controller.machinePlays).toBe(true);
    expect(runtime.controller.isListening).toBe(true);
    expect(runtime.controller.session?.status).not.toBe('running');
    // Stop is not idle: something is playing, and Stop ends what is playing.
    expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(false);

    // And back again, which ends the performance rather than leaving it
    // playing under a run.
    runtime.controller.updateSettings({ modeId: new WaitMode().id });

    expect(runtime.controller.isListening).toBe(false);
    expect(runtime.controller.isListeningPaused).toBe(false);
  });

  it('drives a run from the buttons and shows live feedback', async () => {
    const { view, runtime, midi, renderer } = createRig();
    await view.initialize();

    element<HTMLButtonElement>('focus-play').click();

    const session = runtime.controller.session;
    expect(session?.status).toBe('running');
    expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');
    expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(false);

    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    midi.noteOn(step.expectedMidi[0] ?? 60, 0);
    // The page is where a press shows now, and the panel that used to spell
    // it out in letters is gone.
    expect(renderer.played.length).toBeGreaterThan(0);
  });

  it('turns the one transport button through its three answers', async () => {
    // One button for start, pause and resume, as a transport has: the icon
    // says which of them it is now and the accessible name says it in words.
    const { view, runtime } = createRig();
    await view.initialize();
    expect(element('focus-play').getAttribute('aria-label')).toBe('Start');

    element<HTMLButtonElement>('focus-play').click();
    expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');

    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.session?.status).toBe('paused');
    expect(element('focus-play').getAttribute('aria-label')).toBe('Resume');

    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.session?.status).toBe('running');
    expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');
  });

  it('puts the bar into playing chrome for a performance too', async () => {
    // A performance is not a session, so the bar kept all its chrome over
    // music that was going - and Stop, which now stands only while there
    // is something to stop, would have gone missing exactly where it is
    // needed. jsdom applies no stylesheet; the attribute is what it reads.
    const { view, runtime } = createRig();
    await view.initialize();
    expect(element('focus-bar').getAttribute('data-playing')).toBe('false');

    await pressListen(runtime.controller);

    expect(runtime.controller.isListening).toBe(true);
    expect(element('focus-bar').getAttribute('data-playing')).toBe('true');

    element<HTMLButtonElement>('focus-stop').click();

    expect(runtime.controller.isListening).toBe(false);
    expect(element('focus-bar').getAttribute('data-playing')).toBe('false');
  });

  it('marks the Start button with what it will start', async () => {
    // The reader presses Start without looking. What it will start is the
    // one thing it may need to say, and only where the answer is not the
    // plain one - the run they get without asking for anything, which is
    // the frame the app opens in. The badge is that frame's own mark, the
    // same one the page's corner carries, said where the finger is.
    const { view, runtime } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });
    element<HTMLButtonElement>('focus-modes').click();
    expect(element('focus-play-frame').hidden).toBe(true);

    runtime.controller.updateSettings({ modeId: LISTEN_MODE_ID });
    element<HTMLButtonElement>('focus-modes').click();

    expect(element('focus-play-frame').hidden).toBe(false);
    expect(element('focus-play-frame').querySelector('svg')).not.toBeNull();
    // On the button itself, so it travels with it into fullscreen.
    expect(element('focus-play').contains(element('focus-play-frame'))).toBe(true);

    runtime.controller.updateSettings({ modeId: FLOW_MODE_ID });
    element<HTMLButtonElement>('focus-modes').click();

    expect(element('focus-play-frame').hidden).toBe(true);
  });

  it('says on the page itself that something is playing', async () => {
    // The corner that names the modes is at the other end of the layout
    // from the bar, so the page carries the state too - the stylesheet
    // takes the marks back from there while the music is going.
    const { view } = createRig();
    await view.initialize();
    expect(document.body.dataset['playing']).toBe('false');

    element<HTMLButtonElement>('focus-play').click();

    expect(document.body.dataset['playing']).toBe('true');

    element<HTMLButtonElement>('focus-stop').click();

    expect(document.body.dataset['playing']).toBe('false');
  });

  it('takes the number away when the run is stopped mid-count', async () => {
    // Reported from the page: Start and then Stop straight away left the
    // number standing in the middle of the score with nothing counting it
    // down. It was told to go by the first step of the music, and a run
    // stopped during the count-in never reaches one.
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ countInBars: 1, modeId: FLOW_MODE_ID });
    await runtime.controller.reloadExercise();
    runtime.controller.start();
    metronome.advanceBeats(1);
    expect(element('score-count').hidden).toBe(false);

    element<HTMLButtonElement>('focus-stop').click();

    expect(element('score-count').hidden).toBe(true);
  });

  it('counts the look down there too, being the same question', async () => {
    // "How long until I have to play" is one question, so it is answered in
    // one place - not in the middle for the count-in and in a pill for the
    // look that comes before it.
    vi.useFakeTimers();
    try {
      const { view, runtime } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ previewSeconds: 3 });

      element<HTMLButtonElement>('focus-play').click();
      expect(element('score-count').textContent).toBe('3');

      vi.advanceTimersByTime(3000);
      // And it goes when the look does, rather than hanging over the run.
      expect(element('score-count').hidden).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('getting out of the way while the music is going', () => {
    it('says so on the bar, and stops saying it when the run stops', async () => {
      const { view } = createRig();
      await view.initialize();
      expect(element('focus-bar').dataset['playing']).toBe('false');

      element<HTMLButtonElement>('focus-play').click();
      expect(element('focus-bar').dataset['playing']).toBe('true');

      element<HTMLButtonElement>('focus-stop').click();
      expect(element('focus-bar').dataset['playing']).toBe('false');
    });

    it('keeps out of the way through a pause', async () => {
      // A pause is a place held inside a reading, and the reading is still
      // what is happening. Stopping is what says it is over, which is the
      // whole difference between the two buttons left on the page.
      const { view, runtime } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();

      element<HTMLButtonElement>('focus-play').click();

      expect(runtime.controller.session?.status).toBe('paused');
      expect(element('focus-bar').dataset['playing']).toBe('true');
    });

    it('goes for the look as well, that being reading too', async () => {
      vi.useFakeTimers();
      try {
        const { view, runtime } = createRig();
        await view.initialize();
        runtime.controller.updateSettings({ previewSeconds: 3 });

        element<HTMLButtonElement>('focus-play').click();
        // No session yet - the look has no status to change, so it has to say
        // this for itself.
        expect(runtime.controller.session).toBeNull();
        expect(element('focus-bar').dataset['playing']).toBe('true');

        vi.advanceTimersByTime(3000);
        expect(element('focus-bar').dataset['playing']).toBe('true');
      } finally {
        vi.useRealTimers();
      }
    });

    it('shuts the drawer rather than only hiding it', async () => {
      // Hidden, it would come back open when the music stopped - a drawer the
      // reader never opened, over the score they had just been graded on.
      const { view } = createRig();
      await view.initialize();
      view.drawer.setDrawerOpen(true);
      expect(element('focus-bar').dataset['open']).toBe('true');

      element<HTMLButtonElement>('focus-play').click();
      element<HTMLButtonElement>('focus-stop').click();

      expect(element('focus-bar').dataset['open']).toBe('false');
    });

    it('leaves a stop that stops the look it is left alone with', async () => {
      // The complaint this answers: with the interface down to two buttons,
      // Stop did nothing. It was wired to the session, and a look is not a
      // session - so the one phase where the reader has no other control was
      // the one phase they could not leave.
      vi.useFakeTimers();
      try {
        const { view, runtime } = createRig();
        await view.initialize();
        runtime.controller.updateSettings({ previewSeconds: 10 });

        element<HTMLButtonElement>('focus-play').click();
        expect(view.transport.isPreviewing).toBe(true);
        expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(false);

        element<HTMLButtonElement>('focus-stop').click();

        expect(view.transport.isPreviewing).toBe(false);
        expect(runtime.controller.session).toBeNull();
        expect(element('focus-bar').dataset['playing']).toBe('false');
        // And the look does not go on to start a run behind the reader's back.
        vi.advanceTimersByTime(20_000);
        expect(runtime.controller.session).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('stops a performance too, that also being something playing', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      expect(runtime.controller.isListening).toBe(true);

      element<HTMLButtonElement>('focus-stop').click();

      expect(runtime.controller.isListening).toBe(false);
      expect(element('focus-play').getAttribute('aria-label')).toBe('Start');
    });

    it('offers starting by playing in the settings', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      const box = element<HTMLInputElement>('immediate-start');
      expect([box.checked, runtime.controller.settings.immediateStart]).toEqual([true, true]);

      box.checked = false;
      box.dispatchEvent(new Event('change'));

      expect(runtime.controller.settings.immediateStart).toBe(false);

      box.checked = true;
      box.dispatchEvent(new Event('change'));

      expect(runtime.controller.settings.immediateStart).toBe(true);
    });

    describe('the hand switches beside the staves', () => {
      it('turns off the hand whose staff was pressed', async () => {
        // The switch sits on the staff it governs, so there is no icon to
        // decode: press the upper one and the upper staff stops being asked
        // for.
        const rig = createRig();
        await rig.view.initialize();
        expect(rig.runtime.controller.settings.handStaff).toBeNull();
        expect(rig.renderer.handsPlaying).toEqual([1, 2]);

        rig.renderer.toggleHand(1);

        expect(rig.runtime.controller.settings.handStaff).toBe(2);
        expect(rig.renderer.handsPlaying).toEqual([2]);
      });

      it('turns it back on again', async () => {
        const rig = createRig();
        await rig.view.initialize();
        rig.renderer.toggleHand(1);

        rig.renderer.toggleHand(1);

        expect(rig.runtime.controller.settings.handStaff).toBeNull();
        expect(rig.renderer.handsPlaying).toEqual([1, 2]);
      });

      it('reads turning off the last hand as putting them both back', async () => {
        // A run that asks for nothing is not a thing anyone means, and a
        // switch that silently refuses is a switch that sometimes does
        // nothing with no way of saying why.
        const rig = createRig();
        await rig.view.initialize();
        rig.renderer.toggleHand(1);
        expect(rig.runtime.controller.settings.handStaff).toBe(2);

        rig.renderer.toggleHand(2);

        expect(rig.runtime.controller.settings.handStaff).toBeNull();
      });

      it('goes away with the rest of the furniture on a tap', async () => {
        // A touch on the music puts the markers away, and these stand in the
        // margin of every system on the page: a reader who has cleared the
        // page has cleared it.
        const rig = createRig();
        await rig.view.initialize();
        expect(rig.renderer.handsPlaying).toEqual([1, 2]);

        rig.renderer.tapScore();
        expect(rig.renderer.handsPlaying).toEqual([]);

        rig.renderer.tapScore();
        expect(rig.renderer.handsPlaying).toEqual([1, 2]);
      });

      it('comes back saying what it said before it went', async () => {
        const rig = createRig();
        await rig.view.initialize();
        rig.renderer.toggleHand(1);
        rig.renderer.tapScore();

        rig.renderer.tapScore();

        expect(rig.renderer.handsPlaying).toEqual([2]);
      });

      it('is the same setting the drawer’s button cycles', async () => {
        // One setting with two editors, as the tempo has: they cannot come to
        // hold different answers.
        const rig = createRig();
        await rig.view.initialize();

        element<HTMLButtonElement>('focus-hands').click();

        expect(rig.runtime.controller.settings.handStaff).toBe(2);
        expect(rig.renderer.handsPlaying).toEqual([2]);
      });
    });

    it('leaves exactly the buttons a reader needs mid-piece', () => {
      // Marked on the markup rather than counted in script: the stylesheet
      // hides everything in the row without the mark, so this is the list.
      // In the order a thumb finds them: hold it, take it from the top, end
      // it.
      const row = element('focus-row');
      const kept = [...row.children].filter((child) => child.hasAttribute('data-mid-run'));

      expect(kept.map((child) => child.id)).toEqual([
        'focus-play',
        'focus-replay',
        'focus-stop',
        'focus-keyboard',
      ]);
    });

    it('takes the run from the top in one press', async () => {
      // Stop and start, without the stop and the start. A passage gone wrong
      // in its second bar is a passage to begin again, and doing that by hand
      // meant finding two buttons and pressing them in order.
      const { view, runtime } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      const going = runtime.controller.session;
      expect(going?.status).toBe('running');

      element<HTMLButtonElement>('focus-replay').click();

      const again = runtime.controller.session;
      expect(again?.status).toBe('running');
      // A reading of its own, and the one that was going is over.
      expect(again).not.toBe(going);
      expect(going?.status).toBe('aborted');
    });
  });

  describe('counting in', () => {
    /**
     * A Flow run played by nobody, from Start to the end of the music.
     *
     * Counted by the beats the count-in announces rather than by the status:
     * a run always passes through `counting-in`, even with nought bars of it,
     * because the pulse has to be established before the music. What the
     * setting changes is whether anything is counted there.
     */
    async function beatsCountedOnTheNextLap(rig: Rig, countInRun: 'once' | 'every'): Promise<number> {
      rig.runtime.controller.updateSettings({
        modeId: FLOW_MODE_ID,
        countInBars: 1,
        repeatRange: true,
        countInRun,
      });
      rig.runtime.controller.start();
      rig.metronome.advanceSubdivisions(200);
      let counted = 0;
      rig.runtime.controller.events.on('sessionCreated', ({ session }) => {
        session.events.on('countIn', () => {
          counted += 1;
        });
      });
      // The lap the view starts for us, and a few ticks for it to count in.
      await new Promise((resolve) => setTimeout(resolve, 0));
      rig.metronome.advanceSubdivisions(8);
      return counted;
    }

    it('counts every time round, which is what a repeat has always done', async () => {
      const rig = createRig();
      await rig.view.initialize();

      expect(await beatsCountedOnTheNextLap(rig, 'every')).toBeGreaterThan(0);
    });

    it('counts only the first time, when asked', async () => {
      // Drilling a passage wants counting every time; playing it through
      // wants counting once and then no interruption.
      const rig = createRig();
      await rig.view.initialize();

      expect(await beatsCountedOnTheNextLap(rig, 'once')).toBe(0);
    });
  });

  it('starts and pauses the run from the pill', async () => {
    const { view, runtime } = createRig();
    await view.initialize();

    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.session?.status).toBe('running');
    expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');
    expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(false);

    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.session?.status).toBe('paused');
    expect(element('focus-play').getAttribute('aria-label')).toBe('Resume');

    element<HTMLButtonElement>('focus-play').click();
    expect(runtime.controller.session?.status).toBe('running');

    element<HTMLButtonElement>('focus-stop').click();
    expect(runtime.controller.session?.status).toBe('aborted');
  });

  it('starts the passage again when it ends, without being asked', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-repeat').click();

    const first = runtime.controller.start();
    first?.abort();
    // Aborting is not finishing; only a run that reached the end comes back.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(runtime.controller.session).toBe(first);
  });

  it('loads a new exercise from the pill', async () => {
    const { view, renderer } = createRig();
    await view.initialize();

    element<HTMLButtonElement>('scores-fresh').click();
    await Promise.resolve();
    await Promise.resolve();

    expect(renderer.loadCount).toBe(2);
  });
});
