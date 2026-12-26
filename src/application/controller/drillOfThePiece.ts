import type { Exercise } from '../../domain/model/Exercise.js';
import type { PerformanceReport } from '../../domain/scoring/PerformanceReport.js';
import { DEFAULT_SECTION_BARS, drillTaskPassed, planTheDrill, type DrillTask } from '../drill/SectionDrill.js';
import { measureCount } from '../../domain/model/Exercise.js';
import type { PracticeController, PracticeControllerDependencies } from '../PracticeController.js';
import type { TypedEventEmitter } from '../../shared/EventEmitter.js';
import type { ControllerEventMap } from '../controllerEvents.js';

/**
 * What the plan of a piece asks of the controller: the piece that is open, and
 * the settings each step of the plan is made of.
 */
export type TheControllerOfTheDrill = Pick<
  PracticeController,
  | 'currentExercise'
  | 'openedExercise'
  | 'updateSettings'
>;

/**
 * The plan a piece is learnt by: its steps in order, which of them the reader
 * is at, and where that is written down so the piece is taken up there again.
 *
 * A step is only a passage, a hand and a speed, set as the reader would set
 * them; a reading played through well enough is what moves the plan on.
 */
export class DrillOfThePiece {
  private readonly host: TheControllerOfTheDrill;
  private readonly deps: Pick<PracticeControllerDependencies, 'drillProgress'>;
  private readonly emitter: TypedEventEmitter<ControllerEventMap>;
  /** The plan being worked through, or `[]` when nothing is being drilled. */
  private steps: readonly DrillTask[] = [];
  private at = 0;
  /** The size of a section in the plan in hand, which is what is kept of it. */
  private sectionBars = DEFAULT_SECTION_BARS;
  /** The piece the plan in hand is of, as it is kept; `null` for generated material. */
  private piece: string | null = null;

  constructor(
    host: TheControllerOfTheDrill,
    deps: Pick<PracticeControllerDependencies, 'drillProgress'>,
    emitter: TypedEventEmitter<ControllerEventMap>,
  ) {
    this.host = host;
    this.deps = deps;
    this.emitter = emitter;
  }

  /**
   * Takes the piece apart and starts learning it, section by section.
   *
   * His line 93, the way Piano Marvel does it. Nothing here is new
   * machinery: a section is the passage this trainer has always had, a hand
   * is the hand, a slow tempo is the percentage. What was missing is the
   * thing that puts them in order and knows when one of them is done - so
   * that is all this is.
   *
   * Built from the whole piece rather than from the passage in front of the
   * reader: the plan *is* a way of cutting the piece up, and starting it
   * inside somebody else's cut would give sections of a section.
   */
  start(sectionBars = DEFAULT_SECTION_BARS): DrillTask | null {
    const exercise = this.host.currentExercise;
    if (exercise === null) {
      return null;
    }
    this.sectionBars = Math.max(1, Math.round(sectionBars));
    this.steps = this.planOf(exercise, this.sectionBars);
    this.at = 0;
    this.piece = this.pieceOfThePlan();
    this.keep();
    this.emitter.emit('drillChanged', { task: this.task, at: 0, of: this.steps.length });
    return this.apply();
  }

  /**
   * Puts the drill away. The passage and the hand stay where it left them.
   *
   * Where it had got to is forgotten with it - kept, it would be taken up
   * again the next time the piece is opened, which is the plan the reader
   * just put away. That it was once played through is not: a piece whose
   * plan has been finished keeps saying so.
   */
  stop(): void {
    if (this.steps.length === 0) {
      return;
    }
    const piece = this.piece;
    const of = this.steps.length;
    this.steps = [];
    this.at = 0;
    const progress = this.deps.drillProgress;
    if (piece !== null && progress !== undefined) {
      const finishedAtMs = progress.of(piece)?.finishedAtMs ?? null;
      if (finishedAtMs === null) {
        progress.forget(piece);
      } else {
        progress.keep(piece, { sectionBars: this.sectionBars, at: of, finishedAtMs });
      }
    }
    this.emitter.emit('drillChanged', { task: null, at: 0, of: 0 });
  }

  /**
   * Goes back to an earlier step of the plan - or to any of them, once it
   * has all been played - and asks for it again. Not forward: a step is
   * passed by playing it through, which is the whole of the plan.
   */
  goBackTo(step: number): DrillTask | null {
    if (this.steps.length === 0 || !Number.isInteger(step) || step < 0 || step >= this.at) {
      return null;
    }
    this.at = step;
    this.keep();
    this.emitter.emit('drillChanged', { task: this.task, at: this.at, of: this.steps.length });
    return this.apply();
  }

  /** When the plan of the piece that is open was last played through, on the calendar; `null` if never. */
  get finishedAtMs(): number | null {
    const piece = this.pieceOfThePlan();
    return piece === null ? null : (this.deps.drillProgress?.of(piece)?.finishedAtMs ?? null);
  }

  /**
   * What a plan is kept under: the piece, by its title, as the readings of it
   * are. Generated material has none - a plan of it lasts as long as it does.
   */
  private pieceOfThePlan(): string | null {
    return this.host.openedExercise === null ? null : `score:${this.host.openedExercise.title}`;
  }

  /**
   * The plan of a piece, for sections of so many bars and the staves it has.
   *
   * Its staves handed over low to high, as the plan takes them. Staves are
   * numbered down the page, so that is the highest number first: given in
   * counting order, the treble came first and every section began with the
   * right hand, where it was meant to begin with the left.
   */
  private planOf(exercise: Exercise, sectionBars: number): readonly DrillTask[] {
    const hands = [...new Set(exercise.staves.map((staff) => staff.staffNumber))].sort(
      (upper, lower) => lower - upper,
    );
    return planTheDrill(measureCount(exercise), { sectionBars, hands });
  }

  /** Writes down where the plan in hand has got to, against its piece. */
  private keep(finishedAtMs?: number): void {
    const piece = this.piece;
    const progress = this.deps.drillProgress;
    if (piece === null || progress === undefined) {
      return;
    }
    progress.keep(piece, {
      sectionBars: this.sectionBars,
      at: this.at,
      finishedAtMs: finishedAtMs ?? progress.of(piece)?.finishedAtMs ?? null,
    });
  }

  /**
   * Takes up the plan of the piece just loaded, where it had got to.
   *
   * A plan belongs to a piece. Kept in hand across a change of piece, it went
   * on setting the passage and the hand of the last one over the next; now
   * each piece has its own, taken up from where it was left - on this visit
   * or another - and a piece opened again with its plan in hand keeps it.
   * One played through is not taken up: it is done, and says so where it is
   * started from.
   */
  takeUp(): void {
    const piece = this.pieceOfThePlan();
    if (piece === this.piece && this.steps.length > 0) {
      return;
    }
    const hadOne = this.steps.length > 0;
    this.steps = [];
    this.at = 0;
    this.piece = piece;
    const saved = piece === null ? null : (this.deps.drillProgress?.of(piece) ?? null);
    const exercise = this.host.currentExercise;
    if (saved !== null && exercise !== null) {
      const plan = this.planOf(exercise, saved.sectionBars);
      if (saved.at < plan.length) {
        this.steps = plan;
        this.at = saved.at;
        this.sectionBars = saved.sectionBars;
        this.apply();
      }
    }
    if (hadOne || this.steps.length > 0) {
      this.emitter.emit('drillChanged', { task: this.task, at: this.at, of: this.steps.length });
    }
  }

  /** The piece goes by another name now, and its plan with it. */
  followTheRename(was: string, now: string): void {
    this.deps.drillProgress?.rename(was, now);
    if (this.piece === was) {
      this.piece = now;
    }
  }

  /** What the drill is asking for, or `null` when nothing is being drilled or it is all done. */
  get task(): DrillTask | null {
    return this.steps[this.at] ?? null;
  }

  /** Every step of the plan in order, done and to come; empty with no plan. */
  get plan(): readonly DrillTask[] {
    return this.steps;
  }

  /** How far through the plan the reader is, for anything that shows it. */
  get progress(): { readonly at: number; readonly of: number } {
    return { at: this.at, of: this.steps.length };
  }

  /**
   * Sets the passage, the hand and the speed the current task asks for.
   *
   * Through `updateSettings`, so that everything watching them - the boxes in
   * the drawer, the dimming, the printed page - hears about it exactly as it
   * would if the reader had set them by hand. There is no second way to be
   * practising bars 5 to 8 with the left hand.
   */
  private apply(): DrillTask | null {
    const task = this.task;
    if (task === null) {
      return null;
    }
    this.host.updateSettings({
      rangeFromBar: task.fromBar,
      rangeToBar: task.toBar,
      handStaff: task.hand,
      tempoPercent: task.tempoPercent,
    });
    return task;
  }

  /**
   * Decides what a finished reading means for the plan.
   *
   * Passed, and the plan moves on; short of it, and the same task is asked
   * for again - which is the whole of "until it is learned perfectly". The
   * settings are re-applied either way, since a reader may well have moved
   * the passage or the hand while they were in the middle of it.
   */
  judge(report: PerformanceReport, score: { readonly overall: number }): void {
    if (this.task === null) {
      return;
    }
    const passed = drillTaskPassed({ completed: report.completed, overall: score.overall });
    if (passed) {
      this.at += 1;
    }
    // On the calendar, so the piece can say when it was finished.
    this.keep(this.at >= this.steps.length ? Date.now() : undefined);
    if (this.at >= this.steps.length) {
      // Finished, and said so: the piece has been through every stage of the
      // plan, which is the only ending this has. Kept, every step done, until
      // the reader puts it away - emptied here, the page asking where the
      // plan stood found nothing, and the ending was never said at all.
      const of = this.steps.length;
      this.emitter.emit('drillChanged', { task: null, at: of, of });
      return;
    }
    this.apply();
    this.emitter.emit('drillChanged', {
      task: this.task,
      at: this.at,
      of: this.steps.length,
    });
  }
}
