import type { HeardBeat, MidiFileEvent } from '../domain/midi/MidiFile.js';
import type { StoredSketch } from '../application/SketchLibrary.js';
import { ROOM_IN_A_SKETCH, type SketchAsItWas, theLoudnessWrittenAt, theBeatAt } from './sketchEditing.js';
import { theUsualLoudness, type ChordWritten } from './chordsBeside.js';
import { BEGIN_A_SKETCH_OF_A_TAKE } from './inWords.js';
import { sayWhetherIdle } from './dom.js';
import { RUN_ROLL_ID } from './rollTiming.js';
import {
  rollBeganAtMs,
  rollEndedAtMs,
  barsCountedOnItsBeats,
  rollOfTheTake,
  takeWithTheNotesPasted,
  type ArpeggioWay,
  type ChangeCopied,
  type NoteCopied,
  type KeyNamed,
  type RunRoll,
  theNextLineOfTheGrid,
  theLineOfTheGridUnder,
} from '../application/session/RunRoll.js';
import { whatWasChanged, whereToSeeTheChange, type SketchDrawn, type ThingChanged } from './theChangeInView.js';
import { theKeysOfTheChord } from '../domain/harmony/circleOfFifths.js';
import { theNotesAndTheDrumsSwapped } from '../domain/midi/drums.js';
import { takeWithTheDrumLoopsKeptInStep } from '../domain/midi/drumLoops.js';
import type { AppView } from './AppView.js';

/** How the way a chord is broken is said on its button. */
const ARPEGGIO_WAYS: Readonly<Record<ArpeggioWay, string>> = {
  up: 'up',
  down: 'down',
  upAndDown: 'up and back down',
};

/**
 * What the sketch in the drawing asks of the view: the runtime, whose sketches
 * they are, the drawing it is shown in, and the areas that edit it, each
 * through its own controls.
 */
export type TheViewOfTheSketchShown = Pick<
  AppView,
  | 'chordsBeside'
  | 'chosenNotes'
  | 'doc'
  | 'drawing'
  | 'drawingShown'
  | 'driveSyncing'
  | 'drivesNewerCopy'
  | 'drumLoops'
  | 'el'
  | 'listen'
  | 'musicDrawn'
  | 'rollPlayback'
  | 'runtime'
  | 'sheets'
  | 'sketchEditing'
  | 'sketchRecording'
  | 'sketchesList'
  | 'sliceOnTheRuler'
>;

/**
 * The sketch in the drawing: opened, edited or only listened to; its notes or
 * its drums written; what of it can be changed said on the buttons over it;
 * and every change to it kept, drawn, and left able to be put back.
 *
 * How each change is made is its own area's. Kept here are the notes or the
 * change last copied in this page, and where the notes were looked at while
 * the drums are written.
 */
export class SketchShown {
  private readonly host: TheViewOfTheSketchShown;
  /**
   * The notes last copied in this page, for the paste button where the
   * clipboard cannot be read - an app's browser without the API, or a page
   * not served securely - and where it holds something else.
   */
  notesCopiedHere: readonly NoteCopied[] | null = null;
  /**
   * Or the change of key, metre or pace last copied from a flag. Copying it
   * lets go of the notes copied here, and notes copied are pasted before it,
   * so the paste button pastes whichever was copied last.
   */
  changeCopiedHere: ChangeCopied | null = null;
  /**
   * Whether a drag from empty space on such a drawing draws a box to choose
   * notes by - a mouse's as a finger's, as the selection tool says on a
   * sketch. Without it a finger moves the drawing and a mouse points.
   */
  boxOnTheViewer = false;
  /** How far down the notes of a sketch were looked at, while its drums are written: see `writeTheDrums`. */
  private notesLookedAtFrom: number | null = null;

  constructor(host: TheViewOfTheSketchShown) {
    this.host = host;
  }

  /**
   * Draws a sketch again as it is kept now, where it is the one in the
   * editor and something other than the editor changed it: the notes chosen
   * let go of, since they were chosen among notes that are not there now.
   */
  showTheSketchAgain(id: string): void {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = this.theSketchAsDrawn(id);
    if (showing === null || sketch?.id !== id || stored === null) {
      return;
    }
    this.host.rollPlayback.holdTheRoll();
    const roll = this.theRollOfTheSketch(stored);
    this.host.drawingShown.theOtherRollShowing = { ...showing, roll, barLabel: barsCountedOnItsBeats(roll), sketch: { ...sketch, chosen: [] } };
    this.host.drawing.drawTheRollInto();
    this.sayWhatCanBeChanged();
  }

  /**
   * The two buttons that change a recording, as the drawing stands: deleting
   * needs a recording and a key chosen on it that is not its only one, and
   * putting back needs something deleted or moved. Each says what it is waiting for
   * rather than going grey without a word.
   */
  sayWhatCanBeChanged(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const editing = sketch?.editing === true;
    this.host.el.rollEdit.setAttribute('aria-pressed', String(editing));
    if (this.host.drawingShown.theOtherRollShowing?.recording !== undefined) {
      // A recording is a record of what was played: what is edited is a sketch
      // begun from it.
      delete this.host.el.rollEdit.dataset['idle'];
      this.host.el.rollEdit.title = BEGIN_A_SKETCH_OF_A_TAKE;
    } else if (this.host.drawingShown.theOtherRollShowing?.isScore === true) {
      // And a score is what was written, for the same reason.
      delete this.host.el.rollEdit.dataset['idle'];
      this.host.el.rollEdit.title = 'Begin a sketch of this score to edit; the score stays as it is written';
    } else if (this.host.drawingShown.theOtherRollShowing?.onlyToLookAt !== undefined) {
      this.host.el.rollEdit.dataset['idle'] = 'true';
      this.host.el.rollEdit.title = this.host.drawingShown.theOtherRollShowing.onlyToLookAt;
    } else if (sketch === undefined) {
      this.host.el.rollEdit.dataset['idle'] = 'true';
      this.host.el.rollEdit.title = 'Edit the notes. Only a sketch is edited: begin one from a recording or a score.';
    } else {
      delete this.host.el.rollEdit.dataset['idle'];
      this.host.el.rollEdit.title = editing
        ? 'Back to listening: a tap puts the marker'
        : 'Edit the notes: a tap chooses one, a drag moves it';
    }
    this.host.el.rollEdit.setAttribute('aria-label', this.host.el.rollEdit.title);
    this.host.el.rollSelect.setAttribute('aria-pressed', String(sketch === undefined ? this.boxOnTheViewer : sketch.tool === 'selection'));
    // Only a sketch has them, and they are there only while it is edited.
    for (const button of [
      this.host.el.rollDelete,
      this.host.el.rollPaste,
      this.host.el.rollUndo,
      this.host.el.rollRedo,
      this.host.el.rollMark,
      this.host.el.rollRecord,
      this.host.el.rollSing,
      this.host.el.rollDrums,
      this.host.el.rollDrumsHeard,
    ]) {
      button.hidden = sketch === undefined || (button === this.host.el.rollSing && !this.host.runtime.microphone.offered);
      if (editing) {
        delete button.dataset['away'];
      } else {
        button.dataset['away'] = 'true';
      }
    }
    this.host.sketchRecording.sayWhetherItRecords();
    this.sayWhetherTheDrumsAreWritten();
    // The box chooses notes on any drawing: on a sketch while it is edited,
    // and on anything else to copy them out of.
    this.host.el.rollSelect.hidden = false;
    if (editing || sketch === undefined) {
      delete this.host.el.rollSelect.dataset['away'];
    } else {
      this.host.el.rollSelect.dataset['away'] = 'true';
    }
    // Copied out of any drawing; a sketch's notes are chosen only while it is edited.
    if (editing || sketch === undefined) {
      delete this.host.el.rollCopyChosen.dataset['away'];
    } else {
      this.host.el.rollCopyChosen.dataset['away'] = 'true';
    }
    const toCopy = this.host.sketchEditing.theNotesChosen().length > 0;
    const copies = sketch === undefined ? 'Copy the chosen notes, to paste into a sketch' : 'Copy the chosen notes';
    sayWhetherIdle(
      this.host.el.rollCopyChosen,
      toCopy
        ? copies
        : sketch === undefined
          ? `${copies}. Choose some first: draw a box around them.`
          : `${copies}. Choose one first.`,
      !toCopy,
    );
    this.sayWhetherThereIsAnythingToPaste();
    // A chord is two keys or more chosen that go down together.
    const struckTogether = (sketch?.chosen ?? []).some((key) =>
      (sketch?.chosen ?? []).some((other) => other.downAtMs === key.downAtMs && other.midi !== key.midi),
    );
    for (const [button, way] of this.theArpeggioButtons()) {
      const breaks = `Break the chosen chords ${ARPEGGIO_WAYS[way]}, a key a step of the grid`;
      sayWhetherIdle(button, struckTogether ? breaks : `${breaks}. Choose a chord first: notes struck together.`, !struckTogether);
    }

    const chosen = sketch?.chosen ?? [];
    const [only] = chosen;
    if (chosen.length === 0) {
      this.host.el.rollDelete.dataset['idle'] = 'true';
      this.host.el.rollDelete.title = 'Delete a note (Delete). Tap one to choose it.';
    } else {
      delete this.host.el.rollDelete.dataset['idle'];
      this.host.el.rollDelete.title =
        chosen.length === 1 && only !== undefined
          ? `Delete the chosen note, ${this.host.drawing.theNameOfTheRow(only.midi)} (Delete)`
          : `Delete the ${String(chosen.length)} chosen notes (Delete)`;
    }
    this.host.el.rollDelete.setAttribute('aria-label', this.host.el.rollDelete.title);

    this.host.chosenNotes.sayHowLoudTheChosenAre();
    this.host.chordsBeside.nameTheChosenChord();
    this.host.chordsBeside.showTheChordsOfTheKey();

    if ((sketch?.before.length ?? 0) > 0) {
      delete this.host.el.rollUndo.dataset['idle'];
      this.host.el.rollUndo.title = `Put back the last change (${this.theCommandKey()}Z; again with Shift)`;
    } else {
      this.host.el.rollUndo.dataset['idle'] = 'true';
      this.host.el.rollUndo.title = `Undo (${this.theCommandKey()}Z). Nothing has been changed to put back.`;
    }
    this.host.el.rollUndo.setAttribute('aria-label', this.host.el.rollUndo.title);

    if ((sketch?.after.length ?? 0) > 0) {
      delete this.host.el.rollRedo.dataset['idle'];
      this.host.el.rollRedo.title = `Bring back the last change put back (Shift+${this.theCommandKey()}Z)`;
    } else {
      this.host.el.rollRedo.dataset['idle'] = 'true';
      this.host.el.rollRedo.title = `Redo (Shift+${this.theCommandKey()}Z). Nothing has been put back to bring back.`;
    }
    this.host.el.rollRedo.setAttribute('aria-label', this.host.el.rollRedo.title);
  }

  /** Dims the paste where there is nothing to paste: no clipboard to read, and nothing copied here. */
  sayWhetherThereIsAnythingToPaste(): void {
    const canRead = typeof this.host.doc.defaultView?.navigator?.clipboard?.readText === 'function';
    const toPaste = canRead || this.notesCopiedHere !== null || this.changeCopiedHere !== null;
    sayWhetherIdle(
      this.host.el.rollPaste,
      toPaste ? 'Paste where the cursor is' : 'Paste where the cursor is. Copy notes or a change first.',
      !toPaste,
    );
  }

  /** The drawer's buttons that break a chord, and which way each goes. */
  private theArpeggioButtons(): readonly (readonly [HTMLButtonElement, ArpeggioWay])[] {
    return [
      [this.host.el.rollArpeggioUp, 'up'],
      [this.host.el.rollArpeggioDown, 'down'],
      [this.host.el.rollArpeggioUpAndDown, 'upAndDown'],
    ];
  }

  /**
   * A key under the circle pressed while a chord of the lane is chosen: the
   * draft - begun as the chosen chord's own notes - takes the key in, or
   * gives it back where it has it, and is heard as it now is.
   */
  draftTheKey(midi: number): void {
    const over = this.host.chordsBeside.theChordChosenInTheLane();
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.theSketchAsDrawn(sketch.id);
    if (over === null || stored === null) {
      return;
    }
    const was = this.host.chordsBeside.theDraft() ?? theKeysOfTheChord(over.root, over.kind).map((key) => key % 12);
    const pitchClass = ((midi % 12) + 12) % 12;
    const now = was.includes(pitchClass) ? was.filter((each) => each !== pitchClass) : [...was, pitchClass];
    this.host.chordsBeside.chordDraft = { overFromMs: over.fromMs, pitchClasses: now };
    const velocity = theUsualLoudness(stored.events);
    this.host.chordsBeside.soundTheChordTapped(
      this.host.chordsBeside.theKeysOfTheDraft(now).map((key) => ({ midi: key, velocity })),
      over.untilMs - over.fromMs,
    );
    this.host.chordsBeside.showTheCircle();
  }

  /** What a chord's keys would make of the sketch: see `theChordWrittenAtTheHead`. */
  theKeysWrittenAtTheHead(keys: readonly number[]): ChordWritten | null {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = sketch === undefined ? null : this.theSketchAsDrawn(sketch.id);
    if (showing === null || sketch === undefined || stored === null) {
      return null;
    }
    const over = this.host.chordsBeside.theChordChosenInTheLane();
    if (over !== null) {
      return this.host.chordsBeside.theChordWrittenOver(over, keys);
    }
    const roll = showing.roll;
    const origin = rollBeganAtMs(roll);
    const grid = this.host.rollPlayback.theRollsGrid();
    const head = this.host.rollPlayback.headIsAtMs();
    const fromMs = this.host.el.rollSnap.checked ? theLineOfTheGridUnder(roll, head, grid) : head;
    const untilMs = theNextLineOfTheGrid(roll, fromMs, grid, 1) ?? fromMs + theBeatAt(roll, fromMs + origin);
    const velocity = theLoudnessWrittenAt(stored.events, fromMs + origin);
    const { events, pasted } = takeWithTheNotesPasted(
      stored.events,
      keys.map((midi) => ({ afterMs: 0, lengthMs: untilMs - fromMs, midi, velocity, loudness: { level: null, shade: 0 } })),
      fromMs + origin,
    );
    return {
      changes: pasted.length > 0,
      heard: keys,
      struck: pasted.map((key) => key.midi),
      events,
      chosen: pasted,
      shown: pasted.map((key) => ({ midi: key.midi, fromMs, untilMs })),
      velocity,
      lengthMs: untilMs - fromMs,
      headAfterMs: untilMs,
    };
  }

  /** The chosen notes, named by when they begin, as far as the notes have moved. */
  theChosenMovedWith(
    was: readonly MidiFileEvent[],
    now: readonly MidiFileEvent[],
    chosen: readonly KeyNamed[],
  ): readonly KeyNamed[] {
    return chosen.flatMap((key) => {
      const at = was.findIndex((event) => event.kind === 'noteOn' && event.midi === key.midi && event.atMs === key.downAtMs);
      const moved = now[at];
      return moved === undefined ? [] : [{ midi: key.midi, downAtMs: moved.atMs }];
    });
  }

  /**
   * How the command key is written where a title names a shortcut: the Mac's
   * and an iPad's sign, or Ctrl and a plus elsewhere. Asked of the browser,
   * which knows the machine.
   */
  private theCommandKey(): string {
    const platform = this.host.doc.defaultView?.navigator.platform ?? '';
    return /Mac|iPhone|iPad/.test(platform) ? '\u2318' : 'Ctrl+';
  }

  /**
   * Opens a sketch in the viewer, being edited: that is what a sketch is for,
   * and the pencil turns it to listening. Drawn first as it is listened to and
   * then turned to editing, as the pencil turns it, so it opens on its notes
   * rather than at the top of the keyboard.
   */
  showTheSketch(id: string): void {
    const sketch = this.host.runtime.sketches.find(id);
    if (sketch === null) {
      return;
    }
    this.host.runtime.sketches.opened(id);
    this.host.rollPlayback.stopTheRoll();
    this.host.el.sheetTakes.hidden = true;
    this.host.el.sheetScores.hidden = true;
    const roll = this.theRollOfTheSketch(sketch);
    this.host.drawingShown.theOtherRollShowing = {
      roll,
      what: sketch.title,
      why: 'A sketch: no bars to practise until it is written down.',
      ofTheOpenScore: false,
      barLabel: barsCountedOnItsBeats(roll),
      sketch: { id, editing: false, chosen: [], before: [], after: [], tool: 'pencil', drums: false },
    };
    this.host.rollPlayback.rollAtMs = 0;
    this.host.drawing.rollScroller.to(0, 0);
    this.host.drawing.drawTheRollInto();
    this.host.sheets.showTheSheet(this.host.el.sheetRoll);
    this.host.drawingShown.putTheHeadWhereThePageBegins();
    this.host.drawingShown.showTheView();
    this.host.drawingShown.sayWhatWouldBePractised();
    this.host.drawingShown.sayWhatThePictureIsOf();
    this.editTheSketch(true);
    // And whether another device has changed it since: asked as it opens, offered if so.
    void this.host.drivesNewerCopy.askAbout(id);
  }

  /**
   * Turns editing a sketch on or off. What was chosen is let go of either
   * way: a choice belongs to the editing it was made in.
   */
  private editTheSketch(editing: boolean): void {
    // Listened to from here, what was being recorded is written in first.
    this.host.sketchRecording.writeInWhatWasRecorded();
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    if (showing === null || sketch === undefined) {
      return;
    }
    const highest = this.host.drawing.drawnScene?.highest ?? null;
    // The rows asked for are the rows as drawn, as a pinch starts from them:
    // the stylesheet stretches a few rows to fill the room, and eighty-eight
    // would otherwise come back thinner than the notes the finger was on.
    this.host.drawing.rollRowPx = this.host.drawing.theRowAsDrawn();
    this.host.drawingShown.theOtherRollShowing = { ...showing, sketch: { ...sketch, editing, chosen: [] } };
    this.host.drawing.drawTheRollInto();
    // The rows above grow or go, and the notes on the screen stay where they
    // were on it.
    const now = this.host.drawing.drawnScene?.highest ?? null;
    if (highest !== null && now !== null) {
      this.host.drawing.rollScroller.to(this.host.drawing.rollScroller.x, this.host.drawing.rollScroller.y + (now - highest) * this.host.drawing.rollLook.rowPx);
      this.host.drawing.paintTheRoll();
    }
    this.sayWhatCanBeChanged();
  }

  /** Says on the corner's switch whether what is done to the notes is heard. */
  sayWhetherTheEditingIsHeard(): void {
    const heard = this.host.runtime.controller.settings.rollSounds;
    this.host.el.rollSounds.setAttribute('aria-pressed', String(heard));
    this.host.el.rollSounds.title = heard ? 'Notes sound as they are edited' : 'Notes are silent as they are edited: press to hear them';
    this.host.el.rollSounds.setAttribute('aria-label', this.host.el.rollSounds.title);
  }

  /**
   * A sketch as the drawing has it: as it is kept, or - where its drums are
   * being written - with its drums and its notes changed places, so that
   * everything that finds and changes notes finds and changes the drums.
   * What changes it goes back through `changeTheSketchShowing`, which
   * changes them back. Saving, writing down and syncing read it as it is
   * kept.
   */
  theSketchAsDrawn(id: string): StoredSketch | null {
    const stored = this.host.runtime.sketches.find(id);
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    return stored !== null && sketch?.id === id && sketch.drums ? { ...stored, events: theNotesAndTheDrumsSwapped(stored.events) } : stored;
  }

  /**
   * The drawing of a sketch: its notes, and the room for more after them -
   * past the last of them, or past what is reached for in the room, where
   * that is further: the end of the slice laid on it, and the end of a loop
   * being pulled. Taken to the last bar line there is, either is given more
   * bars past it, so it can be taken on as far as it is wanted.
   */
  theRollOfTheSketch(take: Pick<StoredSketch, 'id' | 'events' | 'beats'>): RunRoll {
    const roll = rollOfTheTake(take, ROOM_IN_A_SKETCH);
    const slice = this.host.sliceOnTheRuler.rollSlice;
    const reached = Math.max(
      slice === null || slice.of !== take.id ? Number.NEGATIVE_INFINITY : slice.toMs + rollBeganAtMs(roll),
      this.host.drumLoops.theEndHeldMs() ?? Number.NEGATIVE_INFINITY,
    );
    return Number.isFinite(reached) ? rollOfTheTake(take, ROOM_IN_A_SKETCH, reached) : roll;
  }

  /**
   * Draws the sketch shown again where what is reached for in its room has
   * moved, and the room with it - the sound, unlike where its notes change,
   * going on, since nothing it plays has.
   */
  makeRoomForWhatIsReached(): void {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    const drawn = sketch === undefined ? null : this.theSketchAsDrawn(sketch.id);
    if (showing === null || drawn === null) {
      return;
    }
    const roll = this.theRollOfTheSketch(drawn);
    if (rollEndedAtMs(roll) === rollEndedAtMs(showing.roll)) {
      return;
    }
    this.host.drawingShown.theOtherRollShowing = { ...showing, roll, barLabel: barsCountedOnItsBeats(roll) };
    this.host.drawing.drawTheRollInto();
  }

  /**
   * Turns the drawing of a sketch to its drums, or back to its notes. What
   * was chosen is let go of, as it was chosen among the others; what can be
   * put back is turned with it, so an undo puts back the change it says,
   * whichever is written now.
   */
  private writeTheDrums(drums: boolean): void {
    // What was being recorded is written in first, among the notes.
    this.host.sketchRecording.writeInWhatWasRecorded();
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    if (showing === null || sketch === undefined || sketch.drums === drums) {
      return;
    }
    const turned = (changes: readonly SketchAsItWas[]): readonly SketchAsItWas[] =>
      changes.map((change) => ({ ...change, events: theNotesAndTheDrumsSwapped(change.events), chosen: [] }));
    this.host.drawingShown.theOtherRollShowing = {
      ...showing,
      sketch: { ...sketch, drums, chosen: [], before: turned(sketch.before), after: turned(sketch.after) },
    };
    const drawn = this.theSketchAsDrawn(sketch.id);
    if (drawn !== null) {
      const roll = this.theRollOfTheSketch(drawn);
      this.host.drawingShown.theOtherRollShowing = { ...this.host.drawingShown.theOtherRollShowing, roll, barLabel: barsCountedOnItsBeats(roll) };
    }
    // The notes are kept where they were looked at, for coming back to; the
    // kit is a few rows, drawn from its top. Scrolled once drawn, so the
    // drawing it is scrolled over is the one it is kept for.
    const y = this.host.drawing.rollScroller.y;
    this.host.drawing.drawTheRollInto();
    this.host.drawing.rollScroller.to(this.host.drawing.rollScroller.x, drums ? 0 : (this.notesLookedAtFrom ?? y));
    this.notesLookedAtFrom = drums ? y : null;
    this.host.drawing.paintTheRoll();
    this.sayWhatCanBeChanged();
  }

  /**
   * Changes the sketch on the drawing, and everything drawn from it: the
   * sketch kept, its drawing and its row in the list. A playback going is
   * held where it stands, since it was sounding the sketch before the change.
   */
  changeTheSketchShowing(
    events: readonly MidiFileEvent[],
    before: readonly SketchAsItWas[],
    chosen: readonly KeyNamed[] = [],
    beats?: readonly HeardBeat[],
    after: readonly SketchAsItWas[] = [],
  ): void {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    // Not while the drive's is being taken underneath it: a change worked
    // out from the notes drawn would put back the notes the drive's replaced.
    if (showing === null || sketch === undefined || this.host.driveSyncing.sketchTakenUnderTheEditor === sketch.id) {
      return;
    }
    // Changed where its drums are written, they go back to being drums; and
    // a lap of a loop of them changed, every lap is.
    const kept = this.host.runtime.sketches.find(sketch.id);
    // The first change since it was opened, or since every change was put
    // back: what it was is kept as a version, to be gone back to whatever
    // has been done to it since.
    if (kept !== null && sketch.before.length === 0) {
      this.host.runtime.sketchVersions.keep(kept, 'editing');
    }
    const asKept = sketch.drums ? theNotesAndTheDrumsSwapped(events) : events;
    const changed = this.host.runtime.sketches.changeTheNotes(
      sketch.id,
      kept === null ? asKept : takeWithTheDrumLoopsKeptInStep(kept.events, asKept),
      beats,
    );
    const drawn = changed === null ? null : this.theSketchAsDrawn(sketch.id);
    if (drawn === null) {
      return;
    }
    this.host.rollPlayback.holdTheRoll();
    const roll = this.theRollOfTheSketch(drawn);
    this.host.drawingShown.theOtherRollShowing = {
      ...showing,
      roll,
      barLabel: barsCountedOnItsBeats(roll),
      sketch: { ...sketch, chosen, before, after },
    };
    this.host.drawing.drawTheRollInto();
    this.sayWhatCanBeChanged();
    this.host.sketchesList.renderSketches();
  }

  /**
   * Scrolls the drawing to what an undo or a redo changed in the sketch
   * shown, where none of it is on the screen - otherwise the change is made
   * out of sight, and nothing says where: see `whereToSeeTheChange`.
   */
  showWhereTheSketchChanged(was: SketchDrawn): void {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const now = showing?.sketch === undefined ? null : this.theSketchAsDrawn(showing.sketch.id);
    if (showing !== null && now !== null) {
      // Measured as the sketch changed was drawn again, just before.
      this.bringIntoView(whatWasChanged(was, now));
    }
  }

  /** Scrolls the drawing to some things in it, where none of them is on the screen: see `whereToSeeTheChange`. */
  bringIntoView(things: readonly ThingChanged[]): void {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const scene = this.host.drawing.drawnScene;
    if (showing === null || scene === null) {
      return;
    }
    const scrolled = this.host.drawing.rollScroller;
    const to = whereToSeeTheChange(
      things,
      { x: scrolled.x, y: scrolled.y, widePx: scrolled.viewWidePx, tallPx: scrolled.viewTallPx },
      {
        beganAtMs: rollBeganAtMs(showing.roll),
        pxPerSecond: Number(this.host.el.rollZoom.value),
        rowPx: this.host.drawing.rollLook.rowPx,
        highest: scene.highest,
      },
    );
    if (to !== null && scrolled.to(to.x, to.y)) {
      this.host.drawing.askWhereTheViewIs();
    }
  }

  /** Says on its switches whether the drums are written, and whether they are heard. */
  private sayWhetherTheDrumsAreWritten(): void {
    const drums = this.host.musicDrawn.theDrumsAreWritten();
    this.host.el.rollDrums.setAttribute('aria-pressed', String(drums));
    this.host.el.rollDrums.title = drums
      ? 'Back to the notes'
      : 'Write the drums: a row for each drum, to feel the music by. They go into no file and onto no page.';
    this.host.el.rollDrums.setAttribute('aria-label', this.host.el.rollDrums.title);
    const heard = this.host.runtime.controller.settings.drumsHeard;
    this.host.el.rollDrumsHeard.setAttribute('aria-pressed', String(heard));
    this.host.el.rollDrumsHeard.title = heard ? 'The drums are heard: press to silence them' : 'The drums are silent: press to hear them';
    this.host.el.rollDrumsHeard.setAttribute('aria-label', this.host.el.rollDrumsHeard.title);
    // Loops are of the drums, and made and let go of while they are written.
    this.host.el.rollDrumLoop.hidden = !drums || this.host.drawingShown.theOtherRollShowing?.sketch?.editing !== true;
    this.host.drumLoops.sayWhatTheButtonDoes();
  }

  /** Listens to the buttons over the drawing that change the sketch, and to the keys that do. */
  listen(): void {
    this.host.listen(this.host.el.rollRecord, 'click', () => {
      if (this.host.sketchRecording.isRecording) {
        this.host.sketchRecording.writeInWhatWasRecorded();
      } else {
        this.host.sketchRecording.recordIntoTheSketch();
      }
    });

    this.host.listen(this.host.el.rollSing, 'click', () => {
      if (this.host.sketchRecording.isRecording) {
        this.host.sketchRecording.writeInWhatWasRecorded();
      } else {
        void this.host.sketchRecording.singIntoTheSketch();
      }
    });

    this.host.listen(this.host.el.rollSounds, 'click', () => {
      this.host.runtime.controller.updateSettings({ rollSounds: !this.host.runtime.controller.settings.rollSounds });
      this.sayWhetherTheEditingIsHeard();
    });

    this.host.listen(this.host.el.rollEdit, 'click', () => {
      const showing = this.host.drawingShown.theOtherRollShowing;
      if (showing?.sketch !== undefined) {
        this.editTheSketch(!showing.sketch.editing);
      } else if (showing?.recording !== undefined) {
        this.host.sketchesList.beginASketchOf(showing.recording);
      } else if (showing?.isScore === true) {
        this.host.sketchesList.beginASketchOfTheScore();
      }
    });

    this.host.listen(this.host.el.rollAuthor, 'change', () => {
      const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
      if (sketch !== undefined) {
        this.host.runtime.sketches.changeTheAuthor(sketch.id, this.host.el.rollAuthor.value);
      }
      this.host.chosenNotes.sayHowLoudTheChosenAre();
    });

    this.host.listen(this.host.el.rollDelete, 'click', () => {
      this.host.sketchEditing.deleteTheChosenKeys();
    });

    this.host.listen(this.host.el.rollSelect, 'click', () => {
      const showing = this.host.drawingShown.theOtherRollShowing;
      const sketch = showing?.sketch;
      if (sketch === undefined) {
        this.boxOnTheViewer = !this.boxOnTheViewer;
        this.sayWhatCanBeChanged();
        return;
      }
      if (showing === null) {
        return;
      }
      const tool = sketch.tool === 'selection' ? 'pencil' : 'selection';
      this.host.drawingShown.theOtherRollShowing = { ...showing, sketch: { ...sketch, tool } };
      this.sayWhatCanBeChanged();
    });

    this.host.listen(this.host.el.rollDrumLoop, 'click', () => {
      this.host.drumLoops.makeOrLetGo();
    });

    this.host.listen(this.host.el.rollDrums, 'click', () => {
      this.writeTheDrums(this.host.drawingShown.theOtherRollShowing?.sketch?.drums !== true);
    });

    this.host.listen(this.host.el.rollDrumsHeard, 'click', () => {
      this.host.runtime.controller.updateSettings({ drumsHeard: !this.host.runtime.controller.settings.drumsHeard });
      this.sayWhatCanBeChanged();
      // Heard from now on as asked, a playback going picked up where it is.
      if (this.host.runtime.takePlayer.playing === RUN_ROLL_ID) {
        this.host.rollPlayback.holdTheRoll();
        this.host.rollPlayback.playTheRoll();
      }
    });

    this.host.listen(this.host.el.rollUndo, 'click', () => {
      this.host.sketchEditing.putBackTheLastChange();
    });

    this.host.listen(this.host.el.rollCopyChosen, 'click', () => {
      this.host.sketchEditing.copyTheChosenKeys(false);
    });

    this.host.listen(this.host.el.rollPaste, 'click', () => {
      this.host.sketchEditing.pasteWithTheButton();
    });

    for (const [button, way] of this.theArpeggioButtons()) {
      this.host.listen(button, 'click', () => {
        this.host.chordsBeside.breakTheChosenChords(way);
      });
    }

    this.host.listen(this.host.el.rollRedo, 'click', () => {
      this.host.sketchEditing.bringBackTheLastPutBack();
    });

    this.host.listen(this.host.doc, 'keydown', (event: Event) => {
      this.host.sketchEditing.editByTheKeys(event as KeyboardEvent);
    });

    this.host.listen(this.host.doc, 'paste', (event) => {
      this.host.sketchEditing.pasteTheNotesCopied(event as ClipboardEvent);
    });
  }
}
