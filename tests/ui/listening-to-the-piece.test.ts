// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { clockTime } from '../../src/ui/scrubBar.js';
import { twoBarExercise } from '../support/fixtures.js';
import { type Rig, createRig, element, pressListen, rowButton, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the piece played to the reader', () => {
  it('plays the exercise back, holds it, and picks it up again', async () => {
    // Pressing it a second time holds the music rather than throwing it
    // away. It is the same button that started the performance, and pressing
    // a play button again does not mean "back to the top" anywhere else - it
    // used to here, so hearing a phrase twice meant sitting through
    // everything in front of it again.
    const { view, runtime } = createRig();
    await view.initialize();

    // The recordings are awaited before a note sounds, so the click resolves a
    // moment later than it is made.
    await pressListen(runtime.controller);
    expect(runtime.controller.isListening).toBe(true);
    expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');

    await pressListen(runtime.controller);
    expect(runtime.controller.isListening).toBe(false);
    expect(runtime.controller.isListeningPaused).toBe(true);
    expect(element('focus-play').getAttribute('aria-label')).toBe('Resume');

    await pressListen(runtime.controller);
    expect(runtime.controller.isListening).toBe(true);
    expect(runtime.controller.isListeningPaused).toBe(false);
  });

  describe('a playback going on to other pieces', () => {
    /** Three pieces kept, the latest opened last, and the page started. */
    async function aShelf(): Promise<Rig> {
      const rig = createRig();
      let at = 1_000;
      for (const title of ['First', 'Second', 'Third']) {
        await rig.runtime.scores.keep(twoBarExercise({ title }), at);
        at += 1_000;
      }
      await rig.view.initialize();
      await rig.runtime.controller.openScore(twoBarExercise({ title: 'Second' }));
      return rig;
    }

    const playing = (rig: Rig, title: string): Promise<void> =>
      vi.waitFor(() => {
        expect(rig.runtime.controller.currentExercise?.title).toBe(title);
        expect(rig.runtime.controller.isListening).toBe(true);
      });

    it('says on its button what comes after the piece, and goes round the three when pressed', async () => {
      const { view, runtime, mediaKeys } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      const button = element<HTMLButtonElement>('listen-goes-on');
      const drawn = (): string => element('listen-goes-on-icon').getAttribute('d') ?? '';

      expect(button.dataset['goesOn']).toBe('this');
      expect(button.title).toBe('Only this piece. Press for the shelf in its order.');
      const pictures = [drawn()];

      for (const [goesOn, said] of [
        ['list', 'The shelf in its order.'],
        ['random', 'The shelf shuffled.'],
        ['this', 'Only this piece.'],
      ] as const) {
        button.click();
        expect(runtime.controller.settings.playbackGoesOn).toBe(goesOn);
        expect(button.dataset['goesOn']).toBe(goesOn);
        expect(button.title.startsWith(said)).toBe(true);
        expect(button.getAttribute('aria-label')).toBe(button.title);
        pictures.push(drawn());
      }
      expect(new Set(pictures).size).toBe(3);
      expect(pictures.at(-1)).toBe(pictures[0]);
      // With nothing kept there is no other piece for a key to go to.
      expect(mediaKeys.now?.next).toBeNull();
      expect(mediaKeys.now?.previous).toBeNull();
    });

    it('dims the repeat while the playback goes on to other pieces, and says why', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      const repeat = element<HTMLButtonElement>('focus-repeat');
      element<HTMLButtonElement>('listen-goes-on').click();
      expect(runtime.controller.settings.playbackGoesOn).toBe('list');
      // A run still repeats, so nothing is dimmed outside a playback.
      expect(repeat.dataset['idle']).toBeUndefined();

      await pressListen(runtime.controller);
      expect(repeat.dataset['idle']).toBe('true');
      expect(repeat.title).toMatch(/other pieces/);

      element<HTMLButtonElement>('listen-goes-on').click();
      element<HTMLButtonElement>('listen-goes-on').click();
      expect(runtime.controller.settings.playbackGoesOn).toBe('this');
      expect(repeat.dataset['idle']).toBeUndefined();
      expect(repeat.title).toBe('Play the passage again and again');
    });

    it('plays a sketch written down alone, with nothing on the bar to go through the shelf by', async () => {
      const rig = await aShelf();
      rig.runtime.controller.updateSettings({ playbackGoesOn: 'list', countInBars: 0 });
      rig.sketches.begin(
        {
          events: [0, 500, 1_000, 1_500].flatMap((atMs) => [
            { kind: 'noteOn' as const, atMs, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: atMs + 400, midi: 60 },
          ]),
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Alone',
        1,
      );
      const theThree = (): boolean[] =>
        ['listen-previous', 'listen-goes-on', 'listen-next'].map((id) => element<HTMLButtonElement>(id).hidden === true);
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      rowButton('sketches-list', 'Write this sketch down as a score').click();
      await vi.waitFor(() => {
        expect(rig.runtime.controller.openedExercise?.title).toBe('Alone');
      });
      await pressListen(rig.runtime.controller);
      expect(rig.runtime.controller.isListening).toBe(true);
      expect(theThree()).toEqual([true, true, true]);
      // The repeat has something to say again: the playback goes nowhere else.
      expect(element('focus-repeat').dataset['idle']).toBeUndefined();

      // Played to its end, it stays the page's.
      rig.metronome.advanceSubdivisions(80);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(rig.runtime.controller.isListening).toBe(false);
      expect(rig.runtime.controller.openedExercise?.title).toBe('Alone');

      // A kept score open again, they are back.
      await rig.runtime.controller.openScore(twoBarExercise({ title: 'Second' }));
      await pressListen(rig.runtime.controller);
      expect(theThree()).toEqual([false, false, false]);
    });

    it('plays the next piece on the shelf once one ends, without moving it up the shelf', async () => {
      const rig = await aShelf();
      rig.runtime.controller.updateSettings({ playbackGoesOn: 'list', countInBars: 0 });
      await pressListen(rig.runtime.controller);

      rig.metronome.advanceSubdivisions(40);

      // The shelf reads latest first: Third, Second, First.
      await playing(rig, 'First');
      expect(rig.runtime.scores.list().map((score) => score.title)).toEqual(['Third', 'Second', 'First']);
    });

    it('goes on rather than round where every lap would be counted in and repeated', async () => {
      const rig = await aShelf();
      rig.runtime.controller.updateSettings({
        playbackGoesOn: 'list',
        countInBars: 1,
        countInPlayback: 'every',
        repeatRange: true,
      });
      await pressListen(rig.runtime.controller);
      const begun = vi.spyOn(rig.runtime.controller, 'listen');

      rig.metronome.advanceSubdivisions(60);

      await playing(rig, 'First');
      // The piece that ended was not begun again on the way.
      expect(begun).toHaveBeenCalledTimes(1);
    });

    it('stops at the end of the piece where it is only this piece', async () => {
      const rig = await aShelf();
      rig.runtime.controller.updateSettings({ countInBars: 0 });
      await pressListen(rig.runtime.controller);

      rig.metronome.advanceSubdivisions(40);
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(rig.runtime.controller.isListening).toBe(false);
      expect(rig.runtime.controller.currentExercise?.title).toBe('Second');
    });

    it('takes the shelf in its order again once the shuffle is turned off', async () => {
      const rig = await aShelf();
      // A shuffle that leaves the order as it is: Second, then Third, First.
      // Given back at once: everything generated after it draws its seed here.
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
      rig.runtime.controller.updateSettings({ playbackGoesOn: 'random' });
      await pressListen(rig.runtime.controller);
      try {
        rig.mediaKeys.now?.next?.();
        await playing(rig, 'Third');
      } finally {
        random.mockRestore();
      }

      element<HTMLButtonElement>('listen-goes-on').click();
      expect(rig.runtime.controller.settings.playbackGoesOn).toBe('this');
      element<HTMLButtonElement>('listen-goes-on').click();
      rig.mediaKeys.now?.next?.();

      // The shelf after Third, rather than the shuffle's First.
      await playing(rig, 'Second');
    });

    it('goes on to the next piece from the key, and back, whatever comes after the piece', async () => {
      const rig = await aShelf();
      await pressListen(rig.runtime.controller);

      rig.mediaKeys.now?.next?.();
      await playing(rig, 'First');

      rig.mediaKeys.now?.previous?.();
      await playing(rig, 'Second');
    });

    it('goes to the next piece and back from the buttons either side', async () => {
      const rig = await aShelf();
      await pressListen(rig.runtime.controller);
      expect(element('listen-next').dataset['idle']).toBeUndefined();
      expect(element('listen-next').title).toBe('The next piece');

      element<HTMLButtonElement>('listen-next').click();
      await playing(rig, 'First');

      element<HTMLButtonElement>('listen-previous').click();
      await playing(rig, 'Second');
    });

    it('dims the buttons either side, and says why, with nothing kept to go to', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      const title = runtime.controller.currentExercise?.title;

      for (const id of ['listen-previous', 'listen-next']) {
        expect(element(id).dataset['idle']).toBe('true');
        expect(element(id).title).toMatch(/Nothing is kept on the shelf/);
        expect(element(id).getAttribute('aria-label')).toBe(element(id).title);
      }
      element<HTMLButtonElement>('listen-next').click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      // And a press that goes nowhere leaves the music playing.
      expect(runtime.controller.currentExercise?.title).toBe(title);
      expect(runtime.controller.isListening).toBe(true);

      // A piece kept since, and the next playback has somewhere to go.
      element<HTMLButtonElement>('focus-stop').click();
      await runtime.scores.keep(twoBarExercise({ title: 'Kept' }), 1_000);
      await pressListen(runtime.controller);
      expect(element('listen-next').dataset['idle']).toBeUndefined();
    });

    it('plays nothing it was opening once stopped', async () => {
      const rig = await aShelf();
      await pressListen(rig.runtime.controller);

      rig.mediaKeys.now?.next?.();
      // Stop is for a piece being opened to play, as for one playing.
      expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(false);
      element<HTMLButtonElement>('focus-stop').click();
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(rig.runtime.controller.isListening).toBe(false);
    });
  });

  describe('the slider under a performance', () => {
    it('stands under the keys while a performance plays or is held, and goes with it', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      const strip = element('listen-on-keys');
      expect(strip.hidden).toBe(true);

      await pressListen(runtime.controller);
      const place = runtime.controller.performancePlace;
      expect(strip.hidden).toBe(false);
      expect(document.body.dataset['slider']).toBe('shown');
      expect(element('listen-duration').textContent).toBe(clockTime(place?.durationMs ?? -1));

      element<HTMLButtonElement>('focus-play').click();
      expect(runtime.controller.isListeningPaused).toBe(true);
      expect(strip.hidden).toBe(false);

      element<HTMLButtonElement>('focus-stop').click();
      expect(strip.hidden).toBe(true);
      expect(document.body.dataset['slider']).toBeUndefined();
    });

    it('moves along with the performance between its steps, and stops moving when it stops', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      try {
        const { view, runtime, metronome } = createRig();
        await view.initialize();
        const timers = vi.getTimerCount();
        await pressListen(runtime.controller);
        const scrub = element<HTMLInputElement>('listen-scrub');
        const before = scrub.value;

        // Into the music, and on past the step it reached.
        metronome.advanceSubdivisions(6);
        vi.advanceTimersByTime(100);

        const place = runtime.controller.performancePlace;
        expect(scrub.value).not.toBe(before);
        expect(Number(scrub.value)).toBe(Math.round(((place?.positionMs ?? 0) / (place?.durationMs ?? 1)) * 1_000));
        expect(element('listen-position').textContent).toBe(clockTime(place?.positionMs ?? -1));

        element<HTMLButtonElement>('focus-stop').click();
        expect(vi.getTimerCount()).toBe(timers);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the slider in the lap a repeating performance is in when it is told to go on to other pieces', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      try {
        const { view, runtime, metronome } = createRig();
        await view.initialize();
        element<HTMLButtonElement>('focus-repeat').click();
        await pressListen(runtime.controller);
        const scrub = element<HTMLInputElement>('listen-scrub');
        // Round once, and into the second lap.
        let last = 0;
        let lapped = false;
        for (let tick = 0; tick < 2_000 && !lapped; tick += 1) {
          metronome.advanceSubdivisions(1);
          const now = runtime.controller.performancePlace?.positionMs ?? 0;
          lapped = now < last;
          last = now;
        }
        metronome.advanceSubdivisions(4);
        vi.advanceTimersByTime(100);
        expect(lapped).toBe(true);
        const before = Number(scrub.value);
        expect(before).toBeGreaterThan(0);
        expect(before).toBeLessThan(1_000);

        // Going on to other pieces, the repeat stops; this lap plays out, and the slider stays in it.
        element<HTMLButtonElement>('listen-goes-on').click();
        vi.advanceTimersByTime(100);
        const place = runtime.controller.performancePlace;
        expect(runtime.controller.isListening).toBe(true);
        expect(Number(scrub.value)).toBe(before);
        expect(place?.positionMs).toBeLessThan(place?.durationMs ?? 0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('holds a playing performance while dragged, and plays on from where it is let go', async () => {
      const { view, runtime, renderer } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      const scrub = element<HTMLInputElement>('listen-scrub');
      const duration = runtime.controller.performancePlace?.durationMs ?? 0;

      scrub.value = '600';
      scrub.dispatchEvent(new Event('input'));

      // Held for the drag, at the step the slider is over.
      expect(runtime.controller.isListeningPaused).toBe(true);
      const held = runtime.controller.performancePlace?.positionMs ?? -1;
      expect(held).toBeGreaterThan(0);
      expect(held).toBeLessThanOrEqual(duration * 0.6);
      const marker = renderer.cursor.position;
      expect(marker).toBeGreaterThan(0);

      scrub.dispatchEvent(new Event('change'));

      expect(runtime.controller.isListening).toBe(true);
      expect(runtime.controller.performancePlace?.positionMs).toBe(held);
    });

    it('moves a held performance while dragged, and leaves it held', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      await pressListen(runtime.controller);
      element<HTMLButtonElement>('focus-play').click();
      const scrub = element<HTMLInputElement>('listen-scrub');

      scrub.value = '0';
      scrub.dispatchEvent(new Event('input'));
      scrub.dispatchEvent(new Event('change'));

      expect(runtime.controller.isListeningPaused).toBe(true);
      expect(runtime.controller.performancePlace?.positionMs).toBe(0);
      expect(element('focus-play').getAttribute('aria-label')).toBe('Resume');
    });
  });

  it('ends a held performance with Stop, which is what Stop is for', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    await pressListen(runtime.controller);
    await pressListen(runtime.controller);
    expect(runtime.controller.isListeningPaused).toBe(true);
    // And it offers to, rather than sitting greyed out over held music.
    expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(false);

    element<HTMLButtonElement>('focus-stop').click();

    expect(runtime.controller.isListeningPaused).toBe(false);
    expect(runtime.controller.isListening).toBe(false);
    expect(element('focus-play').getAttribute('aria-label')).toBe('Start');
  });

  it('stops offering to stop a performance its score replaced', async () => {
    // The button said "Stop listening" over a piece that was no longer
    // playing and no longer even on the page.
    const { view, runtime } = createRig();
    await view.initialize();

    await pressListen(runtime.controller);
    expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');

    await runtime.controller.loadNewExercise();

    expect(runtime.controller.isListening).toBe(false);
    expect(element('focus-play').getAttribute('aria-label')).toBe('Start');
  });

  it('sounds only the hand that was chosen', async () => {
    const { view, instrument, metronome, runtime } = createRig();
    await view.initialize();

    // Both hands -> left alone -> right alone, so one press is the left.
    const hand = element<HTMLButtonElement>('focus-hands');
    hand.click();
    await pressListen(runtime.controller);
    metronome.advanceSubdivisions(8);

    // The bass staff of the fixture holds C3 and the chord under it; the
    // treble's C4 and the melody above it must stay silent.
    const sounded = new Set(instrument.played.map((note) => note.midi));
    expect(sounded.size).toBeGreaterThan(0);
    expect([...sounded].every((midi) => midi < 60)).toBe(true);
  });

  it('makes Start mean "play it to me" in the frame where the machine plays', async () => {
    // His: Start replaces playback. There is nothing else for it to mean
    // here - no run is begun in this frame - so the one button holds the
    // performance rather than starting a session beside it, which is what
    // the two of them used to fight over.
    const { view, runtime } = createRig();
    await view.initialize();
    await pressListen(runtime.controller);
    expect(runtime.controller.isListening).toBe(true);

    element<HTMLButtonElement>('focus-play').click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.controller.isListeningPaused).toBe(true);
    expect(runtime.controller.session?.status).not.toBe('running');

    element<HTMLButtonElement>('focus-play').click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.controller.isListening).toBe(true);
  });

  it('keeps saying a performance is playing when it comes round again', async () => {
    // The complaint this answers: on repeat, Stop went grey and the button
    // went back to offering Listen over a performance that was playing. A
    // repeat starts the next round from inside the last one's `finished`,
    // which the button that starts most of them knows nothing about.
    const { view, runtime, metronome } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-repeat').click();
    await pressListen(runtime.controller);
    expect(runtime.controller.isListening).toBe(true);

    // Round it goes: past the end of the piece and into the next reading.
    metronome.advanceSubdivisions(40);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.controller.isListening).toBe(true);
    expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');
    expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(false);
  });
});
