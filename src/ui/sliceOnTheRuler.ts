import type { PracticeSettings } from '../application/PracticeController.js';
import { HOLD_MS } from '../shared/holding.js';
import { GRIP_PX, theGripOfAStretch, TAP_SLOP_PX } from './sketchEditing.js';
import { RUN_ROLL_ID, SLICE_EDGE_MS } from './rollTiming.js';
import {
  clicksBefore,
  rollBeganAtMs,
  rollEndedAtMs,
  theMusicsBeats,
  theBarsAcross,
  theFurthestASliceGoes,
  type GridChoice,
} from '../application/session/RunRoll.js';
import type { AppView } from './AppView.js';

/** The grid of bar lines alone, which a slice's ends go to. */
const BAR_LINES_ONLY: GridChoice = { beats: false, parts: 1 };

/**
 * What the slice on the ruler asks of the view: the drawing shown and its
 * elements, the page and its bars, the playback that goes round the slice
 * and the clicks it hands over, and the finger that would otherwise move
 * the drawing.
 */
export type TheViewOfTheSlice = Pick<
  AppView,
  | 'drawing'
  | 'drawingShown'
  | 'drumLoops'
  | 'el'
  | 'rollNavigation'
  | 'rollPlayback'
  | 'runtime'
  | 'sketchShown'
  | 'syncControlsFromSettings'
>;

/**
 * The slice on the ruler: the bars of a drawing a playback goes round, laid
 * by a press held and dragged or a click with a key held, taken by either
 * end to another bar line, and taken away by a press held on it. On a
 * drawing of the music on the page it is the page's passage, or the whole
 * piece where it is laid over every bar; on any other, the drawing's own.
 *
 * Its own state is the drawing's own slice, the whole piece gone round, and
 * the press or the end of it held; the view is asked through
 * `TheViewOfTheSlice`.
 */
export class SliceOnTheRuler {
  private readonly host: TheViewOfTheSlice;
  /**
   * The bars of the drawing a playback goes round, in milliseconds from its
   * beginning, and which drawing they are of - so another one shown has
   * none until one is laid on it. Kept while the page is, and no longer.
   */
  rollSlice: { readonly of: string; readonly fromMs: number; readonly toMs: number } | null = null;
  /**
   * The piece on the page whose drawings go round the whole of it, as
   * `practiceKey` names it, or `null`: a slice laid over every bar, which
   * the page has no passage for - every bar of it is the whole piece, and
   * the whole piece is no passage at all. A passage chosen ends it, and so
   * does another piece opened, as either ends a passage.
   */
  private wholePieceGoneRound: string | null = null;
  /** An end of the slice held by a pointer on the ruler, and where its other end stays: see `takeHoldOfAnEndOfTheSlice`. */
  private sliceEndHeld: { readonly pointerId: number; readonly otherMs: number } | null = null;
  /**
   * A press on the ruler that may lay a slice: held still long enough it
   * does, and then the finger drags the slice's far end until it is let go.
   * Where it was held, once it has been, or `null` where that took a slice away.
   */
  private sliceHold: {
    readonly pointerId: number;
    readonly clientX: number;
    readonly clientY: number;
    timer: ReturnType<typeof setTimeout> | null;
    held: boolean;
    anchorMs: number | null;
  } | null = null;
  /** Whether the click that ends a press which laid a slice is to be let pass. */
  sliceLaidByThePress = false;

  constructor(host: TheViewOfTheSlice) {
    this.host = host;
  }

  /**
   * The settings changed: a passage chosen, wherever it was chosen, is the
   * slice from now on - going round the whole piece ends with it, not to
   * come back after.
   */
  forgetTheWholeWhereAPassageIs(settings: PracticeSettings): void {
    if (settings.rangeFromBar !== null || settings.rangeToBar !== null) {
      this.wholePieceGoneRound = null;
    }
  }

  /**
   * A piece was loaded: the whole of it is gone round as the passage is
   * kept, through the same piece written again, and no further - another
   * piece is other bars.
   */
  forgetTheWholeOfAnotherPiece(): void {
    if (this.wholePieceGoneRound !== this.host.runtime.controller.practiceKey()) {
      this.wholePieceGoneRound = null;
    }
  }

  /** Which drawing is shown, as a slice laid on it is kept by: a sketch, a recording, or whatever else by what it is. */
  private theDrawingsName(): string {
    const showing = this.host.drawingShown.theOtherRollShowing;
    if (showing === null) {
      return 'the run just played';
    }
    return showing.sketch?.id ?? showing.recording ?? `${showing.what} ${showing.why}`;
  }

  /**
   * The slice laid on the drawing shown, or none. On a drawing of the music
   * on the page it is the passage chosen there: one answer to which bars are
   * being worked on, laid on the page or in the drawing alike - or, laid
   * over every bar, the whole piece. On any other, the drawing's own.
   */
  theSliceShown(): { readonly fromMs: number; readonly toMs: number } | null {
    if (this.theDrawingIsOfThePage()) {
      return this.thePassageInTheDrawing() ?? this.theWholePieceGoneRound();
    }
    const slice = this.rollSlice;
    return slice !== null && slice.of === this.theDrawingsName() ? slice : null;
  }

  /** Whether the drawing shown is of the music on the page: see `theBarOnThePageAt`. */
  private theDrawingIsOfThePage(): boolean {
    const showing = this.host.drawingShown.theOtherRollShowing;
    return showing === null || showing.ofTheOpenScore || this.host.drawingShown.theSketchShownOnThePage() !== null;
  }

  /**
   * The passage chosen on the page, where it stands in the drawing shown:
   * from the line its first bar begins on to the one after its last, or to
   * the drawing's end where that bar is its last. None where there is no
   * passage, or the drawing has none of it.
   */
  private thePassageInTheDrawing(): { readonly fromMs: number; readonly toMs: number } | null {
    const controller = this.host.runtime.controller;
    const { rangeFromBar, rangeToBar } = controller.settings;
    if (rangeFromBar === null && rangeToBar === null) {
      return null;
    }
    const { firstBar, lastBar } = controller.pieceBarRange;
    return this.theBarsOfThePageInTheDrawing(rangeFromBar ?? firstBar, rangeToBar ?? lastBar);
  }

  /** The whole piece on the page, where its drawings go round it: see `wholePieceGoneRound`. */
  private theWholePieceGoneRound(): { readonly fromMs: number; readonly toMs: number } | null {
    const controller = this.host.runtime.controller;
    if (this.wholePieceGoneRound === null) {
      return null;
    }
    const { firstBar, lastBar } = controller.pieceBarRange;
    return this.theBarsOfThePageInTheDrawing(firstBar, lastBar);
  }

  /**
   * Bars of the page, where they stand in the drawing shown: from the line
   * the first begins on to the one after the last, or to the drawing's end
   * where that bar is its last. None where the drawing has none of them.
   */
  private theBarsOfThePageInTheDrawing(fromBar: number, toBar: number): { readonly fromMs: number; readonly toMs: number } | null {
    const roll = this.host.drawingShown.theRoll();
    if (roll === null) {
      return null;
    }
    const fromMs = this.host.drawingShown.theMomentOfTheBarOnThePage(fromBar - 1);
    const toMs = this.host.drawingShown.theMomentOfTheBarOnThePage(toBar) ?? rollEndedAtMs(roll) - rollBeganAtMs(roll);
    return fromMs === null || toMs <= fromMs ? null : { fromMs, toMs };
  }

  /** The slice a playback from a moment goes round: the one it is inside, or none - from anywhere else it plays on as it always has. */
  theSliceGoneRoundFrom(atMs: number): { readonly fromMs: number; readonly toMs: number } | null {
    const slice = this.theSliceShown();
    return slice !== null && atMs >= slice.fromMs - SLICE_EDGE_MS && atMs < slice.toMs - SLICE_EDGE_MS ? slice : null;
  }

  /**
   * Lays a slice on the drawing shown, or takes it away; a playback going
   * on goes round it from now on where it is inside it, and its clicks are
   * counted again from where it is.
   */
  private sliceTheDrawing(slice: { readonly fromMs: number; readonly toMs: number } | null): void {
    if (this.theDrawingIsOfThePage()) {
      // The passage, in the bars it takes in: the page and its markers say so at once.
      const controller = this.host.runtime.controller;
      const from = slice === null ? null : this.host.drawingShown.theBarOnThePageAt(slice.fromMs + SLICE_EDGE_MS);
      const to = slice === null ? null : this.host.drawingShown.theBarOnThePageAt(slice.toMs - SLICE_EDGE_MS);
      if (slice === null) {
        this.wholePieceGoneRound = null;
        controller.updateSettings({ rangeFromBar: null, rangeToBar: null });
      } else if (from !== null && to !== null) {
        const chosen = controller.choosePassage(from + 1, to + 1);
        // Over every bar it is no passage, and the page says so; the
        // drawings go round it all the same. Any other is a passage.
        if (chosen.fromBar === null && chosen.toBar === null) {
          this.wholePieceGoneRound = controller.practiceKey();
        }
      }
      this.host.syncControlsFromSettings();
      this.host.drawingShown.sayWhatWouldBePractised();
    } else {
      this.rollSlice = slice === null ? null : { of: this.theDrawingsName(), fromMs: slice.fromMs, toMs: slice.toMs };
      // A sketch has room past it, wherever it now ends.
      this.host.sketchShown.makeRoomForWhatIsReached();
    }
    this.followTheSlice();
  }

  /**
   * Shows the slice where it now is, and has a playback going on go round
   * it from now on where it is inside it, its clicks counted again from
   * where it is.
   */
  followTheSlice(): void {
    this.showTheSlice();
    const player = this.host.runtime.takePlayer;
    const roll = this.host.drawingShown.theRoll();
    if (player.playing === RUN_ROLL_ID && roll !== null) {
      player.setLoop(this.theSliceGoneRoundFrom(player.positionMs));
      this.host.rollPlayback.takeBackTheRollsClicks();
      this.host.rollPlayback.clicksHandedOver(clicksBefore(roll, player.positionMs, this.host.rollPlayback.theRollsGrid()));
      this.host.rollPlayback.clickAheadOfTheRoll();
    }
  }

  /** Places the band over the ruler where the slice is, or hides it. */
  showTheSlice(): void {
    const band = this.host.drawing.rollHeads?.slice;
    const slice = this.theSliceShown();
    if (band === undefined) {
      return;
    }
    band.hidden = slice === null;
    if (slice !== null) {
      band.style.setProperty('--roll-at', (slice.fromMs / 1000).toFixed(3));
      band.style.setProperty('--roll-span', ((slice.toMs - slice.fromMs) / 1000).toFixed(3));
    }
    // A loop of drums is made of it.
    this.host.drumLoops.sayWhatTheButtonDoes();
  }

  /**
   * Which end of the slice a point on the ruler is on: within a grip of it,
   * inside or just outside it - a third of a slice too narrow for that - or
   * neither.
   */
  theGripOnTheSlice(clientX: number): 'start' | 'end' | null {
    const slice = this.theSliceShown();
    const at = this.host.drawing.theMomentUnder(clientX);
    if (slice === null || at === null) {
      return null;
    }
    const pxPerMs = Number(this.host.el.rollZoom.value) / 1000;
    const reachMs = GRIP_PX / pxPerMs;
    if (at < slice.fromMs - reachMs || at > slice.toMs + reachMs) {
      return null;
    }
    const grip = theGripOfAStretch(slice.fromMs, slice.toMs, at, pxPerMs);
    return grip === 'whole' ? null : grip;
  }

  /**
   * Takes hold of an end of the slice where a pointer goes down on the
   * ruler by it, to take it to another bar line, the other end staying
   * where it is. Says whether it did.
   */
  takeHoldOfAnEndOfTheSlice(event: PointerEvent): boolean {
    const grip = this.theGripOnTheSlice(event.clientX);
    const slice = this.theSliceShown();
    if (grip === null || slice === null) {
      return false;
    }
    this.sliceEndHeld = { pointerId: event.pointerId, otherMs: grip === 'start' ? slice.toMs : slice.fromMs };
    return true;
  }

  /**
   * Takes the end of the slice held to the bar line nearest the pointer, or
   * where a slice goes no further (`theFurthestASliceGoes`), as a note's end
   * goes to the beat nearest: past the other end, it is the other end, and
   * on it, the slice keeps a bar. Taken to a sketch's last bar line, the
   * sketch is given room past it, and the end can be taken on. Says whether
   * the move was its.
   */
  dragAnEndOfTheSlice(event: PointerEvent): boolean {
    const held = this.sliceEndHeld;
    if (held === null || held.pointerId !== event.pointerId) {
      return false;
    }
    const roll = this.host.drawingShown.theRoll();
    const at = this.host.drawing.theMomentUnder(event.clientX);
    if (roll !== null && at !== null) {
      const began = rollBeganAtMs(roll);
      const lines = [...theMusicsBeats(roll, BAR_LINES_ONLY).map((line) => line.atMs - began), theFurthestASliceGoes(roll)];
      const nearest = lines.reduce((best, line) => (Math.abs(line - at) < Math.abs(best - at) ? line : best));
      const slice = { fromMs: Math.min(held.otherMs, nearest), toMs: Math.max(held.otherMs, nearest) };
      const shown = this.theSliceShown();
      if (slice.toMs > slice.fromMs && (shown === null || shown.fromMs !== slice.fromMs || shown.toMs !== slice.toMs)) {
        this.sliceTheDrawing(slice);
      }
    }
    return true;
  }

  /** Lets go of the end of the slice held; says whether it was one, whose click is then let pass. */
  letGoOfAnEndOfTheSlice(event: PointerEvent): boolean {
    if (this.sliceEndHeld?.pointerId !== event.pointerId) {
      return false;
    }
    this.sliceEndHeld = null;
    this.sliceLaidByThePress = true;
    return true;
  }

  /** Starts the clock on a press on the ruler, which held still long enough lays a slice. */
  watchForASliceHold(event: PointerEvent): void {
    this.letGoOfTheSliceHold(null);
    const hold: NonNullable<SliceOnTheRuler['sliceHold']> = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      timer: null,
      held: false,
      anchorMs: null,
    };
    this.sliceHold = hold;
    hold.timer = setTimeout(() => {
      hold.timer = null;
      this.holdTheRuler(hold);
    }, HOLD_MS);
  }

  /**
   * A press on the ruler held long enough: on the slice, takes it away;
   * anywhere else, lays one on the bar under it, whose far end the finger
   * then drags. The finger is the slice's from now on, not the drawing's.
   */
  private holdTheRuler(hold: NonNullable<SliceOnTheRuler['sliceHold']>): void {
    const roll = this.host.drawingShown.theRoll();
    const at = this.host.drawing.theMomentUnder(hold.clientX);
    if (roll === null || at === null || this.sliceHold !== hold) {
      return;
    }
    hold.held = true;
    this.host.rollNavigation.forgetTheFinger(hold.pointerId);
    this.host.rollNavigation.letGoOfThePan();
    const shown = this.theSliceShown();
    if (shown !== null && at >= shown.fromMs && at < shown.toMs) {
      this.sliceTheDrawing(null);
      return;
    }
    hold.anchorMs = at;
    this.sliceTheDrawing(theBarsAcross(roll, at, at));
  }

  /**
   * Follows a press on the ruler: one that wanders before it is held is
   * a drag, and no slice; one held drags the slice's far end to the bar
   * under it. Says whether the move was the slice's.
   */
  dragTheSlice(event: PointerEvent): boolean {
    const hold = this.sliceHold;
    if (hold === null || hold.pointerId !== event.pointerId) {
      return false;
    }
    if (!hold.held) {
      if (Math.hypot(event.clientX - hold.clientX, event.clientY - hold.clientY) > TAP_SLOP_PX) {
        this.letGoOfTheSliceHold(null);
      }
      return false;
    }
    const roll = this.host.drawingShown.theRoll();
    const at = this.host.drawing.theMomentUnder(event.clientX);
    if (hold.anchorMs !== null && roll !== null && at !== null) {
      const slice = theBarsAcross(roll, hold.anchorMs, at);
      const shown = this.theSliceShown();
      if (shown === null || shown.fromMs !== slice.fromMs || shown.toMs !== slice.toMs) {
        this.sliceTheDrawing(slice);
      }
    }
    return true;
  }

  /**
   * Lets go of a press on the ruler, or of any where none is named; says
   * whether it was one that was held, whose click is then let pass.
   */
  letGoOfTheSliceHold(event: PointerEvent | null): boolean {
    const hold = this.sliceHold;
    if (hold === null || (event !== null && hold.pointerId !== event.pointerId)) {
      return false;
    }
    if (hold.timer !== null) {
      clearTimeout(hold.timer);
    }
    this.sliceHold = null;
    this.sliceLaidByThePress = hold.held;
    return hold.held;
  }

  /**
   * Lets go of a press on the ruler the view goes with: the clock started
   * on it holds the view, and would lay a slice on a page nobody shows.
   */
  dispose(): void {
    this.letGoOfTheSliceHold(null);
  }

  /**
   * A click on the ruler with a key held, as an editor on a computer takes
   * one: with Ctrl or Cmd the slice begins at the bar clicked, with Alt it
   * ends with it - the other end kept where it still can be.
   */
  sliceByAClick(event: MouseEvent): void {
    const roll = this.host.drawingShown.theRoll();
    const at = this.host.drawing.theMomentUnder(event.clientX);
    if (roll === null || at === null) {
      return;
    }
    const shown = this.theSliceShown();
    const fromHere = event.ctrlKey || event.metaKey;
    const other = fromHere
      ? shown !== null && shown.toMs > at + SLICE_EDGE_MS ? shown.toMs - SLICE_EDGE_MS : at
      : shown !== null && shown.fromMs < at ? shown.fromMs : at;
    this.sliceTheDrawing(theBarsAcross(roll, at, other));
  }
}
