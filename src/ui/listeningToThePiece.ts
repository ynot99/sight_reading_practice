import { describeTheScrubBar, momentOfTheScrubBar, type ScrubBar } from './scrubBar.js';
import { PLAYBACK_GOES_ON, PiecesInTurn, type PlaybackGoesOn } from '../application/PiecesInTurn.js';
import { scoresInOrder } from '../application/ScoreLibrary.js';
import { TAKE_TICK_MS } from './rollTiming.js';
import type { AppView } from './AppView.js';

/** What a playback goes on to, as its button says it. */
const GOES_ON_SAID: Readonly<Record<PlaybackGoesOn, string>> = {
  this: 'Only this piece',
  list: 'The shelf in its order',
  random: 'The shelf shuffled',
};

/** The button's picture for each: a note, a list playing, and the shuffle. */
const GOES_ON_DRAWN: Readonly<Record<PlaybackGoesOn, string>> = {
  this: 'M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z',
  list: 'M4 10h12v2H4zm0-4h12v2H4zm0 8h8v2H4zm10 0v6l5-3z',
  random:
    'M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
};

/**
 * What the piece played to the reader asks of the view: the runtime, whose
 * controller plays it, the page shown and put away around it, and the shelf the
 * next piece is taken from.
 */
export type TheViewOfTheListening = Pick<
  AppView,
  | 'applyPlayingChrome'
  | 'applyScoreCover'
  | 'el'
  | 'hasLooked'
  | 'isPreviewing'
  | 'keysOnThePage'
  | 'listen'
  | 'metronomeOnThePage'
  | 'result'
  | 'runtime'
  | 'scoreShelf'
  | 'stopEverything'
  | 'updateButtons'
>;

/**
 * The piece on the page played to the reader: begun, held, gone on with and
 * moved through by its slider; what plays after it - itself again, the next on
 * the shelf, or nothing - and what the page says is sounding while it does.
 *
 * Kept here is the timer that follows it, let go of as the view goes, and the
 * pieces it goes through in turn.
 */
export class ListeningToThePiece {
  private readonly host: TheViewOfTheListening;
  /** Moves the slider under a performance along with it, while it plays. */
  private listenTick: ReturnType<typeof setInterval> | null = null;
  /**
   * Whether the performance was playing when the slider under it was taken
   * hold of: held for the drag, it plays on from where it is let go.
   */
  private playsOnAfterTheDrag = false;
  /** The pieces a playback goes through; see `theTurnOfPieces`. */
  private piecesInTurn: PiecesInTurn | null = null;
  /**
   * Counts the ways a playback was asked to go on to another piece, and the
   * stops. One that finds the count moved on by the time its piece is open
   * has been overtaken - by a stop, or by a later press - and plays nothing.
   */
  private goingOn = 0;
  /** Whether a piece is being opened to be played; Stop is for that too. */
  private openingToPlay = false;

  constructor(host: TheViewOfTheListening) {
    this.host = host;
  }

  /** Holds the performance where it has got to, to be picked up from there. */
  private holdThePerformance(): void {
    this.host.runtime.controller.pauseListening();
    // Held music has no next beat until it is picked up again.
    this.host.metronomeOnThePage.forgetTheBeats();
    this.host.keysOnThePage.putOut();
    this.showThePerformance();
  }

  /**
   * Picks a held performance up from where it was held. The page is shown it
   * by the performance saying it has started, as a fresh one is.
   */
  private resumeThePerformance(): void {
    this.host.runtime.controller.resumeListening();
  }

  /**
   * Plays the exercise, or stops it if it is already playing.
   *
   * Listening and a run share the pulse and the cursor, so the controller
   * makes them mutually exclusive; the button only has to say which of the two
   * it is offering.
   */
  async toggleListening(): Promise<void> {
    const { controller } = this.host.runtime;
    // Pressing it again holds the music rather than throwing it away. It is
    // the same button that started the performance, and pressing a play
    // button a second time does not mean "back to the top" anywhere else -
    // it used to here, so listening to a phrase twice meant sitting through
    // everything in front of it again. Stop is what ends a performance.
    if (controller.isListening) {
      this.holdThePerformance();
      return;
    }
    if (controller.isListeningPaused) {
      this.resumeThePerformance();
      return;
    }
    await this.beginThePerformance();
  }

  private async beginThePerformance(): Promise<void> {
    // The recordings download on first use, and playback fires a whole piece
    // at once: without waiting, its opening seconds come out on the synthesised
    // fallback and the instrument appears to change halfway through.
    await this.host.runtime.samples?.load();
    // Hearing it played is studying it, and the cursor would otherwise walk
    // across a blank page. Asking to hear it is the reader spending their
    // look, not a way around it.
    this.host.hasLooked = true;
    this.host.applyScoreCover();
    // The last run's verdict is over the music the performance is about to
    // walk through, which the reader asked to watch.
    this.host.result.showVerdict(false);
    this.host.runtime.controller.listen();
    this.showThePerformance();
  }

  /**
   * The pieces a playback goes through, from the one open now.
   *
   * Taken from the shelf, in the order it is read in, the first time it is
   * asked for and again only when it no longer answers: the way asked for is
   * a shuffle where it was not, or the other way round, or the piece open is
   * not the one it stands at - the reader opened another.
   */
  private theTurnOfPieces(): PiecesInTurn {
    const settings = this.host.runtime.controller.settings;
    const isShuffled = settings.playbackGoesOn === 'random';
    const open = this.host.runtime.controller.openedExercise?.title ?? null;
    const turn = this.piecesInTurn;
    if (turn !== null && turn.shuffled === isShuffled && open !== null && turn.playing?.title === open) {
      return turn;
    }
    const shelf = scoresInOrder(this.host.runtime.scores.list(), settings.scoreOrder).map(({ id, title }) => ({
      id,
      title,
    }));
    this.piecesInTurn = PiecesInTurn.fromTheShelf(shelf, open, isShuffled, Math.random);
    return this.piecesInTurn;
  }

  /**
   * Opens the next piece, or the one before, and plays it.
   *
   * What is playing is stopped first - where there is a piece to go to, and
   * not otherwise: a press that goes nowhere leaves the music playing.
   * Opening a long score takes seconds, and a stop, or another press,
   * meanwhile is the reader's later word: the piece opened then is left on
   * the stand, unplayed.
   */
  private async goOnToAnotherPiece(direction: 1 | -1): Promise<void> {
    const { controller } = this.host.runtime;
    const turn = this.theTurnOfPieces();
    const piece = direction > 0 ? turn.next() : turn.previous();
    if (piece === null) {
      return;
    }
    if (controller.isListening || controller.isListeningPaused) {
      this.host.stopEverything();
    }
    this.goingOn += 1;
    const asked = this.goingOn;
    this.openingToPlay = true;
    this.describeStopping();
    try {
      await this.host.scoreShelf.openKeptScore(piece.id, piece.title, false);
    } finally {
      if (asked === this.goingOn) {
        this.openingToPlay = false;
        this.describeStopping();
      }
    }
    if (asked !== this.goingOn || controller.session !== null || controller.isListening) {
      return;
    }
    await this.beginThePerformance();
  }

  /** Says on its button what a playback goes on to, and what a press makes it. */
  describeWhatPlaysNext(): void {
    const goesOn = this.host.runtime.controller.settings.playbackGoesOn;
    const next = PLAYBACK_GOES_ON[(PLAYBACK_GOES_ON.indexOf(goesOn) + 1) % PLAYBACK_GOES_ON.length] ?? 'this';
    const said = `${GOES_ON_SAID[goesOn]}. Press for ${GOES_ON_SAID[next].toLowerCase()}.`;
    this.host.el.listenGoesOn.dataset['goesOn'] = goesOn;
    this.host.el.listenGoesOn.title = said;
    this.host.el.listenGoesOn.setAttribute('aria-label', said);
    this.host.el.listenGoesOnIcon.setAttribute('d', GOES_ON_DRAWN[goesOn]);
    // A sketch or a take written down is on no shelf, and a playback of it
    // plays it alone: none of the three has anything to say there.
    const alone = this.host.runtime.controller.theScoreOpenStandsAlone;
    for (const button of [this.host.el.listenPrevious, this.host.el.listenGoesOn, this.host.el.listenNext]) {
      button.hidden = alone;
    }
    // The two either side go through the shelf, the way the platform's keys
    // do, and have nowhere to go while nothing is kept: dimmed, and said so.
    const empty = this.host.runtime.scores.isEmpty;
    for (const [button, said] of [
      [this.host.el.listenPrevious, 'The piece before'],
      [this.host.el.listenNext, 'The next piece'],
    ] as const) {
      if (empty) {
        button.dataset['idle'] = 'true';
        button.title = `${said}. Nothing is kept on the shelf to go to.`;
      } else {
        delete button.dataset['idle'];
        button.title = said;
      }
      button.setAttribute('aria-label', button.title);
    }
  }

  /**
   * Whether the repeat is pressed, and - in a playback going on to other
   * pieces, where it has nothing to say - dimmed, with the reason.
   */
  describeTheRepeat(): void {
    const { controller } = this.host.runtime;
    const settings = controller.settings;
    this.host.el.focusRepeat.setAttribute('aria-pressed', String(settings.repeatRange));
    const listening = controller.isListening || controller.isListeningPaused;
    if (listening && controller.playbackGoesOnFromHere !== 'this') {
      this.host.el.focusRepeat.dataset['idle'] = 'true';
      this.host.el.focusRepeat.title = 'Play the passage again and again. Not while the playback goes on to other pieces.';
    } else {
      delete this.host.el.focusRepeat.dataset['idle'];
      this.host.el.focusRepeat.title = 'Play the passage again and again';
    }
    this.host.el.focusRepeat.setAttribute('aria-label', this.host.el.focusRepeat.title);
  }

  /**
   * Redraws everything a performance moves.
   *
   * It had a button of its own with three labels - listen, pause listening,
   * resume listening - which was a second transport beside the one the bar
   * already had. Listening is a frame now, so Start is what starts it and
   * Start is what says so; what is left here is the chrome that follows any
   * music going, whoever is making it.
   */
  showThePerformance(): void {
    const controller = this.host.runtime.controller;
    this.host.applyPlayingChrome();
    this.describeTheRepeat();
    this.describeWhatPlaysNext();
    this.host.updateButtons(controller.session?.status ?? 'idle');
    this.describeStopping();
    this.sayWhatIsSounding();
    this.followThePerformance();
  }

  /**
   * Hands the platform's transport keys to a performance, and takes them back.
   *
   * Said from the one place every change to a performance already goes
   * through, so the panel on a lock screen cannot come to disagree with the
   * button on the page - the two would drift the first time a way of stopping
   * was added to one of them.
   *
   * Only a performance, and never a run. A reader mid-run who presses pause on
   * their headphones means the thing they are listening to elsewhere; the run
   * in front of them is not media, and stopping it from another application
   * would be a practice thrown away by a key press meant for something else.
   *
   * Only resuming, too, and never starting. These keys are pressed by somebody
   * who is not looking at this page, and a fresh performance beginning in a tab
   * they have forgotten is not what Play means to them.
   */
  sayWhatIsSounding(): void {
    const { controller } = this.host.runtime;
    const playing = controller.isListening;
    if (!playing && !controller.isListeningPaused) {
      this.host.runtime.mediaKeys.sounding(null);
      return;
    }
    this.host.runtime.mediaKeys.sounding({
      title: controller.currentExercise?.title ?? 'Sight reading',
      playing,
      // The same roads as the button on the page, each asking first whether
      // there is anything for it to do: a key pressed after the music moved
      // on must neither hold what is held nor start what has ended.
      play: () => {
        if (this.host.runtime.controller.isListeningPaused) {
          this.resumeThePerformance();
        }
      },
      pause: () => {
        if (this.host.runtime.controller.isListening) {
          this.holdThePerformance();
        }
      },
      stop: () => {
        this.host.stopEverything();
      },
      placeNow: () => this.host.runtime.controller.performancePlace,
      seekTo: (positionMs) => {
        this.host.runtime.controller.movePerformanceTo(positionMs);
        // A held one moved says so here; a playing one says so as it starts.
        this.showThePerformance();
      },
      // Through the shelf whatever the playback goes on to: a key for the next
      // piece is pressed to hear another piece, and one that did nothing
      // while the button said "only this piece" would seem broken.
      next: this.host.runtime.scores.isEmpty ? null : () => void this.goOnToAnotherPiece(1),
      previous: this.host.runtime.scores.isEmpty ? null : () => void this.goOnToAnotherPiece(-1),
    });
  }

  /**
   * Whether there is anything for Stop to stop.
   *
   * Asked of all three things it can end rather than of the session alone: a
   * greyed-out Stop while a performance plays says the button is not for
   * this, which was never true - it was only ever not wired to it.
   */
  describeStopping(): void {
    this.host.el.focusStop.disabled = !this.anythingToStop;
  }

  /**
   * Whether there is anything going that Stop would end.
   *
   * Asked in one place because two things ask it: the button, which greys
   * itself out when there is not, and the key beside it, which has to choose
   * between stopping and rewinding. Kept apart they would answer differently
   * the first time a phase was added to one and not the other - and a look is
   * exactly such a phase, which the desk's Stop knew about and the music's did
   * not.
   */
  get anythingToStop(): boolean {
    const status = this.host.runtime.controller.session?.status;
    return (
      status === 'running' ||
      status === 'counting-in' ||
      status === 'paused' ||
      this.host.isPreviewing ||
      this.host.runtime.controller.isListening ||
      this.host.runtime.controller.isListeningPaused ||
      this.host.runtime.controller.replaying ||
      this.openingToPlay
    );
  }

  /** The slider through a performance. */
  private get performanceScrubBar(): ScrubBar {
    return { position: this.host.el.listenPosition, scrub: this.host.el.listenScrub, duration: this.host.el.listenDuration };
  }

  /**
   * Says where the performance stands, of how long, and keeps saying it while
   * it plays: it moves between the steps that are all the page is told of.
   */
  private followThePerformance(): void {
    const controller = this.host.runtime.controller;
    const place = controller.performancePlace;
    if (place !== null) {
      describeTheScrubBar(this.performanceScrubBar, place.positionMs, place.durationMs);
    }
    if (controller.isListening && this.listenTick === null) {
      this.listenTick = setInterval(() => {
        this.followThePerformance();
      }, TAKE_TICK_MS);
    } else if (!controller.isListening && this.listenTick !== null) {
      clearInterval(this.listenTick);
      this.listenTick = null;
    }
  }

  /** On to the next piece once this one is over, where it is set to: unless stopped or sent elsewhere by then. */
  goOnAsSet(): void {
    const asked = this.goingOn;
    setTimeout(() => {
      if (asked === this.goingOn && this.host.runtime.controller.playbackGoesOnFromHere !== 'this') {
        void this.goOnToAnotherPiece(1);
      }
    }, 0);
  }

  /** A stop: whatever was being gone on to, or opened to be played, is not. */
  callOffGoingOn(): void {
    this.goingOn += 1;
    this.openingToPlay = false;
  }

  /** Lets go of the timer that follows it, as the view goes. */
  letGo(): void {
    if (this.listenTick !== null) {
      clearInterval(this.listenTick);
      this.listenTick = null;
    }
  }

  /** Listens to what plays next, the pieces either side, and the slider under the piece. */
  listen(): void {
    this.host.listen(this.host.el.listenGoesOn, 'click', () => {
      const controller = this.host.runtime.controller;
      const goesOn = controller.settings.playbackGoesOn;
      const next = PLAYBACK_GOES_ON[(PLAYBACK_GOES_ON.indexOf(goesOn) + 1) % PLAYBACK_GOES_ON.length] ?? 'this';
      controller.updateSettings({ playbackGoesOn: next });
      this.describeWhatPlaysNext();
      this.describeTheRepeat();
    });

    this.host.listen(this.host.el.listenPrevious, 'click', () => {
      void this.goOnToAnotherPiece(-1);
    });

    this.host.listen(this.host.el.listenNext, 'click', () => {
      void this.goOnToAnotherPiece(1);
    });

    // Held while it is dragged and played on where it is let go, rather than
    // started again at every step of the drag: each start is a performance
    // begun, with its count-in where one is set.
    this.host.listen(this.host.el.listenScrub, 'input', () => {
      const controller = this.host.runtime.controller;
      const place = controller.performancePlace;
      if (place === null) {
        return;
      }
      // Read before holding: holding draws the slider where the music was.
      const to = momentOfTheScrubBar(this.performanceScrubBar, place.durationMs);
      if (controller.isListening) {
        this.playsOnAfterTheDrag = true;
        this.holdThePerformance();
      }
      controller.movePerformanceTo(to);
      this.showThePerformance();
    });

    this.host.listen(this.host.el.listenScrub, 'change', () => {
      if (!this.playsOnAfterTheDrag) {
        return;
      }
      this.playsOnAfterTheDrag = false;
      if (this.host.runtime.controller.isListeningPaused) {
        this.resumeThePerformance();
      }
    });
  }
}
