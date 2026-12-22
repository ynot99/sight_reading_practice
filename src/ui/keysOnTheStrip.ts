import { thePitchClassesOfTheScale } from '../domain/harmony/scales.js';
import { theScaleOfTheKey } from '../application/SketchLibrary.js';
import { theUsualLoudness } from './chordsBeside.js';
import { rollAsEvents } from '../application/session/RunRoll.js';
import { rowFromTap } from './rollView.js';
import type { AppView } from './AppView.js';

/**
 * What the keys of the strip ask of the view: the drawing shown and its
 * rows, the instrument that sounds a key held, the rows lit while it
 * sounds, and the key the cursor is in, whose scale is marked on them.
 */
export type TheViewOfTheStrip = Pick<
  AppView,
  | 'drawnScene'
  | 'el'
  | 'lightTheSoundingRows'
  | 'panned'
  | 'rollKeysStrip'
  | 'rollLook'
  | 'rollScroller'
  | 'runtime'
  | 'sketchEditing'
  | 'theDrumsAreWritten'
  | 'theKeyAtTheHead'
  | 'theOtherRollShowing'
  | 'theRoll'
  | 'theSketchAsDrawn'
>;

/**
 * The keys of the strip beside the drawing: one held down by any pointer
 * sounds until it is let go of, and slid up or down, the keys it comes to
 * in turn; and the keys of the scale the cursor is in are marked on it.
 *
 * Its own state is the key held; the view is asked through
 * `TheViewOfTheStrip`.
 */
export class KeysOnTheStrip {
  private readonly host: TheViewOfTheStrip;
  /** A key of the strip beside the drawing held down by a pointer, and sounding till it is let go of. */
  keyHeldOnTheStrip: { readonly pointerId: number; readonly midi: number; readonly velocity: number } | null = null;

  constructor(host: TheViewOfTheStrip) {
    this.host = host;
  }

  /** Marks on the strip the keys of the scale the cursor is in. */
  markTheScaleOnTheStrip(): void {
    const sketch = this.host.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.theSketchAsDrawn(sketch.id);
    const key = stored === null || this.host.theDrumsAreWritten() ? null : this.host.theKeyAtTheHead(stored);
    const inTheScale = new Set(key === null ? [] : thePitchClassesOfTheScale(key.fifths, theScaleOfTheKey(key)));
    this.host.rollKeysStrip?.querySelectorAll<HTMLElement>('.roll__key').forEach((each) => {
      const midi = Number(each.dataset['midi']);
      if (inTheScale.has(((midi % 12) + 12) % 12)) {
        each.dataset['inScale'] = 'true';
      } else {
        delete each.dataset['inScale'];
      }
    });
  }

  /** The key of the strip beside the drawing an event is on, or `null` off it. */
  private theKeyOfTheStripUnder(event: Event): number | null {
    const key = event.target instanceof Element ? event.target.closest<HTMLElement>('.roll__key') : null;
    const midi = Number(key?.dataset['midi']);
    return key !== null && Number.isInteger(midi) ? midi : null;
  }

  /**
   * Sounds the key of the strip beside the drawing a finger, a pen or the
   * mouse goes down on, as loud as the notes drawn are on the whole, until it
   * is let go of - and lights its row while it sounds; slid up or down, the
   * keys it comes to in turn (see `slideAlongTheStrip`). Says whether it
   * did. The click that follows is taken as answered: a key is no place to
   * put the marker. The drawing is moved up and down on the drawing itself.
   */
  holdTheKeyOnTheStrip(event: PointerEvent): boolean {
    const midi = this.theKeyOfTheStripUnder(event);
    const roll = this.host.theRoll();
    if (midi === null || roll === null || (event.pointerType === 'mouse' && event.button !== 0)) {
      return false;
    }
    this.letGoOfTheKeyOnTheStrip();
    const velocity = theUsualLoudness(rollAsEvents(roll));
    this.host.sketchEditing.theEditingsInstrument.play(midi, velocity);
    this.keyHeldOnTheStrip = { pointerId: event.pointerId, midi, velocity };
    this.host.panned = true;
    this.host.lightTheSoundingRows();
    return true;
  }

  /**
   * Takes the key held on the strip to the one at the height the pointer
   * has slid to, letting go of the one before as a hand sliding over keys
   * does. Read by height alone, so a slide that strays onto the drawing
   * goes on over the keys of its rows, and one past the top or the bottom
   * stays on the last key there is.
   */
  slideAlongTheStrip(event: PointerEvent): void {
    const held = this.keyHeldOnTheStrip;
    const scene = this.host.drawnScene;
    const grid = this.host.el.rollBody.firstElementChild?.querySelector<HTMLElement>('.roll__grid') ?? null;
    const row = grid === null ? null : rowFromTap(event.clientY - grid.getBoundingClientRect().top + this.host.rollScroller.y, this.host.rollLook.rowPx);
    if (held === null || scene === null || row === null) {
      return;
    }
    const midi = scene.highest - Math.min(scene.rows - 1, Math.max(0, row));
    if (midi === held.midi) {
      return;
    }
    this.host.runtime.pitchPlayer.stop(held.midi);
    this.host.sketchEditing.theEditingsInstrument.play(midi, held.velocity);
    this.keyHeldOnTheStrip = { ...held, midi };
    this.host.lightTheSoundingRows();
  }

  /** Lets go of the key held on the strip, if one is. */
  letGoOfTheKeyOnTheStrip(): void {
    const held = this.keyHeldOnTheStrip;
    if (held === null) {
      return;
    }
    this.keyHeldOnTheStrip = null;
    this.host.runtime.pitchPlayer.stop(held.midi);
    this.host.lightTheSoundingRows();
  }
}
