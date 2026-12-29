import { midiToLabel } from '../domain/model/Pitch.js';
import { barLines, barNumberOf } from '../domain/model/Exercise.js';
import { RUN_ROLL_ID } from './rollTiming.js';
import { rollBeganAtMs, type KeyNamed, type RolledPress, type RunRoll } from '../application/session/RunRoll.js';
import {
  paintTheChords,
  paintThePedal,
  paintTheGrid,
  paintTheRuler,
  theInksOf,
  type RollInks,
  type RollViewport,
  type Surface,
} from './rollPainter.js';
import { RollScroller } from './rollScroller.js';
import {
  drawTheMap,
  drawThePitchMap,
  drawTheRoll,
  rowFromTap,
  theCanvasesOf,
  theKeysStripOf,
  theMapOfThePitches,
  stretchesIn,
  thePitchesOfTheRun,
  theSceneOfTheRoll,
  whatTheChordsSayAt,
  whatThePedalSaysAt,
  theKeyAt,
  whatTheGridSaysAt,
  whatTheRulerSaysAt,
  type RollCanvases,
  type RollPitches,
  type RollScene,
  shareOfTheRun,
  scrollForTheWindowAt,
  theWindowOnTheRun,
  timeFromTap,
  theHeadsOf,
  type RollGhost,
  type RollHeads,
} from './rollView.js';
import { DRUM_KIT, theDrumOf } from '../domain/midi/drums.js';
import { paintTheVoice } from './voicePainter.js';
import type { AppView } from './AppView.js';

/**
 * A canvas whose size is already known, so the painter is told it rather than
 * made to ask the page.
 */
function sized(canvas: HTMLCanvasElement, widePx: number, tallPx: number): Surface {
  return {
    clientWidth: widePx,
    clientHeight: tallPx,
    get width() {
      return canvas.width;
    },
    set width(value: number) {
      canvas.width = value;
    },
    get height() {
      return canvas.height;
    },
    set height(value: number) {
      canvas.height = value;
    },
    getContext: (kind) => canvas.getContext(kind),
  };
}

/**
 * What drawing the notes asks of the view: the runtime, the run or the sketch
 * to draw and where its head is, and the areas that draw something of their
 * own over it - the chords, the slice, the loops, the keys of the strip.
 */
export type TheViewOfTheDrawing = Pick<
  AppView,
  | 'changesAtABeat'
  | 'chordsBeside'
  | 'doc'
  | 'drawingShown'
  | 'drumLoops'
  | 'el'
  | 'keysOnTheStrip'
  | 'listen'
  | 'musicDrawn'
  | 'rollNavigation'
  | 'rollPlayback'
  | 'runtime'
  | 'sketchEditing'
  | 'sketchRecording'
  | 'sliceOnTheRuler'
>;

/**
 * The drawing of a run or a sketch on the screen: what is in it, placed in the
 * music's own time; where the view stands on it, and how big; the two maps
 * beside it; the rows of the keys sounding lit; and what is under a point of
 * it, asked for by whatever is pressed or dragged there.
 *
 * Kept here are the canvases and what was last drawn on them, and the frame
 * the maps are next drawn in: let go of as the view goes.
 */
export class DrawingOnTheScreen {
  private readonly host: TheViewOfTheDrawing;
  /** A frame asked for to redraw the map's box, and not yet arrived. */
  private mapFrame: number | null = null;
  /** The notes of the drawing by pitch, for the map down its side. */
  private rollPitches: RollPitches | null = null;
  /** The head's marks, found once as the drawing is made rather than looked for every frame. */
  rollHeads: RollHeads | null = null;
  /** What the drawing shows, placed in the run's own time: see `RollScene`. */
  drawnScene: RollScene | null = null;
  /** The canvases it is painted on and the strip of keys, found once as it is drawn. */
  rollCanvases: RollCanvases | null = null;
  rollKeysStrip: HTMLElement | null = null;
  /** Where the view stands on the drawing: see `RollScroller`. */
  readonly rollScroller = new RollScroller();
  /** How tall a row is, and the ruler and the pedal lane, as last measured. */
  rollLook = { rowPx: 13, rulerTallPx: 0, chordsTallPx: 0, pedalTallPx: 0 };
  /** The colours it is painted in, read off the stylesheet once and again when those change. */
  rollInks: RollInks | null = null;
  /** What that map last drew, so a scroll that changes nothing on it redraws nothing. */
  private pitchMarksDrawn = '';
  /**
   * How tall a row of pitch is drawn, in pixels.
   *
   * Here rather than on a control of its own, because a pinch down the page is
   * the whole of how it is asked for: the width has a slider because he found
   * the gesture first and the slider second, and the height has not been asked
   * for anywhere but under two fingers. The stylesheet's own value is the same
   * number, and is what is drawn until the first pinch.
   */
  rollRowPx = 13;
  /** The rows of the keys sounding now: see `lightTheSoundingRows`. */
  private soundingRows: readonly number[] = [];
  /** What the rows sounding last were, so a frame that changes nothing draws nothing. */
  private soundingRowsSaid = '';
  /**
   * The drums whose letters are down, one for each: a drum held on both
   * rows of letters is down until both come up. Lit on their rows as keys
   * held are, and nothing else's - not a chord's, which they would be as keys.
   */
  readonly drumsDown: number[] = [];
  /** The stretch of the run the map down the side last marked, to mark again when a key sounds. */
  private pitchWindow: { readonly fromShare: number; readonly widthShare: number } | null = null;

  constructor(host: TheViewOfTheDrawing) {
    this.host = host;
  }

  /**
   * Stands the head on the map where it stands in the drawing.
   *
   * The map is where the reader looks to find a place; leaving off the one
   * place they have already chosen made them look back at the drawing to see
   * where they were. His: "можеш до мінімапу додати позицію курсору".
   */
  sayWhereTheHeadIs(): void {
    const roll = this.host.drawingShown.theRoll();
    if (roll === null) {
      return;
    }
    // Moved, not placed, for the same reason the box beside it is: the head is
    // written to on every tick of a playback, and `left` is a layout each time.
    // The element is as wide as the map and all of it is transparent but its
    // left edge, so a share of the map is a share of the element.
    //
    // On the clock the run was played by, which is what every mark on the map
    // is placed on: the head counts from the run's own nought. Handed over as
    // it was, it read as a moment long before the run began - a minute into a
    // session, a minute before - and was held at the left edge whatever it
    // did. His: "курсор на ньому не оновлюється, а завжди стоїть на самому
    // початку".
    const share = shareOfTheRun(roll, rollBeganAtMs(roll) + this.host.rollPlayback.headIsAtMs());
    this.host.el.rollMapHead.style.transform = `translateX(${(share * 100).toFixed(3)}%)`;
  }

  /**
   * Asks for the view to be shown again - the tiles and the boxes - and at
   * most once a frame.
   *
   * A scroll can fire many times between two frames, and every one of them used
   * to redraw the box. Drawn more often than the screen is painted, the extra
   * ones are thrown away - and they are not free, because each measures the
   * drawing again.
   *
   * The frame is what the scrolling goes through, and a zoom as well: measuring
   * the drawing straight after resizing it lays the whole of it out there and
   * then, and a pinch asks several times a frame. A redraw and the sheet
   * opening show it straight away, being single events with nothing to
   * coalesce.
   */
  askWhereTheViewIs(): void {
    const view = this.host.doc.defaultView;
    if (view === null || typeof view.requestAnimationFrame !== 'function') {
      this.host.drawingShown.showTheView();
      return;
    }
    if (this.mapFrame !== null) {
      return;
    }
    this.mapFrame = view.requestAnimationFrame(() => {
      this.mapFrame = null;
      this.host.drawingShown.showTheView();
    });
  }

  /**
   * Tells the scroller how big the view and the drawing are, off the page.
   *
   * Read before anything in the frame is written, so reading it lays nothing
   * out that a write had just unsettled. The lanes do not change size when the
   * run is scrolled or zoomed, so this is the same answer every frame until
   * the sheet itself does.
   */
  measureTheRoll(): void {
    const scene = this.drawnScene;
    const canvases = this.rollCanvases;
    if (scene === null || canvases === null) {
      return;
    }
    const lane = (canvas: HTMLCanvasElement): { widePx: number; tallPx: number } => ({
      widePx: canvas.parentElement?.clientWidth ?? 0,
      tallPx: canvas.parentElement?.clientHeight ?? 0,
    });
    const grid = lane(canvases.grid);
    const rowPx = this.theRowAsDrawn();
    this.rollLook = {
      rowPx,
      rulerTallPx: lane(canvases.ruler).tallPx,
      chordsTallPx: lane(canvases.chords).tallPx,
      pedalTallPx: lane(canvases.pedal).tallPx,
    };
    this.rollScroller.size(grid, {
      widePx: (scene.lengthMs / 1000) * Number(this.host.el.rollZoom.value),
      tallPx: scene.rows * rowPx,
    });
  }

  forgetTheMapFrame(): void {
    const view = this.host.doc.defaultView;
    if (this.mapFrame !== null && view !== null) {
      view.cancelAnimationFrame(this.mapFrame);
    }
    this.mapFrame = null;
  }

  /**
   * Draws the box saying which part of the run is on the screen.
   *
   * Hidden rather than guessed at where nothing has been laid out: a box
   * claiming to show the whole run at the moment the reader can see none of it
   * is worse than no box.
   */
  sayWhereTheViewIs(): void {
    const widths = this.theRunsWidths();
    const heights = this.theRunsHeights();
    this.showTheWindow(theWindowOnTheRun(widths.scrolledToPx, widths.viewWidePx, widths.wholeWidePx));
    this.showTheRowsInView(
      theWindowOnTheRun(heights.scrolledDownPx, heights.viewTallPx, heights.wholeTallPx),
    );
  }

  /**
   * Draws the box, given where it goes.
   *
   * Told rather than measuring for itself, so that a zoom can hand it numbers
   * it has already read and nothing reads the drawing after writing to it.
   */
  showTheWindow(window: { readonly fromShare: number; readonly widthShare: number } | null): void {
    // Whatever moves this box moves the stretch of time on the screen, and
    // that is what the map down the side marks the notes of.
    this.markThePitchesIn(window);
    this.host.el.rollMapWindow.hidden = window === null;
    if (window === null) {
      return;
    }
    // The width is still a width: it changes when the zoom or the screen does,
    // and a box whose width were a scale would wear a scaled border with it.
    this.host.el.rollMapWindow.style.width = `${(window.widthShare * 100).toFixed(3)}%`;
    // Moved rather than placed. A transform is handed to the compositor and
    // changes no layout at all, where `left` is a layout on the map and makes
    // the next measurement of the drawing wait for one. That was the whole of
    // it: read the drawing, write a percentage, read it again - and each read
    // after a write had to lay out a drawing that can be thousands of notes
    // wide, on every scroll event. His: "чи можна якось швидкість оновлення
    // зони minimap прискорити? Я хочу щоб все йшло плавно".
    //
    // The share is of the *map*, and a transform's per cent is of the element
    // being moved, which is the window - so it is put in the window's own
    // widths. The division is safe: a window is drawn only where it has width.
    const along = (window.fromShare / window.widthShare) * 100;
    this.host.el.rollMapWindow.style.transform = `translateX(${along.toFixed(3)}%)`;
  }

  /**
   * Marks, down the side, the rows with a note in the stretch of time on the screen.
   *
   * Nothing where that stretch is not known: marks for a view nobody can see
   * would be marks of nothing in particular.
   */
  private markThePitchesIn(
    window: { readonly fromShare: number; readonly widthShare: number } | null,
  ): void {
    this.pitchWindow = window;
    const marks =
      window === null || this.rollPitches === null
        ? []
        : theMapOfThePitches(this.rollPitches, window, this.soundingRows);
    const said = marks.map((mark) => `${mark.kind}@${mark.fromShare}/${mark.heightShare}`).join();
    if (said === this.pitchMarksDrawn) {
      return;
    }
    this.pitchMarksDrawn = said;
    // The box stays over the marks, and stays the same element.
    this.host.el.rollPitchMap.replaceChildren(drawThePitchMap(marks), this.host.el.rollPitchMapWindow);
  }

  /**
   * Draws the box saying which rows are on the screen.
   *
   * The same box as the one under the drawing, turned on its side: a height
   * where that has a width, and moved by a transform for the same reason.
   */
  private showTheRowsInView(window: { readonly fromShare: number; readonly widthShare: number } | null): void {
    this.host.el.rollPitchMapWindow.hidden = window === null;
    if (window === null) {
      return;
    }
    this.host.el.rollPitchMapWindow.style.height = `${(window.widthShare * 100).toFixed(3)}%`;
    const along = (window.fromShare / window.widthShare) * 100;
    this.host.el.rollPitchMapWindow.style.transform = `translateY(${along.toFixed(3)}%)`;
  }

  /** Scrolls the drawing up or down to the rows a finger is on, down the side. */
  private showTheRowsWhereTheyWerePointedAt(event: PointerEvent): void {
    const box = this.host.el.rollPitchMap.getBoundingClientRect();
    if (box.height <= 0) {
      return;
    }
    const share = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    const heights = this.theRunsHeights();
    const to = scrollForTheWindowAt(share, heights.viewTallPx, heights.wholeTallPx);
    this.rollScroller.to(this.rollScroller.x, to);
    this.showTheRowsInView(theWindowOnTheRun(to, heights.viewTallPx, heights.wholeTallPx));
    this.askWhereTheViewIs();
  }

  /** Scrolls the drawing to the part of the run a finger is on the map. */
  private showTheRunWhereItWasPointedAt(event: PointerEvent): void {
    const box = this.host.el.rollMap.getBoundingClientRect();
    if (box.width <= 0) {
      return;
    }
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const widths = this.theRunsWidths();
    const to = scrollForTheWindowAt(share, widths.viewWidePx, widths.wholeWidePx);
    this.rollScroller.to(to, this.rollScroller.y);
    this.showTheWindow(theWindowOnTheRun(to, widths.viewWidePx, widths.wholeWidePx));
    this.askWhereTheViewIs();
  }

  /** The drawing measured along the run: where the view stands, how wide it is, and the whole. */
  theRunsWidths(): {
    readonly scrolledToPx: number;
    readonly viewWidePx: number;
    readonly wholeWidePx: number;
  } {
    const scrolled = this.rollScroller;
    return {
      scrolledToPx: scrolled.x,
      viewWidePx: scrolled.viewWidePx,
      wholeWidePx: scrolled.wholeWidePx,
    };
  }

  /** And down it, as rows of pitch. */
  theRunsHeights(): {
    readonly scrolledDownPx: number;
    readonly viewTallPx: number;
    readonly wholeTallPx: number;
  } {
    const scrolled = this.rollScroller;
    return {
      scrolledDownPx: scrolled.y,
      viewTallPx: scrolled.viewTallPx,
      wholeTallPx: scrolled.wholeTallPx,
    };
  }

  /** The keys held down now: on any input, on the strip beside the drawing, and on a row of it. */
  theKeysHeld(): readonly number[] {
    return [
      ...this.host.runtime.recorder.keysDown,
      ...[this.host.keysOnTheStrip.keyHeldOnTheStrip, this.host.sketchEditing.rowHeld].flatMap((key) => (key === null ? [] : [key.midi])),
    ];
  }

  /** The key of the drawing under a point on the screen, as the pointer's hover finds it. */
  theKeyUnder(point: { readonly clientX: number; readonly clientY: number }): RolledPress | null {
    const roll = this.host.drawingShown.theRoll();
    const scene = this.drawnScene;
    const at = this.thePointOnTheDrawing(point);
    return roll === null || scene === null || at === null
      ? null
      : theKeyAt(roll, scene, at.atMs, at.row, Number(this.host.el.rollZoom.value));
  }

  /** Where a point on the screen is on the drawing: a moment of the run, and a row. */
  thePointOnTheDrawing(point: {
    readonly clientX: number;
    readonly clientY: number;
  }): { readonly atMs: number; readonly row: number } | null {
    const grid = this.host.el.rollBody.firstElementChild?.querySelector<HTMLElement>('.roll__grid') ?? null;
    if (grid === null) {
      return null;
    }
    // The grid stands still over the run, which is where the view says.
    const box = grid.getBoundingClientRect();
    const atMs = timeFromTap(point.clientX - box.left + this.rollScroller.x, Number(this.host.el.rollZoom.value));
    const row = rowFromTap(point.clientY - box.top + this.rollScroller.y, this.rollLook.rowPx);
    return atMs === null || row === null ? null : { atMs, row };
  }

  /**
   * Whether an event is on the ruler over the notes. The ruler stands over
   * the top of them, so a note scrolled under it is not to be taken hold of
   * through it: pressed there, it was chosen and the drawing drawn again
   * under the pointer, and the click on the ruler never came.
   */
  isOnTheRuler(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('.roll__ruler') !== null;
  }

  /** Whether an event is on the lane of chords under the notes. */
  isOnTheChords(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('.roll__chords') !== null;
  }

  /** Whether an event is on the pedal's lane under the notes. */
  isOnThePedal(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('.roll__pedal') !== null;
  }

  /** The moment of the run under a point across the drawing, from its start; `null` off it. */
  theMomentUnder(clientX: number): number | null {
    const grid = this.host.el.rollBody.firstElementChild?.querySelector<HTMLElement>('.roll__grid') ?? null;
    if (grid === null) {
      return null;
    }
    // The grid stands still over the run, which is where the view says.
    return timeFromTap(clientX - grid.getBoundingClientRect().left + this.rollScroller.x, Number(this.host.el.rollZoom.value));
  }

  /**
   * Keeps a press on the drawing the drawing's until it is let go of, wherever
   * the pointer goes by then: a note, the pedal, a box, a slice or the
   * drawing itself dragged past its edge goes on following it, and a key
   * held on the strip goes on sounding. Without it a mouse leaving the
   * drawing ended whatever it was dragging there - a finger the browser
   * keeps to where it went down anyway.
   */
  followThePointerPastTheDrawing(event: PointerEvent): void {
    if (typeof this.host.el.rollBody.setPointerCapture !== 'function') {
      return;
    }
    try {
      this.host.el.rollBody.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the page no longer has: what it began ends where it leaves.
    }
  }

  /** What a roll is drawn as, as the options in the sheet stand. */
  theSceneToDraw(
    roll: RunRoll,
    chosen: readonly KeyNamed[],
    ghosts: readonly RollGhost[] = this.host.drawingShown.theNotesAskedFor(),
  ): RollScene {
    return theSceneOfTheRoll({
      roll,
      barLabel: this.barNamer(),
      grid: this.host.rollPlayback.theRollsGrid(),
      ghosts,
      slips: this.host.el.rollSlips.checked,
      keepsTime: this.host.drawingShown.theRunKeptTime(),
      chosen,
      wholeKeyboard: this.host.drawingShown.theOtherRollShowing?.sketch?.editing === true,
      ...(this.host.musicDrawn.theDrumsAreWritten() ? { kit: DRUM_KIT } : {}),
      freely: this.host.drawingShown.nothingOnTheDrawingIsJudged(),
      scales: this.host.musicDrawn.theScalesOfTheSketchShown(),
      marks: this.host.musicDrawn.theMarksOfTheSketchShown(),
      chordsIn: this.host.chordsBeside.theChordsOfTheKeyAreOpen() ? (this.host.musicDrawn.theKeysOfTheMusicShown() ?? undefined) : undefined,
    });
  }

  /**
   * Builds the drawing again, leaving the playback alone.
   *
   * Separate from opening the sheet because the grid can be made finer while
   * something is sounding, and that is a redraw rather than a fresh start: the
   * head stays where it is and the sound goes on.
   */
  drawTheRollInto(): void {
    const roll = this.host.drawingShown.theRoll();
    if (roll === null) {
      return;
    }
    const ghosts = this.host.drawingShown.theNotesAskedFor();
    const scene = this.theSceneToDraw(roll, this.host.sketchEditing.theNotesChosen(), ghosts);
    this.drawnScene = scene;
    // Said before the drawing is measured: editing, the pedal's lane is
    // taller, to be drawn on with a finger.
    const stage = this.host.el.rollBody.closest<HTMLElement>('.roll-stage');
    if (stage !== null) {
      stage.dataset['editing'] = String(this.host.drawingShown.theOtherRollShowing?.sketch?.editing === true);
      // And with the drums written, the strip wide enough for their names.
      stage.dataset['drums'] = String(this.host.musicDrawn.theDrumsAreWritten());
      // And with the chords open, the lane naming those the notes make -
      // said on the sheet as well, for the rows under the drawing.
      stage.dataset['chords'] = String(this.host.chordsBeside.theChordsOfTheKeyAreOpen());
      this.host.el.sheetRoll.dataset['chords'] = String(this.host.chordsBeside.theChordsOfTheKeyAreOpen());
    }
    this.host.el.rollBody.replaceChildren(drawTheRoll(scene));
    this.rollHeads = theHeadsOf(this.host.el.rollBody);
    this.rollCanvases = theCanvasesOf(this.host.el.rollBody);
    this.rollKeysStrip = theKeysStripOf(this.host.el.rollBody);
    this.rollInks = null;
    // A new strip of keys, none of them lit yet, but for those of the scale the cursor is in.
    this.soundingRowsSaid = '';
    this.host.keysOnTheStrip.markTheScaleOnTheStrip();
    this.host.changesAtABeat.showTheMarkChosen();
    this.host.sliceOnTheRuler.showTheSlice();
    this.host.drumLoops.showTheLoops();
    this.rollPitches = thePitchesOfTheRun(roll, ghosts, this.host.drawingShown.theOtherRollShowing?.sketch?.editing === true, {
      freely: this.host.drawingShown.nothingOnTheDrawingIsJudged(),
      chosen: this.host.sketchEditing.theNotesChosen(),
      ...(this.host.musicDrawn.theDrumsAreWritten() ? { kit: DRUM_KIT } : {}),
    });
    this.applyTheZoom();
    this.host.el.rollMap.replaceChildren(
      drawTheMap(roll),
      this.host.el.rollMapWindow,
      this.host.el.rollMapHead,
    );
    // The drawing is thrown away and built again on every redraw, so what its
    // canvases listen for goes with it and there is nothing to unsubscribe.
    this.tellThePointerWhatIsUnderIt();
    this.host.drawingShown.showTheView();
    this.host.rollPlayback.describeTheRoll();
  }

  /**
   * Tells a pointer resting on the drawing what the mark under it is.
   *
   * Each mark drawn as an element carried a title of its own. Painted, the
   * lane it is painted in has one, and it is changed to say whatever mark the
   * pointer is over - so a note still says what it was and how far off the
   * beat it came. His: "а чи неможливо буде hover робити на canvas?".
   */
  private tellThePointerWhatIsUnderIt(): void {
    const canvases = this.rollCanvases;
    if (canvases === null) {
      return;
    }
    const answer = (
      canvas: HTMLCanvasElement,
      ask: (scene: RollScene, atMs: number, row: number | null, pxPerSecond: number) => string | null,
    ): void => {
      canvas.addEventListener('pointermove', (event) => {
        const scene = this.drawnScene;
        const pxPerSecond = Number(this.host.el.rollZoom.value);
        // The canvas stands still over the run, which is where the view says.
        const box = canvas.getBoundingClientRect();
        const atMs = timeFromTap(event.clientX - box.left + this.rollScroller.x, pxPerSecond);
        const row = rowFromTap(event.clientY - box.top + this.rollScroller.y, this.rollLook.rowPx);
        const says = scene === null || atMs === null ? null : ask(scene, atMs, row, pxPerSecond);
        if (canvas.title !== (says ?? '')) {
          canvas.title = says ?? '';
        }
      });
    };
    answer(canvases.grid, (scene, atMs, row, pxPerSecond) =>
      row === null ? null : whatTheGridSaysAt(scene, atMs, row, pxPerSecond),
    );
    answer(canvases.ruler, (scene, atMs, _row, pxPerSecond) =>
      whatTheRulerSaysAt(scene, atMs, pxPerSecond),
    );
    answer(canvases.chords, (scene, atMs) => whatTheChordsSayAt(scene, atMs));
    answer(canvases.pedal, (scene, atMs, _row, pxPerSecond) =>
      whatThePedalSaysAt(scene, atMs, pxPerSecond),
    );
  }

  /**
   * Paints the part of the run in view on the three canvases, and moves the
   * head and the keys to where the view stands - all in one frame, so nothing
   * on the screen is a frame behind anything else.
   *
   * Only that part, and that is the whole of why it is painted at all: laid out
   * as an element a mark, a run of five thousand notes took a second to open
   * and most of one to zoom, every mark of it being placed whether it was on
   * the screen or not.
   */
  paintTheRoll(): void {
    const scene = this.drawnScene;
    const canvases = this.rollCanvases;
    const drawn = this.host.el.rollBody.firstElementChild;
    const scrolled = this.rollScroller;
    if (scene === null || canvases === null || !(drawn instanceof HTMLElement)) {
      return;
    }
    const along = `${String(scrolled.x)}px`;
    this.rollHeads?.line.style.setProperty('--roll-x', along);
    this.rollHeads?.mark.style.setProperty('--roll-x', along);
    this.rollHeads?.place.style.setProperty('--roll-x', along);
    this.rollHeads?.marks.style.setProperty('--roll-x', along);
    this.rollHeads?.loops.style.setProperty('--roll-x', along);
    this.rollKeysStrip?.style.setProperty('--roll-y', `${String(scrolled.y)}px`);
    // Nothing on the screen to paint for: the sheet is shut, or nothing has
    // been laid out yet.
    if (scrolled.viewWidePx <= 0 || scrolled.viewTallPx <= 0) {
      return;
    }
    this.rollInks ??= theInksOf(drawn);
    const look = this.rollLook;
    const view: RollViewport = {
      scrolledPx: scrolled.x,
      scrolledDownPx: scrolled.y,
      pxPerSecond: Number(this.host.el.rollZoom.value),
      rowPx: look.rowPx,
    };
    const density = this.host.doc.defaultView?.devicePixelRatio ?? 1;
    paintTheGrid(
      sized(canvases.grid, scrolled.viewWidePx, scrolled.viewTallPx),
      scene,
      view,
      this.rollInks,
      density,
      this.soundingRows,
      this.host.chordsBeside.notesShownAhead,
      this.host.sketchRecording.notesBeingRecorded,
    );
    const voice = this.host.sketchRecording.voiceBeingRecorded;
    if (voice !== null) {
      paintTheVoice(sized(canvases.grid, scrolled.viewWidePx, scrolled.viewTallPx), voice, view, this.rollInks.voice);
    }
    paintTheRuler(sized(canvases.ruler, scrolled.viewWidePx, look.rulerTallPx), scene, view, this.rollInks, density);
    paintTheChords(sized(canvases.chords, scrolled.viewWidePx, look.chordsTallPx), scene, view, this.rollInks, density);
    paintThePedal(sized(canvases.pedal, scrolled.viewWidePx, look.pedalTallPx), scene, view, this.rollInks, density);
  }

  /**
   * What the writer called the bar a position in the music begins, if it does.
   *
   * Read off the printed bar lines rather than counted: a repeat is written out
   * and a re-read bar keeps the number it has in the file. No calibration
   * either, because the roll carries positions in the music - the arithmetic
   * that used to be needed here was an attempt to undo the metronome's own bar
   * counter, which a frame with gates resets at every bar line.
   */
  private barNamer(): (positionTicks: number) => string | null {
    const own = this.host.drawingShown.theOtherRollShowing?.barLabel;
    if (own !== undefined) {
      return own;
    }
    const exercise = this.host.runtime.controller.currentExercise;
    if (exercise === null) {
      return () => null;
    }
    const bars = barLines(exercise);
    return (positionTicks) => {
      const index = bars.findIndex((bar) => bar.startTicks === positionTicks);
      return index < 0 ? null : String(barNumberOf(exercise, index));
    };
  }

  /** What a row of the drawing is called: its key, or where the drums are written, its drum. */
  theNameOfTheRow(midi: number): string {
    return this.host.musicDrawn.theDrumsAreWritten() ? (theDrumOf(midi)?.name ?? midiToLabel(midi)) : midiToLabel(midi);
  }

  /**
   * Lights the rows of the keys sounding now - held down on any input, or
   * struck by the drawing's own playback where the head is - across the
   * drawing, on its keys and down the map beside it, and names the chord the
   * keys held make, over the drawing or round the circle. The rows only when
   * they change: it is asked on every frame of a playback.
   */
  lightTheSoundingRows(): void {
    const scene = this.drawnScene;
    const rows = new Set<number>();
    const held = this.theKeysHeld();
    this.host.chordsBeside.nameTheChordHeld();
    this.host.chordsBeside.showTheCircle();
    if (scene !== null && !this.host.el.sheetRoll.hidden) {
      for (const midi of [...held, ...(this.host.musicDrawn.theDrumsAreWritten() ? this.drumsDown : [])]) {
        const row = scene.highest - midi;
        if (row >= 0 && row < scene.rows) {
          rows.add(row);
        }
      }
      if (this.host.runtime.takePlayer.playing === RUN_ROLL_ID) {
        const at = this.host.rollPlayback.headIsAtMs();
        for (const note of stretchesIn(scene.notes, at, at)) {
          if (note.untilMs > at && note.muted !== true) {
            rows.add(note.row);
          }
        }
      }
    }
    const sounding = [...rows].sort((above, below) => above - below);
    const said = sounding.join();
    if (said === this.soundingRowsSaid) {
      return;
    }
    this.soundingRowsSaid = said;
    this.soundingRows = sounding;
    this.rollKeysStrip?.querySelectorAll<HTMLElement>('.roll__key').forEach((key, row) => {
      if (rows.has(row)) {
        key.dataset['sounding'] = 'true';
      } else {
        delete key.dataset['sounding'];
      }
    });
    this.paintTheRoll();
    this.markThePitchesIn(this.pitchWindow);
  }

  /**
   * Says where the standing cursor stands, and whether it stands at all.
   *
   * From one place because two controls change the answer: the slider, and
   * the box without which the cursor walks and the slider means nothing.
   */
  sayWhereTheHeadStands(): void {
    const settings = this.host.runtime.controller.settings;
    this.host.el.rollHeadAt.value = String(settings.rollHeadAtPercent);
    this.host.el.rollHeadAtValue.value = this.host.el.rollHeadAt.value;
    this.host.el.rollHeadAt.disabled = !settings.rollScrollPlayback;
  }

  /**
   * How tall a row stands on the screen, which is not always what was asked.
   *
   * The stylesheet never lets the rows fall short of the room they have, so
   * after a pinch down past that the row asked for is smaller than the one
   * drawn. Scaled from the one asked for, the next pinch up would move nothing
   * until it had made up the difference; the fingers are stretching what they
   * can see.
   */
  theRowAsDrawn(): number {
    const key = this.host.el.rollBody.querySelector<HTMLElement>('.roll__key');
    const drawnPx = key?.getBoundingClientRect().height ?? 0;
    return drawnPx > 0 ? drawnPx : this.rollRowPx;
  }

  applyTheZoom(): void {
    const roll = this.host.el.rollBody.firstElementChild;
    if (roll instanceof HTMLElement) {
      const second = `${this.host.el.rollZoom.value}px`;
      // Only where it places something: see `--roll-second` in the stylesheet.
      this.rollHeads?.line.style.setProperty('--roll-second', second);
      this.rollHeads?.mark.style.setProperty('--roll-second', second);
      this.rollHeads?.place.style.setProperty('--roll-second', second);
      this.rollHeads?.marks.style.setProperty('--roll-second', second);
      this.rollHeads?.loops.style.setProperty('--roll-second', second);
      roll.style.setProperty('--roll-row-asked', `${this.rollRowPx}px`);
    }
    // How long and how tall the run now is follow from the zoom, so the
    // scroller is told at once - a place set next is kept inside the new size,
    // not the old. Rows shorter than the room, which the stylesheet stretches
    // to fill it, leave nowhere to scroll to either way.
    const scene = this.drawnScene;
    const scrolled = this.rollScroller;
    if (scene !== null) {
      scrolled.size(
        { widePx: scrolled.viewWidePx, tallPx: scrolled.viewTallPx },
        {
          widePx: (scene.lengthMs / 1000) * Number(this.host.el.rollZoom.value),
          tallPx: scene.rows * this.rollRowPx,
        },
      );
    }
    this.askWhereTheViewIs();
  }

  /** Listens to the wheel over it and its maps, to the maps pointed at, and to how it is shown. */
  listen(): void {
    this.host.el.rollBody.addEventListener(
      'wheel',
      (event) => {
        this.host.rollNavigation.scrollOrZoomTheRollByWheel(event);
      },
      // Said, so that a zoom does not zoom the page under it as well.
      { passive: false },
    );

    // The maps say how much of the run, and how many of its rows, are on the
    // screen - so a wheel over either changes that, along its own axis.
    this.host.el.rollMap.addEventListener(
      'wheel',
      (event) => {
        this.host.rollNavigation.zoomByAWheelOverAMap(event, 'along');
      },
      { passive: false },
    );

    this.host.el.rollPitchMap.addEventListener(
      'wheel',
      (event) => {
        this.host.rollNavigation.zoomByAWheelOverAMap(event, 'down');
      },
      { passive: false },
    );

    this.host.listen(this.host.el.rollMap, 'pointerdown', (event) => {
      this.host.el.rollMap.setPointerCapture(event.pointerId);
      this.showTheRunWhereItWasPointedAt(event);
    });

    this.host.listen(this.host.el.rollMap, 'pointermove', (event) => {
      if (!this.host.el.rollMap.hasPointerCapture(event.pointerId)) {
        return;
      }
      this.showTheRunWhereItWasPointedAt(event);
    });

    this.host.listen(this.host.el.rollPitchMap, 'pointerdown', (event) => {
      this.host.el.rollPitchMap.setPointerCapture(event.pointerId);
      this.showTheRowsWhereTheyWerePointedAt(event);
    });

    this.host.listen(this.host.el.rollPitchMap, 'pointermove', (event) => {
      if (!this.host.el.rollPitchMap.hasPointerCapture(event.pointerId)) {
        return;
      }
      this.showTheRowsWhereTheyWerePointedAt(event);
    });

    this.host.listen(this.host.el.rollScrollPlayback, 'change', () => {
      this.host.runtime.controller.updateSettings({
        rollScrollPlayback: this.host.el.rollScrollPlayback.checked,
      });
      this.sayWhereTheHeadStands();
      this.host.rollPlayback.describeTheRoll();
    });

    this.host.listen(this.host.el.rollHeadAt, 'input', () => {
      this.host.runtime.controller.updateSettings({
        rollHeadAtPercent: Number(this.host.el.rollHeadAt.value),
      });
      this.sayWhereTheHeadStands();
      this.host.rollPlayback.describeTheRoll();
    });

    this.host.listen(this.host.el.rollZoom, 'input', () => {
      this.applyTheZoom();
    });

    for (const layer of [this.host.el.rollGhosts, this.host.el.rollSlips]) {
      this.host.listen(layer, 'change', () => {
        this.drawTheRollInto();
      });
    }
  }
}
