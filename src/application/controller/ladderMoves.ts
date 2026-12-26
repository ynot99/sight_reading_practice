import type { LadderStep } from '../ladder/PracticeLadder.js';
import type { PracticeController, PracticeControllerDependencies } from '../PracticeController.js';
import type { TypedEventEmitter } from '../../shared/EventEmitter.js';
import type { ControllerEventMap } from '../controllerEvents.js';

/**
 * A reading clean enough to be worth repeating, and one that came apart.
 *
 * Two of either in a row moves the reader, which is slow enough that one
 * lucky or one ruined page decides nothing.
 */
const LADDER_PROMOTE_AT = 0.9;

const LADDER_DEMOTE_AT = 0.6;

export const LADDER_RUNS_TO_MOVE = 2;

/**
 * What the ladder asks of the controller: the settings a rung is made of, and
 * what is on the page, which says whether it was read for the first time.
 */
export type TheControllerOfTheLadder = Pick<
  PracticeController,
  | 'lastSeed'
  | 'openedExercise'
  | 'settings'
  | 'updateSettings'
>;

/**
 * The rung the reader stands on, and the moves up and down it.
 *
 * A move is made of two readings in a row that say so, or of the reader's own
 * choosing; either way it is only settings changed, and the next exercise is
 * the first drawn from them.
 */
export class LadderMoves {
  private readonly host: TheControllerOfTheLadder;
  private readonly deps: Pick<PracticeControllerDependencies, 'ladder'>;
  private readonly emitter: TypedEventEmitter<ControllerEventMap>;
  /**
   * The seed of the generated page the reader has already played or heard.
   *
   * A seed is the page: the same seed and settings write the same notes, and
   * every new page is drawn with a new one. Kept for the ladder, which counts
   * only a first reading.
   */
  private seedOfAPageKnown: number | null = null;

  constructor(
    host: TheControllerOfTheLadder,
    deps: Pick<PracticeControllerDependencies, 'ladder'>,
    emitter: TypedEventEmitter<ControllerEventMap>,
  ) {
    this.host = host;
    this.deps = deps;
    this.emitter = emitter;
  }

  /**
   * Moves the reader a rung after two consecutive readings say so.
   *
   * Only whole readings of fresh material count. Repeating a passage until
   * it is right is practice, but it is not *sight*-reading, and a page read
   * for the fourth time says nothing about whether the next unseen one is
   * within reach.
   */
  considerAMove(overall: number, completed: boolean): void {
    const ladder = this.deps.ladder;
    const stepId = this.host.settings.ladderStepId;
    if (ladder === undefined || stepId === null || !this.isFreshReading()) {
      return;
    }
    // A run that was stopped is not a reading, in either direction. It also
    // scores a flat 100% under accuracy grading, which counts the notes that
    // were due rather than the ones in the exercise - so a reader who pressed
    // Stop twice would climb.
    if (!completed) {
      return;
    }

    const was = this.host.settings.ladderStreak;
    const streak =
      overall >= LADDER_PROMOTE_AT
        ? Math.max(was, 0) + 1
        : overall <= LADDER_DEMOTE_AT
          ? Math.min(was, 0) - 1
          : 0;

    if (Math.abs(streak) < LADDER_RUNS_TO_MOVE) {
      this.host.updateSettings({ ladderStreak: streak });
      return;
    }
    // Arriving starts the streak again, which `standOn` does.
    this.move(Math.sign(streak), streak > 0 ? 'up' : 'down');
  }

  /**
   * Whether this reading was of something the reader had not seen before.
   *
   * The page must not have been played or heard before this reading. Read
   * again, a page passes on what was learnt from it the first time.
   */
  private isFreshReading(): boolean {
    const { rangeFromBar, rangeToBar, repeatRange } = this.host.settings;
    return (
      this.host.openedExercise === null &&
      this.host.lastSeed !== this.seedOfAPageKnown &&
      rangeFromBar === null &&
      rangeToBar === null &&
      !repeatRange
    );
  }

  /**
   * Puts the reader on a neighbouring rung, or leaves them where they are.
   *
   * The move arms the next exercise rather than replacing the one on screen:
   * a run has just finished and its report is what the reader is looking at,
   * so pulling the page out from under them would hide the very thing that
   * explains the move.
   */
  move(offset: number, direction: 'up' | 'down' = offset > 0 ? 'up' : 'down'): LadderStep | null {
    const ladder = this.deps.ladder;
    const stepId = this.host.settings.ladderStepId;
    if (ladder === undefined) {
      return null;
    }
    const from = stepId === null ? ladder.first() : ladder.get(stepId);
    // Coming back from a hand-set page starts at the rung, not past it.
    const to = stepId === null ? from : ladder.step(stepId, offset);
    if (to.id === from.id && stepId !== null) {
      return null;
    }
    this.standOn(to.id);
    this.emitter.emit('ladderMoved', { from, to, direction });
    return to;
  }

  /** The page has been played or heard, so another reading of it is not a first one. */
  thePageIsKnown(): void {
    this.seedOfAPageKnown = this.host.lastSeed;
  }

  /** Puts the reader on a named rung, adopting everything it stands for. */
  standOn(id: string): LadderStep | null {
    const step = this.deps.ladder?.find(id) ?? null;
    if (step === null) {
      return null;
    }
    // Resolved, not the rung's own delta: a rung says the one thing it moves,
    // and arriving at it has to bring everything the route had already set.
    // And the streak starts again: it is about consecutive readings at one
    // rung, and a reader sent down would otherwise be sent straight back up
    // by the two clean readings that came before the fall.
    this.host.updateSettings({
      ...this.deps.ladder?.resolve(step.id),
      ladderStepId: step.id,
      ladderStreak: 0,
    });
    return step;
  }

  /** The rung being read, or `null` when the axes were set by hand. */
  get step(): LadderStep | null {
    const stepId = this.host.settings.ladderStepId;
    return stepId === null ? null : (this.deps.ladder?.find(stepId) ?? null);
  }
}
