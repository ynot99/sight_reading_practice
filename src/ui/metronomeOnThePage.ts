import type { PracticeSettings } from '../application/practiceSettings.js';
import type { RulerMark } from '../application/rhythmRuler.js';
import type { BeatSound } from '../application/ports/IMetronome.js';
import { HOLD_MS } from '../shared/holding.js';
import { CLICK_LABELS, CLICK_WHEN_LABELS } from './clickInWords.js';
import { countOf } from './inWords.js';
import type { AppView } from './AppView.js';

/** What a beat of the click in free play is, in words. */
const BEAT_SOUND_SAID: Readonly<Record<BeatSound, string>> = {
  accent: 'marked',
  beat: 'plain',
  silent: 'left out',
};

/** What a tap on a beat of the click in free play makes it. */
const BEAT_SOUND_NEXT: Readonly<Record<BeatSound, string>> = {
  accent: 'leave it plain',
  beat: 'leave it out',
  silent: 'mark it',
};

/**
 * What the metronome on the page asks of the view: the runtime, whose clock
 * and settings it follows, its elements, its sheet shown, and the controls
 * said again once a setting has changed.
 */
export type TheViewOfTheMetronome = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'sheets'
  | 'syncControlsFromSettings'
>;

/**
 * The metronome as the page shows it: its button, a tap and a hold of which do
 * two things, and what the button says it is set to; the bar of dots the click
 * beats in free play, each lit as it is heard; and the marker carried along
 * the ruler, beat by beat, while a run goes.
 *
 * Kept here are the beats promised and not yet reached, and the frame that
 * lights them: let go of as the view goes, by `letGo`.
 */
export class MetronomeOnThePage {
  private readonly host: TheViewOfTheMetronome;
  /** Beats promised but not yet reached; see {@link runTheBeats}. */
  private beatTimers: ReturnType<typeof setTimeout>[] = [];
  /** The beat of the click in free play last heard, from nought, or `null` while it is not going. */
  private freeBeatHeard: number | null = null;
  /** Beats of the click in free play placed and not yet heard, by when they will be. */
  private beatsComing: { readonly beat: number; readonly atMs: number }[] = [];
  /** The frame that lights them, while any are coming. */
  private beatFrame: number | null = null;

  constructor(host: TheViewOfTheMetronome) {
    this.host = host;
  }

  /**
   * Says what the metronome is set to, on its button.
   *
   * Whether it is on is shown, lit as a switch that is on and dimmed when
   * off, which is the switch at the head of its sheet; when it sounds and on
   * what is said in words. The count-in alone was shown plain, and a reader
   * who had just turned the click on saw a button that did not say so. What a
   * tap and a hold do is said too, a hold being nowhere to be seen.
   */
  describeMetronomeButton(settings: PracticeSettings): void {
    const controller = this.host.runtime.controller;
    if (controller.freePlay.isTheFrame) {
      // Free play has no run for the click to follow, so turning it off and
      // on is starting and stopping it; which of a tap and a hold does that
      // is the reader's one choice for both.
      const going = controller.freePlay.isClicking;
      const beats = settings.freePlayBeats.length;
      const said =
        `Metronome ${going ? 'going' : 'stopped'}, ${String(settings.freePlayBpm)} bpm, ` +
        `${String(beats)} ${beats === 1 ? 'beat' : 'beats'} a bar.`;
      const turn = going ? 'stop it' : 'start it';
      const label =
        settings.metronomeTap === 'opens-its-sheet'
          ? `${said} Tap for its settings, hold to ${turn}.`
          : `${said} Tap to ${turn}, hold for its settings.`;
      this.host.el.focusMetronome.dataset['click'] = going ? 'on' : 'off';
      this.host.el.focusMetronome.title = label;
      this.host.el.focusMetronome.setAttribute('aria-label', label);
      this.host.el.metronomeOn.setAttribute('aria-checked', String(going));
      return;
    }
    const on = settings.clickOn;
    const set = on
      ? `Metronome: ${CLICK_WHEN_LABELS[settings.clickWhen].toLowerCase()}, ` +
        `${CLICK_LABELS[settings.clickPattern].toLowerCase()}.`
      : 'Metronome off.';
    const turn = on ? 'turn it off' : 'turn it on';
    const label =
      settings.metronomeTap === 'opens-its-sheet'
        ? `${set} Tap for its settings, hold to ${turn}.`
        : `${set} Tap to ${turn}, hold for its settings.`;
    this.host.el.focusMetronome.dataset['click'] = on ? 'on' : 'off';
    this.host.el.focusMetronome.title = label;
    this.host.el.focusMetronome.setAttribute('aria-label', label);
    this.host.el.metronomeOn.setAttribute('aria-checked', String(on));
  }

  /**
   * The metronome's button has two answers, opening everything about the
   * click and turning it off and on: a tap gives the one the reader chose in
   * its sheet, opening it unless they chose otherwise, and holding it gives
   * the other. The switch at the top of the sheet turns it off and on as well,
   * and says what it does by being a switch.
   *
   * Opening the sheet is the answer a tap gives first because it can be found:
   * nothing on a button says it can be held. A right click is a hold, there
   * being no finger to hold on a desk; and the click a held finger makes on
   * letting go is the hold's, not a tap. What the click is set to stays where
   * it was while it is off, for when it is turned on again.
   */
  private bindTheMetronomeButton(): void {
    const controller = this.host.runtime.controller;
    const button = this.host.el.focusMetronome;
    const openTheSheet = (): void => {
      this.host.syncControlsFromSettings();
      this.host.sheets.showTheSheet(this.host.el.sheetMetronome);
    };
    // In free play there is no run for the click to follow, so turning it
    // off and on is starting and stopping it - from the button and from the
    // switch at the head of its sheet alike.
    const turnItOffOrOn = (): void => {
      if (controller.freePlay.isTheFrame) {
        controller.freePlay.click(!controller.freePlay.isClicking);
      } else {
        controller.updateSettings({ clickOn: !controller.settings.clickOn });
      }
      this.host.syncControlsFromSettings();
    };
    const tapped = (): void => {
      if (controller.settings.metronomeTap === 'opens-its-sheet') {
        openTheSheet();
      } else {
        turnItOffOrOn();
      }
    };
    const held = (): void => {
      if (controller.settings.metronomeTap === 'opens-its-sheet') {
        turnItOffOrOn();
      } else {
        openTheSheet();
      }
    };
    let holding: ReturnType<typeof setTimeout> | null = null;
    let wasHeld = false;
    const letGo = (): void => {
      if (holding !== null) {
        clearTimeout(holding);
        holding = null;
      }
    };
    this.host.listen(button, 'pointerdown', () => {
      wasHeld = false;
      letGo();
      holding = setTimeout(() => {
        holding = null;
        wasHeld = true;
        held();
      }, HOLD_MS);
    });
    this.host.listen(button, 'pointerup', letGo);
    this.host.listen(button, 'pointercancel', letGo);
    this.host.listen(button, 'pointerleave', letGo);
    this.host.listen(button, 'contextmenu', (event) => {
      event.preventDefault();
      letGo();
      if (!wasHeld) {
        wasHeld = true;
        held();
      }
    });
    this.host.listen(button, 'click', () => {
      if (wasHeld) {
        wasHeld = false;
        return;
      }
      tapped();
    });
    this.host.listen(this.host.el.metronomeOn, 'click', turnItOffOrOn);

    this.host.listen(this.host.el.freeBeatsFewer, 'click', () => {
      controller.freePlay.changeTheBeats(-1);
      this.host.syncControlsFromSettings();
    });
    this.host.listen(this.host.el.freeBeatsMore, 'click', () => {
      controller.freePlay.changeTheBeats(1);
      this.host.syncControlsFromSettings();
    });
    // On the finger going down, which is the moment the beat is meant: a
    // click arrives on letting go, as much later as the finger rested. A
    // click with no pointer behind it is the keyboard's, and counts.
    const tapTheTempo = (): void => {
      if (controller.freePlay.tapTheTempo() !== null) {
        this.host.syncControlsFromSettings();
      }
    };
    this.host.listen(this.host.el.freeTap, 'pointerdown', tapTheTempo);
    this.host.listen(this.host.el.freeFromScore, 'click', () => {
      controller.freePlay.takeTheClickFromThePiece();
      this.host.syncControlsFromSettings();
    });
    this.host.listen(this.host.el.freeTap, 'click', (event) => {
      if (event.detail === 0) {
        tapTheTempo();
      }
    });
    // One listener for the row rather than one a dot: the dots are drawn
    // again whenever the bar changes, and a listener each would outlive them.
    this.host.listen(this.host.el.freeBeatsDots, 'click', (event) => {
      const dot = (event.target as Element | null)?.closest<HTMLElement>('.free-beats__dot');
      const index = Number(dot?.dataset['index']);
      if (dot === null || dot === undefined || !Number.isInteger(index)) {
        return;
      }
      controller.freePlay.turnTheBeat(index);
      this.host.syncControlsFromSettings();
    });
  }

  /**
   * A beat of the click in free play placed, to be heard at a moment: its dot
   * lit on the frame it is heard, as on a metronome's own face. None, and the
   * click has stopped: the dots are put out at once.
   */
  waitForTheFreeBeat(beat: number | null, atMs: number): void {
    if (beat === null) {
      this.beatsComing = [];
      this.lightTheHeardBeat(null);
      return;
    }
    this.beatsComing.push({ beat, atMs });
    this.lightTheBeatsOnTime();
  }

  /**
   * Lights each beat of the click in free play on the first frame at or
   * after the moment it is heard, a frame at a time while any are coming.
   */
  private lightTheBeatsOnTime(): void {
    const view = this.host.doc.defaultView;
    if (this.beatFrame !== null || view === null || typeof view.requestAnimationFrame !== 'function') {
      return;
    }
    const frame = (): void => {
      this.beatFrame = null;
      const now = this.host.runtime.clock.now();
      let heard: number | null = null;
      while ((this.beatsComing[0]?.atMs ?? Number.POSITIVE_INFINITY) <= now) {
        heard = this.beatsComing.shift()?.beat ?? heard;
      }
      if (heard !== null) {
        this.lightTheHeardBeat(heard);
      }
      if (this.beatsComing.length > 0) {
        this.beatFrame = view.requestAnimationFrame(frame);
      }
    };
    this.beatFrame = view.requestAnimationFrame(frame);
  }

  /** Lights one beat's dot and puts the others out, or puts them all out. */
  private lightTheHeardBeat(beat: number | null): void {
    this.freeBeatHeard = beat;
    for (const dot of this.host.el.freeBeatsDots.querySelectorAll<HTMLElement>('.free-beats__dot')) {
      dot.dataset['now'] = String(Number(dot.dataset['index']) === beat);
    }
  }

  /**
   * The bar the click beats in free play, a dot a beat, each saying what it
   * is and what a tap makes it; and beside it what the click would take from
   * the score on the page, said before it is pressed.
   */
  describeTheFreeBeats(settings: PracticeSettings): void {
    const fromThePiece = this.host.runtime.controller.freePlay.clickOfThePiece();
    this.host.el.freeFromScore.title =
      fromThePiece === null
        ? 'Beat as the score on the page does'
        : `Beat as the score on the page does: ${countOf(fromThePiece.beats.length, 'beat')} a bar at ${String(fromThePiece.bpm)}`;
    this.host.el.freeFromScore.setAttribute('aria-label', this.host.el.freeFromScore.title);
    const beats = settings.freePlayBeats;
    const heard = this.freeBeatHeard;
    this.host.el.freeBeatsCount.value = String(beats.length);
    this.host.el.freeBeatsDots.replaceChildren(
      ...beats.map((sound, index) => {
        const dot = this.host.doc.createElement('button');
        dot.type = 'button';
        dot.className = 'free-beats__dot';
        dot.dataset['index'] = String(index);
        dot.dataset['sound'] = sound;
        dot.dataset['now'] = String(index === heard);
        const said = `Beat ${String(index + 1)}: ${BEAT_SOUND_SAID[sound]}. Tap to ${BEAT_SOUND_NEXT[sound]}.`;
        dot.title = said;
        dot.setAttribute('aria-label', said);
        return dot;
      }),
    );
  }

  /**
   * Moves the marker along the ruler, beat by beat.
   *
   * The moments come from the run, which knows where the beats are and when
   * each of them falls; the timing is the view's, because the application
   * layer has no timer and should not grow one. In a mode that waits, this
   * is the only thing that moves between the reader's entries - which is
   * exactly the stretch a reader loses count in.
   *
   * Each announcement replaces the last: a new press is a new answer about
   * where the music is, and the beats promised from the old one were
   * promises about a moment that has been overtaken.
   */
  runTheBeats(
    beats: readonly { readonly mark: RulerMark; readonly atMs: number }[],
  ): void {
    this.forgetTheBeats();
    const now = this.host.runtime.clock.now();
    for (const beat of beats) {
      const wait = Math.max(0, beat.atMs - now);
      this.beatTimers.push(
        setTimeout(() => {
          this.host.runtime.renderer.showBeat(beat.mark);
        }, wait),
      );
    }
  }

  /** Stops the beats that have not happened, and takes the marker off. */
  forgetTheBeats(): void {
    for (const timer of this.beatTimers) {
      clearTimeout(timer);
    }
    this.beatTimers = [];
    this.host.runtime.renderer.showBeat(null);
  }

  /** Lets go of every beat promised and of the frame that lights them, as the view goes. */
  letGo(): void {
    this.forgetTheBeats();
    if (this.beatFrame !== null) {
      this.host.doc.defaultView?.cancelAnimationFrame(this.beatFrame);
      this.beatFrame = null;
    }
  }

  /** Listens to its button and to its sheet being shut. */
  listen(): void {
    this.bindTheMetronomeButton();

    this.host.listen(this.host.el.metronomeClose, 'click', () => {
      this.host.el.sheetMetronome.hidden = true;
    });
  }
}
