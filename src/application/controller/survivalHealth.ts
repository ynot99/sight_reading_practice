import type { TimelineStep } from '../../domain/timeline/Timeline.js';
import { HealthMeter } from '../../domain/scoring/HealthMeter.js';
import type { PracticeController, PracticeControllerDependencies } from '../PracticeController.js';
import type { TypedEventEmitter } from '../../shared/EventEmitter.js';
import type { ControllerEventMap } from '../controllerEvents.js';
import type { StepResult } from '../../domain/scoring/PerformanceReport.js';
import type { MetronomeTick } from '../ports/IMetronome.js';

/**
 * What the survival bar asks of the controller: what is being played and under
 * which settings, whether a pulse carries it, and the run it can end.
 */
export type TheControllerOfSurvival = Pick<
  PracticeController,
  | 'currentExercise'
  | 'currentTimeline'
  | 'keepsTime'
  | 'playedUnder'
  | 'session'
  | 'settings'
>;

/**
 * The bar that falls while a run is played, and ends it when it is empty.
 *
 * It falls with the beats where a pulse carries the music and with the clock
 * where nothing does, and each step the run is done with puts some back or
 * takes more away. How much is the meter's to say; when, and of what run, is
 * said here.
 */
export class SurvivalHealth {
  private readonly host: TheControllerOfSurvival;
  private readonly deps: Pick<PracticeControllerDependencies, 'clock' | 'health'>;
  private readonly emitter: TypedEventEmitter<ControllerEventMap>;
  /** When the waiting bar was last drained, on the page's own clock. */
  private lastWaitDrainMs: number | null = null;
  private readonly meter: HealthMeter;
  private lastBeatTicks = 0;

  constructor(
    host: TheControllerOfSurvival,
    deps: Pick<PracticeControllerDependencies, 'clock' | 'health'>,
    emitter: TypedEventEmitter<ControllerEventMap>,
  ) {
    this.host = host;
    this.deps = deps;
    this.emitter = emitter;
    this.meter = new HealthMeter(deps.health);
  }

  /**
   * Whether the bar is running for this exercise.
   *
   * Needs a pulse to drain against: in Wait mode nothing moves without the
   * reader, so there is nothing to survive and the bar would sit still.
   */
  get runs(): boolean {
    return this.host.playedUnder.survival;
  }

  /**
   * Whether the bar is drained by the music or by the clock.
   *
   * Under a pulse it falls with the beats, so a slow piece is not harder than
   * a fast one. In a mode that waits there are no beats passing to count, and
   * the question is not "can you keep up" but "do you know what comes next" -
   * so it falls with the clock instead, and every beat found fills it.
   */
  get keepsTime(): boolean {
    return this.host.keepsTime;
  }

  /**
   * Drains the bar for the time that has passed, where nothing else does.
   *
   * Called from outside because this layer owns no timer: the page ticks, and
   * the moment is read off the clock it is given. Each call is worth at most
   * a second however long it has really been - a page put away with a run
   * going should not come back to a run that was lost while nobody watched.
   */
  drainWhileWaiting(): void {
    if (!this.runs || this.keepsTime || this.host.session === null) {
      return;
    }
    const now = this.deps.clock.now();
    const since = this.lastWaitDrainMs;
    this.lastWaitDrainMs = now;
    if (since === null) {
      return;
    }
    const seconds = Math.min(now - since, 1_000) / 1_000;
    this.publishHealth(this.meter.drainForSeconds(seconds), 'drain');
  }

  /** The bar, full again, as a run begins. */
  beginAgain(): void {
    this.meter.reset();
    this.lastWaitDrainMs = this.deps.clock.now();
    this.lastBeatTicks = 0;
    if (this.runs) {
      this.emitter.emit('healthChanged', { health: this.meter.health, cause: 'settle' });
    }
  }

  /** What a step the run is done with was worth. */
  settle(result: StepResult): void {
    if (this.runs && this.keepsTime) {
      // What the step was worth is how long it lasted, so that a bar
      // carries the same weight however many notes are in it.
      this.publishHealth(
        this.meter.settle(result.status, this.beatsIn(this.host.currentTimeline?.at(result.index))),
        'settle',
      );
    } else if (this.runs && result.status !== 'skipped') {
      // Where nothing keeps time, a beat found fills the bar - and the
      // clock starts again from here rather than from the last time
      // anybody looked.
      this.lastWaitDrainMs = this.deps.clock.now();
      this.publishHealth(this.meter.refill(), 'settle');
    }
  }

  /** Drains the bar for the music since the beat before, where a pulse carries it. */
  drainForTheBeat(tick: MetronomeTick): void {
    if (!this.runs || !this.keepsTime) {
      return;
    }
    const beats = this.beatsFor(tick.positionTicks - this.lastBeatTicks);
    this.lastBeatTicks = tick.positionTicks;
    this.publishHealth(this.meter.drainForBeats(beats), 'drain');
  }

  /** Where the bar stands, `0..1`. */
  get health(): number {
    return this.meter.health;
  }

  /**
   * Divisions as felt beats, in the metre the music is actually written in.
   *
   * The exercise's own signature and not the one in the settings: an opened
   * score keeps the metre it was written in, and the settings go on saying
   * whatever the generator was last asked for. Read from there, a 6/8 file
   * under a 4/4 setting drained half as fast again as it should.
   */
  private beatsFor(ticks: number): number {
    const signature = this.host.currentExercise?.timeSignature ?? this.host.settings.timeSignature;
    return ticks / signature.ticksPerPulse;
  }

  /** How long a step lasts, in felt beats. */
  private beatsIn(step: TimelineStep | null | undefined): number {
    return step == null ? 0 : this.beatsFor(step.durationTicks);
  }

  /**
   * Announces the bar, and ends the run when it empties.
   *
   * Aborted rather than finished: the reader did not reach the end, and a
   * report that said otherwise would be the one lie this feature could tell.
   */
  private publishHealth(health: number, cause: 'drain' | 'settle'): void {
    this.emitter.emit('healthChanged', { health, cause });
    if (health <= 0) {
      this.host.session?.abort();
    }
  }
}
