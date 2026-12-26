import { KEYS_SHOWN, type KeysShown } from '../application/practiceSettings.js';
import {
  drawTheKeyboard,
  keepInView,
  lightTheKeys,
  scrollToShow,
  type KeyLight,
  type KeyPlace,
  type ReplayKeyboard,
} from './replayKeys.js';
import { pedalHeldUntil } from '../domain/model/Exercise.js';
import { expectedFor, theStavesHoldingTheKeysAt } from '../domain/timeline/Timeline.js';
import { LEFT_HAND_STAFF } from './handsPlaying.js';
import type { AppView } from './AppView.js';

/** What the keyboard's button says each of its answers is. */
const KEYS_SHOWN_SAID: Readonly<Record<KeysShown, string>> = {
  'falling-notes': 'Falling notes and keyboard',
  keys: 'Keyboard only',
  none: 'The score only',
};

/**
 * What the keys under the page ask of the view: the runtime, their elements,
 * and what else is shown over them - a run played back, a recording watched,
 * the notes falling.
 */
export type TheViewOfTheKeysOnThePage = Pick<
  AppView,
  | 'chordsBeside'
  | 'doc'
  | 'el'
  | 'fallingLane'
  | 'listen'
  | 'replay'
  | 'runtime'
  | 'subscriptions'
  | 'syncControlsFromSettings'
  | 'takesSheet'
>;

/**
 * The keys drawn under the page: shown where something needs them and hidden
 * otherwise, with the slider and the pedal beside them; pressed on the screen
 * in free play and lit as it is heard; and lit as the music played back strikes
 * them.
 */
export class KeysOnThePage {
  private readonly host: TheViewOfTheKeysOnThePage;
  /** The keys drawn, from the first time they are wanted: see `replayKeyboard`. */
  private keyboardDrawn: ReplayKeyboard | null = null;
  /** Where each key stands along the row, until the row changes size. */
  keyPlaces: ReadonlyMap<number, KeyPlace> | null = null;
  /**
   * Whether the keys are wider than their screen, so a finger sliding along
   * them moves the row rather than playing. Taken as so until measured, which
   * is how the keys behaved before a slide could play.
   */
  private keysScroll = true;
  /** Whether the keys on the screen were free play's, when last shown: see `applyKeyboardVisibility`. */
  private keysWereInFreePlay = false;

  constructor(host: TheViewOfTheKeysOnThePage) {
    this.host = host;
  }

  /** The keys, drawn the first time they are wanted: the page is there by then. */
  get replayKeyboard(): ReplayKeyboard {
    this.keyboardDrawn ??= drawTheKeyboard(this.host.el.replayKeys);
    return this.keyboardDrawn;
  }

  /** Puts every key out, and the pedal up. */
  putOut(): void {
    lightTheKeys(this.replayKeyboard, new Map(), false);
  }

  /** Scrolls the keys, where they are wider than the screen, to stand with one in the middle. */
  standAt(midi: number): void {
    const scrolled = scrollToShow(this.replayKeyboard, midi);
    if (scrolled !== null) {
      this.replayKeyboard.scroller.scrollLeft = scrolled;
    }
  }

  /**
   * The keyboard docked under the page and the notes falling onto it, as the
   * music and the reader's choice have them now.
   *
   * Up while a run is shown again or the music is played back, as much of it
   * as the reader has asked for, and put out when neither is going. Worked
   * out from the controller every time, never from what the page last said,
   * so whatever ends a performance takes the keyboard away the next time the
   * page is brought up to date - not only Stop and the music's own end.
   */
  applyKeyboardVisibility(): void {
    const controller = this.host.runtime.controller;
    const shows = controller.settings.keysShown;
    const show = shows !== 'none';
    // What is over the page now, and what a press brings: the button goes
    // round three, and a picture of three is not enough to say which comes
    // next.
    const next = KEYS_SHOWN[(KEYS_SHOWN.indexOf(shows) + 1) % KEYS_SHOWN.length] ?? 'falling-notes';
    const title = `${KEYS_SHOWN_SAID[shows]}. Press for ${KEYS_SHOWN_SAID[next].toLowerCase()}.`;
    this.host.el.focusKeyboard.dataset['shows'] = shows;
    this.host.el.focusKeyboard.title = title;
    this.host.el.focusKeyboard.setAttribute('aria-label', title);
    this.host.el.replayKeys.dataset['shows'] = shows;
    this.describeThePedalToggle();

    const inReplay = this.host.replay.replayRoll !== null;
    const inPlayback = controller.isListening || controller.isListeningPaused;
    const inFreePlay = this.inFreePlay;
    const active = inReplay || inPlayback || inFreePlay || this.host.takesSheet.takeOnTheKeys !== null;
    // Said on the page for the stylesheet, which lifts the bar over the keys.
    if (inPlayback) {
      this.host.doc.body.dataset['listening'] = 'true';
    } else {
      delete this.host.doc.body.dataset['listening'];
    }
    this.host.el.listenOnKeys.hidden = !inPlayback;
    // And which, in free play, puts away what there is nothing to do with:
    // no run to start or rewind, and nothing to repeat or play faster.
    if (inFreePlay) {
      this.host.doc.body.dataset['freePlay'] = 'true';
    } else {
      delete this.host.doc.body.dataset['freePlay'];
    }
    if (!active) {
      lightTheKeys(this.replayKeyboard, new Map(), false);
    }
    if (!inFreePlay) {
      this.host.el.freeChord.hidden = true;
    }
    // A key held on the screen as free play ended is let go of with it - as
    // it ends, and only then: asked whenever this is, the key Tap holds was
    // let go of as the run its press began came in, its note cut short.
    if (this.keysWereInFreePlay && !inFreePlay) {
      this.host.runtime.screenKeys.releaseAll();
    }
    this.keysWereInFreePlay = inFreePlay;
    if (!active || shows !== 'falling-notes') {
      // Nothing is falling, and the picture of what was is let go of with
      // the memory it holds - the height of the screen of it. Painting sizes
      // it again.
      this.replayKeyboard.lane.width = 0;
      this.replayKeyboard.pedalLane.width = 0;
    }
    if (!controller.settings.pedalFalls) {
      this.replayKeyboard.pedalLane.width = 0;
    }

    if (active && show) {
      this.host.el.replayKeys.hidden = false;
      delete this.host.doc.body.dataset['keysHidden'];
    } else if (active && !show) {
      this.host.el.replayKeys.hidden = true;
      this.host.doc.body.dataset['keysHidden'] = 'true';
    } else {
      this.host.el.replayKeys.hidden = true;
      delete this.host.doc.body.dataset['keysHidden'];
    }
    this.host.fallingLane.sayWhetherNotesFall();
    this.placeTheSlider();
    this.host.fallingLane.letTheNotesFall();
  }

  /**
   * Plays the keys drawn on the screen, where the reader plays freely.
   *
   * Each finger or the pointer is on one key at a time, from going down on
   * it to coming up. Slid along the keys it plays each one it comes to and
   * lets go of the one it left - the mouse always, a finger only where the
   * whole keyboard is on the screen. Where the row is wider than the screen
   * a finger's slide moves the row along instead, and the key it went down
   * on is let go of as the slide begins, the browser cancelling it. Anywhere
   * else the keys only show what is played, and touching them does nothing.
   */
  private bindTheKeysOnTheScreen(): void {
    const keys = this.host.runtime.screenKeys;
    const row = this.replayKeyboard.row;
    const fingers = new Map<number, { readonly midi: number | null; readonly slides: boolean }>();
    const keyAt = (under: Element | null): number | null => {
      const key = under?.closest<HTMLElement>('[data-midi]') ?? null;
      const midi = Number(key?.dataset['midi']);
      return key !== null && row.contains(key) && Number.isInteger(midi) ? midi : null;
    };
    // A key one finger has left may still be under another.
    const leave = (midi: number | null): void => {
      if (midi !== null && ![...fingers.values()].some((finger) => finger.midi === midi)) {
        keys.release(midi);
      }
    };
    this.host.listen(row, 'pointerdown', (event) => {
      if (!(event instanceof PointerEvent) || !this.inFreePlay) {
        return;
      }
      const midi = keyAt(event.target instanceof Element ? event.target : null);
      if (midi === null) {
        return;
      }
      fingers.set(event.pointerId, { midi, slides: event.pointerType === 'mouse' || !this.keysScroll });
      keys.press(midi);
    });
    this.host.listen(this.host.doc, 'pointermove', (event) => {
      const finger = event instanceof PointerEvent ? fingers.get(event.pointerId) : undefined;
      if (!(event instanceof PointerEvent) || finger === undefined || !finger.slides || !this.inFreePlay) {
        return;
      }
      // Asked of the point and not of the event: a finger's events keep
      // going to the key it went down on, wherever it has slid since.
      const midi = keyAt(this.host.doc.elementFromPoint(event.clientX, event.clientY));
      if (midi === finger.midi) {
        return;
      }
      fingers.set(event.pointerId, { midi, slides: true });
      leave(finger.midi);
      if (midi !== null) {
        keys.press(midi);
      }
    });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      this.host.listen(this.host.doc, type, (event) => {
        const finger = event instanceof PointerEvent ? fingers.get(event.pointerId) : undefined;
        if (!(event instanceof PointerEvent) || finger === undefined) {
          return;
        }
        fingers.delete(event.pointerId);
        leave(finger.midi);
      });
    }
  }

  /**
   * Says whether the slider through a take, a run shown again or a
   * performance stands under the keys, as the switch under the pedal's mark has it - and always where
   * the keys are put away, there being nowhere else to reach it from then.
   */
  private placeTheSlider(): void {
    const settings = this.host.runtime.controller.settings;
    const toggle = this.replayKeyboard.sliderToggle;
    const said = settings.sliderShown ? 'Hide the slider' : 'Show the slider under the keys';
    toggle.setAttribute('aria-pressed', String(settings.sliderShown));
    toggle.title = said;
    toggle.setAttribute('aria-label', said);
    const controller = this.host.runtime.controller;
    if (
      this.host.takesSheet.takeOnTheKeys === null &&
      this.host.replay.replayRoll === null &&
      !controller.isListening &&
      !controller.isListeningPaused
    ) {
      delete this.host.doc.body.dataset['slider'];
      return;
    }
    // Put away, it stays away with the keys put away too, so the score can
    // be all there is; the keyboard brought back brings its switch.
    this.host.doc.body.dataset['slider'] = settings.sliderShown ? 'shown' : 'put-away';
  }

  /**
   * Whether the reader is playing freely: the frame chosen, and nothing else
   * using the keyboard - a run shown again or a performance - which, started
   * from another frame, is still going.
   */
  get inFreePlay(): boolean {
    const controller = this.host.runtime.controller;
    return (
      controller.freePlay.isTheFrame &&
      this.host.replay.replayRoll === null &&
      this.host.takesSheet.takeOnTheKeys === null &&
      !controller.isListening &&
      !controller.isListeningPaused
    );
  }

  /** Lights the keys down in free play, and the pedal, as heard: nobody judged them. */
  lightTheFreePlay(): void {
    const controller = this.host.runtime.controller;
    // And the chord they make, while they make one, where it is asked for.
    // Only here: during a run the name would be the score read out for the
    // reader.
    const named = controller.settings.circleNamesTheChord;
    const chord = named ? controller.freePlay.chord : null;
    this.host.el.freeChord.textContent = chord ?? '';
    this.host.el.freeChord.hidden = chord === null;
    this.host.chordsBeside.showWhetherTheChordIsNamed();
    const down = controller.freePlay.keysDown;
    lightTheKeys(
      this.replayKeyboard,
      new Map<number, KeyLight>(down.map((midi) => [midi, 'heard'])),
      controller.freePlay.pedalDown,
    );
    if (down.length > 0) {
      keepInView(this.replayKeyboard, Math.min(...down));
    }
  }

  /**
   * A key or the pedal went down or came up in free play: lights what is
   * down now, and sets the notes rising if they were standing still.
   */
  showTheFreePlay(): void {
    if (!this.inFreePlay) {
      return;
    }
    this.lightTheFreePlay();
    this.host.fallingLane.sayWhetherNotesFall();
    this.host.fallingLane.letTheNotesFall();
  }

  /**
   * Says on the pedal's mark whether the pedal falls onto it, and what a
   * press of it does - dimmed, with the reason, where nothing falls at all.
   */
  private describeThePedalToggle(): void {
    const settings = this.host.runtime.controller.settings;
    const toggle = this.replayKeyboard.pedalToggle;
    const falls = settings.pedalFalls;
    toggle.dataset['falls'] = String(falls);
    toggle.setAttribute('aria-pressed', String(falls));
    const said = falls ? 'The pedal falls onto its mark. Press to hide it.' : 'The pedal is hidden. Press to let it fall.';
    if (settings.keysShown === 'falling-notes') {
      delete toggle.dataset['idle'];
      toggle.title = said;
    } else {
      // Not refused: what it is set to is kept for when the notes fall again.
      toggle.dataset['idle'] = 'true';
      toggle.title = `${said} Nothing falls while the keyboard is shown alone.`;
    }
    toggle.setAttribute('aria-label', toggle.title);
  }

  /**
   * Tells the stylesheet how tall the transport bar is, whenever that changes.
   *
   * The bar is fixed to the foot of the window and out of the flow. Its height
   * depends on the width, since on a narrow screen the pills join it as rows,
   * and on whether the drawer is open, so the stylesheet has no way to know
   * it. What stands over the page keeps clear of the bar by this number. The
   * position is still the stylesheet's to work out; only the height is told.
   */
  private sayHowTallTheBarIs(): void {
    const view = this.host.doc.defaultView;
    if (view === null || typeof view.ResizeObserver !== 'function') {
      return;
    }
    const watch = new view.ResizeObserver(() => {
      this.host.doc.documentElement.style.setProperty(
        '--focus-bar-height',
        `${String(this.host.el.focusBar.offsetHeight)}px`,
      );
    });
    watch.observe(this.host.el.focusBar);
    this.host.subscriptions.push(() => {
      watch.disconnect();
    });
  }

  /**
   * Says whether the keys are wider than their screen, each time either
   * changes size: the browser has to be told before a finger lands whether a
   * slide along the keys plays them or moves the row, and only the laid-out
   * page knows whether there is anywhere to move it.
   */
  private sayWhetherTheKeysScroll(): void {
    const view = this.host.doc.defaultView;
    if (view === null || typeof view.ResizeObserver !== 'function') {
      return;
    }
    const { scroller, row } = this.replayKeyboard;
    const watch = new view.ResizeObserver(() => {
      this.keysScroll = scroller.scrollWidth > scroller.clientWidth;
      row.dataset['scrolls'] = String(this.keysScroll);
    });
    watch.observe(scroller);
    watch.observe(row);
    this.host.subscriptions.push(() => {
      watch.disconnect();
    });
  }

  /**
   * Asks the keys where they stand again when the row changes size: shown,
   * hidden, or a screen turned on its side.
   */
  private measureTheKeysAgainWhenTheyMove(): void {
    const view = this.host.doc.defaultView;
    if (view === null || typeof view.ResizeObserver !== 'function') {
      return;
    }
    const watch = new view.ResizeObserver(() => {
      this.keyPlaces = null;
    });
    watch.observe(this.replayKeyboard.row);
    this.host.subscriptions.push(() => {
      watch.disconnect();
    });
  }

  /**
   * Lights the keys held down at this step of the playback, and scrolls the
   * ones struck there into view if needed.
   *
   * Every key the music holds, not only the step's own: a bass note under a
   * moving melody is down the whole time, and lit with the step's notes alone
   * it went dark at the melody's next note. Asked again at each step rather
   * than timed out, so the keys keep to the player's clock and a pause has
   * nothing to cancel. A note that ends between two steps - a staccato, a voice
   * falling silent - goes dark at the next step rather than at its own end.
   */
  showThePlaybackKeys(stepIndex: number): void {
    const controller = this.host.runtime.controller;
    const timeline = controller.currentTimeline;
    const step = timeline?.at(stepIndex) ?? null;
    if (timeline === null || step === null) {
      return;
    }
    const hand = controller.settings.handStaff;
    const held = theStavesHoldingTheKeysAt(timeline, step.onsetTicks, hand);
    const pedalDown = pedalHeldUntil(timeline.exercise, step.onsetTicks) !== null;
    // As heard: the machine is playing, and nobody's press was judged - a key
    // only the left hand holds in that hand's ink, as its notes fall.
    lightTheKeys(
      this.replayKeyboard,
      new Map<number, KeyLight>(
        [...held].map(([midi, staves]) => [
          midi,
          staves.size === 1 && staves.has(LEFT_HAND_STAFF) ? 'heard-left' : 'heard',
        ]),
      ),
      pedalDown,
    );

    const struck = expectedFor(step, hand);
    if (struck.length > 0) {
      keepInView(this.replayKeyboard, Math.min(...struck));
    }
  }

  /** Listens to the keys and to the two buttons over them, and watches how wide they and the bar are. */
  listen(): void {
    const { controller } = this.host.runtime;
    this.host.listen(this.host.el.focusKeyboard, 'click', () => {
      // On round the three, in the order they are listed.
      const at = KEYS_SHOWN.indexOf(controller.settings.keysShown);
      controller.updateSettings({ keysShown: KEYS_SHOWN[(at + 1) % KEYS_SHOWN.length] ?? 'falling-notes' });
      this.host.syncControlsFromSettings();
    });

    // Hidden at once, the column being let go of; let fall again, it is
    // painted with the next frame of music, as the notes are.
    this.host.listen(this.replayKeyboard.pedalToggle, 'click', () => {
      controller.updateSettings({ pedalFalls: !controller.settings.pedalFalls });
      this.host.syncControlsFromSettings();
    });

    this.bindTheKeysOnTheScreen();

    this.host.listen(this.replayKeyboard.sliderToggle, 'click', () => {
      controller.updateSettings({ sliderShown: !controller.settings.sliderShown });
      this.host.syncControlsFromSettings();
    });

    this.measureTheKeysAgainWhenTheyMove();

    this.sayWhetherTheKeysScroll();

    this.sayHowTallTheBarIs();
  }
}
