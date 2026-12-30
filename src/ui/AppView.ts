import type { AppRuntime } from '../composition/createApp.js';
import type { PracticeSession } from '../application/session/PracticeSession.js';
import { MIDDLE_C } from './replayKeys.js';
import { SketchEditing } from './sketchEditing.js';
import { RollNavigation } from './rollNavigation.js';
import { SketchRecording } from './sketchRecording.js';
import { ChordFinder } from './chordFinder.js';
import { ChordsBeside } from './chordsBeside.js';
import { ChangesAtABeat } from './changesAtABeat.js';
import { DeviceBackups } from './deviceBackups.js';
import { DriveSyncing } from './driveSyncing.js';
import { ScoreShelf } from './scoreShelf.js';
import { Solfege } from './solfege.js';
import { ChosenNotes } from './chosenNotes.js';
import { KeyMetreAndPace } from './keyMetreAndPace.js';
import { PointerOnTheDrawing } from './pointerOnTheDrawing.js';
import { SliceOnTheRuler } from './sliceOnTheRuler.js';
import { KeysOnTheStrip } from './keysOnTheStrip.js';
import { PageOfTheScore } from './pageOfTheScore.js';
import { TransportRow } from './transportRow.js';
import { ShortcutsOfThePage } from './shortcutsOfThePage.js';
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
import { PlaybackVolume } from './playbackVolume.js';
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
import { expectedFor } from '../domain/timeline/Timeline.js';
import { aKeyWasPlayedIn } from '../application/session/RunRoll.js';
import { type NoteShownAhead } from './rollPainter.js';
import { type RollScene } from './rollView.js';
import { drawTheCircle, drawTheKeysUnderTheCircle } from './circleView.js';
import type { Unsubscribe } from '../shared/EventEmitter.js';
import { DrumLoopEditing } from './drumLoopEditing.js';
import { DrivesNewerCopy } from './drivesNewerCopy.js';
import { SketchVersionsSheet } from './sketchVersionsSheet.js';
import { keepTheTrail } from '../shared/timeTheStart.js';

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

  /** The circle of fifths beside a sketch's chords. See `showTheCircle`. */
  readonly circleDrawing: SVGSVGElement;
  /** The octave of keys under it, by their pitch. */
  readonly circleKeys: ReadonlyMap<number, HTMLElement>;
  /**
   * Whether the gesture that is ending moved something - the drawing under a
   * finger, a note or the pedal dragged. A finger coming up off an element is
   * a click as far as the page is concerned, and a press that moved something
   * was not one.
   */
  panned = false;

  readonly el: ElementsOfThePage;

  /** What a pointer and the keys do to the notes of a sketch being edited: see `SketchEditing`. */
  readonly sketchEditing = new SketchEditing(this);
  readonly rollNavigation = new RollNavigation(this);
  readonly sketchRecording = new SketchRecording(this);
  readonly chordsBeside = new ChordsBeside(this);
  readonly chordFinder = new ChordFinder(this);
  readonly changesAtABeat = new ChangesAtABeat(this);
  readonly driveSyncing = new DriveSyncing(this);
  readonly deviceBackups = new DeviceBackups(this);
  readonly scoreShelf = new ScoreShelf(this);
  readonly solfege = new Solfege(this);
  readonly chosenNotes = new ChosenNotes(this);
  readonly keyMetreAndPace = new KeyMetreAndPace(this);
  readonly pointerOnTheDrawing = new PointerOnTheDrawing(this);
  readonly sliceOnTheRuler = new SliceOnTheRuler(this);
  readonly keysOnTheStrip = new KeysOnTheStrip(this);
  readonly scorePage = new PageOfTheScore(this);
  readonly transport = new TransportRow(this);
  readonly shortcuts = new ShortcutsOfThePage(this);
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
  readonly playbackVolume = new PlaybackVolume(this);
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
    this.bindControllerEvents();
    this.keyboard.bindMidi();
    this.places.listenToThePage();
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
    this.transport.updateButtons('idle');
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
    this.transport.letGo();
    this.paceAndSize.letGo();
    this.todaysPractice.letGo();
    this.takesSheet.letGo();
    this.rollPlayback.letGo();
    this.sketchRecording.letGo();
    this.replay.letGo();
    this.listening.letGo();
    this.drawing.forgetTheMapFrame();
    this.fallingLane.letGo();
    this.rollNavigation.stopTheFling();
    this.driveSyncing.dispose();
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

  /** Every area listens to its own controls. */
  private bindControls(): void {
    this.files.listen();
    this.settingsControls.listenToTheExercise();
    this.settingsControls.listenToTheClick();
    this.paceAndSize.listen();
    this.places.listen();
    this.writtenDown.listen();
    this.drawingShown.listen();
    this.scorePage.listen();
    this.result.listen();
    this.drawer.listen();
    this.pressDelay.listen();
    this.ladder.listen();
    this.colours.listen();
    this.settingsControls.listenToThePage();
    this.soundSettings.listen();
    this.playbackVolume.listen();
    this.readings.listen();
    this.plan.listen();
    this.todaysPractice.listen();
    this.keyboard.listen();
    this.takesSheet.listen();

    this.bindSheets();
    this.backup.bindBackup();
    this.shortcuts.listen();
    this.driveSyncing.listen();
    this.settingsSheet.listen();
    this.modesSheet.bindTheModes();
    this.transport.listen();
    this.keysOnThePage.listen();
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

  private bindControllerEvents(): void {
    const { controller } = this.runtime;

    this.subscriptions.push(
      controller.askWhetherThePageIsCovered(() => this.sheets.aSheetIsOpen()),
      // Whoever changed it. The mark follows the *answer*, not the control
      // that happened to be pressed: the setting has a checkbox at the desk,
      // and a run beginning or ending changes it without any control at all.
      controller.events.on('settingsChanged', ({ settings }) => {
        this.scorePage.showTheListening();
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
        this.scorePage.applyScoreCover();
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
        // Begun by its first notes in the middle of the look, or the look would begin it again.
        this.transport.cancelPreview();
        this.scorePage.markWhenPainted();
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
        this.scorePage.syncCard();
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
        this.transport.updateButtons(controller.session?.status ?? 'idle');
        this.listening.showThePerformance();
      }),
    );

    this.subscriptions.push(
      controller.playbackEvents.on('positionChanged', (at) => {
        this.scorePage.followMusic(at);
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
        this.scorePage.markWhenPainted();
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
        this.scorePage.sayInTheMiddle(`${context}: ${error.message}`);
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
        this.result.liveStrip.land({ deviationMs, tier, windowMs });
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
        this.transport.updateButtons(status);
        this.transport.keepDrainingWhileWaiting(status === 'running');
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
        this.scorePage.showCount(beatsRemaining);
      }),
      session.events.on('statusChanged', ({ status }) => {
        // The number in the middle of the page is the count-in and nothing
        // else, so every way out of counting in takes it away: the music
        // beginning, and equally the reader stopping the run while it counts.
        // Told by the first step of the music instead, a run stopped during
        // the count-in never reached one - and the number stood on the page
        // afterwards with nothing counting it down.
        if (status !== 'counting-in') {
          this.scorePage.showCount(null);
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
            if (this.runtime.controller.rests.isOwed) {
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
        this.scorePage.followMusic(at);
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
      this.scorePage.sayInTheMiddle(
        error instanceof Error ? error.message : 'Failed to build an exercise.',
      );
    }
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
    this.scorePage.showThePages();
    this.chordsBeside.showWhetherTheChordIsNamed();
    this.modesSheet.showTheModes();
    this.scorePage.showTheListening();
    this.keysOnThePage.applyKeyboardVisibility();
    this.modesSheet.dimWhatHasNothingToSay();
    this.sketchShown.sayWhetherTheEditingIsHeard();
    this.drawing.sayWhereTheHeadStands();
    this.scorePage.applyPreview();
    this.metronomeOnThePage.describeMetronomeButton(settings);
    this.metronomeOnThePage.describeTheFreeBeats(settings);
    this.result.renderHealth(this.runtime.controller.survival.health);
    this.ladder.describeLadder();
    this.ladder.showTheRung();
    this.scorePage.applyScoreCover();
    this.keyboard.applyInputSettings(false);
    this.soundSettings.applyVolumes(false);
    this.playbackVolume.showTheKept();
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
          this.scoreShelf.showTheList(this.scoreShelf.scoresListShown);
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

    this.listen(this.el.exerciseClose, 'click', () => {
      this.el.sheetExercise.hidden = true;
    });
    this.sketchesList.listen();
    this.sketchVersionsSheet.listen();
    this.drivesNewerCopy.listen();
    this.rollPlayback.listen();
    this.sketchShown.listen();
    this.drawing.listen();
    this.pointerOnTheDrawing.listenToTheDrawing();
    this.chosenNotes.listenToTheLoudness();
    this.keyMetreAndPace.listenToTheLists();
    this.chosenNotes.listenToTheHandsAndTheGrid();
    this.scoreShelf.listen();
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
