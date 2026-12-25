import type { NoteVerdict } from '../../domain/matching/ChordMatcher.js';
import type { PerformanceReport, StepResult } from '../../domain/scoring/PerformanceReport.js';
import type { SessionScore } from '../../domain/scoring/IScoringStrategy.js';
import type { NoteTier } from '../../domain/scoring/noteTiers.js';
import type { TimelineStep } from '../../domain/timeline/Timeline.js';
import type { MetronomeTick } from '../ports/IMetronome.js';
import type { SessionStatus } from './SessionState.js';

export interface StatusChangedEvent {
  readonly previous: SessionStatus;
  readonly status: SessionStatus;
}

export interface CountInEvent {
  readonly beatsRemaining: number;
}

export interface StepEnteredEvent {
  readonly step: TimelineStep;
  /**
   * What *this run* asks for here, which is not always what the step holds:
   * practising one hand narrows it. The page shows the step; the panel that
   * says what to play has to say what is actually being waited for.
   */
  readonly expectedMidi: readonly number[];
}

export interface StepCompletedEvent {
  readonly result: StepResult;
  /**
   * When the step was actually finished, on this page's clock.
   *
   * The moment the *key went down*, and not the moment the run heard about
   * it: those are as far apart as a press takes to arrive, and anything laid
   * out from here - an accompaniment placed in the time it is written in -
   * would be that late for the whole phrase after it. Where nothing was played,
   * the moment the run passed through.
   */
  readonly atMs: number;
}

/**
 * Where the music has reached.
 *
 * Deliberately not the same question as {@link StepEnteredEvent}, which asks
 * which cursor position is open. The two answers coincide only while the
 * reader is what moves the piece: under the metronome the beat goes on
 * counting through a held note, and a display taken from the step stood still
 * for the whole of it.
 */
export interface PositionEvent {
  /** Zero-based, as the timeline counts; the page numbers it from the score. */
  readonly measureIndex: number;
  /** One-based notated beat, possibly fractional. */
  readonly beat: number;
}

export interface NoteJudgedEvent {
  readonly midi: number;
  readonly verdict: NoteVerdict;
  readonly stepIndex: number;
  /** Only meaningful in beat-driven modes; `null` when timing is not judged. */
  readonly deviationMs: number | null;
  readonly remaining: readonly number[];
  /** How well a right key landed; absent for every other press. See `noteTiers`. */
  readonly tier?: NoteTier;
  /**
   * How far off it could have landed and still been Perfect, on the side it
   * fell; with the tier, and only where the run keeps time.
   */
  readonly windowMs?: number;
  /**
   * When the key went down, on this page's clock.
   *
   * Not when it was judged: a press reaching for the next beat is kept until
   * that beat opens, and anything that answers the press - the written notes
   * sounded in its place - has to answer it when it was made.
   */
  readonly atMs: number;
}

/**
 * A press kept for the step after the open one, to be judged when it opens.
 *
 * Announced now rather than when it is judged, for the one thing that cannot
 * wait: what it sounds like. Rhythm only, sounding the written notes, heard the
 * press as late as it had been early - up to the early window, 120 ms.
 */
export interface PressKeptEvent {
  readonly midi: number;
  /** When the key went down, on this page's clock. */
  readonly atMs: number;
  /** The step it is kept for. */
  readonly stepIndex: number;
  /** How far ahead of that step's beat it was, as it will be judged; negative is early. */
  readonly deviationMs: number | null;
}

/**
 * A bar the run was waiting at has been given its downbeat and begun.
 *
 * Only where a mode holds at bar lines. Everything that was standing still
 * with the music - the accompaniment above all - starts from this moment.
 */
export interface BarBeganEvent {
  readonly stepIndex: number;
  /** When the reader gave the beat, which is what the bar is counted from. */
  readonly atMs: number;
}

/**
 * The steps the music reaches on its own with a tick of the pulse being
 * placed, and when each is heard.
 *
 * Said as the tick's click goes onto the audio clock, ahead of its being
 * heard, for what has to sound on those steps: anything started when the
 * step is entered is started when its beat is already being heard, and is
 * heard the device's delay after it. Only steps the music will reach by
 * itself - never one it stands at waiting for the reader.
 */
export interface MusicPlacedEvent {
  readonly steps: readonly { readonly stepIndex: number; readonly atMs: number }[];
}

export interface SessionFinishedEvent {
  readonly report: PerformanceReport;
  readonly score: SessionScore;
}

/** Everything a practice session publishes. */
export interface SessionEventMap {
  statusChanged: StatusChangedEvent;
  countIn: CountInEvent;
  stepEntered: StepEnteredEvent;
  stepCompleted: StepCompletedEvent;
  positionChanged: PositionEvent;
  noteJudged: NoteJudgedEvent;
  pressKept: PressKeptEvent;
  beat: MetronomeTick;
  barBegan: BarBeganEvent;
  musicPlaced: MusicPlacedEvent;
  finished: SessionFinishedEvent;
}
