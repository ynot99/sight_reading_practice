import type { SessionStatus } from '../application/session/SessionState.js';
import { sayWhetherIdle } from './dom.js';
import { PAUSE_ICON, PLAY_ICON } from './icons.js';
import type { AppView } from './AppView.js';

/**
 * How often the waiting bar is drained.
 *
 * Ten times a second, which is smooth enough to watch fall and cheap enough
 * to be doing while somebody plays. The moment is read off the clock rather
 * than counted in ticks, so a late one loses nothing.
 */
const SURVIVAL_TICK_MS = 100;

/**
 * What the transport row asks of the view: the runtime, whose controller runs,
 * the page kept back for a look before a run, and everything else that may be
 * going and has to be stopped with it.
 */
export type TheViewOfTheTransport = Pick<
  AppView,
  | 'doc'
  | 'drawer'
  | 'el'
  | 'keysOnThePage'
  | 'listen'
  | 'listening'
  | 'metronomeOnThePage'
  | 'places'
  | 'replay'
  | 'result'
  | 'runtime'
  | 'scorePage'
  | 'todaysPractice'
>;

/**
 * The run, from the row it is driven by: started after the look the reader asked
 * for, held, read again, taken back to the top, stopped with whatever else is
 * going; the buttons that say which of those they would do; and the interface
 * taken away while there is music to attend to.
 *
 * Kept here are the look being counted down and the timer that drains the bar
 * of a run that waits: let go of as the view goes.
 */
export class TransportRow {
  private readonly host: TheViewOfTheTransport;
  private previewTimer: ReturnType<typeof setInterval> | null = null;
  private survivalTick: ReturnType<typeof setInterval> | null = null;

  constructor(host: TheViewOfTheTransport) {
    this.host = host;
  }

  /**
   * Puts where a run would begin back at the top.
   *
   * A place can be set anywhere by holding a finger on a bar, so the way back
   * must not be "find bar one and hold a finger on that". Lifted out of its
   * button because the key that stops a run does this when there is no run to
   * stop, and two copies of it would drift.
   */
  rewindToTheStart(): void {
    const { controller } = this.host.runtime;
    if (this.isPlaying) {
      controller.stop();
    }
    controller.beginAtTheStart();
    // The place is gone, so no bar is standing ready to open a passage.
    this.host.places.placedOnBar = null;
    controller.cursorToStart();
    this.host.places.showPassageMarkers();
  }

  /**
   * Start, pause or resume, depending on where the run is.
   *
   * Shared by the pill and the space bar, so the two can never disagree about
   * what pressing "play" means.
   */
  togglePlayback(): void {
    const { controller } = this.host.runtime;
    // Answered with the buttons above the music: nothing here to begin, and
    // nor the look before a run, which would count down to nothing.
    if (controller.isAnsweredByName) {
      return;
    }
    // A run being shown again has the transport until it is stopped.
    if (controller.replay.going) {
      this.host.replay.toggleTheReplay();
      return;
    }
    // His: Start replaces playback. In the listening frame there is no
    // session to ask about - the performance is the run - so the one button
    // hands over to the one that has always driven it.
    if (controller.machinePlays) {
      void this.host.listening.toggleListening();
      return;
    }
    const status = controller.session?.status;

    if (status === 'running' || status === 'counting-in') {
      controller.pause();
      return;
    }
    if (status === 'paused') {
      controller.resume();
      return;
    }
    this.beginRun();
  }

  /**
   * Starts a run, after the look if one was asked for.
   *
   * The wait lives here rather than in the session for the same reason the
   * repeat does: the application layer has no timer, and a phase that only
   * shows a number and then gets out of the way is a view's business.
   */
  private beginRun(): void {
    this.host.result.showVerdict(false);
    this.cancelPreview();
    this.host.runtime.controller.turnThePageUp();
    this.host.scorePage.applyScoreCover();

    const seconds = this.host.runtime.controller.lookSeconds;
    if (seconds <= 0) {
      this.host.runtime.controller.start();
      return;
    }

    let left = seconds;
    const show = (): void => {
      this.host.scorePage.showCount(left);
    };
    show();
    this.previewTimer = setInterval(() => {
      left -= 1;
      if (left > 0) {
        show();
        return;
      }
      this.cancelPreview();
      this.host.runtime.controller.start();
    }, 1000);
    // After the timer exists, not before: the look is what makes this a
    // playing state and there is no session to read it off, so asking any
    // earlier gets the answer for a page with nothing happening on it. Stop
    // is asked the same question and for the same reason - it is how the
    // reader says they have seen enough, and a phase they cannot leave is a
    // trap.
    this.applyPlayingChrome();
    this.host.listening.describeStopping();
  }

  /**
   * Reads it again from the top, in one press.
   *
   * Which is stop and then start, and deliberately nothing cleverer: the
   * same place, the same look, the same count-in the reader gets by pressing
   * the two buttons themselves. What it saves is the two presses - and a
   * passage gone wrong in its second bar is a passage to begin again rather
   * than one to sit through to the end.
   *
   * Rewind is left alone. That one puts the *place* back to the top and is
   * for between runs; this one begins the reading that is already going.
   * They are near enough to look like one button and far enough apart that
   * making them one would lose one of the two.
   */
  private replayRun(): void {
    // Over a replay, the replay again: a run begun here would take the page
    // from under the one being watched.
    if (this.host.replay.replayRoll !== null) {
      this.host.replay.replayFromTheTop();
      return;
    }
    this.stopEverything();
    this.beginRun();
  }

  /**
   * Stops whatever is going: a run, a look, a performance.
   *
   * One button for all three, because from where the reader is sitting there
   * is only one thing happening and Stop is what ends it. Wired to the
   * session alone it did nothing at all during a look or a performance -
   * neither of which *is* a session - and in fullscreen, where Stop is one of
   * the two buttons left on the page, that made the look a phase with no way
   * out. The desk's Stop knew about the look; the one beside the music did
   * not, which is exactly the wrong way round.
   */
  stopEverything(): void {
    const controller = this.host.runtime.controller;
    this.host.listening.callOffGoingOn();
    this.host.metronomeOnThePage.forgetTheBeats();
    this.cancelPreview();
    this.host.replay.endTheReplay();
    controller.stop();
    // A performance ends too, whichever frame Stop was pressed in - and this
    // is a no-op where there is none, which is cheaper than a branch that
    // has to be kept in step with what Stop already did.
    controller.stopListening();
    this.host.listening.showThePerformance();
  }

  /** Ends a look in progress: it ran out, or the reader stopped it or began to play. */
  cancelPreview(): void {
    if (this.previewTimer === null) {
      return;
    }
    clearInterval(this.previewTimer);
    this.previewTimer = null;
    // Whether the look ran out or the reader cut it short, the number it was
    // counting has nothing left to say.
    this.host.scorePage.showCount(null);
    this.updateButtons(this.host.runtime.controller.session?.status ?? 'idle');
  }

  /**
   * Keeps the waiting bar falling, or stops it.
   *
   * The page owns the timer because the application layer owns none - the
   * whole practice loop runs headlessly on a manual clock, and a mode that
   * waits for the reader has nothing of its own to measure time with.
   */
  keepDrainingWhileWaiting(running: boolean): void {
    const wanted =
      running &&
      this.host.runtime.controller.survival.runs &&
      !this.host.runtime.controller.survival.keepsTime;
    if (!wanted) {
      if (this.survivalTick !== null) {
        clearInterval(this.survivalTick);
        this.survivalTick = null;
      }
      return;
    }
    if (this.survivalTick !== null) {
      return;
    }
    this.survivalTick = setInterval(() => {
      this.host.runtime.controller.survival.drainWhileWaiting();
    }, SURVIVAL_TICK_MS);
  }

  /** True while the reader is being given their look at the page. */
  get isPreviewing(): boolean {
    return this.previewTimer !== null;
  }

  /** True while a run is under way, paused included: it is still that run. */
  get isPlaying(): boolean {
    const status = this.host.runtime.controller.session?.status;
    return status === 'running' || status === 'counting-in' || status === 'paused';
  }

  updateButtons(status: SessionStatus): void {
    // A performance counts as a run here. It is what Start starts in the
    // listening frame, so it is what Start has to say next about - the
    // button used to have a twin beside it saying this for the performance
    // alone, which is the twin this replaces.
    const controller = this.host.runtime.controller;
    // And a replay, which is not a session either: held part way through it
    // is held, and ready at its start it is ready.
    const replaySounding = this.host.replay.replayIsSounding;
    const running =
      status === 'running' || status === 'counting-in' || controller.isListening || replaySounding;
    const paused =
      status === 'paused' ||
      controller.isListeningPaused ||
      (controller.replay.going && !replaySounding && this.host.replay.replayAtMs > 0);
    // What is being practised is settled before a run and not during one: a
    // run is graded, and a passage moved halfway through makes the report a
    // report of nothing in particular. The markers stay on the page saying
    // what is being read; only the handles go.
    for (const input of [
      this.host.el.focusFrom,
      this.host.el.focusTo,
    ]) {
      input.disabled = running || paused;
    }
    this.host.places.showPassageMarkers();
    this.host.places.describePassageRange();

    // One button for all three, as a transport has: an icon says which of
    // them it is now, and the accessible name says it in words.
    const label = running ? 'Pause' : paused ? 'Resume' : 'Start';
    const named = controller.isAnsweredByName;
    sayWhetherIdle(this.host.el.focusPlay, named ? 'Start: this page is answered with the buttons above, not played' : label, named);
    this.host.el.focusPlayIcon.setAttribute('d', running ? PAUSE_ICON : PLAY_ICON);
    this.host.listening.describeStopping();
    this.applyPlayingChrome();
  }

  /**
   * Whether anything is happening to the music.
   *
   * One answer, because everything that stands over the page has to agree about
   * it: a performance counts, and so does a run held part way through - a reader
   * who stopped to work something out is still at the keyboard.
   *
   * And a run being shown again, held or going: the page is the replay's, and
   * the bar folds away to its buttons as it does for a run. His: "я очікував
   * побачити 3 кнопки посеред екрану як у грі коли стартуєш грати".
   */
  somethingIsPlaying(): boolean {
    const controller = this.host.runtime.controller;
    return (
      this.isPlaying ||
      this.isPreviewing ||
      controller.isListening ||
      controller.isListeningPaused ||
      controller.replay.going
    );
  }

  /**
   * Takes the interface away while there is music to attend to.
   *
   * What is left is two buttons floating over the score - the one that
   * pauses and the one that stops - and nothing else: no pill, no drawer, no
   * handle, and not even the bar they sat in. A reader mid-piece has their
   * hands on the keys and their eyes on the page, so every control that is
   * not one of those two is something to look past.
   *
   * A pause does not bring it back. Stopping does, which is the difference
   * between the two buttons: a pause is a place held inside a reading and
   * the reading is still what is happening.
   *
   * The look before a run counts as playing, because the whole point of the
   * look is to read the page.
   *
   * One attribute, and the stylesheet does the rest - nothing here measures
   * or moves anything.
   */
  applyPlayingChrome(): void {
    // A performance counts as playing. It is not a session, so the bar used
    // to keep all its chrome over music that was going - and Stop, which now
    // stands only while there is something to stop, would have been the one
    // button missing exactly where it is needed.
    const playing = this.somethingIsPlaying();
    this.host.scorePage.applyPreview();
    // The way back to the last reading goes with the rest of the chrome: over
    // music that is playing it is a button for something the reader is not
    // looking at, and the page should be the page. His: "коли гра почалась -
    // можеш і пілюлю з last run теж ховати?".
    this.host.result.offerTheLastReading();
    this.host.el.focusBar.dataset['playing'] = String(playing);
    this.host.keysOnThePage.applyKeyboardVisibility();
    // His: hold the screen while there is a run, and let it go when there is
    // not - including while one is paused, because a reader who has stopped to
    // work something out is still at the keyboard. Asked here because this is
    // already the one place that answers "is anything happening to the music",
    // and a second answer to that question could only disagree with this one.
    // A replay being watched holds it too, since it counts as playing.
    if (playing) {
      this.host.runtime.screenWake.hold();
    } else {
      this.host.runtime.screenWake.release();
    }
    // Said on the page as well as on the bar, because things standing over
    // the music are not all inside it - the corner that names the modes is
    // at the other end of the layout and has to fade with the rest.
    this.host.doc.body.dataset['playing'] = String(playing);
    this.host.scorePage.showTheListening();
    // The falling bar belongs to a run, so it comes and goes with one. Health
    // itself only reports when it moves, and a run that has just begun has
    // not moved anything yet.
    this.host.result.renderHealth(this.host.runtime.controller.survival.health);
    if (playing) {
      // Shut rather than merely hidden, so what comes back when the music
      // stops is the bar the reader left, not a drawer they never opened.
      this.host.drawer.setDrawerOpen(false);
      this.host.todaysPractice.putTheRestAwayForTheMusic();
    }
  }

  /** Lets go of the look being counted down and of the bar being drained, as the view goes. */
  letGo(): void {
    this.cancelPreview();
    if (this.survivalTick !== null) {
      clearInterval(this.survivalTick);
      this.survivalTick = null;
    }
  }

  /** Listens to the buttons that start, stop, repeat and rewind. */
  listen(): void {
    this.host.listen(this.host.el.focusPlay, 'click', () => {
      this.togglePlayback();
    });

    this.host.listen(this.host.el.focusStop, 'click', () => {
      this.stopEverything();
    });

    this.host.listen(this.host.el.focusReplay, 'click', () => {
      this.replayRun();
    });

    this.host.listen(this.host.el.focusRewind, 'click', () => {
      this.rewindToTheStart();
    });
  }
}
