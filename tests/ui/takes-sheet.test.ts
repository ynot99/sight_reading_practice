// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { WAIT_MODE_ID } from '../../src/application/modes/WaitMode.js';
import { DEFAULT_STORAGE_KEY } from '../../src/infrastructure/storage/LocalStorageSettingsStore.js';
import {
  type Rig,
  createRig,
  element,
  pressListen,
  rowButton,
  confirmDeletion,
  confirmByTyping,
  onAFreshPage,
} from '../support/theView.js';

onAFreshPage();

describe('the recordings kept', () => {
  it('keeps the run being looked at with the recordings', async () => {
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    expect(runtime.takes.list()).toHaveLength(0);

    element<HTMLButtonElement>('roll-keep').click();

    const kept = runtime.takes.list();
    expect(kept).toHaveLength(1);
    expect(kept[0]?.noteCount).toBeGreaterThan(0);
    // And it is in the list on the page, not only in the store.
    expect(element('takes-list').children.length).toBe(1);
  });

  it('says a run has been kept by going grey', async () => {
    // Pressed again it would file a second copy of the same run under a
    // second name. His: "коли натискається Keep - можеш зробити щоб кнопка
    // становилась disabled".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    const keep = element<HTMLButtonElement>('roll-keep');
    expect(keep.disabled).toBe(false);

    keep.click();

    expect(keep.disabled).toBe(true);
    expect(runtime.takes.list()).toHaveLength(1);

    // A different run is a different thing to keep.
    element<HTMLButtonElement>('roll-close').click();
    element<HTMLButtonElement>('focus-play').click();
    const again = runtime.controller.session?.currentStep;
    midi.noteOn(again?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();

    expect(element<HTMLButtonElement>('roll-keep').disabled).toBe(false);
  });

  describe('keeping a take', () => {
    function playSomething(rig: Rig): void {
      rig.midi.noteOn(60, rig.clock.now());
      rig.clock.advance(200);
      rig.midi.noteOff(60, rig.clock.now());
    }

    it('offers nothing until something has been played', async () => {
      const { view } = createRig();
      await view.initialize();

      expect(element<HTMLButtonElement>('focus-keep').disabled).toBe(true);
      expect(element<HTMLButtonElement>('focus-keep').disabled).toBe(true);
    });

    it('stays asleep when only the pedal moves', async () => {
      // The button said a recording was running because something had arrived,
      // not because anything had been played. His: "the recording is being
      // triggered by a pedal".
      const rig = createRig();
      await rig.view.initialize();
      rig.midi.pedal(true, rig.clock.now());
      rig.clock.advance(200);
      rig.midi.pedal(false, rig.clock.now());

      const button = element<HTMLButtonElement>('focus-keep');
      expect(button.disabled).toBe(true);
      expect(button.textContent?.trim()).toBe('Keep');
    });

    it('wakes up as soon as the keyboard is touched', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);

      const button = element<HTMLButtonElement>('focus-keep');
      expect(button.disabled).toBe(false);
      // Says what it is offering, so a take cut at the wrong pause shows.
      expect(button.textContent).toContain('0:00');
    });

    it('shows whether the next key would go on with this take or start a new one', async () => {
      // The complaint this answers: waiting for the recorder to let go of one
      // take before starting the next meant counting a silence nobody could
      // see, and learning by feel how long it was.
      const rig = createRig();
      await rig.view.initialize();
      const keep = element<HTMLButtonElement>('focus-keep');

      vi.useFakeTimers();
      try {
        playSomething(rig);
        expect(keep.dataset['recording']).toBe('true');

        // Nothing more is played; the page counts the silence out on its own,
        // which is the whole point - there is nothing else to notice.
        rig.clock.advance(rig.recorder.silenceMs + 1);
        vi.advanceTimersByTime(rig.recorder.silenceMs + 100);

        expect(keep.dataset['recording']).toBe('false');
        // Still there to be kept: sealed is not gone.
        expect(keep.disabled).toBe(false);
        expect(keep.title).toContain('starts a new take');

        playSomething(rig);
        expect(keep.dataset['recording']).toBe('true');
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the counter running through a pause instead of jumping', async () => {
      // Read from the clock rather than from the last thing that arrived, so
      // a moment's thought does not look like a fault in the recording.
      const rig = createRig();
      await rig.view.initialize();
      const desk = element<HTMLButtonElement>('focus-keep');

      vi.useFakeTimers();
      try {
        playSomething(rig);
        expect(desk.textContent).toContain('0:00');

        rig.clock.advance(2_000);
        vi.advanceTimersByTime(600);

        expect(desk.textContent).toContain('0:02');
      } finally {
        vi.useRealTimers();
      }
    });

    it('captures without being asked to start', async () => {
      const rig = createRig();
      await rig.view.initialize();
      // Nothing was pressed before playing: an idea is noticed afterwards.
      playSomething(rig);

      element<HTMLButtonElement>('focus-keep').click();

      expect(rig.takes.list()).toHaveLength(1);
      expect(element('takes-list').childElementCount).toBe(1);
      expect(element('takes-list').querySelector('.takes__name')?.textContent).toMatch(/ · 1 note$/);
    });

    it('files what was played even when nothing was pressed', async () => {
      // The complaint this answers: an idea is noticed after it is played, and
      // a reader who touched the keys again before reaching for the button
      // lost the one before it with nothing to say so.
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      expect(rig.takes.list()).toHaveLength(0);

      // Long enough to end the take; the next note is what notices.
      rig.clock.advance(10_000);
      playSomething(rig);

      expect(rig.takes.list()).toHaveLength(1);
      expect(rig.takes.list()[0]?.shelf).toBe('recent');
    });

    it('files a take on the list as the silence ends it, and keeps that one from the button', async () => {
      // Filed only when the next key was pressed, the last idea of a sitting
      // was lost when the page was closed or reloaded before it.
      const rig = createRig();
      await rig.view.initialize();
      const keep = element<HTMLButtonElement>('focus-keep');

      vi.useFakeTimers();
      try {
        playSomething(rig);
        rig.clock.advance(rig.recorder.silenceMs + 1);
        vi.advanceTimersByTime(rig.recorder.silenceMs + 100);
      } finally {
        vi.useRealTimers();
      }

      expect(rig.takes.list().map((take) => take.shelf)).toEqual(['recent']);
      expect(element('takes-list').childElementCount).toBe(1);
      // Still on offer, with how long it was.
      expect(keep.disabled).toBe(false);
      expect(keep.textContent).toContain('0:00');
      expect(keep.title).toContain('Already among the takes');

      keep.click();

      expect(rig.takes.list().map((take) => take.shelf)).toEqual(['kept']);
      expect(keep.disabled).toBe(true);
    });

    it('moves one off the shelf that gets tidied', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      rig.clock.advance(10_000);
      playSomething(rig);
      expect(rig.takes.list()[0]?.shelf).toBe('recent');

      rowButton('takes-list', 'Keep this one for good, out of reach of the tidying.').click();

      expect(rig.takes.list()[0]?.shelf).toBe('kept');
    });

    it('plays a kept take back, and says where in it we are', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      expect(element('take-transport').hidden).toBe(true);

      rowButton('takes-list', 'Play this take').click();

      expect(element('take-transport').hidden).toBe(false);
      expect(rig.instrument.played.map((note) => note.midi)).toContain(60);
      expect(element<HTMLButtonElement>('take-play').title).toBe('Pause');
    });

    it('moves the take to where the slider was dragged', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.midi.noteOn(60, rig.clock.now());
      rig.clock.advance(2_000);
      rig.midi.noteOff(60, rig.clock.now());
      element<HTMLButtonElement>('focus-keep').click();
      rowButton('takes-list', 'Play this take').click();

      const scrub = element<HTMLInputElement>('take-scrub');
      scrub.value = '500';
      scrub.dispatchEvent(new Event('input'));

      expect(rig.runtime.takePlayer.positionMs).toBe(1_000);
      expect(element('take-position').textContent).toBe('0:01');
    });

    it('watches a take on the keys over the page, its transport with it, and gives the list it back', async () => {
      // Play beside it is listening alone; this shuts the list, puts the keys
      // up with the notes falling onto them, and the slider moves the picture.
      const rig = createRig();
      await rig.view.initialize();
      const at = rig.clock.now();
      rig.midi.noteOn(60, at);
      rig.clock.advance(1_000);
      rig.midi.noteOff(60, rig.clock.now());
      rig.midi.noteOn(64, rig.clock.now());
      rig.clock.advance(1_000);
      rig.midi.noteOff(64, rig.clock.now());
      element<HTMLButtonElement>('focus-keep').click();
      element<HTMLButtonElement>('focus-takes').click();
      rowButton('takes-list', 'Play this take').click();
      // Held in the list first: watching it is asking to see it played.
      element<HTMLButtonElement>('take-play').click();
      expect(rig.runtime.takePlayer.playing).toBeNull();
      const transport = element('take-transport');
      const keys = element('replay-keys');
      expect(keys.hidden).toBe(true);

      element<HTMLButtonElement>('take-on-the-keys').click();

      expect(element('sheet-takes').hidden).toBe(true);
      expect(document.body.dataset['takeOnKeys']).toBe('true');
      expect(transport.parentElement).toBe(element('take-on-keys'));
      expect(element('take-on-keys').hidden).toBe(false);
      expect(keys.hidden).toBe(false);
      // Played from where the list had it, and lit as heard.
      expect(rig.runtime.takePlayer.playing).not.toBeNull();
      const lit = (): (string | undefined)[][] =>
        [...keys.querySelectorAll<HTMLElement>('[data-shade]')].map((key) => [key.dataset['midi'], key.dataset['shade']]);
      expect(lit()).toEqual([['60', 'heard']]);
      // Three seconds of the take falling: middle C on its key, the E a second off.
      const scene = (): (string | number)[][] =>
        rig.view.fallingLane.fallingScene.map((bar) => [bar.midi, bar.shade, Number(bar.top.toFixed(3)), Number(bar.bottom.toFixed(3))]);
      expect(scene()).toEqual([
        [60, 'heard', 0.667, 1],
        [64, 'heard', 0.333, 0.667],
      ]);

      // Held and dragged to a moment, the keys and the notes stand there.
      element<HTMLButtonElement>('take-play').click();
      const scrub = element<HTMLInputElement>('take-scrub');
      scrub.value = '750';
      scrub.dispatchEvent(new Event('input'));
      expect(lit()).toEqual([['64', 'heard']]);
      expect(scene()).toEqual([[64, 'heard', 0.833, 1]]);

      // Ended on the page, playing: the sound stops, the keys go, the list has its transport.
      element<HTMLButtonElement>('take-play').click();
      expect(rig.runtime.takePlayer.playing).not.toBeNull();
      element<HTMLButtonElement>('take-off-the-keys').click();
      expect(document.body.dataset['takeOnKeys']).toBeUndefined();
      expect(element('take-on-keys').hidden).toBe(true);
      expect(transport.parentElement).toBe(element('sheet-takes').querySelector('.sheet__panel'));
      expect(keys.hidden).toBe(true);
      expect(lit()).toEqual([]);
      expect(rig.runtime.takePlayer.playing).toBeNull();
    });

    it('lights the keys under a take or a run shown again in the frame that draws them, not the timer that sounds them', async () => {
      // The timer hands notes to the instrument every eighty milliseconds; a
      // key lit there went down that much after its note was heard.
      const frames = new Map<number, FrameRequestCallback>();
      let asked = 0;
      const ask = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
        asked += 1;
        frames.set(asked, callback);
        return asked;
      });
      const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
        frames.delete(id);
      });
      const runTheFrames = (): void => {
        const due = [...frames.values()];
        frames.clear();
        for (const frame of due) {
          frame(0);
        }
      };
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      try {
        const rig = createRig();
        await rig.view.initialize();
        const keys = element('replay-keys');
        const lit = (): string[] =>
          [...keys.querySelectorAll<HTMLElement>('[data-shade]')].map((key) => key.dataset['midi'] ?? '');
        rig.midi.noteOn(60, rig.clock.now());
        rig.clock.advance(1_000);
        rig.midi.noteOff(60, rig.clock.now());
        rig.midi.noteOn(64, rig.clock.now());
        rig.clock.advance(1_000);
        rig.midi.noteOff(64, rig.clock.now());
        element<HTMLButtonElement>('focus-keep').click();
        element<HTMLButtonElement>('focus-takes').click();
        rowButton('takes-list', 'Play this take').click();
        element<HTMLButtonElement>('take-play').click();
        element<HTMLButtonElement>('take-on-the-keys').click();
        expect(lit()).toEqual(['60']);

        // The E heard, and no timer woken since: the next frame lights it.
        rig.clock.advance(1_010);
        expect(lit()).toEqual(['60']);
        runTheFrames();
        expect(lit()).toEqual(['64']);

        // Held, the frames stop; the keys stand where it was held.
        element<HTMLButtonElement>('take-play').click();
        runTheFrames();
        expect(frames.size).toBe(0);
        element<HTMLButtonElement>('take-off-the-keys').click();

        // A run shown again, the same: lit in the frame, as the run pressed them.
        rig.runtime.controller.updateSettings({ modeId: WAIT_MODE_ID });
        element<HTMLButtonElement>('focus-play').click();
        for (const _ of [1, 2]) {
          rig.clock.advance(1_000);
          for (const midi of rig.runtime.controller.session?.currentStep?.expectedMidi ?? []) {
            rig.midi.noteOn(midi, rig.clock.now());
          }
        }
        element<HTMLButtonElement>('focus-stop').click();
        element<HTMLButtonElement>('run-replay').click();
        const player = rig.runtime.takePlayer;
        const pressedAt = (): string[] =>
          [...(rig.runtime.controller.replay.keysAt(player.positionMs)?.keys.keys() ?? [])].map(String).sort();
        const before = lit().sort();
        let steps = 0;
        while (JSON.stringify(pressedAt()) === JSON.stringify(before) && steps < 100) {
          rig.clock.advance(20);
          steps += 1;
        }
        expect(steps).toBeLessThan(100);
        expect(lit().sort()).toEqual(before);
        runTheFrames();
        expect(lit().sort()).toEqual(pressedAt());
      } finally {
        vi.useRealTimers();
        ask.mockRestore();
        cancel.mockRestore();
      }
    });

    it('puts the slider away and back from under the pedal, and away with the keys too', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const toggle = element('replay-keys').querySelector<HTMLButtonElement>('.replay-keys__slider-toggle');
      if (toggle === null) {
        throw new Error('No switch under the pedal.');
      }
      // Nothing to slide through, nothing said.
      expect(document.body.dataset['slider']).toBeUndefined();

      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      element<HTMLButtonElement>('focus-takes').click();
      rowButton('takes-list', 'Play this take').click();
      element<HTMLButtonElement>('take-on-the-keys').click();
      expect(document.body.dataset['slider']).toBe('shown');
      expect(toggle.getAttribute('aria-pressed')).toBe('true');

      toggle.click();
      expect(rig.runtime.controller.settings.sliderShown).toBe(false);
      expect(document.body.dataset['slider']).toBe('put-away');
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      expect(toggle.title).toBe('Show the slider under the keys');

      // With the keys put away it stays away, and the score is all there is.
      const keys = element<HTMLButtonElement>('focus-keyboard');
      const shows = (): string => rig.runtime.controller.settings.keysShown;
      while (shows() !== 'none') {
        keys.click();
      }
      expect(element('replay-keys').hidden).toBe(true);
      expect(document.body.dataset['slider']).toBe('put-away');
      // Shown, it is shown there as well.
      rig.runtime.controller.updateSettings({ sliderShown: true });
      keys.click();
      keys.click();
      keys.click();
      expect([shows(), document.body.dataset['slider']]).toEqual(['none', 'shown']);
      while (shows() !== 'falling-notes') {
        keys.click();
      }
      toggle.click();
      expect(document.body.dataset['slider']).toBe('put-away');
      toggle.click();
      expect(document.body.dataset['slider']).toBe('shown');

      element<HTMLButtonElement>('take-off-the-keys').click();
      expect(document.body.dataset['slider']).toBeUndefined();

      // A playback of the score the same: put away, and then the keys, and
      // nothing is left under the music.
      await pressListen(rig.runtime.controller);
      expect([element('listen-on-keys').hidden, document.body.dataset['slider']]).toEqual([false, 'shown']);
      toggle.click();
      while (shows() !== 'none') {
        keys.click();
      }
      expect([element('replay-keys').hidden, document.body.dataset['slider']]).toEqual([true, 'put-away']);
    });

    it('takes the transport back to the list when the list is opened again, playing on', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      element<HTMLButtonElement>('focus-takes').click();
      rowButton('takes-list', 'Play this take').click();
      element<HTMLButtonElement>('take-on-the-keys').click();

      element<HTMLButtonElement>('focus-takes').click();

      expect(element('sheet-takes').hidden).toBe(false);
      expect(document.body.dataset['takeOnKeys']).toBeUndefined();
      expect(element('take-transport').parentElement).toBe(element('sheet-takes').querySelector('.sheet__panel'));
      expect(element('replay-keys').hidden).toBe(true);
      expect(rig.runtime.takePlayer.playing).not.toBeNull();
    });

    it('starts a finished take again from the top', async () => {
      // Pressing play on a take already at its end plays the nothing that is
      // left of it, so the reader had to drag the slider back by hand before
      // the button would do anything at all.
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      rowButton('takes-list', 'Play this take').click();

      // Played out, and stopped by the follower.
      rig.clock.advance(60_000);
      rig.runtime.takePlayer.pause();
      expect(rig.runtime.takePlayer.positionMs).toBe(rig.runtime.takePlayer.durationMs);

      const before = rig.instrument.played.length;
      element<HTMLButtonElement>('take-play').click();

      expect(rig.runtime.takePlayer.positionMs).toBe(0);
      expect(rig.instrument.played.length).toBeGreaterThan(before);
    });

    it('carries everything off the device and back onto it', async () => {
      // Installing the page to a Home Screen gives it a store of its own,
      // separate from the tab it was installed from - so the reader opened
      // the app and found their levels, scores and takes gone. Not lost;
      // somewhere the new window cannot reach.
      const rig = createRig();
      await rig.view.initialize();
      const tempo = element<HTMLInputElement>('tempo');
      tempo.value = '84';
      tempo.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      element<HTMLButtonElement>('save-backup').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const [file] = rig.files.saved;
      expect(file?.fileName).toMatch(/^sight-reading-\d{8}-\d{4}\.json$/);
      expect(file?.mimeType).toBe('application/json');
      const document = JSON.parse(new TextDecoder().decode(file?.bytes)) as {
        kind: string;
        stores: Record<string, unknown>;
      };
      expect(document.kind).toBe('sight-reading-practice.backup');
      expect(Object.keys(document.stores)).toContain(DEFAULT_STORAGE_KEY);
    });

    it('stops the sound when the list is shut on it', async () => {
      // A take going on playing behind a closed list is a sound with nothing
      // on the page to stop it.
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      rowButton('takes-list', 'Play this take').click();
      expect(rig.runtime.takePlayer.playing).not.toBeNull();

      element<HTMLButtonElement>('takes-close').click();

      expect(rig.runtime.takePlayer.playing).toBeNull();
    });

    it('takes a take back off the shelf that never gets tidied', async () => {
      // A reader who starred one by mistake has to be able to say so, and the
      // star did nothing once it was on.
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      expect(rig.takes.list()[0]?.shelf).toBe('kept');

      rowButton('takes-list', 'Kept for good. Press to let the tidying reach it again.').click();

      expect(rig.takes.list()[0]?.shelf).toBe('recent');
      // Putting it back is not deleting it.
      expect(rig.takes.list()).toHaveLength(1);
    });

    it('shows only what was kept for good, when asked to', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      rig.clock.advance(10_000);
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      expect(element('takes-list').childElementCount).toBe(2);

      const filter = element<HTMLInputElement>('takes-kept-only');
      filter.checked = true;
      filter.dispatchEvent(new Event('change'));

      expect(element('takes-list').childElementCount).toBe(1);
    });

    it('will not keep the same playing twice', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);

      element<HTMLButtonElement>('focus-keep').click();
      element<HTMLButtonElement>('focus-keep').click();

      expect(rig.takes.list()).toHaveLength(1);
      expect(element<HTMLButtonElement>('focus-keep').disabled).toBe(true);
    });

    it('writes a MIDI file from the row', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();

      rowButton('takes-list', 'Save this take as a MIDI file').click();

      expect(rig.files.saved).toHaveLength(1);
      const [file] = rig.files.saved;
      expect(file?.fileName).toMatch(/^take-\d{8}-\d{6}\.mid$/);
      expect(file?.mimeType).toBe('audio/midi');
      // A real header, not an empty blob with a hopeful name.
      expect([...(file?.bytes ?? []).slice(0, 4)]).toEqual([0x4d, 0x54, 0x68, 0x64]);
    });

    it('deletes one from its row', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();

      rowButton('takes-list', 'Delete this take').click();
      await confirmDeletion();

      expect(rig.takes.list()).toHaveLength(0);
    });

    it('empties the whole list when asked', async () => {
      const rig = createRig();
      await rig.view.initialize();
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      rig.clock.advance(10_000);
      playSomething(rig);
      element<HTMLButtonElement>('focus-keep').click();
      expect(rig.takes.list()).toHaveLength(2);

      element<HTMLButtonElement>('takes-clear').click();
      await confirmByTyping();

      expect(rig.takes.list()).toHaveLength(0);
    });

    it('keeps capturing while the monitor is muted', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const monitor = element<HTMLInputElement>('audio-feedback');
      monitor.checked = false;
      monitor.dispatchEvent(new Event('change'));

      playSomething(rig);

      // Silencing what you hear is not a decision to stop capturing.
      expect(element<HTMLButtonElement>('focus-keep').disabled).toBe(false);
    });
  });

  it('keeps a take from the bar, and hides its clock when asked', async () => {
    const rig = createRig();
    await rig.view.initialize();
    rig.midi.noteOn(60, rig.clock.now());
    rig.clock.advance(200);
    rig.midi.noteOff(60, rig.clock.now());

    const keep = element<HTMLButtonElement>('focus-keep');
    expect(keep.disabled).toBe(false);
    expect(element('focus-keep-text').textContent).toBe('0:00');

    keep.click();
    expect(rig.takes.list()).toHaveLength(1);

    // A clock ticking in the corner is a thing to watch instead of the music.
    const eye = element<HTMLButtonElement>('focus-record-eye');
    expect(element('focus-record').dataset['open']).toBe('false');
    eye.click();
    expect(element('focus-record').dataset['open']).toBe('true');
    expect(eye.getAttribute('aria-expanded')).toBe('true');
  });
});
