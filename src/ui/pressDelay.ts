import { FLOW_MODE_ID } from '../application/modes/FlowMode.js';
import { calibrationExercise } from '../domain/generation/calibrationExercise.js';
import type { AppView } from './AppView.js';

/**
 * Presses a run needs before its tendency means anything.
 *
 * Two or three notes average to whatever they happened to be; a bar or two of
 * playing averages to a habit.
 */
const MIN_PRESSES_TO_MEASURE = 8;

/**
 * The largest delay the slider can hold.
 *
 * Three hundred was the first ceiling and a reader measured exactly that,
 * which is what a ceiling looks like from underneath - a keyboard heard over
 * a wireless link can cost more than a third of a second on its own.
 */
const MAX_LATENCY_MS = 600;

/**
 * The middle value, which is what a run's tendency really is.
 *
 * An average is pulled about by a handful of wild readings, and a run has
 * them: the opening presses of one were stamped by a clock that had not been
 * set right yet, a whole second out, and averaged with the rest they gave
 * a number belonging to neither - three hundred and seventy against a truth
 * of a hundred and twenty. The middle value does not care how wrong the worst
 * few were.
 */
export function middle(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const at = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[at] ?? 0)
    : ((sorted[at - 1] ?? 0) + (sorted[at] ?? 0)) / 2;
}

/**
 * How far the readings sit from their middle, in the same units as a spread.
 *
 * The robust twin of a standard deviation: the middle distance from the
 * middle, scaled so that on ordinary scatter the two agree. Used for the same
 * reason as {@link middle} - a few readings a second out must not be able to
 * decide whether the rest of them say anything.
 */
export function spreadAround(values: readonly number[]): number {
  if (values.length < 2) {
    return 0;
  }
  const centre = middle(values);
  return middle(values.map((value) => Math.abs(value - centre))) * 1.4826;
}

/**
 * Whether an average is a tendency rather than an accident of the scatter.
 *
 * The first rule here asked for the scatter to be smaller than the average,
 * which is far too strict for reading at sight: pressing within a tenth of a
 * second either side is a good performance, and it hid a real ninety
 * milliseconds of delay behind ordinary human unevenness. What matters is not
 * how wide the presses were spread but how well *their average* is pinned
 * down, and averaging many of them pins it down better - which is the whole
 * reason a run is worth more than one press. Two standard errors is the
 * ordinary line for "this is not nothing".
 */
export function isRealTendency(meanMs: number, spreadMs: number, presses: number): boolean {
  if (presses < 2) {
    return false;
  }
  const standardError = spreadMs / Math.sqrt(presses);
  return Math.abs(meanMs) > 2 * standardError;
}

/**
 * What setting the delay of a press asks of the view: the runtime, whose
 * setting it is and whose last run measures it, its elements, and the controls
 * said again once it has changed.
 */
export type TheViewOfTheDelay = Pick<
  AppView,
  | 'el'
  | 'listen'
  | 'runtime'
  | 'syncControlsFromSettings'
>;

/**
 * How long a press takes to reach the page, as the reader sets it: the slider,
 * the piece that exists only to be measured against, and what the last run says
 * the delay would be.
 *
 * Nothing is kept here: the delay is a setting, and the measure is read off the
 * last run each time.
 */
export class PressDelay {
  private readonly host: TheViewOfTheDelay;

  constructor(host: TheViewOfTheDelay) {
    this.host = host;
  }

  /**
   * Loads the piece that exists only to be measured against.
   *
   * One note, on every beat, one hand, at a walking pace: whatever is left
   * between the click and the press is the journey, because the reader has
   * been given nothing else to get wrong.
   *
   * The run has to be one the beat drives and the reader can hear, so the
   * mode, the count-in and the click are set to what the measurement needs.
   * Said out loud rather than done quietly - they are the reader's settings
   * and they will find them changed.
   */
  private async loadCalibration(): Promise<void> {
    const { controller } = this.host.runtime;
    controller.updateSettings({
      modeId: FLOW_MODE_ID,
      clickWhen: 'always',
      clickOn: true,
      clickPattern: 'pulse',
      countInBars: Math.max(1, controller.settings.countInBars),
      handStaff: null,
      rangeFromBar: null,
      rangeToBar: null,
      survival: false,
    });
    await controller.openScore(calibrationExercise());
    this.host.syncControlsFromSettings();
    this.host.el.latencyDescription.textContent =
      'Press Start and play middle C on every click, as squarely as you can. ' +
      'The mode, count-in and click were set to what the measurement needs.';
  }

  /**
   * What the last run measured, rounded to what the slider can hold.
   *
   * The *tendency*, not the scatter: a steady hand forty milliseconds behind
   * the beat is a delay on the way in, and correcting it is honest. Landing
   * wildly either side of the beat averages to the same number and is not
   * something a constant can fix, so a run whose spread is larger than its
   * tendency is refused rather than quietly turned into a correction that
   * would only move the mess.
   */
  private measuredLatencyMs(): number | null {
    const deviations = this.host.runtime.controller.lastReport?.timing.deviations;
    if (deviations === undefined || deviations.length < MIN_PRESSES_TO_MEASURE) {
      return null;
    }
    const centre = middle(deviations);
    if (!isRealTendency(centre, spreadAround(deviations), deviations.length)) {
      return null;
    }
    const step = 5;
    return Math.round(centre / step) * step;
  }

  /**
   * What the delay would become if the last run were taken.
   *
   * The run measures what is *left over* after the delay already set, so the
   * two are added. Replacing one with the other threw away the answer each
   * time it was found: a reader pressing the button repeatedly went 0, 120,
   * -100, 105, -90, 95, converging by luck and their own patience rather
   * than by arithmetic. Added, the first press is the last one needed.
   */
  private latencyWouldBecome(): number | null {
    const measured = this.measuredLatencyMs();
    if (measured === null) {
      return null;
    }
    const wanted = this.host.runtime.controller.settings.inputLatencyMs + measured;
    return Math.min(MAX_LATENCY_MS, Math.max(-MAX_LATENCY_MS, wanted));
  }

  /**
   * Says what the delay is for, and whether the last run can settle it.
   *
   * A number nobody can explain is a number nobody will touch, and this one
   * is the difference between "I am late" and "I am told I am late".
   */
  describeLatency(): void {
    const set = this.host.runtime.controller.settings.inputLatencyMs;
    this.host.el.latencyValue.value = String(set);

    const timing = this.host.runtime.controller.lastReport?.timing;
    const measured = this.measuredLatencyMs();
    const wanted = this.latencyWouldBecome();
    this.host.el.latencyMeasure.disabled = wanted === null;
    this.host.el.latencyMeasure.textContent =
      wanted === null ? 'Take it from the last run' : `Take it from the last run (${wanted} ms)`;

    if (set === 0) {
      this.host.el.latencyDescription.textContent =
        'Taken off every press before it is judged. A key struck on the beat is not heard about on the beat.';
    } else {
      this.host.el.latencyDescription.textContent =
        `Every press is judged ${Math.abs(set)} ms ${set > 0 ? 'earlier' : 'later'} than it arrived.`;
    }

    if (measured !== null && wanted !== null) {
      this.host.el.latencyDescription.textContent +=
        ` What is left over runs ${Math.abs(measured)} ms ${measured > 0 ? 'late' : 'early'}, steadily,` +
        ` which would make the delay ${wanted} ms.`;
      return;
    }
    if (timing !== undefined && timing.deviations.length >= MIN_PRESSES_TO_MEASURE) {
      this.host.el.latencyDescription.textContent +=
        ` The last run averaged ${Math.round(timing.meanDeviationMs)} ms with a spread of ` +
        `${Math.round(timing.deviationSpreadMs)} ms, which is too scattered to call a tendency.`;
    }
  }

  /** Listens to the slider, the piece to measure by, and the measure being taken. */
  listen(): void {
    const { controller } = this.host.runtime;
    this.host.listen(this.host.el.latency, 'input', () => {
      controller.updateSettings({
        inputLatencyMs: Number.parseInt(this.host.el.latency.value, 10),
      });
      this.describeLatency();
    });

    this.host.listen(this.host.el.latencyTest, 'click', () => {
      void this.loadCalibration();
    });

    this.host.listen(this.host.el.latencyMeasure, 'click', () => {
      const wanted = this.latencyWouldBecome();
      if (wanted === null) {
        return;
      }
      controller.updateSettings({ inputLatencyMs: wanted });
      this.host.syncControlsFromSettings();
    });
  }
}
