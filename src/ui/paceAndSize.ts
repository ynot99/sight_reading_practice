import { FREE_CLICK_STEP_BPM, TEMPO_STEP_PERCENT } from '../application/pace.js';
import { HOLD_MS } from '../shared/holding.js';
import { handsAfterToggling, LEFT_HAND_STAFF, RIGHT_HAND_STAFF, handsPlaying, nextHand } from './handsPlaying.js';
import type { AppView } from './AppView.js';

/**
 * How long the page waits after the last tempo press before re-engraving.
 *
 * Long enough that a run of presses costs one redraw rather than one each,
 * short enough that a single press still looks immediate.
 */
const TEMPO_REDRAW_DELAY_MS = 350;

/**
 * How long a held step button waits before its `count`th step after the
 * first: a hundred and fifty milliseconds, then twelve fewer each time down
 * to thirty, so a tempo a few beats away is easy to land on and one a hundred
 * away is reached in seconds.
 */
function repeatGapMs(count: number): number {
  return Math.max(30, 150 - 12 * (count - 1));
}

/** Note size, in the same steps the slider offers. */
const ZOOM_STEP_PERCENT = 5;

const MIN_ZOOM_PERCENT = 40;

const MAX_ZOOM_PERCENT = 220;

/**
 * What the pace, the note size and the hands ask of the view: the runtime,
 * whose settings they are, their elements, a run played back whose speed the
 * same buttons are, and the page written again where the pace changes it.
 */
export type TheViewOfThePace = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'places'
  | 'reload'
  | 'replay'
  | 'rollPlayback'
  | 'runtime'
  | 'subscriptions'
  | 'syncControlsFromSettings'
>;

/**
 * What a reader changes without leaving the stand: how fast, how big the notes
 * are, and which hands are read - by the buttons of the bar, held to go on
 * stepping, by the switches beside the staves, or by the sliders of the
 * settings - and what is said of each.
 *
 * Kept here is the page still to be written again once the stepping stops, let
 * go of as the view goes.
 */
export class PaceAndSize {
  private readonly host: TheViewOfThePace;
  /** Pending re-engraving after the tempo buttons stop being pressed. */
  private tempoRedraw: ReturnType<typeof setTimeout> | null = null;
  /** Puts the speed in the row or the drawer, as fits now. See `bindNarrowLayout`. */
  placeTheSpeed: () => void = () => {};

  constructor(host: TheViewOfThePace) {
    this.host = host;
  }

  /**
   * Gives the speed control its second home.
   *
   * The transport row holds five buttons on a phone and no more, and the two
   * that go are the ones reached for least often. Moved rather than copied:
   * a second pair of buttons in the drawer would be a second control
   * answering the same question, and they would disagree the moment one of
   * them was wired up wrong.
   */
  private bindNarrowLayout(): void {
    const view = this.host.doc.defaultView;
    if (view === null || typeof view.matchMedia !== 'function') {
      return;
    }
    const narrow = view.matchMedia('(max-width: 560px)');
    // In the row over a replay, however narrow: the drawer goes with the rest
    // of the bar then, and how fast to watch is the replay's own question.
    this.placeTheSpeed = (): void => {
      if (narrow.matches && this.host.replay.replayRoll === null) {
        this.host.el.focusDrawer.prepend(this.host.el.focusSpeed);
      } else {
        this.host.el.focusRow.insertBefore(this.host.el.focusSpeed, this.host.el.focusMetronome);
      }
    };
    const place = (): void => {
      this.placeTheSpeed();
    };
    place();
    narrow.addEventListener('change', place);
    this.host.subscriptions.push(() => narrow.removeEventListener('change', place));
  }

  /**
   * Changes the pace without leaving the stand.
   *
   * The reading moves at once and the run follows when the pressing stops.
   *
   * The page itself no longer moves at all: it is engraved from the score as
   * written, and a printed page states the tempo its writer chose rather than
   * how fast anyone is playing it today. What the run is actually taken at is
   * the transport's to say, and it says it in beats and in per cent.
   *
   * The wait is still worth having. Settling a new tempo rebuilds what the
   * run is judged against and puts the marks and the veil away, and doing
   * that on every press of a held button is churn nobody asked to watch.
   *
   * Generation is seeded, so the notes are the same ones either way.
   */
  private nudgeTempo(deltaPercent: number): void {
    if (this.host.runtime.controller.replay.going) {
      this.host.replay.changeTheReplaySpeed(deltaPercent > 0 ? 1 : -1);
      return;
    }
    // In free play the buttons are the click's tempo: there is no piece being
    // read there to play faster, and nothing to engrave again.
    if (this.host.runtime.controller.freePlay.isTheFrame) {
      this.host.runtime.controller.freePlay.nudgeBpm(deltaPercent > 0 ? FREE_CLICK_STEP_BPM : -FREE_CLICK_STEP_BPM);
      this.host.syncControlsFromSettings();
      return;
    }
    this.host.runtime.controller.nudgeTempoPercent(deltaPercent);
    this.describeTempo();
    this.host.syncControlsFromSettings();

    if (this.tempoRedraw !== null) {
      clearTimeout(this.tempoRedraw);
    }
    this.tempoRedraw = setTimeout(() => {
      this.tempoRedraw = null;
      void this.host.reload(false);
    }, TEMPO_REDRAW_DELAY_MS);
  }

  /**
   * A step button that steps once on a tap and, where `repeats` says so,
   * again and again while it is held - faster the longer it is held, as a
   * clock's buttons go.
   *
   * The click a held finger makes on letting go is the hold's, not one more
   * step.
   */
  private holdToRepeat(button: HTMLButtonElement, step: () => void, repeats: () => boolean): void {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stepped = false;
    const letGo = (): void => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    const again = (count: number): void => {
      timer = setTimeout(
        () => {
          stepped = true;
          step();
          again(count + 1);
        },
        count === 0 ? HOLD_MS : repeatGapMs(count),
      );
    };
    this.host.listen(button, 'pointerdown', () => {
      stepped = false;
      letGo();
      if (repeats()) {
        again(0);
      }
    });
    this.host.listen(button, 'pointerup', letGo);
    this.host.listen(button, 'pointercancel', letGo);
    this.host.listen(button, 'pointerleave', letGo);
    this.host.listen(button, 'click', () => {
      if (stepped) {
        stepped = false;
        return;
      }
      step();
    });
  }

  /**
   * Note size from the stand, in the same steps the slider uses.
   *
   * Re-engraved rather than scaled: the engraver decides how many bars fit a
   * system from the size it is drawing at, so a page merely stretched would
   * be the old layout at the wrong size.
   */
  private nudgeZoom(deltaPercent: number): void {
    const from = Math.round((this.host.runtime.controller.settings.zoom * 100) / ZOOM_STEP_PERCENT) *
      ZOOM_STEP_PERCENT;
    const wanted = Math.min(MAX_ZOOM_PERCENT, Math.max(MIN_ZOOM_PERCENT, from + deltaPercent));
    this.host.runtime.controller.updateSettings({ zoom: wanted / 100 });
    this.host.syncControlsFromSettings();
  }

  describeZoom(): void {
    this.host.el.focusZoom.value = `${Math.round(this.host.runtime.controller.settings.zoom * 100)}%`;
  }

  describeTempo(): void {
    if (this.host.runtime.controller.replay.going) {
      // There is no run to set a tempo for while one is shown again, so the
      // buttons say how fast it is played back.
      this.host.el.focusTempo.value = `${String(Math.round(this.host.rollPlayback.theRollsSpeed() * 100))}%`;
      this.host.el.focusTempo.title = 'How fast the run is played back';
      return;
    }
    if (this.host.runtime.controller.freePlay.isTheFrame) {
      // The beat a minute as a score marks it, a crotchet and its number,
      // which fits where the percentage does: the row may not change size.
      const bpm = this.host.runtime.controller.settings.freePlayBpm;
      // The crotchet drawn rather than typed: the font's own was a speck at
      // the digits' size, and larger it lost its stem. The bpm is said in
      // words in the title.
      const svg = 'http://www.w3.org/2000/svg';
      const note = this.host.doc.createElementNS(svg, 'svg');
      note.setAttribute('class', 'focus-bar__note');
      note.setAttribute('viewBox', '0 0 10 24');
      note.setAttribute('aria-hidden', 'true');
      const head = this.host.doc.createElementNS(svg, 'ellipse');
      head.setAttribute('cx', '4.6');
      head.setAttribute('cy', '19.5');
      head.setAttribute('rx', '4.2');
      head.setAttribute('ry', '3.1');
      head.setAttribute('transform', 'rotate(-22 4.6 19.5)');
      const stem = this.host.doc.createElementNS(svg, 'rect');
      stem.setAttribute('x', '7.4');
      stem.setAttribute('y', '1');
      stem.setAttribute('width', '1.5');
      stem.setAttribute('height', '18');
      note.append(head, stem);
      this.host.el.focusTempo.replaceChildren(note, String(bpm));
      this.host.el.focusTempo.title = `The metronome: ${String(bpm)} bpm`;
      return;
    }
    const percent = this.host.runtime.controller.tempoPercent;
    this.host.el.focusTempo.value = `${percent}%`;
    this.host.el.focusTempo.title = `${this.host.runtime.controller.tempoBpm} bpm`;
  }

  /**
   * Shows which hands are being read, by dimming the one that is not.
   *
   * The control is its own state rather than a label about it, which is what
   * lets one button carry all three answers.
   */
  describeHands(handStaff: number | null): void {
    const readsRight = handStaff === null || handStaff === RIGHT_HAND_STAFF;
    const readsLeft = handStaff === null || handStaff === LEFT_HAND_STAFF;
    this.host.el.focusHandRight.dataset['reading'] = String(readsRight);
    this.host.el.focusHandLeft.dataset['reading'] = String(readsLeft);
    this.host.el.focusHands.setAttribute(
      'aria-label',
      handStaff === null ? 'Both hands' : readsLeft ? 'Left hand only' : 'Right hand only',
    );
    this.showHandSwitches();
  }

  /**
   * The switches beside the staves, which are furniture like the markers.
   *
   * A touch on the music puts the furniture away and brings it back, and
   * these go with the rest of it: they stand in the margin of every system on
   * the page, and a reader who has cleared the page has cleared it.
   */
  showHandSwitches(): void {
    this.host.runtime.renderer.showHands(
      this.host.places.passageMarkersWanted && !this.host.runtime.controller.isAnsweredByName
        ? handsPlaying(this.host.runtime.controller.settings.handStaff)
        : [],
    );
  }

  /** Lets go of the page still to be written again, as the view goes. */
  letGo(): void {
    if (this.tempoRedraw !== null) {
      clearTimeout(this.tempoRedraw);
      this.tempoRedraw = null;
    }
  }

  /** Listens to the buttons of the bar and to the sliders of the settings. */
  listen(): void {
    const { controller } = this.host.runtime;
    this.bindNarrowLayout();

    this.host.listen(this.host.el.focusSmaller, 'click', () => {
      this.nudgeZoom(-ZOOM_STEP_PERCENT);
    });

    this.host.listen(this.host.el.focusBigger, 'click', () => {
      this.nudgeZoom(ZOOM_STEP_PERCENT);
    });

    this.host.listen(this.host.el.focusHands, 'click', () => {
      controller.updateSettings({ handStaff: nextHand(controller.settings.handStaff) });
      this.host.syncControlsFromSettings();
    });

    // Held in free play, they step the click's tempo again and again: a bpm
    // at a time reaches any tempo, and a long way only by holding.
    const repeats = (): boolean => this.host.runtime.controller.freePlay.isTheFrame;

    this.holdToRepeat(this.host.el.focusSlower, () => this.nudgeTempo(-TEMPO_STEP_PERCENT), repeats);

    this.holdToRepeat(this.host.el.focusFaster, () => this.nudgeTempo(TEMPO_STEP_PERCENT), repeats);

    this.host.listen(this.host.el.tempo, 'input', () => {
      this.host.el.tempoValue.value = this.host.el.tempo.value;
    });

    this.host.listen(this.host.el.tempo, 'change', () => {
      controller.setTempoBpm(Number.parseInt(this.host.el.tempo.value, 10));
      // Same seed: identical notes, only the printed tempo mark changes.
      void this.host.reload(false);
    });

    this.host.listen(this.host.el.zoom, 'input', () => {
      this.host.el.zoomValue.value = this.host.el.zoom.value;
    });

    this.host.listen(this.host.el.zoom, 'change', () => {
      // On change, not on input: every step of the slider re-engraves the page.
      controller.updateSettings({ zoom: Number.parseInt(this.host.el.zoom.value, 10) / 100 });
    });
    this.host.subscriptions.push(
      // A switch beside a staff, pressed. The same setting the drawer's
      // button cycles, said as the two halves it is made of.
      this.host.runtime.renderer.onHandToggled((staffNumber) => {
        controller.updateSettings({
          handStaff: handsAfterToggling(controller.settings.handStaff, staffNumber),
        });
        this.host.syncControlsFromSettings();
      }),
    );
  }
}
