import type { AppView } from './AppView.js';

/**
 * What the other hand's marker asks of the view: the runtime, whose clock it
 * walks by and whose page it is drawn on.
 */
export type TheViewOfTheOtherHand = Pick<
  AppView,
  | 'runtime'
>;

/**
 * The second marker on the page, where the hand the reader is not playing has
 * got to: told ahead of time where that hand will be, and walked there by one
 * timer as each moment comes.
 *
 * Kept here are the places still to walk to, and the timer: let go of when the
 * run is over, another piece is opened, or the view goes.
 */
export class OtherHandsMarker {
  private readonly host: TheViewOfTheOtherHand;
  /**
   * Where the hand the reader is not playing will be, and when.
   *
   * Oldest first. The run says this ahead of time - the same numbers the sound
   * is scheduled on - because the run itself has no clock to wait on: it is
   * driven by the reader's keys and by a pulse that only exists when they have
   * asked for a click. The view has one, so the walking is done here.
   */
  private theOtherHandsWalk: { readonly stepIndex: number; readonly atMs: number }[] = [];
  private theOtherHandsStep: ReturnType<typeof setTimeout> | null = null;

  constructor(host: TheViewOfTheOtherHand) {
    this.host = host;
  }

  /**
   * Remembers where the other hand will be, and starts it walking there.
   *
   * A place already reached is taken at once: the reader's own step is
   * announced for the moment they played it, which is now.
   */
  walkTheOtherHandTo(stepIndex: number, atMs: number): void {
    this.theOtherHandsWalk.push({ stepIndex, atMs });
    this.theOtherHandsWalk.sort((left, right) => left.atMs - right.atMs);
    this.moveTheOtherHandsMarker();
  }

  /**
   * Moves the marker to everywhere the other hand has already got to, and sets
   * one timer for the next place it has not.
   *
   * One timer and not one per step: a phrase of the other hand is a dozen
   * notes, and a dozen timers is a dozen chances to be left running.
   */
  private moveTheOtherHandsMarker(): void {
    if (this.theOtherHandsStep !== null) {
      clearTimeout(this.theOtherHandsStep);
      this.theOtherHandsStep = null;
    }
    const now = this.host.runtime.clock.now();
    let reached: number | null = null;
    while (this.theOtherHandsWalk.length > 0 && (this.theOtherHandsWalk[0]?.atMs ?? 0) <= now) {
      reached = this.theOtherHandsWalk.shift()?.stepIndex ?? reached;
    }
    if (reached !== null) {
      this.host.runtime.renderer.otherHand.moveTo(reached);
      this.host.runtime.renderer.otherHand.show();
    }
    const next = this.theOtherHandsWalk[0];
    if (next === undefined) {
      return;
    }
    this.theOtherHandsStep = setTimeout(
      () => {
        this.theOtherHandsStep = null;
        this.moveTheOtherHandsMarker();
      },
      Math.max(0, next.atMs - now),
    );
  }

  /**
   * Lets go of the places the other hand was still to walk to.
   *
   * The reader came in ahead of them, and the music they were in has gone with
   * its sound. Walked to after the reader's own entry, the marker went back to
   * bars already left: a second walk running behind the first.
   */
  forgetTheOtherHandsWalkFrom(atMs: number): void {
    this.theOtherHandsWalk = this.theOtherHandsWalk.filter((place) => place.atMs <= atMs);
    this.moveTheOtherHandsMarker();
  }

  /**
   * Takes the second marker off the page, and the rest of its walk with it.
   *
   * When the run is over, however it ended, and when another piece is opened.
   * Left up, it stood where the accompaniment had got to, and over that same
   * step of the next piece - played with both hands, nothing moved it again.
   */
  stopTheOtherHandsMarker(): void {
    if (this.theOtherHandsStep !== null) {
      clearTimeout(this.theOtherHandsStep);
      this.theOtherHandsStep = null;
    }
    this.theOtherHandsWalk = [];
    this.host.runtime.renderer.otherHand.hide();
  }
}
