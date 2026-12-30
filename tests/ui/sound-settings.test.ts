// @vitest-environment jsdom
import { A_LOUDNESS_HEARD_EVERY_MS } from '../../src/ui/loudnessHeard.js';
import { MemoryShelfDatabase } from '../support/soundFontShelf.js';
import { GEN, writeSoundFont } from '../support/soundFontFile.js';
import { describe, expect, it, vi } from 'vitest';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { mountRealMarkup, type Rig, createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the settings of what is heard', () => {
  it('says whether there is a network, by the control it decides', async () => {
    // The application itself is on the device - a worker keeps it there -
    // so the only thing a lost network costs is a recording not yet
    // fetched. Said by the control that asks for them, and read once at the
    // start as well: a page opened with no network has had no event to hear
    // and would sit there claiming to be online.
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { view } = createRig();
    await view.initialize();

    expect(element('network-state').dataset['online']).toBe('false');
    expect(element('network-state').textContent).toContain('Offline');

    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));

    expect(element('network-state').dataset['online']).toBe('true');
    expect(element('network-state').textContent).toContain('Online');
    online.mockRestore();
  });

  describe('a knob on the keyboard', () => {
    function turn(rig: Rig, controller: number, count = 3): void {
      for (let at = 0; at < count; at += 1) {
        rig.midi.control(controller, 0.2 + at / 10);
      }
    }

    it('offers to learn one, and says nothing is bound', async () => {
      const { view } = createRig();
      await view.initialize();

      expect(element('learn-knob').textContent?.trim()).toBe('Use a knob');
      expect(element('knob-status').textContent).toContain('Teach the app');
    });

    it('learns the knob the reader turns', async () => {
      const rig = createRig();
      await rig.view.initialize();

      element<HTMLButtonElement>('learn-knob').click();
      expect(element('knob-status').textContent).toContain('Turn the knob');

      turn(rig, 11);

      expect(rig.runtime.volumeKnob.controller).toBe(11);
      expect(element('knob-status').textContent).toContain('CC 11');
    });

    it('shows what is arriving, even from the wrong control', async () => {
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('learn-knob').click();

      rig.midi.control(1, 0.42);

      // A screen that only waits cannot tell the reader whether their knob
      // sends anything at all.
      expect(element('knob-status').textContent).toContain('CC 1');
      expect(element('knob-status').textContent).toContain('42%');
      expect(rig.runtime.volumeKnob.controller).toBeNull();
    });

    it('drives the slider rather than a hidden second volume', async () => {
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('learn-knob').click();
      turn(rig, 7);

      rig.midi.control(7, 0.25);

      // Written through the slider, so the two can never disagree about how
      // loud the piano is.
      expect(element<HTMLInputElement>('instrument-volume').value).toBe('25');
      expect(rig.instrumentVolume.volume).toBeCloseTo(0.25, 5);
    });

    it('remembers the knob for the next visit', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      element<HTMLButtonElement>('learn-knob').click();
      turn(first, 7);

      mountRealMarkup();
      const second = createRig(undefined, store);
      second.runtime.volumeKnob.bindTo(second.settings.currentAudio.volumeController);
      await second.view.initialize();

      expect(second.runtime.volumeKnob.controller).toBe(7);
      expect(element('knob-status').textContent).toContain('CC 7');
    });

    it('gives it back when asked', async () => {
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('learn-knob').click();
      turn(rig, 7);

      element<HTMLButtonElement>('learn-knob').click();

      expect(rig.runtime.volumeKnob.controller).toBeNull();
      expect(rig.settings.currentAudio.volumeController).toBeNull();
      expect(element('learn-knob').textContent?.trim()).toBe('Use a knob');
    });

    it("drives the metronome's slider with a knob of its own, leaving the notes' alone", async () => {
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('learn-knob').click();
      turn(rig, 7);
      element<HTMLButtonElement>('learn-metronome-knob').click();
      turn(rig, 11);
      expect(element('metronome-knob-status').textContent).toContain('CC 11');
      const notes = element<HTMLInputElement>('instrument-volume').value;

      rig.midi.control(11, 0.25);

      expect(element<HTMLInputElement>('metronome-volume').value).toBe('25');
      expect(element<HTMLInputElement>('sound-metronome-volume').value).toBe('25');
      expect(rig.metronomeVolume.volume).toBeCloseTo(0.25, 5);
      expect(element<HTMLInputElement>('instrument-volume').value).toBe(notes);
      expect(rig.settings.currentAudio.metronomeController).toBe(11);
      expect(rig.settings.currentAudio.volumeController).toBe(7);
    });

    it('turns both loudnesses with one knob when both were taught it', async () => {
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('learn-knob').click();
      turn(rig, 7);
      element<HTMLButtonElement>('learn-metronome-knob').click();
      turn(rig, 7);

      rig.midi.control(7, 0.3);

      expect(rig.instrumentVolume.volume).toBeCloseTo(0.3, 5);
      expect(rig.metronomeVolume.volume).toBeCloseTo(0.3, 5);
    });

    it('teaches one knob at a time', async () => {
      const rig = createRig();
      await rig.view.initialize();
      element<HTMLButtonElement>('learn-knob').click();
      element<HTMLButtonElement>('learn-metronome-knob').click();

      turn(rig, 11);

      // The turn was taken for the metronome, the last asked: the notes'
      // knob stopped listening when the metronome's started.
      expect(rig.runtime.metronomeKnob.controller).toBe(11);
      expect(rig.runtime.volumeKnob.controller).toBeNull();
      expect(element('learn-knob').textContent?.trim()).toBe('Use a knob');
    });

    it("remembers the metronome's knob for the next visit, and gives it back when asked", async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      element<HTMLButtonElement>('learn-metronome-knob').click();
      turn(first, 9);

      mountRealMarkup();
      const second = createRig(undefined, store);
      second.runtime.metronomeKnob.bindTo(second.settings.currentAudio.metronomeController);
      await second.view.initialize();
      expect(element('metronome-knob-status').textContent).toContain("CC 9 sets the metronome's volume");

      element<HTMLButtonElement>('learn-metronome-knob').click();

      expect(second.runtime.metronomeKnob.controller).toBeNull();
      expect(second.settings.currentAudio.metronomeController).toBeNull();
      expect(element('learn-metronome-knob').textContent?.trim()).toBe('Use a knob');
    });
  });

  describe('the instrument the keys sound from', () => {
    /** A soundfont of two presets, as a file the reader picks. */
    function aSoundFontFile(name = 'akai.sf2'): File {
      const bytes = writeSoundFont({
        samples: [{ name: 'A', points: [1, 2, 3, 4] }],
        instruments: [{ name: 'Only', zones: [[[GEN.sampleID, 0]]] }],
        presets: [
          { name: 'piano2', bank: 0, program: 1, zones: [[[GEN.instrument, 0]]] },
          { name: 'piano1', bank: 0, program: 0, zones: [[[GEN.instrument, 0]]] },
        ],
      });
      return new File([bytes.slice().buffer], name);
    }

    /** What the file box's value was set to, which a browser keeps and jsdom does not. */
    let valuesSet: string[] = [];

    function pick(file: File): Promise<void> {
      const input = element<HTMLInputElement>('soundfont-file');
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      valuesSet = [];
      Object.defineProperty(input, 'value', {
        get: () => `C:\\fakepath\\${file.name}`,
        set: (value: string) => {
          valuesSet.push(value);
        },
        configurable: true,
      });
      input.dispatchEvent(new Event('change'));
      return vi.waitFor(() => {
        expect(element('instrument-sound-hint').textContent).not.toMatch(/^Reading/);
      });
    }

    function listed(): string[] {
      return [...element<HTMLSelectElement>('instrument-sound').options].map((option) => option.textContent ?? '');
    }

    it('offers the built-in piano and a way to add a soundfont, the piano sounding', async () => {
      const rig = createRig();
      await rig.view.initialize();

      expect(listed()).toEqual(['Built-in piano', 'Add a soundfont (.sf2)…']);
      expect(element<HTMLSelectElement>('instrument-sound').value).toBe('built-in');
      expect(element('instrument-sound').closest('[data-pane~="sound"]')).not.toBeNull();
    });

    it('asks for a file when adding one is chosen, and goes back to what sounds', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const input = element<HTMLInputElement>('soundfont-file');
      let asked = 0;
      input.addEventListener('click', () => (asked += 1));
      const list = element<HTMLSelectElement>('instrument-sound');

      list.value = 'add';
      list.dispatchEvent(new Event('change'));

      expect(asked).toBe(1);
      expect(list.value).toBe('built-in');
    });

    it('keeps the soundfont picked and sounds its first preset, listing every one', async () => {
      const rig = createRig();
      await rig.view.initialize();

      await pick(aSoundFontFile());

      expect(listed()).toEqual(['Built-in piano', 'akai - piano1', 'akai - piano2', 'Add a soundfont (.sf2)…']);
      expect(element<HTMLSelectElement>('instrument-sound').value).toBe('preset:0:0');
      expect(rig.fontInstrument.sounding).toBe('piano1');
      expect(element('instrument-sound-hint').textContent).toContain('Played from akai');
      // Cleared, so the same file picked again is still a change.
      expect(valuesSet).toEqual(['']);
    });

    it('sounds the preset chosen from the list, and the built-in piano again', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await pick(aSoundFontFile());
      const list = element<HTMLSelectElement>('instrument-sound');

      list.value = 'preset:0:1';
      list.dispatchEvent(new Event('change'));
      expect(rig.fontInstrument.sounding).toBe('piano2');

      list.value = 'built-in';
      list.dispatchEvent(new Event('change'));
      expect(rig.fontInstrument.sounding).toBeNull();
      expect(element('instrument-sound-hint').textContent).toBe('');
    });

    it('dims the download of the piano recordings while a soundfont sounds, saying why', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const samples = element('sample-loading').closest<HTMLElement>('.control-group');

      await pick(aSoundFontFile());
      expect(samples?.dataset['idle']).toBe('true');
      expect(samples?.title).toContain('soundfont');

      rig.soundFonts.choose(null);
      expect(samples?.dataset['idle']).toBeUndefined();
      expect(samples?.hasAttribute('title')).toBe(false);
    });

    it('says why a file was refused, and the instrument stays as it was', async () => {
      const rig = createRig();
      await rig.view.initialize();

      await pick(new File(['<score-partwise/>'], 'notes.sf2'));

      expect(element('instrument-sound-hint').textContent).toContain('not a soundfont');
      expect(listed()).toEqual(['Built-in piano', 'Add a soundfont (.sf2)…']);
      expect(rig.fontInstrument.used).toEqual([]);
    });

    it('shows a soundfont read before the page is drawn', async () => {
      const fontDatabase = new MemoryShelfDatabase();
      const first = createRig(undefined, undefined, undefined, undefined, fontDatabase);
      await first.view.initialize();
      await pick(aSoundFontFile());

      mountRealMarkup();
      const second = createRig(undefined, undefined, undefined, undefined, fontDatabase);
      await second.soundFonts.open();
      await second.view.initialize();

      expect(listed()).toContain('akai - piano2');
      expect(element<HTMLSelectElement>('instrument-sound').value).toBe('preset:0:0');
    });

    it('shows the soundfont kept on an earlier visit once it has been read', async () => {
      const fontDatabase = new MemoryShelfDatabase();
      const first = createRig(undefined, undefined, undefined, undefined, fontDatabase);
      await first.view.initialize();
      await pick(aSoundFontFile());

      mountRealMarkup();
      const second = createRig(undefined, undefined, undefined, undefined, fontDatabase);
      await second.view.initialize();
      expect(listed()).toEqual(['Built-in piano', 'Add a soundfont (.sf2)…']);
      await second.soundFonts.open();

      expect(listed()).toContain('akai - piano1');
      expect(element<HTMLSelectElement>('instrument-sound').value).toBe('preset:0:0');
    });
  });

  describe('volume and remembered settings', () => {
    it('sends both sliders to their sound sources', async () => {
      const rig = createRig();
      await rig.view.initialize();

      const metronome = element<HTMLInputElement>('metronome-volume');
      metronome.value = '30';
      metronome.dispatchEvent(new Event('input'));

      const instrument = element<HTMLInputElement>('instrument-volume');
      instrument.value = '0';
      instrument.dispatchEvent(new Event('input'));

      expect(rig.metronomeVolume.volume).toBeCloseTo(0.3, 10);
      expect(rig.instrumentVolume.volume).toBe(0);
      expect(element<HTMLOutputElement>('metronome-volume-value').value).toBe('30');
      expect(element<HTMLOutputElement>('instrument-volume-value').value).toBe('0');
    });

    it('keeps both metronome sliders on one loudness, whichever is moved', async () => {
      // One in the metronome's sheet and one beside the notes' in Sound.
      const rig = createRig();
      await rig.view.initialize();
      const inTheSheet = element<HTMLInputElement>('metronome-volume');
      const inSound = element<HTMLInputElement>('sound-metronome-volume');
      expect(inSound.closest('[data-pane~="sound"]')).not.toBeNull();
      expect(element('instrument-volume').closest('[data-pane~="sound"]')).not.toBeNull();

      inSound.value = '35';
      inSound.dispatchEvent(new Event('input'));

      expect(rig.metronomeVolume.volume).toBeCloseTo(0.35, 10);
      expect(rig.settings.currentAudio.metronomeVolume).toBeCloseTo(0.35, 10);
      expect(inTheSheet.value).toBe('35');
      expect(element<HTMLOutputElement>('metronome-volume-value').value).toBe('35');

      inTheSheet.value = '80';
      inTheSheet.dispatchEvent(new Event('input'));

      expect(rig.metronomeVolume.volume).toBeCloseTo(0.8, 10);
      expect(inSound.value).toBe('80');
      expect(element<HTMLOutputElement>('sound-metronome-volume-value').value).toBe('80');
    });

    it("sounds the notes' loudness as its slider is dragged, a note at a time", async () => {
      const rig = createRig();
      await rig.view.initialize();
      const slider = element<HTMLInputElement>('instrument-volume');
      const from = rig.clock.now();
      const before = rig.instrument.played.length;

      for (const value of ['50', '45', '40', '35']) {
        slider.value = value;
        slider.dispatchEvent(new Event('input'));
        rig.clock.advance(A_LOUDNESS_HEARD_EVERY_MS / 2);
      }
      slider.dispatchEvent(new Event('change'));

      // The last value moved to fell inside a gap, so it is heard where the
      // slider is let go of.
      const struck = rig.instrument.played.slice(before);
      expect(struck.map((note) => note.atMs)).toEqual([
        from,
        from + A_LOUDNESS_HEARD_EVERY_MS,
        from + 2 * A_LOUDNESS_HEARD_EVERY_MS,
      ]);
      // Each let go of before the next, or the fallback tone holds it for ever.
      for (const note of struck) {
        const released = rig.instrument.stopped.find(
          (stop) => stop.midi === note.midi && (stop.atMs ?? 0) > (note.atMs ?? 0),
        );
        expect(released?.atMs ?? Infinity).toBeLessThanOrEqual((note.atMs ?? 0) + A_LOUDNESS_HEARD_EVERY_MS);
      }
    });

    it("sounds the click's loudness from either of its sliders, one gap between them", async () => {
      const rig = createRig();
      await rig.view.initialize();
      const inTheSheet = element<HTMLInputElement>('metronome-volume');
      const inSound = element<HTMLInputElement>('sound-metronome-volume');
      const from = rig.clock.now();
      const before = rig.metronome.clicks.length;

      inTheSheet.value = '50';
      inTheSheet.dispatchEvent(new Event('input'));
      rig.clock.advance(100);
      inSound.value = '40';
      inSound.dispatchEvent(new Event('input'));
      inSound.dispatchEvent(new Event('change'));

      // One loudness, so one gap: the second slider waits for the first's
      // click, and is heard where it was let go of.
      expect(rig.metronome.clicks.slice(before).map((click) => click.atMs)).toEqual([
        from,
        from + A_LOUDNESS_HEARD_EVERY_MS,
      ]);
    });

    it('sounds no loudness over a run, which is sounding at it already', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.controller.start();
      const notes = rig.instrument.played.length;
      const clicks = rig.metronome.clicks.length;

      for (const id of ['instrument-volume', 'metronome-volume']) {
        const slider = element<HTMLInputElement>(id);
        slider.value = '20';
        slider.dispatchEvent(new Event('input'));
        slider.dispatchEvent(new Event('change'));
      }

      expect(rig.instrument.played.length).toBe(notes);
      expect(rig.metronome.clicks.length).toBe(clicks);
    });

    it('draws the metronome slider in Sound from what was saved', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      const slider = element<HTMLInputElement>('metronome-volume');
      slider.value = '15';
      slider.dispatchEvent(new Event('input'));

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(element<HTMLInputElement>('sound-metronome-volume').value).toBe('15');
      expect(element<HTMLOutputElement>('sound-metronome-volume-value').value).toBe('15');
    });

    it('brings the sliders back where they were left', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      const slider = element<HTMLInputElement>('metronome-volume');
      slider.value = '15';
      slider.dispatchEvent(new Event('input'));

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(element<HTMLInputElement>('metronome-volume').value).toBe('15');
      expect(second.metronomeVolume.volume).toBeCloseTo(0.15, 10);
    });

    it('brings the practice settings back too', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();

      const tempo = element<HTMLInputElement>('tempo');
      tempo.value = '128';
      tempo.dispatchEvent(new Event('change'));
      const cursor = element<HTMLInputElement>('cursor-listening');
      cursor.checked = false;
      cursor.dispatchEvent(new Event('change'));
      await Promise.resolve();

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(second.runtime.controller.tempoBpm).toBe(128);
      expect(second.runtime.controller.settings.cursorWhileListening).toBe(false);
      expect(element<HTMLInputElement>('tempo').value).toBe('128');
      expect(element<HTMLInputElement>('cursor-listening').checked).toBe(false);
    });

    it('chooses when the piano samples are fetched, and remembers it', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      expect(first.samples.loading).toBe('lazy');

      const select = element<HTMLSelectElement>('sample-loading');
      select.value = 'off';
      select.dispatchEvent(new Event('change'));

      expect(first.samples.loading).toBe('off');
      expect(element('sample-loading-hint').textContent).toContain('no download');

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(element<HTMLSelectElement>('sample-loading').value).toBe('off');
      expect(second.samples.loading).toBe('off');
    });

    it('keeps the volumes when the sample mode changes', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const slider = element<HTMLInputElement>('metronome-volume');
      slider.value = '20';
      slider.dispatchEvent(new Event('input'));

      const select = element<HTMLSelectElement>('sample-loading');
      select.value = 'eager';
      select.dispatchEvent(new Event('change'));

      expect(rig.settings.currentAudio.metronomeVolume).toBeCloseTo(0.2, 10);
      expect(rig.settings.currentAudio.sampleLoading).toBe('eager');
    });

    it('starts from the defaults when the device has nothing stored', async () => {
      const rig = createRig();
      await rig.view.initialize();

      expect(element<HTMLInputElement>('metronome-volume').value).toBe('60');
      expect(rig.metronomeVolume.volume).toBeCloseTo(0.6, 10);
    });
  });
});
