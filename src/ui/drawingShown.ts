import { theBeatOfTheClickAt, theClickOfTheTake } from '../domain/midi/MidiFile.js';
import type { StoredSketch } from '../application/SketchLibrary.js';
import { barLines, measureIndexAt } from '../domain/model/Exercise.js';
import { ROOM_IN_A_SKETCH, type SketchAsItWas } from './sketchEditing.js';
import { notesStruckAt, soundsFor } from '../domain/timeline/Timeline.js';
import {
  rollBeganAtMs,
  rollOfTheScore,
  barsCountedOnItsBeats,
  rollOfTheTake,
  type KeyNamed,
  takeOfTheRun,
  type RunRoll,
  theMusicsPlaceAt,
  momentOfTicks,
} from '../application/session/RunRoll.js';
import type { RollGhost } from './rollView.js';
import type { AppView } from './AppView.js';

/**
 * What showing something in the drawing asks of the view: the runtime, the
 * drawing itself and its playback, and the page the music drawn may also be
 * on - its passage, and the sketch it was written down from.
 */
export type TheViewOfTheDrawingShown = Pick<
  AppView,
  | 'drawing'
  | 'el'
  | 'listen'
  | 'places'
  | 'rollPlayback'
  | 'runtime'
  | 'sheets'
  | 'sketchShown'
  | 'sliceOnTheRuler'
  | 'syncControlsFromSettings'
  | 'takesSheet'
  | 'writtenDown'
>;

/**
 * What the drawing is of: the run just played, a recording, the score on the
 * stand, a sketch, or a sketch only to be looked at; opened as that, said in
 * its title and by the buttons it has, and shut. And what joins it to the page
 * where the music is the same: the marker carried from one to the other, and a
 * passage taken from the drawing and practised.
 *
 * Kept here is what is shown, and where the marker stood as it was.
 */
export class DrawingShown {
  private readonly host: TheViewOfTheDrawingShown;
  /** Where the marker stood as the drawing was shown, so shutting it carries the marker only where it was put: see `closeTheRoll`. */
  private headWhereShown: number | null = null;
  /**
   * The playing the picture is of, or `null` for the run just played.
   *
   * A kept recording or a reading out of the history: the picture draws
   * presses and pedal spans against time, and both of those are exactly that
   * written down - so looking at one asks for no second drawing, only for a
   * different answer to "which roll". His: "можливість відчинити будь який
   * recording у MIDI viewer". Each carries what it is and why there is no
   * passage in it to practise, since neither is of the score in front of the
   * reader now.
   */
  theOtherRollShowing: {
    readonly roll: RunRoll;
    readonly what: string;
    readonly why: string;
    readonly isScore?: boolean;
    /**
     * Whether it was played against the score open now, as that score is now -
     * so that the notes the score asks for belong under it.
     */
    readonly ofTheOpenScore: boolean;
    /** What its bars are called, where the open score's numbers are not theirs. */
    readonly barLabel?: (positionTicks: number) => string | null;
    /** The recording it is, where it is one, which a sketch can be begun from. */
    readonly recording?: string;
    /**
     * Where it is a sketch only to be looked at - as the drive has it, or a
     * version of one kept here - what the edit button says about it.
     */
    readonly onlyToLookAt?: string;
    /**
     * The recording it is, where it is one: which, the key chosen on it to be
     * changed, and what it was before each change, the last change last.
     */
    readonly sketch?: {
      readonly id: string;
      /** Whether a touch on the drawing edits the notes rather than placing the marker. */
      readonly editing: boolean;
      /** The keys chosen on it to be changed, a tap at a time. */
      readonly chosen: readonly KeyNamed[];
      /**
       * What a press on empty space does while it is edited: the pencil
       * writes a note, and a finger moves the drawing; selection draws a box
       * around the notes to choose, with a finger as with the mouse.
       */
      readonly tool: 'pencil' | 'selection';
      /**
       * Whether its drums are being written rather than its notes: drawn and
       * changed in their place, the notes left as they are. See
       * `theSketchAsDrawn`.
       */
      readonly drums: boolean;
      /** What it was before each change, the last last: its notes, its beats and the notes chosen. */
      readonly before: readonly SketchAsItWas[];
      /** What each undo took it back from, the last last, for a redo to bring back; gone at the next change. */
      readonly after: readonly SketchAsItWas[];
    };
  } | null = null;

  constructor(host: TheViewOfTheDrawingShown) {
    this.host = host;
  }

  /**
   * Opens the drawing on a sketch only to be looked at and listened to - as
   * the drive has it, or a version of one kept here - saying why it is not
   * edited there, and what the edit button says about it. Over whatever it
   * was asked from, so shutting it goes back there.
   */
  lookAtASketchAsItWas(sketch: StoredSketch, why: string, onlyToLookAt: string): void {
    this.host.rollPlayback.stopTheRoll();
    const roll = rollOfTheTake(sketch, ROOM_IN_A_SKETCH);
    this.theOtherRollShowing = {
      roll,
      what: sketch.title,
      why,
      ofTheOpenScore: false,
      barLabel: barsCountedOnItsBeats(roll),
      onlyToLookAt,
    };
    this.host.rollPlayback.rollAtMs = 0;
    this.host.drawing.rollScroller.to(0, 0);
    this.host.drawing.drawTheRollInto();
    // Raised over the sheet it was asked from, where it was open beneath it.
    this.host.el.sheetRoll.hidden = true;
    this.host.sheets.showTheSheet(this.host.el.sheetRoll);
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
  }

  /**
   * Draws the last run into its sheet and puts it up.
   *
   * Built on opening rather than kept: a roll is a few thousand elements, and
   * the reader who never presses the button should not be paying for them.
   */
  showTheRoll(): void {
    this.theOtherRollShowing = null;
    // A different run is a different thing to keep.
    this.host.el.rollKeep.disabled = false;
    if (this.theRoll() === null) {
      return;
    }
    this.host.rollPlayback.stopTheRoll();
    this.host.rollPlayback.rollAtMs = 0;
    this.host.drawing.rollScroller.to(0, 0);
    this.host.drawing.drawTheRollInto();
    this.host.sheets.showTheSheet(this.host.el.sheetRoll);
    this.putTheHeadWhereThePageBegins();
    // Measured after it is on the screen and not before. A hidden sheet has no
    // width, so the box saying which part of the run is in view was worked out
    // against nothing, found nothing to say, and stayed away until the first
    // scroll re-measured it. His: "minimap синій прямокутник не зявляється при
    // відчинені діалогу, а тільки при першому скролі".
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
  }

  /**
   * Everything that follows the part of the run on the screen, in one frame:
   * the tiles near it, and then the boxes on the maps saying where it is.
   *
   * The tiles first, because they measure the drawing and then write only
   * inside it; the boxes after, measuring a drawing already laid out. The
   * other way round, the boxes' writes made the tiles' measuring lay the page
   * out a second time.
   */
  showTheView(): void {
    this.host.drawing.measureTheRoll();
    this.host.drawing.paintTheRoll();
    this.host.drawing.sayWhereTheViewIs();
  }

  /**
   * Files the run being looked at with the recordings.
   *
   * The same list, the same player and the same file format as anything played
   * outside a run: what was kept is a stream of notes with times on it, and
   * where it came from is not something the list has to know.
   */
  private keepTheRun(): void {
    const roll = this.theRoll();
    // Which never refuses from here: the picture cannot be opened for a run
    // with nothing played in it, so the button is never on offer for one. The
    // branch is the type's, not a rule of its own.
    const take = roll === null ? null : takeOfTheRun(roll);
    if (take === null) {
      return;
    }
    this.host.runtime.takes.keepTake(take, Date.now());
    // Kept, and the button says so. Pressed again it would file a second copy
    // of the same run under a second name, and the list is short enough that
    // two of everything is the whole of what makes it useless. His: "коли
    // натискається Keep - можеш зробити щоб кнопка становилась disabled".
    this.host.el.rollKeep.disabled = true;
    this.host.takesSheet.renderTakes();
  }

  /**
   * Moves one end of the passage to where the marker stands.
   *
   * The marker and not the finger: it is already the one thing in this sheet
   * that means "here", it snaps to the beat the reader meant, and it is what
   * the playback is following - so there is one answer to "where" rather than
   * two that can disagree.
   *
   * Applied at once, the way the markers on the score are. There is nothing to
   * confirm: a passage is a setting, and the button beside these is for going
   * to it rather than for agreeing to it.
   */
  private takeAnEndFromTheMarker(end: 'from' | 'to'): void {
    const controller = this.host.runtime.controller;
    const measureIndex = this.theBarOnThePageAt(this.host.rollPlayback.headIsAtMs());
    if (measureIndex === null) {
      return;
    }
    const bar = measureIndex + 1;
    const { firstBar, lastBar } = controller.pieceBarRange;
    const settings = controller.settings;
    const from = end === 'from' ? bar : (settings.rangeFromBar ?? firstBar);
    const to = end === 'to' ? bar : (settings.rangeToBar ?? lastBar);
    controller.choosePassage(from, to);
    // The same as dragging a marker on the score, because it is the same act:
    // everything that draws the passage is drawn again. Without it the setting
    // changed and the page did not - the markers stood round the passage that
    // was there before, and stayed there until something else happened to
    // redraw them. His: "слайси ставляться з MIDI editor - але одразу не
    // перемальовуються... коли натискаю Practise this".
    this.host.syncControlsFromSettings();
    this.sayWhatWouldBePractised();
    // And the slice in the drawing, which is the passage.
    this.host.sliceOnTheRuler.followTheSlice();
  }

  /**
   * Closes the picture and puts the reader in front of the music it named.
   *
   * The whole point of choosing a passage here: the stretch that went wrong is
   * visible in the drawing and nowhere else, and reaching it afterwards meant
   * finding it again on the page. His: "кнопку apply and jump to the slice щоб
   * перемкнутись на слайс з нот, та гравець міг ще раз спробувати цю частину".
   */
  private goAndPractiseThePassage(): void {
    // To the passage's beginning, and not where the marker was left.
    this.closeTheRoll(false);
    this.host.runtime.controller.cursorToStart();
  }

  /**
   * Puts the picture away, however the reader asked for it to go.
   *
   * One place, because closing it is three things and not one: the playback
   * stops, its own options go with it - a sheet left standing over a picture
   * that has been put away is a dialog about nothing - and the sheet closes.
   * Written at each way out instead, the ways out drift apart, which is how
   * one of them ended up not being a way out at all.
   */
  private closeTheRoll(carryTheMarker = true): void {
    // Where the marker was put, the page's music begins: the bar it is in,
    // since a run begins on a bar line - asked before the playback stops,
    // which takes it back to the beginning, and before the sheet goes, while
    // the drawing is still the one it is in. Only where it was put: shown
    // and shut, a drawing changes nothing, and one of a run begun later in
    // the piece would otherwise move the page's beginning to the run's.
    const placed = this.host.rollPlayback.rollPlacedAtMs;
    const bar = carryTheMarker && placed !== this.headWhereShown ? this.theBarOnThePageAt(placed) : null;
    // And the bar the page begins at now, for a page written again with the
    // marker left alone: the writing is a new score, which would begin at its
    // first bar. Asked before the playback stops, as the marker is.
    const controller = this.host.runtime.controller;
    const pageBegan = carryTheMarker ? (controller.currentTimeline?.steps[controller.beginsAt]?.measureIndex ?? null) : null;
    this.host.rollPlayback.stopTheRoll();
    // And shown there: put in the drawing, it may be on a page not showing.
    const beginAtThe = (at: number | null): void => {
      if (at !== null) {
        this.host.places.beginAt(at);
        this.host.runtime.renderer.showTheMarker();
      }
    };
    this.host.el.sheetRollOptions.hidden = true;
    this.host.el.sheetRoll.hidden = true;
    // The page written from a sketch changed in it is written again, so the
    // page and the sketch never disagree - and begins at the marker once it
    // is, or where it began before.
    const onThePage = this.host.writtenDown.theSketchOfThePage();
    const now = onThePage === null ? null : this.host.runtime.sketches.find(onThePage.sketch.id);
    if (onThePage !== null && now !== null && now !== onThePage.sketch) {
      void this.host.writtenDown.writeDownTheSketch(now.id, this.host.el.sheetRoll).then(() => {
        beginAtThe(bar ?? pageBegan);
      });
      return;
    }
    beginAtThe(bar);
  }

  /**
   * The bar of the music on the page that a moment of the drawing shown is
   * in, by its place in the playing from nought; none where the drawing is
   * not of the page's music. The run just played and the score's own
   * drawing are of the score, and say so by the beats they carry; a sketch
   * is of the page written down from it, whose bars are its bars counted on
   * its beats, as the writing counts them.
   */
  theBarOnThePageAt(atMs: number): number | null {
    const roll = this.theRoll();
    const showing = this.theOtherRollShowing;
    if (roll === null) {
      return null;
    }
    const stored = this.theSketchShownOnThePage();
    if (stored !== null) {
      const beat = theBeatOfTheClickAt(stored.events, stored.beats, atMs + rollBeganAtMs(roll));
      return beat === null ? null : beat.bar - 1;
    }
    const exercise = this.host.runtime.controller.currentTimeline?.exercise;
    // A beat carries the run's own clock, and a moment of the drawing is from its beginning.
    const ticks = showing !== null && !showing.ofTheOpenScore ? null : theMusicsPlaceAt(roll, atMs + rollBeganAtMs(roll));
    return exercise === undefined || ticks === null ? null : measureIndexAt(exercise, ticks);
  }

  /** Where a bar of the music on the page begins in the drawing shown, from its beginning: see `theBarOnThePageAt`. */
  theMomentOfTheBarOnThePage(measureIndex: number): number | null {
    const roll = this.theRoll();
    const showing = this.theOtherRollShowing;
    if (roll === null) {
      return null;
    }
    const stored = this.theSketchShownOnThePage();
    if (stored !== null) {
      const downbeat = (theClickOfTheTake(stored.events, stored.beats) ?? []).filter((beat) => beat.beat === 0)[measureIndex];
      return downbeat === undefined ? null : downbeat.atMs - rollBeganAtMs(roll);
    }
    const exercise = this.host.runtime.controller.currentTimeline?.exercise;
    const startTicks = exercise === undefined ? undefined : barLines(exercise)[measureIndex]?.startTicks;
    return (showing !== null && !showing.ofTheOpenScore) || startTicks === undefined ? null : momentOfTicks(roll, startTicks);
  }

  /** The sketch shown, as it is kept, where the page is the one written down from it; none otherwise. */
  theSketchShownOnThePage(): StoredSketch | null {
    const sketch = this.theOtherRollShowing?.sketch;
    return sketch === undefined || this.host.writtenDown.theSketchOfThePage()?.sketch.id !== sketch.id ? null : this.host.runtime.sketches.find(sketch.id);
  }

  /** Puts the marker of the drawing just shown where a run of the page's music would begin, where the drawing is of it. */
  putTheHeadWhereThePageBegins(): void {
    const bar = this.host.runtime.controller.barARunBeginsAt;
    const at = bar === null ? null : this.theMomentOfTheBarOnThePage(bar);
    if (at !== null && at > 0) {
      this.host.rollPlayback.putTheHeadAt(at);
      this.host.rollPlayback.bringTheHeadIntoView();
    }
    this.headWhereShown = this.host.rollPlayback.rollPlacedAtMs;
  }

  /**
   * The roll the picture is of: a recording if one was opened, else the run.
   *
   * One accessor and not a question asked in nine places, because the answer
   * has to be the same for the drawing, the marker, the playback and the map.
   */
  theRoll(): RunRoll | null {
    return this.theOtherRollShowing?.roll ?? this.host.runtime.controller.lastRoll;
  }

  /**
   * Opens the picture on a kept recording instead of on the last run.
   *
   * Nothing is drawn differently. What is missing is the grid, and it is
   * missing by itself: a recording has no beats written down, because nothing
   * was keeping its time. Lines across free playing would be a metre nobody
   * played claiming to be the one that was.
   */
  showTheTake(id: string): void {
    const take = this.host.runtime.takes.find(id);
    if (take === null) {
      return;
    }
    this.host.rollPlayback.stopTheRoll();
    // The list steps aside. Asking to look at a recording is asking for the
    // picture, and the sheet it was asked from stood over the thing it had just
    // opened. His: "діалог з recordings перекриває сам MIDI viewer коли я обрав
    // look at this take".
    this.host.el.sheetTakes.hidden = true;
    const roll = rollOfTheTake(take);
    this.theOtherRollShowing = {
      roll,
      what: 'A recording',
      why: 'Free playing: no bars to practise.',
      ofTheOpenScore: false,
      // Played to the click, its bars are its own, counted from its first.
      barLabel: barsCountedOnItsBeats(roll),
      recording: id,
    };
    this.host.rollPlayback.rollAtMs = 0;
    this.host.drawing.rollScroller.to(0, 0);
    this.host.drawing.drawTheRollInto();
    this.host.sheets.showTheSheet(this.host.el.sheetRoll);
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
  }

  /**
   * Opens the picture on the score itself: its written notes, pedal spans and
   * bars, with no performance to measure.
   */
  private showTheScoreRoll(): void {
    // A page written from a sketch is looked at as the sketch, to be edited.
    const onThePage = this.host.writtenDown.theSketchOfThePage();
    if (onThePage !== null) {
      this.host.sketchShown.showTheSketch(onThePage.sketch.id);
      return;
    }
    const timeline = this.host.runtime.controller.currentTimeline;
    const exercise = timeline?.exercise ?? this.host.runtime.controller.currentExercise;
    if (exercise === null || timeline === null) {
      return;
    }
    this.host.rollPlayback.stopTheRoll();
    this.theOtherRollShowing = {
      roll: rollOfTheScore(exercise, timeline),
      what: exercise.title || 'The score',
      why: '',
      isScore: true,
      ofTheOpenScore: true,
    };
    this.host.rollPlayback.rollAtMs = 0;
    this.host.drawing.rollScroller.to(0, 0);
    this.host.drawing.drawTheRollInto();
    this.host.sheets.showTheSheet(this.host.el.sheetRoll);
    this.putTheHeadWhereThePageBegins();
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
  }

  /**
   * Puts away what only a run can answer.
   *
   * A recording has no passage to practise and no bar to point at - it is not
   * of this score, or of any - and keeping it again would file a second copy of
   * something already in the list.
   *
   * A score on the other hand *is* of this music: its bars are available to
   * choose from and practise, though keeping it again is still hidden since it
   * is already in the library.
   */
  sayWhatThePictureIsOf(): void {
    const other = this.theOtherRollShowing;
    this.host.el.rollKeep.hidden = other !== null;
    this.host.sketchShown.sayWhatCanBeChanged();
    const isScore = other?.isScore ?? false;
    this.host.el.rollFrom.disabled = other !== null && !isScore;
    this.host.el.rollTo.disabled = other !== null && !isScore;
    this.host.el.rollTitle.textContent = other?.what ?? 'What you played';
    // Only a sketch is named by the reader; a recording and a score are what
    // they were.
    if (other?.sketch === undefined) {
      delete this.host.el.rollTitle.dataset['renamable'];
      this.host.el.rollTitle.removeAttribute('title');
    } else {
      this.host.el.rollTitle.dataset['renamable'] = 'true';
      this.host.el.rollTitle.title = 'Rename this sketch';
    }
    if (other !== null) {
      if (isScore) {
        this.sayWhatWouldBePractised();
      } else {
        this.host.el.rollPractise.disabled = true;
        this.host.el.rollPassageWhat.textContent = other.why;
      }
    }
  }

  /**
   * Whether the drawing is of playing nobody judged - a recording or a
   * sketch - whose notes are coloured by the hand that plays them, on the
   * drawing and on the strip beside it alike.
   */
  nothingOnTheDrawingIsJudged(): boolean {
    return this.theOtherRollShowing?.recording !== undefined || this.theOtherRollShowing?.sketch !== undefined;
  }

  /** Says which bars the buttons have settled on, and whether there is one. */
  sayWhatWouldBePractised(): void {
    const { rangeFromBar, rangeToBar } = this.host.runtime.controller.settings;
    const chosen = rangeFromBar !== null || rangeToBar !== null;
    const { firstBar, lastBar } = this.host.runtime.controller.pieceBarRange;
    this.host.el.rollPassageWhat.textContent = chosen
      ? `Bars ${rangeFromBar ?? firstBar}\u2013${rangeToBar ?? lastBar}`
      : 'The whole piece';
    this.host.el.rollPractise.disabled = !chosen;
  }

  /**
   * Whether a machine kept the time of the run being drawn.
   *
   * A property of the frame it was played in rather than of anything the reader
   * chose, and read off the report rather than off the current setting, because
   * the setting may have moved since the run. Unknown counts as keeping time:
   * that is what every mode but one does.
   */
  theRunKeptTime(): boolean {
    const frame = this.host.runtime.controller.lastReport?.modeId;
    return frame === undefined || this.host.runtime.modes.get(frame).requiresMetronome;
  }

  /**
   * The notes the music asked for, where the reader wants to see them.
   *
   * Read off the timeline rather than the run, because that is what the run was
   * measured against - including the notes it never got, which are the ones
   * worth seeing. The hand is the one being practised: a reader working the left
   * hand is not being shown the right hand's notes as something they missed.
   * For the score itself, both hands are shown so the outlines match what was
   * written across the whole piece.
   */
  theNotesAskedFor(): readonly RollGhost[] {
    const timeline = this.host.runtime.controller.currentTimeline;
    if (!this.host.el.rollGhosts.checked || timeline === null) {
      return [];
    }
    // Only under what was played on this score. Under a reading of another
    // piece the open score's notes are somebody else's question drawn beneath
    // its answer.
    if (this.theOtherRollShowing?.ofTheOpenScore === false) {
      return [];
    }
    const isScore = this.theOtherRollShowing?.isScore ?? false;
    const hand = isScore ? null : this.host.runtime.controller.settings.handStaff;
    const asked: RollGhost[] = [];
    for (const step of timeline.steps) {
      // The same notes, for the same lengths, that the score's own roll is
      // drawn from and the playback sounds: worked out in one place.
      for (const note of notesStruckAt(step, hand)) {
        asked.push({
          midi: note.midi,
          fromTicks: step.onsetTicks,
          untilTicks: step.onsetTicks + soundsFor(note),
          stepIndex: step.index,
        });
      }
    }
    return asked;
  }

  /** Listens to it being asked for and shut, kept, and a passage taken from it. */
  listen(): void {
    this.host.listen(this.host.el.focusRoll, 'click', () => {
      this.showTheScoreRoll();
    });

    this.host.listen(this.host.el.rollClose, 'click', () => {
      this.closeTheRoll();
    });

    this.host.listen(this.host.el.rollOptionsClose, 'click', () => {
      this.host.el.sheetRollOptions.hidden = true;
    });

    this.host.listen(this.host.el.rollKeep, 'click', () => {
      this.keepTheRun();
    });

    this.host.listen(this.host.el.rollFrom, 'click', () => {
      this.takeAnEndFromTheMarker('from');
    });

    this.host.listen(this.host.el.rollTo, 'click', () => {
      this.takeAnEndFromTheMarker('to');
    });

    this.host.listen(this.host.el.rollPractise, 'click', () => {
      this.goAndPractiseThePassage();
    });
  }
}
