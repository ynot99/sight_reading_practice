import type { AppRuntime } from '../composition/createApp.js';
import { theSignatureOfTheScale, theTonicOfTheScale, theTonicPitchClass } from '../domain/harmony/scales.js';
import type { PracticeSession } from '../application/session/PracticeSession.js';
import type { SessionStatus } from '../application/session/SessionState.js';
import type { PositionEvent } from '../application/session/SessionEvents.js';
import { alterationSign } from '../domain/model/Pitch.js';
import { type KeyOfTheMusic } from '../domain/midi/MidiFile.js';
import { type ScoreOrder } from '../application/ScoreLibrary.js';
import { MIDDLE_C } from './replayKeys.js';
import { SketchEditing } from './sketchEditing.js';
import { RollNavigation } from './rollNavigation.js';
import { SketchRecording } from './sketchRecording.js';
import { ChordFinder } from './chordFinder.js';
import { ChordsBeside } from './chordsBeside.js';
import { ChangesAtABeat } from './changesAtABeat.js';
import { DriveSyncing } from './driveSyncing.js';
import { ScoreShelf } from './scoreShelf.js';
import { Solfege } from './solfege.js';
import { ChosenNotes } from './chosenNotes.js';
import { KeyMetreAndPace } from './keyMetreAndPace.js';
import { PointerOnTheDrawing } from './pointerOnTheDrawing.js';
import { SliceOnTheRuler } from './sliceOnTheRuler.js';
import { KeysOnTheStrip } from './keysOnTheStrip.js';
import { SketchShown } from './sketchShown.js';
import { DrawingShown } from './drawingShown.js';
import { DrawingOnTheScreen } from './drawingOnTheScreen.js';
import { PlayingTheDrawing } from './playingTheDrawing.js';
import { ControlsOfTheSettings } from './controlsOfTheSettings.js';
import { theElementsOfThePage, type ElementsOfThePage } from './elementsOfThePage.js';
import { ColoursOfThePage } from './coloursOfThePage.js';
import { DrawerOfThePage } from './drawerOfThePage.js';
import { FilesOpened } from './filesOpened.js';
import { KeyboardConnected } from './keyboardConnected.js';
import { PaceAndSize } from './paceAndSize.js';
import { SheetsOverThePage } from './sheetsOverThePage.js';
import { MusicOfTheDrawing } from './musicOfTheDrawing.js';
import { SketchesList } from './sketchesList.js';
import { PageWrittenDown } from './pageWrittenDown.js';
import { TakesSheet } from './takesSheet.js';
import { OtherHandsMarker } from './otherHandsMarker.js';
import { ListeningToThePiece } from './listeningToThePiece.js';
import { ReplayOfTheRun } from './replayOfTheRun.js';
import { FallingLane } from './fallingLane.js';
import { KeysOnThePage } from './keysOnThePage.js';
import { BackupAndLogs } from './backupAndLogs.js';
import { SettingsSheet } from './settingsSheet.js';
import { PressDelay } from './pressDelay.js';
import { ResultOfTheRun } from './resultOfTheRun.js';
import { ReadingsSheet } from './readingsSheet.js';
import { TodaysPractice } from './todaysPractice.js';
import { PlanOfThePiece } from './planOfThePiece.js';
import { LadderControls } from './ladderControls.js';
import { ModesSheet } from './modesSheet.js';
import { SoundSettings } from './soundSettings.js';
import { MetronomeOnThePage } from './metronomeOnThePage.js';
import { PlacesInThePiece } from './placesInThePiece.js';
import { countOf } from './inWords.js';
import { sayWhetherIdle } from './dom.js';

import { expectedFor } from '../domain/timeline/Timeline.js';
import { aKeyWasPlayedIn } from '../application/session/RunRoll.js';
import { type NoteShownAhead } from './rollPainter.js';
import { type RollScene } from './rollView.js';
import { drawTheCircle, drawTheKeysUnderTheCircle } from './circleView.js';


/**
 * How often the waiting bar is drained.
 *
 * Ten times a second, which is smooth enough to watch fall and cheap enough
 * to be doing while somebody plays. The moment is read off the clock rather
 * than counted in ticks, so a late one loses nothing.
 */
const SURVIVAL_TICK_MS = 100;






import type { Unsubscribe } from '../shared/EventEmitter.js';
import { isFormControl } from './dom.js';
import { PAUSE_ICON, PLAY_ICON } from './icons.js';
import { DrumLoopEditing } from './drumLoopEditing.js';
import { DrivesNewerCopy } from './drivesNewerCopy.js';
import { SketchVersionsSheet } from './sketchVersionsSheet.js';
import { keepTheTrail, timeTheStart } from '../shared/timeTheStart.js';
import { handsAfterToggling } from './handsPlaying.js';

/**
 * Whether a control is one pressed rather than typed into: a button, a box
 * ticked, a slider dragged, a list chosen from. Pressed by the pointer, the
 * browser leaves the focus on it all the same. A field typed into is never
 * given up so: a key there is text, however the focus came.
 */
function pressedRatherThanTyped(element: Element | null): element is HTMLElement {
  if (element === null) {
    return false;
  }
  const tag = element.tagName;
  const type = tag === 'INPUT' ? (element.getAttribute('type') ?? 'text') : '';
  return tag === 'BUTTON' || tag === 'SELECT' || ['checkbox', 'radio', 'range'].includes(type);
}

/**
 * Vanilla DOM presentation layer.
 *
 * The view only reads controller/session state and writes to elements: it
 * holds no practice logic of its own, which is what allows every rule in the
 * trainer to be tested without a browser.
 */
export class AppView {
  readonly runtime: AppRuntime;
  readonly doc: Document;
  readonly subscriptions: Unsubscribe[] = [];
  private sessionSubscriptions: Unsubscribe[] = [];
  private previewTimer: ReturnType<typeof setInterval> | null = null;

  private survivalTick: ReturnType<typeof setInterval> | null = null;
  /** The circle of fifths beside a sketch's chords. See `showTheCircle`. */
  readonly circleDrawing: SVGSVGElement;
  /** The octave of keys under it, by their pitch. */
  readonly circleKeys: ReadonlyMap<number, HTMLElement>;
  /** Which of the scores sheet's two lists it shows; see `showTheList`. */
  scoresListShown: 'scores' | 'sketches' | 'solfege' = 'scores';
  /**
   * Whether the gesture that is ending moved something - the drawing under a
   * finger, a note or the pedal dragged. A finger coming up off an element is
   * a click as far as the page is concerned, and a press that moved something
   * was not one.
   */
  panned = false;

  /**
   * Whether the control with the focus was given it by a pointer pressing
   * it, rather than reached by the keyboard: see `bindSpaceBar`.
   */
  private focusCameByThePointer = false;

  /** Whether the reader has already been given this page. */
  hasLooked = false;

  readonly el: ElementsOfThePage;

  /** What a pointer and the keys do to the notes of a sketch being edited: see `SketchEditing`. */
  readonly sketchEditing = new SketchEditing(this);
  readonly rollNavigation = new RollNavigation(this);
  readonly sketchRecording = new SketchRecording(this);
  readonly chordsBeside = new ChordsBeside(this);
  readonly chordFinder = new ChordFinder(this);
  readonly changesAtABeat = new ChangesAtABeat(this);
  readonly driveSyncing = new DriveSyncing(this);
  readonly scoreShelf = new ScoreShelf(this);
  readonly solfege = new Solfege(this);
  readonly chosenNotes = new ChosenNotes(this);
  readonly keyMetreAndPace = new KeyMetreAndPace(this);
  readonly pointerOnTheDrawing = new PointerOnTheDrawing(this);
  readonly sliceOnTheRuler = new SliceOnTheRuler(this);
  readonly keysOnTheStrip = new KeysOnTheStrip(this);
  readonly sketchShown = new SketchShown(this);
  readonly drawingShown = new DrawingShown(this);
  readonly drawing = new DrawingOnTheScreen(this);
  readonly rollPlayback = new PlayingTheDrawing(this);
  readonly settingsControls = new ControlsOfTheSettings(this);
  readonly colours = new ColoursOfThePage(this);
  readonly drawer = new DrawerOfThePage(this);
  readonly files = new FilesOpened(this);
  readonly keyboard = new KeyboardConnected(this);
  readonly paceAndSize = new PaceAndSize(this);
  readonly sheets = new SheetsOverThePage(this);
  readonly musicDrawn = new MusicOfTheDrawing(this);
  readonly sketchesList = new SketchesList(this);
  readonly writtenDown = new PageWrittenDown(this);
  readonly takesSheet = new TakesSheet(this);
  readonly otherHandsMarker = new OtherHandsMarker(this);
  readonly listening = new ListeningToThePiece(this);
  readonly replay = new ReplayOfTheRun(this);
  readonly fallingLane = new FallingLane(this);
  readonly keysOnThePage = new KeysOnThePage(this);
  readonly backup = new BackupAndLogs(this);
  readonly settingsSheet = new SettingsSheet(this);
  readonly pressDelay = new PressDelay(this);
  readonly result = new ResultOfTheRun(this);
  readonly readings = new ReadingsSheet(this);
  readonly todaysPractice = new TodaysPractice(this);
  readonly plan = new PlanOfThePiece(this);
  readonly ladder = new LadderControls(this);
  readonly modesSheet = new ModesSheet(this);
  readonly soundSettings = new SoundSettings(this);
  readonly metronomeOnThePage = new MetronomeOnThePage(this);
  readonly places = new PlacesInThePiece(this);
  /** The loops of a sketch's drums, drawn and pulled: see `DrumLoopEditing`. */
  readonly drumLoops = new DrumLoopEditing(this);
  readonly sketchVersionsSheet = new SketchVersionsSheet(this);
  readonly drivesNewerCopy = new DrivesNewerCopy(this);

  constructor(runtime: AppRuntime, doc: Document = document) {
    this.runtime = runtime;
    this.doc = doc;
    this.el = theElementsOfThePage(doc);
    this.circleDrawing = drawTheCircle(doc);
    // Over the keys, which stand under it.
    this.el.rollCircleKeys.before(this.circleDrawing);
    this.circleKeys = drawTheKeysUnderTheCircle(this.el.rollCircleKeys);
  }

  async initialize(): Promise<void> {
    // First, before anything this visit prints over them: what the last one
    // kept may be the only word there is on why it ended.
    this.backup.showTheLastTimings();
    // And every line from here on kept as it is printed - which is only while
    // the timings are asked for, since nothing is printed otherwise.
    keepTheTrail((lines) => {
      this.runtime.trail.keep(lines);
    });
    this.settingsControls.populateSelects();
    this.bindControls();
    this.bindTransport();
    this.bindControllerEvents();
    this.keyboard.bindMidi();
    this.places.listenToThePage();
    this.subscriptions.push(
      // However the page was turned - the music, the arrows, the arrow keys,
      // a bar chosen by hand - the numbers under the score have to agree
      // with it, and so does which arrow is left to press.
      this.runtime.renderer.onPagesChanged(() => {
        this.showThePages();
      }),
    );
    // Before the music, because the music is the slow half. Opening what the
    // reader asked to find on the stand waits on a database and then on an
    // engraving, and asking for the keyboard waits on neither - so a request
    // made after all that left the instrument deaf for as long as the page
    // took to draw. A reader whose hands were already on the keys played into
    // nothing: his, about the run that starts when you play the first notes.
    //
    // Safe here and not before `bindMidi`: the list of inputs is kept by a
    // subscription rather than read once, so whenever the devices arrive the
    // picker is told.
    void this.runtime.webMidi.connect();
    this.syncControlsFromSettings();
    this.updateButtons('idle');
    this.takesSheet.describeTake();
    this.takesSheet.renderTakes();
    this.soundSettings.bindTheKnobs();
    this.todaysPractice.countTheTime();
    await this.files.openWhatWasAskedFor();
    this.driveSyncing.syncOnComingBack();
    const onVisibility = (): void => {
      this.driveSyncing.syncOnComingBack();
    };
    this.doc.addEventListener('visibilitychange', onVisibility);
    this.subscriptions.push(() => {
      this.doc.removeEventListener('visibilitychange', onVisibility);
    });
    // Again, and after the material this time. Opening material settles
    // things the reader left set on a visit that is over - the passage of a
    // piece not on the stand is not a passage of this one - and the boxes
    // are a view of those settings, not a second copy of them. Drawn only
    // beforehand they went on showing bars 12 to 16 of a piece nobody had
    // opened, and the next thing the reader touched wrote them back.
    this.syncControlsFromSettings();
  }

  dispose(): void {
    this.solfege.dispose();
    this.sliceOnTheRuler.dispose();
    this.keyMetreAndPace.letGoOfTheScale();
    this.result.letGo();
    this.metronomeOnThePage.letGo();
    this.cancelPreview();
    this.paceAndSize.letGo();
    this.todaysPractice.letGo();
    this.takesSheet.letGo();
    this.rollPlayback.letGo();
    this.replay.letGo();
    this.listening.letGo();
    this.drawing.forgetTheMapFrame();
    this.fallingLane.letGo();
    this.rollNavigation.stopTheFling();
    this.driveSyncing.dispose();
    if (this.survivalTick !== null) {
      clearInterval(this.survivalTick);
      this.survivalTick = null;
    }
    this.otherHandsMarker.stopTheOtherHandsMarker();
    // Given back before the page goes, or they are swallowed from whatever the
    // reader plays next by a view that is no longer there to answer them.
    this.runtime.mediaKeys.sounding(null);
    this.runtime.takePlayer.stop();
    for (const unsubscribe of [...this.subscriptions, ...this.sessionSubscriptions]) {
      unsubscribe();
    }
    this.subscriptions.length = 0;
    this.sessionSubscriptions = [];
  }

  /**
   * Shows the top of the next page only while there is music moving.
   *
   * It exists to soften a page turn, and nothing is about to turn when
   * nothing is playing: what the reader has then is a page with the top of
   * the *next* one standing over the system they may well want to read
   * again - the one they have just played. Reported from the page: the run
   * stopped and the preview stayed hanging there.
   *
   * A held run and a held playback both count. The reader means to pick
   * them up, and the music will go on from where it is.
   */
  private applyPreview(): void {
    this.todaysPractice.showToday();
    this.plan.showTheDrill();
    const controller = this.runtime.controller;
    const moving =
      this.isPlaying || this.isPreviewing || controller.isListening || controller.isListeningPaused;
    this.runtime.renderer.showNextPagePreview(controller.settings.pageTurns === 'preview' && moving);
  }

  /**
   * Says, in the start timings, when the browser has actually drawn the page.
   *
   * Everything the page does in answer to a start is timed as it is done, and
   * none of it is the browser laying the page out again or painting it - which
   * happens afterwards, where no line can see it. On a long score that can be
   * the largest part of the wait. Two frames, because the first is the one the
   * change is already in.
   */
  private markWhenPainted(): void {
    const view = this.doc.defaultView;
    if (view === null || typeof view.requestAnimationFrame !== 'function') {
      return;
    }
    view.requestAnimationFrame(() => {
      view.requestAnimationFrame(() => {
        timeTheStart('page painted');
      });
    });
  }

  private bindControls(): void {
    const { controller } = this.runtime;

    this.files.listen();

    this.settingsControls.listenToTheExercise();

    this.settingsControls.listenToTheClick();

    this.paceAndSize.listen();

    this.places.listen();

    this.writtenDown.listen();
    this.drawingShown.listen();

    this.listen(this.el.drill, 'click', () => {
      const passage = controller.drillWorstPassage();
      if (passage === null) {
        this.el.drill.hidden = true;
        return;
      }
      this.syncControlsFromSettings();
      void this.reload(false);
    });

    this.listen(this.el.verdictFresh, 'click', () => {
      if (this.solfege.anotherRound !== null) {
        void this.solfege.openAnotherRound();
        return;
      }
      void this.reload(true);
    });

    /*
     * A tap anywhere on the verdict puts it away.
     *
     * The whole panel and not a close button in its corner: it is over the
     * music, the reader has read it, and the gesture for "yes, I have seen
     * that" is to touch it. The one thing inside it that means something
     * else is the drill button, so that stops the tap before it arrives.
     */
    this.result.listen();

    this.drawer.listen();

    this.pressDelay.listen();

    this.ladder.listen();

    this.colours.listen();

    this.settingsControls.listenToThePage();

    this.soundSettings.listen();

    this.readings.listen();

    this.listen(this.el.versionsClose, 'click', () => {
      this.sketchVersionsSheet.shut();
    });

    this.listen(this.el.offerTake, 'click', () => {
      this.drivesNewerCopy.take();
    });
    this.listen(this.el.offerKeep, 'click', () => {
      this.drivesNewerCopy.keepThisOne();
    });
    this.listen(this.el.offerLater, 'click', () => {
      this.drivesNewerCopy.notNow();
    });

    this.listen(this.el.scoresSearch, 'input', () => {
      this.scoreShelf.renderScores();
    });

    this.listen(this.el.scoresOrder, 'change', () => {
      // Kept with the rest of what the reader has chosen. A shelf that went
      // back to "recent" every evening is a control nobody uses twice. His:
      // "цей фільтр має запамятовуватись".
      this.runtime.controller.updateSettings({
        scoreOrder: this.el.scoresOrder.value as ScoreOrder,
      });
      this.scoreShelf.renderScores();
    });

    this.plan.listen();

    this.todaysPractice.listen();

    this.listen(this.el.scorePageBack, 'click', () => {
      this.runtime.renderer.turnPages(-1);
      this.showThePages();
    });

    this.listen(this.el.scorePageOn, 'click', () => {
      this.runtime.renderer.turnPages(1);
      this.showThePages();
    });

    this.keyboard.listen();

    this.takesSheet.listen();

    this.listen(this.el.scoresClear, 'click', () => {
      const kept = this.runtime.scores.list().length;
      void this.sheets.askToTypeIt(`Delete ${countOf(kept, 'kept score')}?`).then((yes) => {
        if (yes) {
          void this.runtime.scores.forget().then(() => this.scoreShelf.renderScores());
        }
      });
    });

    this.bindSheets();
    this.backup.bindBackup();

    // The hint is the thing to press. A browser will only start audio inside a
    // gesture it believes in, and the page cannot manufacture one - so rather
    // than ask the reader to tap somewhere and hope, it asks them to tap the
    // words that are asking.
    this.listen(this.el.scoreListening, 'click', () => {
      this.runtime.audio.wake();
    });
    // And the words stop asking the moment the device is awake, however it was
    // woken: a tap anywhere does it, and nothing else on the page changes to
    // say so.
    this.subscriptions.push(
      this.runtime.audio.onChange(() => {
        this.showTheListening();
      }),
    );

    this.bindSpaceBar();

  }

  /**
   * Watches for the network coming and going.
   *
   * On the window, because that is where the browser says it. Read once at
   * the start as well: a page opened with no network has had no event to
   * hear, and would sit there claiming to be online.
   */
  private bindTheNetwork(): void {
    const view = this.doc.defaultView;
    this.showTheNetwork();
    if (view === null) {
      return;
    }
    const changed = (): void => {
      this.showTheNetwork();
    };
    view.addEventListener('online', changed);
    view.addEventListener('offline', changed);
    this.subscriptions.push(() => {
      view.removeEventListener('online', changed);
      view.removeEventListener('offline', changed);
    });
  }

  /**
   * Whether the page is listening for the chord that would begin a run.
   *
   * Its own method because two different things change the answer - a run
   * starting or ending, and the setting itself - and a mark that only follows
   * one of them is a mark that is wrong half the time.
   */
  private showTheListening(): void {
    const waiting = this.runtime.controller.waitingForTheOpening;
    // Where the machine plays, the same place says the opposite: the frame
    // is Listen, and playing starts nothing. Still, so as not to say "live".
    const refused = this.runtime.controller.openingRefusedWhileTheMachinePlays;
    this.el.scoreListening.hidden = !waiting && !refused;
    if (refused) {
      this.el.scoreListening.dataset['refused'] = 'true';
      this.el.scoreListeningText.textContent = 'Listening';
      this.el.scoreListening.title = 'Listen is chosen: playing starts nothing.';
      return;
    }
    delete this.el.scoreListening.dataset['refused'];
    this.el.scoreListening.removeAttribute('title');
    if (!waiting) {
      return;
    }
    // And whether the device can answer at once. A browser will not start
    // audio outside a user gesture and a key on a piano is not one, so a page
    // nobody has touched will be a moment late with its first click however
    // early the reader plays - and the honest thing is to ask for the one tap
    // rather than to seem slow. It is asked once a session and never again.
    // Only where a run begun now would actually wait on the device. A frame
    // that keeps time waits for the pulse's first tick and a sleeping device
    // never gives one; a frame that waits for the reader, with no count and no
    // click, waits on nothing at all - and asking that reader for a tap is
    // asking for nothing.
    const awake =
      this.runtime.audio.awake() || !this.runtime.controller.needsTheAudioClock;
    this.el.scoreListening.dataset['awake'] = String(awake);
    this.el.scoreListeningText.textContent = awake ? 'Play to start' : 'Tap once, then play';
  }

  /**
   * Puts where a run would begin back at the top.
   *
   * A place can be set anywhere by holding a finger on a bar, so the way back
   * must not be "find bar one and hold a finger on that". Lifted out of its
   * button because the key that stops a run does this when there is no run to
   * stop, and two copies of it would drift.
   */
  private rewindToTheStart(): void {
    const { controller } = this.runtime;
    if (this.isPlaying) {
      controller.stop();
    }
    controller.beginAtTheStart();
    // The place is gone, so no bar is standing ready to open a passage.
    this.places.placedOnBar = null;
    controller.cursorToStart();
    this.places.showPassageMarkers();
  }

  private bindTransport(): void {
    const { controller } = this.runtime;
    this.bindTheNetwork();
    this.settingsSheet.listen();
    this.modesSheet.bindTheModes();

    this.listen(this.el.focusPlay, 'click', () => {
      this.togglePlayback();
    });

    this.listen(this.el.focusStop, 'click', () => {
      this.stopEverything();
    });

    this.keysOnThePage.listen();

    this.listen(this.el.focusReplay, 'click', () => {
      this.replayRun();
    });

    this.listen(this.el.focusRewind, 'click', () => {
      this.rewindToTheStart();
    });

    this.listen(this.el.driveSync, 'click', () => {
      void this.driveSyncing.syncWithTheDrive();
    });

    this.el.driveCode.hidden = !this.runtime.codeSignIn.available;
    this.listen(this.el.driveCode, 'click', () => {
      void this.driveSyncing.signInWithACode();
    });

    this.listen(this.el.scoreSync, 'click', () => {
      void this.driveSyncing.syncWithTheDrive();
    });

    this.subscriptions.push(
      // A switch beside a staff, pressed. The same setting the drawer's
      // button cycles, said as the two halves it is made of.
      this.runtime.renderer.onHandToggled((staffNumber) => {
        controller.updateSettings({
          handStaff: handsAfterToggling(controller.settings.handStaff, staffNumber),
        });
        this.syncControlsFromSettings();
      }),
    );

    this.listen(this.el.scoresFresh, 'click', () => {
      // The sheet asks what to put on the stand, and this is the answer that
      // needs nothing kept - so it closes behind itself the way choosing a
      // score does.
      this.el.sheetScores.hidden = true;
      void this.reload(true);
    });
  }

  /**
   * Start, pause or resume, depending on where the run is.
   *
   * Shared by the pill and the space bar, so the two can never disagree about
   * what pressing "play" means.
   */
  private togglePlayback(): void {
    const { controller } = this.runtime;
    // Answered with the buttons above the music: nothing here to begin, and
    // nor the look before a run, which would count down to nothing.
    if (controller.isAnsweredByName) {
      return;
    }
    // A run being shown again has the transport until it is stopped.
    if (controller.replaying) {
      this.replay.toggleTheReplay();
      return;
    }
    // His: Start replaces playback. In the listening frame there is no
    // session to ask about - the performance is the run - so the one button
    // hands over to the one that has always driven it.
    if (controller.machinePlays) {
      void this.listening.toggleListening();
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
    this.result.showVerdict(false);
    this.cancelPreview();
    this.hasLooked = true;
    this.applyScoreCover();

    const seconds = this.runtime.controller.settings.previewSeconds;
    if (seconds <= 0) {
      this.runtime.controller.start();
      return;
    }

    let left = seconds;
    const show = (): void => {
      this.showCount(left);
    };
    show();
    this.previewTimer = setInterval(() => {
      left -= 1;
      if (left > 0) {
        show();
        return;
      }
      this.cancelPreview();
      this.runtime.controller.start();
    }, 1000);
    // After the timer exists, not before: the look is what makes this a
    // playing state and there is no session to read it off, so asking any
    // earlier gets the answer for a page with nothing happening on it. Stop
    // is asked the same question and for the same reason - it is how the
    // reader says they have seen enough, and a phase they cannot leave is a
    // trap.
    this.applyPlayingChrome();
    this.listening.describeStopping();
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
    if (this.replay.replayRoll !== null) {
      this.replay.replayFromTheTop();
      return;
    }
    this.stopEverything();
    this.beginRun();
  }

  /**
   * Keeps the page back until the reader has actually asked for their look.
   *
   * Without this the look enforces nothing: the score sits on screen from the
   * moment it is generated, so the unlimited staring happens *before* Start
   * and the countdown only delays the beginning. Covering it is what makes
   * the number the whole time the reader gets with the music.
   */
  applyScoreCover(): void {
    const seconds = this.runtime.controller.settings.previewSeconds;
    const covered = seconds > 0 && !this.hasLooked;
    this.el.scoreCover.hidden = !covered;
    this.el.score.classList.toggle('is-covered', covered);
    this.el.scoreCoverText.textContent = covered
      ? `The music is face down. Press Start and you have ${seconds} second${seconds === 1 ? '' : 's'} with it before the run begins.`
      : '';
  }

  /**
   * The number in the middle of the page, or `null` to take it away.
   *
   * Both countdowns come through here - the look before a run and the count
   * the metronome beats in - because they are the same thing to a reader:
   * how long until they have to play. Said in two places they would be two
   * mechanisms, and the pill said them in the corner of an eye that is on
   * the music.
   */
  private showCount(count: number | null): void {
    this.el.scoreCount.textContent = count === null ? '' : String(count);
    this.el.scoreCount.hidden = count === null;
    this.syncCard();
  }

  /**
   * The card is only there when it has something in it.
   *
   * Empty it would still be a transparent sheet over the whole score, and
   * although it lets touches through, `hidden` is the honest way to say a
   * thing is not on the page - and the one every test can read.
   */
  syncCard(): void {
    this.el.scoreCard.hidden =
      this.el.scoreCount.hidden &&
      this.el.scoreVerdict.hidden &&
      this.el.scoreEngraving.hidden &&
      this.el.scoreRest.hidden;
  }

  /**
   * Keeps the page under the music, whoever is playing it.
   *
   * It used to say the place in words as well - "bar 12 · beat 2.5" - in the
   * pill and again in the panel. On music of any density that line changes
   * several times a second and its width changes with it, so what it
   * actually produced was a smear too unstable to read a number out of. The
   * cursor is already on the note and the bar numbers are already printed:
   * the reader has the answer in front of them, more precisely than a line
   * of text could give it.
   */
  private followMusic({ measureIndex }: PositionEvent): void {
    // Turned once, when the music has actually left the page, rather than
    // scrolled a little on every beat. That is what a page turn is for: the
    // reader looks at one thing until it is finished with.
    this.runtime.renderer.showMeasure(measureIndex);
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
    const controller = this.runtime.controller;
    this.listening.callOffGoingOn();
    this.metronomeOnThePage.forgetTheBeats();
    this.cancelPreview();
    this.replay.endTheReplay();
    controller.stop();
    // A performance ends too, whichever frame Stop was pressed in - and this
    // is a no-op where there is none, which is cheaper than a branch that
    // has to be kept in step with what Stop already did.
    controller.stopListening();
    this.listening.showThePerformance();
  }

  /** Ends a look in progress, whether it ran out or the reader stopped it. */
  private cancelPreview(): void {
    if (this.previewTimer === null) {
      return;
    }
    clearInterval(this.previewTimer);
    this.previewTimer = null;
    // Whether the look ran out or the reader cut it short, the number it was
    // counting has nothing left to say.
    this.showCount(null);
    this.updateButtons(this.runtime.controller.session?.status ?? 'idle');
  }

  /**
   * The arrows, where the reader has said they will turn the pages.
   *
   * Only with a score read as pages and more than one of them: two arrows
   * over a single page would be furniture that never did anything. The
   * numbers are there because a reader who turns pages by hand is the one
   * person who needs to know which page they are on.
   */
  showThePages(): void {
    const pages = this.runtime.renderer.pages;
    const wanted = this.runtime.controller.settings.pageTurns === 'manual' && pages.count > 1;
    this.el.scorePages.hidden = !wanted;
    if (!wanted) {
      return;
    }
    this.el.scorePageAt.value = `${pages.at + 1} / ${pages.count}`;
    this.el.scorePageBack.disabled = pages.at <= 0;
    this.el.scorePageOn.disabled = pages.at >= pages.count - 1;
  }

  /**
   * Keeps the waiting bar falling, or stops it.
   *
   * The page owns the timer because the application layer owns none - the
   * whole practice loop runs headlessly on a manual clock, and a mode that
   * waits for the reader has nothing of its own to measure time with.
   */
  private keepDrainingWhileWaiting(running: boolean): void {
    const wanted =
      running &&
      this.runtime.controller.survivalRuns &&
      !this.runtime.controller.survivalKeepsTime;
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
      this.runtime.controller.drainWhileWaiting();
    }, SURVIVAL_TICK_MS);
  }

  /**
   * What the MIDI viewer is painting, placed in the run's own time.
   *
   * For whoever needs to know what is on a canvas without reading its pixels:
   * the tests, which can read a scene and cannot read a painting.
   */
  get rollScene(): RollScene | null {
    return this.drawing.drawnScene;
  }

  /** And the notes it shows ahead, where a chord pointed at would write them: see `showTheChordAhead`. */
  get rollNotesShownAhead(): readonly NoteShownAhead[] {
    return this.chordsBeside.notesShownAhead;
  }

  /** And those of a recording under way: see `showWhatIsBeingRecorded`. */
  get rollNotesBeingRecorded(): readonly NoteShownAhead[] {
    return this.sketchRecording.notesBeingRecorded;
  }

  /** True while the reader is being given their look at the page. */
  get isPreviewing(): boolean {
    return this.previewTimer !== null;
  }

  /**
   * The space bar starts and pauses, and the arrows turn the pages.
   *
   * Ignored while a control has focus - space is how a button is pressed and
   * how a checkbox is ticked, a number box needs it even less disturbed, and
   * the arrows belong to a slider or a select entirely - unless the pointer
   * put the focus there. At a desk there is no swipe, so without this a score
   * read as pages could only be turned with a mouse held down and dragged
   * across it.
   *
   * Space held down with the command key is the other half of the pair a
   * transport is: the plain key is the one that goes and stops going, and
   * the held one is the square button beside it. In front of the
   * music that is Stop where something is going and Rewind where nothing is -
   * one key for "put me back", because the two are never both on offer and a
   * reader reaching for the keyboard mid-run does not want to pick. Over the
   * picture of a run it is that sheet's own Stop. His: "ctrl+space шорткат для
   * нот щоб зупиняти гру коли гра у прогресі, та rewind коли гра не у
   * прогресі, та у MIDI viewer це має бути stop кнопка".
   */
  private bindSpaceBar(): void {
    const handler = (event: KeyboardEvent): void => {
      if (event.altKey) {
        return;
      }
      // Either key, as everywhere else here that takes a held gesture: which
      // of the two is the command key is the platform's business.
      const held = event.metaKey || event.ctrlKey;
      const focused = this.doc.activeElement;
      if (event.code === 'Space' && this.focusCameByThePointer && pressedRatherThanTyped(focused)) {
        // Pressed by the pointer, it keeps the focus, and the browser would
        // press it again at the space bar - which was meant for the music.
        focused.blur();
      } else if (isFormControl(focused)) {
        return;
      }
      // Nor while a sheet stands over the page. These keys belong to whatever
      // is in front of the reader, and a sheet is in front of everything: he
      // pressed space over the picture of a run expecting the picture to play,
      // and started a *run* behind it - with the sheet still hanging there over
      // music that had begun without him. His: "прибрати пробіл shortcut щоб
      // почати гру коли відчинені діалоги". The arrows go with it, for the same
      // reason: turning a page behind a dialog is the same fault.
      if (this.sheets.aSheetIsOpen()) {
        // Except over the picture of a run, which has something of its own to
        // start and stop. The rule is the same one either way - the key belongs
        // to whatever is in front of the reader - and in front of them here is a
        // drawing with a transport on it. His: "я думав запустити playback по
        // space".
        if (event.code === 'Space' && this.sheets.thePictureIsInFront()) {
          event.preventDefault();
          if (held) {
            // The sheet's square button: back to the marker first, where
            // there is anywhere to go back to, and from there to the beginning.
            this.rollPlayback.goBackInTheRoll();
          } else if (event.shiftKey) {
            this.rollPlayback.goBackToTheMarker();
          } else {
            this.rollPlayback.togglePlayingTheRoll();
          }
        }
        return;
      }
      if (held) {
        // Nothing else is spoken for while a key is held, so the arrows below
        // stay the browser's and only space is taken.
        if (event.code === 'Space') {
          event.preventDefault();
          if (this.listening.anythingToStop) {
            this.stopEverything();
          } else {
            this.rewindToTheStart();
          }
        }
        return;
      }
      const turn = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (turn !== 0) {
        // Only where there are pages to turn. Left alone otherwise, so the
        // arrows go on doing whatever the browser does with them.
        if (this.runtime.renderer.pages.count > 1) {
          event.preventDefault();
          this.runtime.renderer.turnPages(turn);
        }
        return;
      }
      if (event.code !== 'Space') {
        return;
      }
      event.preventDefault();
      this.togglePlayback();
    };

    this.doc.addEventListener('keydown', handler);
    this.subscriptions.push(() => {
      this.doc.removeEventListener('keydown', handler);
    });

    // How the focus came, as it comes: by a pointer pressed last, or by a
    // key. The browser's own word for it, a visible focus, is no use here -
    // it turns visible at the very key that asks, before anyone hears it.
    let thePointerLast = false;
    const pointed = (): void => {
      thePointerLast = true;
    };
    const keyed = (): void => {
      thePointerLast = false;
    };
    const focusCame = (): void => {
      this.focusCameByThePointer = thePointerLast;
    };
    this.doc.addEventListener('pointerdown', pointed, true);
    this.doc.addEventListener('keydown', keyed, true);
    this.doc.addEventListener('focusin', focusCame, true);
    this.subscriptions.push(() => {
      this.doc.removeEventListener('pointerdown', pointed, true);
      this.doc.removeEventListener('keydown', keyed, true);
      this.doc.removeEventListener('focusin', focusCame, true);
    });
  }

  private bindControllerEvents(): void {
    const { controller } = this.runtime;

    this.subscriptions.push(
      // Whoever changed it. The mark follows the *answer*, not the control
      // that happened to be pressed: the setting has a checkbox at the desk,
      // and a run beginning or ending changes it without any control at all.
      controller.events.on('settingsChanged', ({ settings }) => {
        this.showTheListening();
        this.sliceOnTheRuler.forgetTheWholeWhereAPassageIs(settings);
        // Asked from the circle of fifths as well: the button in free play says so.
        this.chordsBeside.showWhetherTheChordIsNamed();
        // The rung and the readings in a row at it are both settings.
        this.ladder.showTheRung();
        // A shared setting changed is something the drive has not had.
        this.driveSyncing.offerToSync();
      }),
    );
    this.subscriptions.push(
      controller.events.on('questionFound', () => {
        this.solfege.sayHowManyInARow();
      }),
    );
    this.subscriptions.push(
      controller.events.on('listeningUntil', ({ atMs }) => {
        this.solfege.showTheBarBeingHeard(atMs);
      }),
    );
    this.subscriptions.push(
      controller.events.on('exerciseLoaded', ({ exercise }) => {
        this.hasLooked = false;
        this.places.placedOnBar = null;
        this.sliceOnTheRuler.forgetTheWholeOfAnotherPiece();
        // The verdict is of a run of the music as it was, and stood over
        // whatever was opened after it - another round of the Solfege list
        // from its own button, another piece from the list - where only the
        // music drawn again had put it away.
        this.result.showVerdict(false);
        // Its place is a step of the piece it walked, and on another piece
        // the same number is some other step that nothing is playing.
        this.otherHandsMarker.stopTheOtherHandsMarker();
        // The places marked out belong to the piece, so they are drawn again
        // whenever the piece changes - however it was opened.
        this.places.renderPassages();
        // Around whatever was just engraved, which *is* the passage: the
        // markers belong at its two ends after every reload, wherever the
        // reader last left them on the page before it.
        this.places.showPassageMarkers();
        // Which bars the reader has seen before. A repeat is written out
        // rather than jumped back to, so without this the music simply looks
        // like a piece that says the same thing twice.
        this.runtime.renderer.showRepeatedBars(
          exercise.barLabels
            .map((label, at) => (label.repeated ? at : -1))
            .filter((at) => at >= 0),
        );
        this.applyScoreCover();
        // A performance does not survive its own score being replaced, so the
        // button that offers to stop one has to stop saying so.
        this.listening.showThePerformance();
        // A score opened or a page generated: the corner is about the second.
        this.ladder.showTheRung();
        // Another score on the page is no sketch's.
        this.writtenDown.showThePencilBesideThePills();
        this.solfege.showWhatIsPlayedBack(exercise);
        this.solfege.askToNameIt(exercise);
      }),
    );

    this.subscriptions.push(
      controller.events.on('sessionBuilt', ({ session }) => {
        // Only the listening, and nothing that draws: this happens before the
        // run has begun, and what a run does first is the one thing nothing may
        // be put in front of.
        this.bindSession(session);
      }),
    );

    this.subscriptions.push(
      controller.events.on('sessionCreated', () => {
        // A run takes the pulse from a playback, so the button has to admit it.
        this.listening.showThePerformance();
        this.markWhenPainted();
        // Every way of starting a run arrives here - the button, the repeat
        // coming round, a drill - so the verdict on the last one is put away
        // in one place rather than at each of them.
        this.result.showVerdict(false);
      }),
    );

    this.subscriptions.push(
      controller.events.on('drillChanged', () => {
        // The plan sets the passage, the hand and the speed - taken up as a
        // piece opens as well as started here - and the drawer shows them.
        this.syncControlsFromSettings();
        this.plan.showTheDrill();
      }),
    );

    this.subscriptions.push(
      controller.events.on('otherHandReached', ({ stepIndex, atMs }) => {
        this.otherHandsMarker.walkTheOtherHandTo(stepIndex, atMs);
      }),
    );

    this.subscriptions.push(
      controller.events.on('otherHandOvertaken', ({ atMs }) => {
        this.otherHandsMarker.forgetTheOtherHandsWalkFrom(atMs);
      }),
    );

    this.subscriptions.push(
      controller.events.on('restDue', ({ sittingMs }) => {
        this.todaysPractice.showTheRest(sittingMs);
      }),
    );

    this.subscriptions.push(
      controller.events.on('engraving', ({ busy }) => {
        this.el.scoreEngraving.hidden = !busy;
        this.syncCard();
      }),
    );

    this.subscriptions.push(
      controller.events.on('beatsAhead', ({ beats }) => {
        this.metronomeOnThePage.runTheBeats(beats);
      }),
    );

    this.subscriptions.push(
      controller.events.on('replayEnded', () => {
        this.replay.letGoOfTheReplay();
      }),
    );

    this.subscriptions.push(
      controller.events.on('freePlayed', () => {
        this.keysOnThePage.showTheFreePlay();
      }),
    );

    this.subscriptions.push(
      // A key played lights its row on the drawing, whatever the page is doing.
      this.runtime.recorder.events.on('keysChanged', () => {
        this.drawing.lightTheSoundingRows();
      }),
    );

    this.subscriptions.push(
      controller.events.on('freeClickPlaced', ({ beat, atMs }) => {
        this.metronomeOnThePage.waitForTheFreeBeat(beat, atMs);
      }),
    );

    this.subscriptions.push(
      controller.events.on('sessionDiscarded', () => {
        // Asked rather than assumed: this fires on the way into starting a
        // run as well as on the way out of one, and the answer differs.
        this.updateButtons(controller.session?.status ?? 'idle');
        this.listening.showThePerformance();
      }),
    );

    this.subscriptions.push(
      controller.playbackEvents.on('positionChanged', (at) => {
        this.followMusic(at);
      }),
    );

    this.subscriptions.push(
      // Every way a performance begins, rather than only the button that
      // begins most of them. A repeat starts the next round from inside the
      // last one's `finished`, which the button knows nothing about - so the
      // transport went back to offering Listen, and Stop went grey, over a
      // performance that was playing.
      controller.playbackEvents.on('started', ({ stepIndex }) => {
        // Up before it is scrolled: a keyboard not shown has no width to
        // scroll across.
        this.keysOnThePage.applyKeyboardVisibility();
        // The first notes it will sound, from where it begins: a passage deep
        // in the piece was shown the keys of its first bar.
        const hand = controller.settings.handStaff;
        const firstStruck = controller.currentTimeline?.steps
          .slice(stepIndex)
          .find((step) => expectedFor(step, hand).length > 0);
        const notes = firstStruck === undefined ? [] : expectedFor(firstStruck, hand);
        const initialLowest = notes.length > 0 ? Math.min(...notes) : MIDDLE_C;
        this.keysOnThePage.standAt(initialLowest);
        this.listening.showThePerformance();
        this.markWhenPainted();
      }),
    );

    this.subscriptions.push(
      controller.playbackEvents.on('stepReached', ({ stepIndex }) => {
        this.keysOnThePage.showThePlaybackKeys(stepIndex);
        // Where it stands, told again at every step: a panel outside the
        // page carries the position on by itself, and a lap going round, a
        // change of tempo or a skip is where it would come to disagree.
        this.listening.sayWhatIsSounding();
      }),
    );

    this.subscriptions.push(
      controller.playbackEvents.on('finished', () => {
        // A playback that counts itself in on every lap goes round from
        // here rather than inside the player: a count-in between laps is a
        // break by definition, and starting again is how a break is made.
        // Deferred for the reason the run's repeat is - beginning a
        // performance from inside its own finish is how re-entrancy bugs are
        // made, and this layer is the one with a timer.
        if (!controller.countsInEveryLap || !controller.playbackRepeats) {
          return;
        }
        setTimeout(() => {
          if (controller.countsInEveryLap && controller.playbackRepeats) {
            controller.listen();
          }
        }, 0);
      }),
    );

    this.subscriptions.push(
      // On to the next piece, where the playback goes on: deferred, for the
      // reason the lap above is.
      controller.playbackEvents.on('finished', () => {
        this.listening.goOnAsSet();
      }),
    );

    this.subscriptions.push(
      // Nothing to restart here any more. A repeating performance goes round
      // inside itself and never finishes, so this fires only when the music
      // has actually run out - and starting it again from here is where the
      // gap on a repeat came from: a stop and a start re-anchor the metronome
      // to the audio clock a fixed lead ahead of now.
      controller.playbackEvents.on('finished', () => {
        // The beats it had promised go with it: they were promises about a
        // performance that is over.
        this.metronomeOnThePage.forgetTheBeats();
        this.listening.showThePerformance();
      }),
    );

    this.subscriptions.push(
      controller.events.on('healthChanged', ({ health, cause }) => {
        this.result.renderHealth(health, cause);
      }),
    );

    this.subscriptions.push(
      // Fired from inside the run's own `finished`, so it lands before the
      // report is drawn and the report can carry it.
      controller.events.on('ladderMoved', ({ to, direction }) => {
        this.result.tellOfTheMove(to, direction);
        this.syncControlsFromSettings();
      }),
    );

    this.subscriptions.push(
      controller.events.on('error', ({ error, context }) => {
        this.sayInTheMiddle(`${context}: ${error.message}`);
      }),
    );
  }

  private bindSession(session: PracticeSession): void {
    for (const unsubscribe of this.sessionSubscriptions) {
      unsubscribe();
    }
    this.sessionSubscriptions = [];

    this.sessionSubscriptions.push(
      session.events.on('noteJudged', ({ deviationMs, tier, windowMs }) => {
        // A tap that was judged for its moment, as the strip after the run
        // counts them: not one judged for nothing, nor a wrong one.
        if (!this.runtime.controller.theRunIsTapped || deviationMs === null || tier === undefined) {
          return;
        }
        this.result.liveStrip.land({ deviationMs, tier, windowMs }, this.runtime.controller.settings.matchToleranceMs);
      }),
      session.events.on('statusChanged', ({ status }) => {
        // Over, the strip under the verdict says it for the whole run.
        if (status === 'completed' || status === 'aborted') {
          this.result.liveStrip.clear();
        }
      }),
    );

    this.sessionSubscriptions.push(
      session.events.on('statusChanged', ({ status }) => {
        this.updateButtons(status);
        this.keepDrainingWhileWaiting(status === 'running');
        this.fallingLane.letTheCursorsClose();
        // Begun, the run of answers found starts again; over, it says the most there were.
        this.solfege.sayHowManyInARow();
        if (status === 'completed' || status === 'aborted') {
          this.solfege.showTheBarBeingHeard(null);
        }
        // And begun, it is no longer the one played through.
        if (status !== 'completed' && status !== 'aborted' && this.solfege.playedThrough !== null) {
          this.solfege.playedThrough = null;
          this.solfege.showTheQuestion();
        }
        if (status === 'completed' || status === 'aborted') {
          this.otherHandsMarker.stopTheOtherHandsMarker();
        }
        // Playing a piece is the plainest way of saying it is the one being
        // worked on - and the only way to say it about a score the program
        // put on the stand by itself.
        const opened = this.runtime.controller.openedExercise;
        if (status === 'running' && opened !== null) {
          void this.runtime.scores.markRead(opened.title, Date.now());
        }
      }),
      // The number itself and nowhere else. It was said in words beside the
      // bar as well, which is the same count twice - and the words were in
      // the corner of an eye that is on the music.
      session.events.on('countIn', ({ beatsRemaining }) => {
        this.showCount(beatsRemaining);
      }),
      session.events.on('statusChanged', ({ status }) => {
        // The number in the middle of the page is the count-in and nothing
        // else, so every way out of counting in takes it away: the music
        // beginning, and equally the reader stopping the run while it counts.
        // Told by the first step of the music instead, a run stopped during
        // the count-in never reached one - and the number stood on the page
        // afterwards with nothing counting it down.
        if (status !== 'counting-in') {
          this.showCount(null);
        }
        // Restarting is the view's job, not the controller's: tearing a
        // session down from inside its own event is how re-entrancy bugs are
        // made, and the application layer has no timer to defer with.
        if (status === 'completed' && this.runtime.controller.settings.repeatRange) {
          setTimeout(() => {
            // Not over a rest that is owed: going round again is starting
            // something new, and his own note asks for the repeat to be held
            // when it is time to stop. The reading that was going finishes -
            // nothing is cut off - and then the page says so.
            if (this.runtime.controller.restIsOwed) {
              return;
            }
            if (this.runtime.controller.settings.repeatRange) {
              // Counted in again only where he asked for that: the first time
              // round is always counted in, and every one after it is a
              // question about how a passage is drilled.
              this.runtime.controller.start({
                countIn: this.runtime.controller.settings.countInRun === 'every',
              });
            }
          }, 0);
        }
      }),
      // Where the music is, which under the metronome goes on moving through a
      // held note - the step is what the reader has to play, not where the
      // count has got to, and the pill was asked the second question.
      session.events.on('positionChanged', (at) => {
        this.followMusic(at);
      }),
      session.events.on('finished', ({ report, score }) => {
        // Nothing played, nothing to say: a verdict of F over a run nobody
        // played, and the last reading become that one.
        if (!aKeyWasPlayedIn(session.roll)) {
          return;
        }
        this.result.showWhatItCameTo(score, report);
        this.solfege.playedThrough = this.runtime.controller.openedExercise;
        this.solfege.showTheQuestion();
        // The run just measured what it measured; the delay control can say
        // so, and offer to settle itself from it.
        this.pressDelay.describeLatency();
      }),
    );
  }

  async reload(fresh: boolean): Promise<void> {
    try {
      await (fresh
        ? this.runtime.controller.loadNewExercise()
        : this.runtime.controller.reloadExercise());
      // New material clears the practised bars, and a box still showing the
      // old ones would name a passage of a piece that is no longer open.
      this.syncControlsFromSettings();
    } catch (error) {
      this.sayInTheMiddle(
        error instanceof Error ? error.message : 'Failed to build an exercise.',
      );
    }
  }

  /**
   * Puts a plain sentence where the verdict goes.
   *
   * Which is where a failure has to be said, because the panel it used to be
   * written into is not on the page in fullscreen at all - so the reader
   * whose import failed was told nothing whatsoever, on the layout they
   * actually practise in.
   */
  sayInTheMiddle(message: string): void {
    this.el.result.replaceChildren(this.doc.createTextNode(message));
    this.el.drill.hidden = true;
    this.el.verdictFresh.hidden = true;
    this.result.showVerdict(true);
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
    const online = this.doc.defaultView?.navigator.onLine ?? true;
    this.el.networkState.textContent = online
      ? 'Online: recordings not yet fetched can still be downloaded.'
      : 'Offline: the recordings already fetched still play; the rest will wait.';
    this.el.networkState.dataset['online'] = String(online);
  }

  /** A button drawn as an icon alone, saying what it does in its title and to a screen reader. */
  anIconButton(icon: string, title: string, label: string): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'button button--ghost drive-only__way';
    button.title = title;
    button.setAttribute('aria-label', label);
    const drawn = this.doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    drawn.setAttribute('viewBox', '0 0 24 24');
    drawn.setAttribute('aria-hidden', 'true');
    drawn.setAttribute('focusable', 'false');
    drawn.setAttribute('class', 'take-transport__icon');
    const path = this.doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', icon);
    drawn.append(path);
    button.append(drawn);
    return button;
  }

  syncControlsFromSettings(): void {
    const settings = this.runtime.controller.settings;
    this.settingsControls.sayWhatTheyAre();
    this.paceAndSize.describeTempo();
    this.paceAndSize.describeHands(settings.handStaff);
    this.places.describePassageRange();
    // Here as well as on a new engraving: the repeat button changes what the
    // markers say without changing what is on the page.
    this.places.showPassageMarkers();
    this.listening.describeTheRepeat();
    this.listening.describeWhatPlaysNext();
    this.pressDelay.describeLatency();
    this.paceAndSize.describeZoom();
    this.colours.colourTheSystemBar();
    this.places.renderPassages();
    this.showThePages();
    this.chordsBeside.showWhetherTheChordIsNamed();
    this.modesSheet.showTheModes();
    this.showTheListening();
    this.keysOnThePage.applyKeyboardVisibility();
    this.modesSheet.dimWhatHasNothingToSay();
    this.sketchShown.sayWhetherTheEditingIsHeard();
    this.drawing.sayWhereTheHeadStands();
    this.applyPreview();
    this.metronomeOnThePage.describeMetronomeButton(settings);
    this.metronomeOnThePage.describeTheFreeBeats(settings);
    this.result.renderHealth(this.runtime.controller.health);
    this.ladder.describeLadder();
    this.ladder.showTheRung();
    this.applyScoreCover();
    this.keyboard.applyInputSettings(false);
    this.soundSettings.applyVolumes(false);
  }

  /**
   * Raises and drops the sheets, from either place that can reach them.
   *
   * The lists live in one place and are opened from two, which is the whole
   * reason they are sheets: in fullscreen the panel is not on the page, and
   * leaving fullscreen to look at a list and coming back is a re-engraving
   * each way.
   */
  private bindSheets(): void {
    const pairs: readonly [HTMLElement, readonly HTMLButtonElement[], () => void][] = [
      [
        this.el.sheetTakes,
        [this.el.focusTakes],
        () => {
          // The list takes its transport back, and goes on playing what it played.
          this.takesSheet.letGoOfTheTakeOnTheKeys();
          this.takesSheet.renderTakes();
        },
      ],
      [
        this.el.sheetReadings,
        [this.el.focusReadings],
        () => this.readings.renderReadings(),
      ],
      [
        this.el.sheetScores,
        [this.el.focusScores],
        () => {
          this.el.scoresSearch.value = '';
          // Last time's tally is not this time's news.
          this.el.scoresAdded.hidden = true;
          this.showTheList(this.scoresListShown);
        },
      ],
      [
        // Beside the two bar numbers, which is where a passage is chosen.
        // Down the settings sheet it was nowhere near the thing it is about,
        // and a reader who has just marked a stretch out would have had to
        // leave the page to write it down.
        this.el.sheetPlaces,
        [this.el.focusPlaces],
        () => this.places.renderPassages(),
      ],
      [
        this.el.sheetModes,
        [this.el.focusModes],
        () => this.modesSheet.showTheModes(),
      ],
      [
        // Over the scores it was opened from, so shutting it goes back to
        // the button that makes the exercise it describes.
        this.el.sheetExercise,
        [this.el.scoresExercise],
        () => this.syncControlsFromSettings(),
      ],
      [
        // The picture's own options.
        this.el.sheetRollOptions,
        [this.el.rollOptions],
        () => undefined,
      ],
      [
        this.el.sheetSettings,
        [this.el.focusSettings],
        // Opened onto whatever the settings actually are, since a run can
        // have moved them - the ladder does, and so does opening a score.
        () => this.syncControlsFromSettings(),
      ],
    ];

    for (const [sheet, openers, render] of pairs) {
      for (const opener of openers) {
        this.listen(opener, 'click', () => {
          render();
          this.sheets.showTheSheet(sheet);
        });
      }
    }
    this.metronomeOnThePage.listen();

    this.sheets.listen();

    this.listen(this.el.scoresClose, 'click', () => {
      this.el.sheetScores.hidden = true;
    });
    this.listen(this.el.exerciseClose, 'click', () => {
      this.el.sheetExercise.hidden = true;
    });
    this.sketchesList.listen();
    this.rollPlayback.listen();
    this.sketchShown.listen();
    this.drawing.listen();
    this.pointerOnTheDrawing.listenToTheDrawing();
    this.chosenNotes.listenToTheLoudness();
    this.keyMetreAndPace.listenToTheLists();
    this.chosenNotes.listenToTheHandsAndTheGrid();
    this.listen(this.el.scoresShowScores, 'click', () => {
      this.showTheList('scores');
    });
    this.listen(this.el.scoresShowSketches, 'click', () => {
      this.showTheList('sketches');
    });
    this.listen(this.el.scoresShowSolfege, 'click', () => {
      this.showTheList('solfege');
    });
    this.solfege.listenToTheList();
    this.changesAtABeat.listenToTheSheet();
    this.chordsBeside.listenToTheChords();
    this.chordFinder.listenToTheFinder();

    this.listen(this.doc, 'keydown', (event) => {
      if ((event as KeyboardEvent).key !== 'Escape') {
        return;
      }
      // Before focus mode sees it: a sheet is the innermost thing open, and
      // Escape should shut that rather than the layout underneath it.
      if (this.sheets.shutTheInnermostSheet()) {
        event.stopPropagation();
      }
    });
  }

  /**
   * Gives a score the name the reader calls it by.
   *
   * The whole point of it is the library and the page agreeing, so the name
   * goes into the document too and the piece on the stand is opened again
   * where it is the one being renamed - the title is printed in the corner of
   * every page, and one that still said the old name would read as a rename
   * that had not worked.
   */

  /**
   * Shows one of the three lists of the scores sheet: the scores kept, with
   * the means of finding and adding them, the sketches being written, or the
   * exercises a music school sets.
   */
  private showTheList(which: 'scores' | 'sketches' | 'solfege'): void {
    this.scoresListShown = which;
    const scores = which === 'scores';
    const sketches = which === 'sketches';
    const solfege = which === 'solfege';
    this.el.scoresShowScores.setAttribute('aria-pressed', String(scores));
    this.el.scoresShowSketches.setAttribute('aria-pressed', String(sketches));
    this.el.scoresShowSolfege.setAttribute('aria-pressed', String(solfege));
    for (const part of [this.el.scoresTools, this.el.scoresFreshRow, this.el.scoresList]) {
      part.hidden = !scores;
    }
    this.el.sketchesList.hidden = !sketches;
    this.el.sketchesNew.hidden = !sketches;
    this.el.solfege.hidden = !solfege;
    if (!scores) {
      this.el.scoresEmpty.hidden = true;
      this.el.scoresAdded.hidden = true;
    }
    if (!sketches) {
      this.el.sketchesEmpty.hidden = true;
    }
    if (scores) {
      this.scoreShelf.renderScores();
    } else if (sketches) {
      this.sketchesList.renderSketches();
    } else {
      this.solfege.setTheSolfegeListAsItWasLeft();
    }
  }

  /** True while a run is under way, paused included: it is still that run. */
  get isPlaying(): boolean {
    const status = this.runtime.controller.session?.status;
    return status === 'running' || status === 'counting-in' || status === 'paused';
  }

  updateButtons(status: SessionStatus): void {
    // A performance counts as a run here. It is what Start starts in the
    // listening frame, so it is what Start has to say next about - the
    // button used to have a twin beside it saying this for the performance
    // alone, which is the twin this replaces.
    const controller = this.runtime.controller;
    // And a replay, which is not a session either: held part way through it
    // is held, and ready at its start it is ready.
    const replaySounding = this.replay.replayIsSounding;
    const running =
      status === 'running' || status === 'counting-in' || controller.isListening || replaySounding;
    const paused =
      status === 'paused' ||
      controller.isListeningPaused ||
      (controller.replaying && !replaySounding && this.replay.replayAtMs > 0);
    // What is being practised is settled before a run and not during one: a
    // run is graded, and a passage moved halfway through makes the report a
    // report of nothing in particular. The markers stay on the page saying
    // what is being read; only the handles go.
    for (const input of [
      this.el.focusFrom,
      this.el.focusTo,
    ]) {
      input.disabled = running || paused;
    }
    this.places.showPassageMarkers();
    this.places.describePassageRange();


    // One button for all three, as a transport has: an icon says which of
    // them it is now, and the accessible name says it in words.
    const label = running ? 'Pause' : paused ? 'Resume' : 'Start';
    const named = controller.isAnsweredByName;
    sayWhetherIdle(this.el.focusPlay, named ? 'Start: this page is answered with the buttons above, not played' : label, named);
    this.el.focusPlayIcon.setAttribute('d', running ? PAUSE_ICON : PLAY_ICON);
    this.listening.describeStopping();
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
    const controller = this.runtime.controller;
    return (
      this.isPlaying ||
      this.isPreviewing ||
      controller.isListening ||
      controller.isListeningPaused ||
      controller.replaying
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
    this.applyPreview();
    // The way back to the last reading goes with the rest of the chrome: over
    // music that is playing it is a button for something the reader is not
    // looking at, and the page should be the page. His: "коли гра почалась -
    // можеш і пілюлю з last run теж ховати?".
    this.result.offerTheLastReading();
    this.el.focusBar.dataset['playing'] = String(playing);
    this.keysOnThePage.applyKeyboardVisibility();
    // His: hold the screen while there is a run, and let it go when there is
    // not - including while one is paused, because a reader who has stopped to
    // work something out is still at the keyboard. Asked here because this is
    // already the one place that answers "is anything happening to the music",
    // and a second answer to that question could only disagree with this one.
    // A replay being watched holds it too, since it counts as playing.
    if (playing) {
      this.runtime.screenWake.hold();
    } else {
      this.runtime.screenWake.release();
    }
    // Said on the page as well as on the bar, because things standing over
    // the music are not all inside it - the corner that names the modes is
    // at the other end of the layout and has to fade with the rest.
    this.doc.body.dataset['playing'] = String(playing);
    this.showTheListening();
    // The falling bar belongs to a run, so it comes and goes with one. Health
    // itself only reports when it moves, and a run that has just begun has
    // not moved anything yet.
    this.result.renderHealth(this.runtime.controller.health);
    if (playing) {
      // Shut rather than merely hidden, so what comes back when the music
      // stops is the bar the reader left, not a drawer they never opened.
      this.drawer.setDrawerOpen(false);
      this.todaysPractice.putTheRestAwayForTheMusic();
    }
  }

  /** A key in a tonic's list and a scale's, the tonics named as the scale on each is spelt, the key's own as it is. */
  sayTheKeyIn(tonics: HTMLSelectElement, scales: HTMLSelectElement, key: KeyOfTheMusic): void {
    const tonic = theTonicPitchClass(key.fifths, key.scale);
    for (const option of tonics.options) {
      const pitchClass = Number(option.value);
      const { step, alter } = theTonicOfTheScale(
        pitchClass === tonic ? key.fifths : theSignatureOfTheScale(pitchClass, key.scale),
        key.scale,
      );
      option.textContent = `${step}${alterationSign(alter)}`;
    }
    tonics.value = String(tonic);
    scales.value = key.scale;
  }


  listen<K extends keyof HTMLElementEventMap>(
    element: HTMLElement | Document,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
  ): void {
    element.addEventListener(type, handler as EventListener);
    this.subscriptions.push(() => {
      element.removeEventListener(type, handler as EventListener);
    });
  }
}
