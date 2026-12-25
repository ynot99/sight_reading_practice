import type { MidiConnectionStatus, MidiEvent } from '../application/ports/IMidiSource.js';
import type { Unsubscribe } from '../shared/EventEmitter.js';
import { DRUM_KIT } from '../domain/midi/drums.js';
import type { AppView } from './AppView.js';

const MIDI_STATUS_LABELS: Readonly<Record<MidiConnectionStatus, string>> = {
  idle: 'MIDI: not connected',
  connecting: 'MIDI: connecting…',
  connected: 'MIDI: connected',
  unsupported: 'MIDI: unsupported browser',
  denied: 'MIDI: permission denied',
  error: 'MIDI: error',
};

/** Shown under the connection controls when there is something to explain. */
const MIDI_HINTS: Partial<Readonly<Record<MidiConnectionStatus, string>>> = {
  unsupported:
    'This browser has no Web MIDI. On iPad or iPhone, open this page in the free “Web MIDI Browser” app; on a computer use Chrome, Edge or Opera.',
  denied:
    'Permission was refused. Allow MIDI access for this site in the browser settings, then reload.',
  error: 'The browser could not reach your MIDI devices. Reconnect the cable and try again.',
};

/**
 * What the reader's keyboard asks of the view: the runtime, whose inputs they
 * are, the elements that say what is connected, and a sketch's drums, which
 * the letters strike while they are written.
 */
export type TheViewOfTheKeyboard = Pick<
  AppView,
  | 'doc'
  | 'drawing'
  | 'el'
  | 'listen'
  | 'musicDrawn'
  | 'runtime'
  | 'sketchRecording'
  | 'subscriptions'
  | 'takesSheet'
>;

/**
 * The keyboard the reader plays: whether one is connected and which is heard,
 * said and chosen, with what to do where the browser has none; its keys
 * sounded for one with no sound of its own; its pedal seen; and the letters of
 * the computer keyboard, played as keys or striking the drums of a sketch.
 */
export class KeyboardConnected {
  private readonly host: TheViewOfTheKeyboard;
  private audioFeedbackEnabled = true;

  constructor(host: TheViewOfTheKeyboard) {
    this.host = host;
  }

  bindMidi(): void {
    this.host.subscriptions.push(
      this.host.runtime.webMidi.onStatusChange((status) => {
        this.host.el.midiStatus.textContent = MIDI_STATUS_LABELS[status];
        this.host.el.midiStatus.className =
          status === 'connected'
            ? 'pill pill--connected'
            : status === 'denied' || status === 'error' || status === 'unsupported'
              ? 'pill pill--error'
              : 'pill pill--idle';
        this.renderMidiHint(status);
        this.refreshInputs();
      }),
    );

    this.host.subscriptions.push(this.host.runtime.webMidi.onInputsChanged(() => this.refreshInputs()));

    this.host.subscriptions.push(this.subscribeAudioFeedback());
    // While a sketch's drums are written, the letters of the computer
    // keyboard strike them, heard as its notes are: see `PAD_KEYS`.
    this.host.runtime.computerKeyboard.strikeThePadsWith({
      inUse: () => !this.host.el.sheetRoll.hidden && this.host.musicDrawn.theDrumsAreWritten(),
      strike: (pad, velocity, atMs) => {
        const drum = DRUM_KIT[pad];
        if (drum === undefined) {
          return;
        }
        if (this.audioFeedbackEnabled) {
          this.host.runtime.drumKit.play(drum.midi, velocity);
        }
        this.host.drawing.drumsDown.push(drum.midi);
        this.host.drawing.lightTheSoundingRows();
        // Written as the drawing shows the drums: as keys, each drum its row.
        this.host.sketchRecording.hearTheDrums({ kind: 'noteOn', atMs, midi: drum.midi, velocity });
      },
      letGo: (pad, atMs) => {
        const drum = DRUM_KIT[pad];
        if (drum === undefined) {
          return;
        }
        // Each letting go is of a drum struck, which put it here.
        this.host.drawing.drumsDown.splice(this.host.drawing.drumsDown.indexOf(drum.midi), 1);
        this.host.drawing.lightTheSoundingRows();
        this.host.sketchRecording.hearTheDrums({ kind: 'noteOff', atMs, midi: drum.midi });
      },
    });
    // Given back as the view goes: the keyboard outlives it, and holding
    // the pads would hold the view and every page it drew.
    this.host.subscriptions.push(() => {
      this.host.runtime.computerKeyboard.strikeThePadsWith(null);
    });
  }

  /**
   * Explains a missing MIDI connection instead of just reporting it.
   *
   * iPadOS matters here: every browser on it is WebKit, and WebKit ships no
   * Web MIDI API, so "unsupported" is the normal state on the device this is
   * most likely to be practised on.
   */
  private renderMidiHint(status: MidiConnectionStatus): void {
    const hint = MIDI_HINTS[status];
    this.host.el.midiHint.textContent = hint ?? '';
    this.host.el.midiHint.hidden = hint === undefined;
  }

  /** Sounds the player's own keys for controllers without built-in audio. */
  private subscribeAudioFeedback(): Unsubscribe {
    const handler = (event: MidiEvent): void => {
      // Before the mute check: the recorder hears everything the keyboard
      // does, and silencing the monitor is not a decision to stop capturing.
      this.host.takesSheet.describeTake();
      // Before the mute check, and not inside it: that the pedal was *heard*
      // is not part of hearing the notes. A reader whose keyboard makes its
      // own sound turns the monitor off - which is the whole point of the
      // setting - and their pedal light then went out for good.
      if (event.type === 'pedal') {
        this.renderPedal(event.down);
      }
      if (!this.audioFeedbackEnabled) {
        return;
      }
      switch (event.type) {
        case 'noteon':
          // Which key it was is nobody's question in rhythm only, and sounded
          // as itself it plays a tune nobody wrote: the press is a hit.
          if (this.host.runtime.controller.keysAreTaps) {
            this.host.runtime.hitSound.play(event.midi, event.velocity);
            return;
          }
          this.host.runtime.pitchPlayer.play(event.midi, event.velocity);
          return;
        case 'noteoff':
          this.host.runtime.pitchPlayer.stop(event.midi);
          return;
        case 'pedal':
          // The dampers of the instrument *we* are sounding, which is a
          // different thing from the light and rightly follows the monitor.
          this.host.runtime.sustain?.setSustain(event.down);
          return;
        default:
          return;
      }
    };
    const fromHardware = this.host.runtime.webMidi.subscribe(handler);
    const fromKeyboard = this.host.runtime.computerKeyboard.subscribe(handler);
    const fromTheScreen = this.host.runtime.screenKeys.subscribe(handler);
    return () => {
      fromHardware();
      fromKeyboard();
      fromTheScreen();
    };
  }

  /**
   * Shows that the pedal was seen, which is half of trusting that it works.
   *
   * Nothing about it may change the layout, because it changes many times a
   * minute and the header it sits in wraps. Two goes at this were not enough:
   * the label used to gain a word when the pedal went down, and then the pill
   * itself was revealed on the first press - each widened the header and
   * dropped the row beneath it, mid-practice.
   *
   * So it is always present and always the same size, from the first paint.
   * The wrap is decided once, when the page loads, and never again; the state
   * is a dot's colour, and the word for it goes to the accessible name where
   * it costs no width. A reader with no pedal sees a dim one, which is true -
   * the app is listening for one and has not heard it.
   */
  private renderPedal(down: boolean): void {
    this.host.el.pedalStatus.dataset['down'] = String(down);
    this.host.el.pedalStatus.setAttribute(
      'aria-label',
      down ? 'Sustain pedal down' : 'Sustain pedal up',
    );
  }

  private refreshInputs(): void {
    const inputs = this.host.runtime.webMidi.inputs();
    const selected = this.host.runtime.webMidi.selectedInputId ?? '';
    this.host.el.midiInput.replaceChildren();
    const all = this.host.doc.createElement('option');
    all.value = '';
    all.textContent = inputs.length === 0 ? 'No devices' : 'All inputs';
    all.selected = selected === '';
    this.host.el.midiInput.append(all);
    for (const input of inputs) {
      const element = this.host.doc.createElement('option');
      element.value = input.id;
      element.textContent = input.name;
      element.selected = input.id === selected;
      this.host.el.midiInput.append(element);
    }
  }

  /**
   * Applies the two input switches, and remembers them.
   *
   * Both were view state and nothing else, so every reload silently turned
   * the computer keyboard back on and the monitor with it. They describe the
   * desk rather than the exercise, which is why they live beside the volumes.
   */
  applyInputSettings(persist: boolean): void {
    this.audioFeedbackEnabled = this.host.el.audioFeedback.checked;
    if (!this.audioFeedbackEnabled) {
      this.host.runtime.pitchPlayer.stopAll();
    }
    if (this.host.el.computerKeyboard.checked) {
      this.host.runtime.computerKeyboard.enable();
    } else {
      this.host.runtime.computerKeyboard.disable();
    }
    if (persist) {
      this.host.runtime.settings.saveAudio({
        ...this.host.runtime.settings.currentAudio,
        audioFeedback: this.host.el.audioFeedback.checked,
        computerKeyboard: this.host.el.computerKeyboard.checked,
      });
    }
  }

  /** Listens to the two switches, the button that connects, and the list of inputs. */
  listen(): void {
    this.host.listen(this.host.el.audioFeedback, 'change', () => {
      this.applyInputSettings(true);
    });

    this.host.listen(this.host.el.computerKeyboard, 'change', () => {
      this.applyInputSettings(true);
    });

    this.host.listen(this.host.el.connectMidi, 'click', () => {
      void this.host.runtime.webMidi.connect();
    });

    this.host.listen(this.host.el.midiInput, 'change', () => {
      const value = this.host.el.midiInput.value;
      this.host.runtime.webMidi.selectInput(value === '' ? null : value);
    });

    if (this.host.el.computerKeyboard.checked) {
      this.host.runtime.computerKeyboard.enable();
    }
  }
}
