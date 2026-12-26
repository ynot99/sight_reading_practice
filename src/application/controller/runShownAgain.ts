import type { PlayedWith } from '../modes/challengeModes.js';
import type { BarStart, PedalDown } from '../ExercisePlayer.js';
import type { RuledMoment, RulerMark } from '../rhythmRuler.js';
import type { RunRoll } from '../session/RunRoll.js';
import {
  replayFits,
  theKeysDownAt,
  theMarksOfTheRun,
  thePedalDownAt,
  thePedalOfTheRun,
  thePressesBetween,
  thePressesOfTheRun,
  theBarsOfTheRun,
  theRulingOfTheRun,
  theStepAt,
  type KeyShade,
  type ReplayJudging,
  type ReplayMark,
  type ReplayedPress,
} from '../runReplay.js';
import { machineIsPlaying } from '../modes/ListenFrame.js';
import type { PracticeController, PracticeControllerDependencies } from '../PracticeController.js';
import type { TypedEventEmitter } from '../../shared/EventEmitter.js';
import type { ControllerEventMap } from '../controllerEvents.js';

/**
 * What a run shown again asks of the controller: the music it is shown on,
 * whether anything else has the page, and the marker and the watch for the
 * opening, which answer differently while it has.
 */
export type TheControllerOfTheReplay = Pick<
  PracticeController,
  | 'applyCursorVisibility'
  | 'currentTimeline'
  | 'isListening'
  | 'isListeningPaused'
  | 'laneRuled'
  | 'session'
  | 'tempoBpm'
  | 'watchForTheOpening'
>;

/**
 * A run shown again on the page it was played on: its marks as they were made,
 * the marker where the music was, and the keys, the pedal and the lines of any
 * stretch of it, for whatever draws them.
 *
 * It has no clock. The view says which moment of the run to show, and a moment
 * earlier than the last is drawn from the beginning.
 */
export class RunShownAgain {
  private readonly host: TheControllerOfTheReplay;
  private readonly deps: Pick<PracticeControllerDependencies, 'cursor' | 'fade' | 'modes' | 'overlay'>;
  private readonly emitter: TypedEventEmitter<ControllerEventMap>;
  /**
   * A run being shown again on the page, and how far into it the page is.
   * See `begin`.
   */
  private shown: {
    readonly roll: RunRoll;
    readonly playedWith: PlayedWith;
    readonly judging: ReplayJudging;
    readonly marks: readonly ReplayMark[];
    readonly presses: readonly ReplayedPress[];
    readonly pedal: readonly PedalDown[];
    readonly bars: readonly BarStart[];
    /** When it reached each line of the ruler, for the ruler it was asked of. */
    ruling: { readonly of: readonly RulerMark[]; readonly moments: readonly RuledMoment[] } | null;
    drawn: number;
    drawnUpToMs: number;
    atStep: number | null;
  } | null = null;

  constructor(
    host: TheControllerOfTheReplay,
    deps: Pick<PracticeControllerDependencies, 'cursor' | 'fade' | 'modes' | 'overlay'>,
    emitter: TypedEventEmitter<ControllerEventMap>,
  ) {
    this.host = host;
    this.deps = deps;
    this.emitter = emitter;
  }

  /**
   * Whether the run being shown again was tapped: played in rhythm only, so
   * that its keys were taps, drawn as strokes and heard as a drum.
   */
  get wasTapped(): boolean {
    return this.shown?.judging.taps === true;
  }

  /** What the run being shown again was played with, or `null` where none is. */
  get playedWith(): PlayedWith | null {
    return this.shown?.playedWith ?? null;
  }

  /**
   * Whether a run's recording can be played back over the music now open.
   *
   * Not while a run or a performance has the page, and not where it would draw
   * on other notes than it was played on: see `replayFits`.
   */
  canShow(roll: RunRoll): boolean {
    const timeline = this.host.currentTimeline;
    const status = this.host.session?.status;
    const busy =
      status === 'running' ||
      status === 'counting-in' ||
      status === 'paused' ||
      this.host.isListening ||
      this.host.isListeningPaused;
    return timeline !== null && !busy && replayFits(roll, timeline);
  }

  /**
   * Gets the page ready to show a run again, as it went.
   *
   * The marks come off and the veil with them, and the marker goes to where
   * the music began; `showAt` then puts back whatever had happened by a
   * moment of the run, and `end` the whole of it. His: "See replay щоб
   * перейти у ноти та побачити гру на самих нотах".
   *
   * `playedWith` is what it was played with. Its frame decides whether its
   * marks were drawn off their beats: that is a question about the run, not
   * about whatever frame is chosen now. And the whole of it is what the page
   * says the run was, for as long as it is shown.
   *
   * `false`, and nothing touched, where the run cannot be shown here.
   */
  begin(roll: RunRoll, playedWith: PlayedWith): boolean {
    const playedIn = playedWith.modeId;
    const timeline = this.host.currentTimeline;
    if (timeline === null || !this.canShow(roll)) {
      return false;
    }
    const keepsTime =
      !machineIsPlaying(playedIn) &&
      this.deps.modes.has(playedIn) &&
      this.deps.modes.get(playedIn).requiresMetronome;
    this.deps.overlay.clearPlayed();
    this.deps.fade.clearFaded();
    const judging: ReplayJudging = { keepsTime, tempoBpm: this.host.tempoBpm, taps: playedWith.modes.includes('rhythm') };
    this.shown = {
      roll,
      playedWith,
      judging,
      marks: theMarksOfTheRun(roll, timeline, judging),
      presses: thePressesOfTheRun(roll, timeline, judging),
      pedal: thePedalOfTheRun(roll),
      bars: theBarsOfTheRun(roll, timeline),
      ruling: null,
      drawn: 0,
      drawnUpToMs: 0,
      atStep: null,
    };
    this.host.applyCursorVisibility();
    this.host.watchForTheOpening();
    this.showAt(0);
    return true;
  }

  /**
   * Shows the run as it stood a moment into it, on the run's own clock.
   *
   * Each mark once, as its key went down, and the marker where the music was.
   * A moment earlier than the last one asked - a playback put back - starts the
   * marks again from nothing, since a mark cannot be un-made one at a time.
   */
  showAt(atMs: number): void {
    const replay = this.shown;
    const timeline = this.host.currentTimeline;
    if (replay === null || timeline === null) {
      return;
    }
    if (atMs < replay.drawnUpToMs) {
      this.deps.overlay.clearPlayed();
      replay.drawn = 0;
    }
    replay.drawnUpToMs = atMs;
    let next = replay.marks[replay.drawn];
    while (next !== undefined && next.atMs <= atMs) {
      this.deps.overlay.showPlayed(next.mark);
      replay.drawn += 1;
      next = replay.marks[replay.drawn];
    }
    const step = theStepAt(replay.roll, timeline, atMs) ?? replay.marks[0]?.mark.stepIndex ?? null;
    if (step !== null && step !== replay.atStep) {
      replay.atStep = step;
      this.deps.cursor.moveTo(step);
    }
  }

  /**
   * Ends a replay with the whole run on the page, as it stood when it ended.
   *
   * Which is the page a run leaves behind: every mark, where it was made.
   */
  end(): void {
    const replay = this.shown;
    if (replay === null) {
      return;
    }
    for (const { mark } of replay.marks.slice(replay.drawn)) {
      this.deps.overlay.showPlayed(mark);
    }
    this.shown = null;
    this.host.applyCursorVisibility();
    this.host.watchForTheOpening();
    this.emitter.emit('replayEnded', {});
  }

  /**
   * Lets a replay go without putting its marks back: the page it was shown on
   * is being taken for something else, which clears it.
   */
  drop(): void {
    if (this.shown === null) {
      return;
    }
    this.shown = null;
    this.emitter.emit('replayEnded', {});
  }

  /** Puts the marker back where the run shown again has got to, on a page laid out again. */
  putTheMarkerBack(): void {
    const at = this.shown?.atStep ?? null;
    if (at !== null) {
      this.deps.cursor.moveTo(at);
    }
  }

  /** Whether a run is being shown again on the page. */
  get going(): boolean {
    return this.shown !== null;
  }

  /**
   * The keys and the pedal down a moment into the run being shown again, or
   * `null` where none is. See `theKeysDownAt`.
   */
  keysAt(atMs: number): { readonly keys: ReadonlyMap<number, KeyShade>; readonly pedal: boolean } | null {
    const replay = this.shown;
    if (replay === null) {
      return null;
    }
    return {
      keys: theKeysDownAt(replay.presses, atMs),
      pedal: thePedalDownAt(replay.roll, atMs),
    };
  }

  /**
   * The presses of the run being shown again that are down at some moment
   * between two, on the run's own clock - none where no run is. See
   * `thePressesOfTheRun`.
   */
  pressesBetween(fromMs: number, untilMs: number): readonly ReplayedPress[] {
    const replay = this.shown;
    return replay === null ? [] : thePressesBetween(replay.presses, fromMs, untilMs);
  }

  /**
   * When the run being shown again reached a bar, on its own clock - `null`
   * where it never did, or no run is being shown. See `theBarsOfTheRun`.
   */
  momentOfBar(measureIndex: number): number | null {
    return this.shown?.bars.find((bar) => bar.measureIndex === measureIndex)?.atMs ?? null;
  }

  /**
   * The bars the run being shown again began between two moments on its own
   * clock - none where no run is.
   */
  barsBetween(fromMs: number, untilMs: number): readonly BarStart[] {
    return (this.shown?.bars ?? []).filter((bar) => bar.atMs >= fromMs && bar.atMs < untilMs);
  }

  /**
   * The lane's lines the run being shown again reached between two moments
   * on its own clock - none where no run is. See `theRulingOfTheRun`.
   */
  rulingBetween(fromMs: number, untilMs: number): readonly RuledMoment[] {
    const replay = this.shown;
    if (replay === null) {
      return [];
    }
    if (replay.ruling?.of !== this.host.laneRuled) {
      replay.ruling = { of: this.host.laneRuled, moments: theRulingOfTheRun(replay.roll, this.host.laneRuled) };
    }
    return replay.ruling.moments.filter((moment) => moment.atMs >= fromMs && moment.atMs < untilMs);
  }

  /**
   * When the run being shown again had the pedal down between two moments on
   * its own clock - none where no run is. See `thePedalOfTheRun`.
   */
  pedalBetween(fromMs: number, untilMs: number): readonly PedalDown[] {
    return (this.shown?.pedal ?? []).filter((span) => span.untilMs > fromMs && span.fromMs < untilMs);
  }

  /**
   * Puts a replay's marks back on a page that has just been cleared.
   *
   * Drawn again from nothing up to where it stood: the page was engraved again,
   * or cleared for a reason of its own, and the marks it had went with it.
   */
  drawAgain(): void {
    const replay = this.shown;
    if (replay === null) {
      return;
    }
    const at = replay.drawnUpToMs;
    replay.drawn = 0;
    replay.drawnUpToMs = 0;
    replay.atStep = null;
    this.showAt(at);
  }
}
