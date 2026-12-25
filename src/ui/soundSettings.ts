import { DYNAMIC_VELOCITY } from '../domain/model/Exercise.js';
import { SAMPLE_LOADING_MODES, type SampleLoading } from '../application/ports/IPitchPlayer.js';
import type { ControlBinding } from '../application/ControlBinding.js';
import { reportToTheConsole } from './reportToTheConsole.js';
import { LoudnessHeard } from './loudnessHeard.js';
import type { PresetChoice } from '../application/ports/ISoundFontShelf.js';
import { SightReadingError } from '../shared/errors.js';
import { SAMPLE_LOADING_HINTS } from './soundInWords.js';
import type { AppView } from './AppView.js';

/** What the instrument list says for the piano that comes with the app, and for adding a soundfont. */
const BUILT_IN_PIANO = 'built-in';

const ADD_A_SOUNDFONT = 'add';

/** A preset of the kept soundfont as the instrument list says it. */
function presetValue(preset: PresetChoice): string {
  return `preset:${String(preset.bank)}:${String(preset.program)}`;
}

function presetChosen(value: string): PresetChoice | null {
  const [, bank, program] = value.split(':').map(Number);
  return bank === undefined || program === undefined || Number.isNaN(bank) || Number.isNaN(program)
    ? null
    : { bank, program };
}

/** The key a loudness being set is heard on: middle C, where the piano's middle is. */
const A_LOUDNESS_HEARD_KEY = 60;

/** How long that note sounds: let go of before the next may come, so each is heard on its own. */
const A_LOUDNESS_NOTE_MS = 300;

function readSampleLoading(value: string): SampleLoading {
  return SAMPLE_LOADING_MODES.includes(value as SampleLoading)
    ? (value as SampleLoading)
    : 'lazy';
}

/** A knob the reader may teach, with the loudness it turns and where it is described. */
interface KnobPlace {
  readonly knob: ControlBinding;
  readonly button: HTMLButtonElement;
  readonly status: HTMLElement;
  /** The slider the knob writes through. */
  readonly slider: HTMLInputElement;
  /** What the knob sets, as its description finishes the sentence. */
  readonly sets: string;
  /** The saved setting saying which control drives it. */
  remember(controller: number | null): { volumeController: number | null } | { metronomeController: number | null };
}

/**
 * What the settings of the sound ask of the view: the runtime, whose
 * instruments they set, their elements, and whether something is playing -
 * a loudness is not sounded over music that already says it.
 */
export type TheViewOfTheSound = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'subscriptions'
  | 'transport'
>;

/**
 * The settings of what is heard: the instrument the keys sound from, a
 * soundfont of the reader's own among them, and when its recordings are
 * fetched; how loud the notes and the click are, each heard as its slider is
 * moved; and the knobs of a keyboard taught to move those sliders.
 */
export class SoundSettings {
  private readonly host: TheViewOfTheSound;
  /** The notes' loudness heard as its slider is moved: see `soundTheLoudness`. */
  private readonly notesLoudnessHeard = new LoudnessHeard((atMs) => {
    this.host.runtime.pitchPlayer.play(A_LOUDNESS_HEARD_KEY, DYNAMIC_VELOCITY.mf, atMs);
    this.host.runtime.pitchPlayer.stop(A_LOUDNESS_HEARD_KEY, atMs + A_LOUDNESS_NOTE_MS);
  });
  /** The click's, one for both its sliders, since they are one loudness. */
  private readonly clickLoudnessHeard = new LoudnessHeard((atMs) => {
    this.host.runtime.metronomeClick.click(atMs, 'beat');
  });

  constructor(host: TheViewOfTheSound) {
    this.host = host;
  }

  /**
   * The instruments the keys may sound from: the built-in piano, every
   * preset of the soundfont kept, and a way to add one - the one chosen
   * showing, and `said` under them where something was refused.
   *
   * The piano's own recordings are not played while a soundfont is, so
   * whether to download them says nothing then: dimmed, with the reason.
   */
  private showTheInstrument(said?: string): void {
    const { kept, chosen } = this.host.runtime.soundFonts;
    const select = this.host.el.instrumentSound;
    const option = (value: string, text: string): HTMLOptionElement => {
      const made = select.ownerDocument.createElement('option');
      made.value = value;
      made.textContent = text;
      return made;
    };
    select.replaceChildren(
      option(BUILT_IN_PIANO, 'Built-in piano'),
      ...(kept?.presets.map((preset) => option(presetValue(preset), `${kept.name} - ${preset.name}`)) ?? []),
      option(ADD_A_SOUNDFONT, 'Add a soundfont (.sf2)…'),
    );
    select.value = chosen === null ? BUILT_IN_PIANO : presetValue(chosen);
    this.host.el.instrumentSoundHint.textContent =
      said ??
      (chosen === null || kept === null
        ? ''
        : `Played from ${kept.name}, kept on this device. A soundfont added takes its place.`);

    const samples = this.host.el.sampleLoading.closest('.control-group');
    if (samples instanceof HTMLElement) {
      if (chosen === null) {
        delete samples.dataset['idle'];
        samples.removeAttribute('title');
      } else {
        samples.dataset['idle'] = 'true';
        samples.title = 'Not played while the keys sound from a soundfont.';
      }
    }
  }

  private chooseTheInstrument(value: string): void {
    if (value === ADD_A_SOUNDFONT) {
      // The list goes back to what sounds now: adding is asked for here,
      // and is not itself an instrument.
      this.showTheInstrument();
      this.host.el.soundFontFile.click();
      return;
    }
    this.host.runtime.soundFonts.choose(value === BUILT_IN_PIANO ? null : presetChosen(value));
  }

  /** The soundfont the reader picked, kept in place of the one before, or why it could not be. */
  private async keepTheSoundFont(): Promise<void> {
    const [file] = [...(this.host.el.soundFontFile.files ?? [])];
    // Cleared so that choosing the same file twice still fires a change.
    this.host.el.soundFontFile.value = '';
    if (file === undefined) {
      return;
    }
    this.host.el.instrumentSoundHint.textContent = `Reading ${file.name}…`;
    try {
      await this.host.runtime.soundFonts.keep(file.name, await file.arrayBuffer());
    } catch (error) {
      reportToTheConsole(`Could not keep ${file.name}.`, error);
      this.showTheInstrument(error instanceof SightReadingError ? error.message : `${file.name} could not be read.`);
    }
  }

  /** Applies and remembers when the recordings should be fetched. */
  private applySampleLoading(mode: SampleLoading): void {
    this.host.el.sampleLoading.value = mode;
    this.host.el.sampleLoadingHint.textContent = SAMPLE_LOADING_HINTS[mode];
    this.host.runtime.samples?.setLoading(mode);
    this.host.runtime.settings.saveAudio({
      ...this.host.runtime.settings.currentAudio,
      sampleLoading: mode,
    });
  }

  /**
   * A loudness heard while its slider is moved, so it is set by ear and not
   * by its number.
   *
   * Not while anything is playing: the music is then sounding at that
   * loudness already, and a note or a click dropped into it off the beat
   * would be heard as a wrong one. Nor from a knob, which is turned with the
   * other hand while playing, for the same reason - it writes the slider
   * without the slider being moved.
   */
  private soundTheLoudness(heard: LoudnessHeard, slider: HTMLInputElement, how: 'moved' | 'letGo'): void {
    if (this.host.transport.somethingIsPlaying()) {
      return;
    }
    heard[how](slider.value, this.host.runtime.clock.now());
  }

  /**
   * Pushes both sliders into the audio sources.
   *
   * Called on restore as well as on change, so the sound always matches what
   * the sliders show - reading the stored value into the DOM alone would
   * leave the audio at its construction default.
   */
  applyVolumes(persist: boolean): void {
    const metronome = Number.parseInt(this.host.el.metronomeVolume.value, 10) / 100;
    const instrument = Number.parseInt(this.host.el.instrumentVolume.value, 10) / 100;

    this.host.el.metronomeVolumeValue.value = this.host.el.metronomeVolume.value;
    this.host.el.soundMetronomeVolume.value = this.host.el.metronomeVolume.value;
    this.host.el.soundMetronomeVolumeValue.value = this.host.el.metronomeVolume.value;
    this.host.el.instrumentVolumeValue.value = this.host.el.instrumentVolume.value;

    this.host.runtime.metronomeVolume.setVolume(metronome);
    this.host.runtime.instrumentVolume.setVolume(instrument);

    if (persist) {
      this.host.runtime.settings.saveAudio({
        ...this.host.runtime.settings.currentAudio,
        metronomeVolume: metronome,
        instrumentVolume: instrument,
      });
    }
  }

  /**
   * The knobs a reader may teach, one under each loudness in Sound: the
   * notes' and the metronome's. Each is taught on its own, and both may be
   * taught the same control, which then turns the two together.
   */
  private theKnobs(): readonly KnobPlace[] {
    return [
      {
        knob: this.host.runtime.volumeKnob,
        button: this.host.el.learnKnob,
        status: this.host.el.knobStatus,
        slider: this.host.el.instrumentVolume,
        sets: 'the note volume',
        remember: (controller) => ({ volumeController: controller }),
      },
      {
        knob: this.host.runtime.metronomeKnob,
        button: this.host.el.learnMetronomeKnob,
        status: this.host.el.metronomeKnobStatus,
        slider: this.host.el.metronomeVolume,
        sets: "the metronome's volume",
        remember: (controller) => ({ metronomeController: controller }),
      },
    ];
  }

  /**
   * Follows the knobs the reader taught, and says what each is doing.
   *
   * A knob writes through its slider rather than past it, so the two can
   * never disagree about how loud something is - a hidden second volume is
   * how a reader ends up turning something that changes nothing.
   */
  bindTheKnobs(): void {
    for (const place of this.theKnobs()) {
      const knob = place.knob;

      this.host.subscriptions.push(
        knob.events.on('moved', ({ value }) => {
          place.slider.value = String(Math.round(value * 100));
          this.applyVolumes(true);
        }),
      );

      this.host.subscriptions.push(
        knob.events.on('learned', ({ controller }) => {
          this.host.runtime.settings.saveAudio({
            ...this.host.runtime.settings.currentAudio,
            ...place.remember(controller),
          });
          this.describeKnob(place);
        }),
      );

      this.host.subscriptions.push(
        knob.events.on('heard', ({ controller, value, positions }) => {
          // Says what arrived even when it is the wrong control, so silence
          // here means the keyboard sent nothing rather than that the app did.
          place.status.textContent =
            positions < 2
              ? `Heard CC ${controller} at ${Math.round(value * 100)}% — keep turning.`
              : `Heard CC ${controller} at ${Math.round(value * 100)}% — nearly there.`;
        }),
      );

      this.host.subscriptions.push(knob.events.on('listeningChanged', () => this.describeKnob(place)));
      this.describeKnob(place);
    }
  }

  private describeKnob(place: KnobPlace): void {
    const { knob, button, status } = place;
    button.dataset['listening'] = String(knob.isLearning);
    if (knob.isLearning) {
      button.textContent = 'Cancel';
      status.textContent = 'Turn the knob you want to use. Nothing here means it sends no MIDI.';
      return;
    }
    if (knob.controller !== null) {
      button.textContent = 'Forget';
      status.textContent = `Knob CC ${knob.controller} sets ${place.sets}.`;
      return;
    }
    button.textContent = 'Use a knob';
    status.textContent = 'Teach the app which control on your keyboard to follow.';
  }

  /** Listens to the instrument, the soundfont, the loudnesses and the knobs being taught. */
  listen(): void {
    this.bindTheNetwork();
    this.host.listen(this.host.el.sampleLoading, 'change', () => {
      this.applySampleLoading(readSampleLoading(this.host.el.sampleLoading.value));
    });

    this.host.listen(this.host.el.instrumentSound, 'change', () => {
      this.chooseTheInstrument(this.host.el.instrumentSound.value);
    });

    this.host.listen(this.host.el.soundFontFile, 'change', () => {
      void this.keepTheSoundFont();
    });

    this.host.subscriptions.push(this.host.runtime.soundFonts.onChange(() => this.showTheInstrument()));

    this.showTheInstrument();

    // Two sliders for the metronome's loudness, one in its sheet and one
    // beside the notes' in Sound. Either one moved is the value, and the
    // other is drawn from it.
    for (const slider of [this.host.el.metronomeVolume, this.host.el.soundMetronomeVolume]) {
      this.host.listen(slider, 'input', () => {
        this.host.el.metronomeVolume.value = slider.value;
        this.applyVolumes(true);
        this.soundTheLoudness(this.clickLoudnessHeard, slider, 'moved');
      });
      this.host.listen(slider, 'change', () => {
        this.soundTheLoudness(this.clickLoudnessHeard, slider, 'letGo');
      });
    }

    this.host.listen(this.host.el.instrumentVolume, 'input', () => {
      this.applyVolumes(true);
      this.soundTheLoudness(this.notesLoudnessHeard, this.host.el.instrumentVolume, 'moved');
    });

    this.host.listen(this.host.el.instrumentVolume, 'change', () => {
      this.soundTheLoudness(this.notesLoudnessHeard, this.host.el.instrumentVolume, 'letGo');
    });

    for (const place of this.theKnobs()) {
      this.host.listen(place.button, 'click', () => {
        const knob = place.knob;
        if (knob.isLearning) {
          knob.cancelLearning();
        } else if (knob.controller !== null) {
          // A bound knob's button gives it back, since teaching a second one
          // over the top would leave the reader unable to say which is in use.
          knob.forget();
        } else {
          // One knob learned at a time: a turn taken for both would teach
          // the other one a knob the reader never asked it to follow.
          for (const other of this.theKnobs()) {
            other.knob.cancelLearning();
          }
          knob.learn();
        }
        this.describeKnob(place);
      });
    }
  }

  /**
   * Watches for the network coming and going.
   *
   * On the window, because that is where the browser says it. Read once at
   * the start as well: a page opened with no network has had no event to
   * hear, and would sit there claiming to be online.
   */
  private bindTheNetwork(): void {
    const view = this.host.doc.defaultView;
    this.showTheNetwork();
    if (view === null) {
      return;
    }
    const changed = (): void => {
      this.showTheNetwork();
    };
    view.addEventListener('online', changed);
    view.addEventListener('offline', changed);
    this.host.subscriptions.push(() => {
      view.removeEventListener('online', changed);
      view.removeEventListener('offline', changed);
    });
  }

  /**
   * Whether there is a network, said where it decides anything.
   *
   * The application itself is on the device - it is kept there by a worker,
   * which is the whole of his "open it without the internet" - so the only
   * thing a lost network costs is a recording not yet fetched. Said here, by
   * the control that asks for them, and said plainly rather than as an alarm:
   * offline is a fact about the room, not a fault.
   */
  private showTheNetwork(): void {
    const online = this.host.doc.defaultView?.navigator.onLine ?? true;
    this.host.el.networkState.textContent = online
      ? 'Online: recordings not yet fetched can still be downloaded.'
      : 'Offline: the recordings already fetched still play; the rest will wait.';
    this.host.el.networkState.dataset['online'] = String(online);
  }
}
