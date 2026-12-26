import { gradeFor } from '../../domain/scoring/IScoringStrategy.js';
import { mostRightInARow, rightInARowAtTheEnd } from '../solfege/inARow.js';
import type { StepResult } from '../../domain/scoring/PerformanceReport.js';
import { soundsFor, type ExerciseTimeline } from '../../domain/timeline/Timeline.js';
import { Duration } from '../../domain/model/Duration.js';
import { spanMs, type Exercise } from '../../domain/model/Exercise.js';
import { type QuestionPlayedBack, theQuestionsPlayedBack } from '../../domain/solfege/playedBack.js';
import { theCadenceOfTheKey } from '../../domain/solfege/cadence.js';
import type { PracticeController, PracticeControllerDependencies } from '../PracticeController.js';
import type { TypedEventEmitter } from '../../shared/EventEmitter.js';
import type { ControllerEventMap } from '../controllerEvents.js';

/**
 * How hard a question played by ear is struck: plainly, as a teacher plays
 * a dictation, so every note of it is heard.
 */
const QUESTION_VELOCITY = 0.7;

/**
 * What the questions of a round ask of the controller: the music they are
 * written in, the run going through it or where one would begin, and what the
 * music is kept under among the readings.
 */
export type TheControllerOfTheQuestions = Pick<
  PracticeController,
  | 'currentExercise'
  | 'currentTimeline'
  | 'isAnsweredByName'
  | 'practiceKey'
  | 'session'
  | 'whereARunBegins'
>;

/**
 * The questions of a Solfege round: those played back on the keys and those
 * answered by name.
 *
 * Which steps are to be found and which are kept off the page until they are,
 * the question sounded when its place is reached or asked for again, and how
 * many were found right. The music itself says what is asked; nothing here
 * chooses it.
 */
export class SolfegeQuestions {
  private readonly host: TheControllerOfTheQuestions;
  private readonly deps: Pick<PracticeControllerDependencies, 'clock' | 'fade' | 'history' | 'instrument'>;
  private readonly emitter: TypedEventEmitter<ControllerEventMap>;
  /** The questions of the music on the page played back, by the step each is given at, and the steps found: see `theQuestionsPlayedBack`. */
  private byTheirStep: ReadonlyMap<number, QuestionPlayedBack> = new Map();
  private stepsToFind: ReadonlySet<number> = new Set();
  /** The step whose question was last played as it was asked, so it is played once a run. */
  private asked: number | null = null;
  /** The questions of music played back answered in the run, in order: whether each was found with no key wrong. */
  private found: boolean[] = [];
  /** The questions of the run going with a key played wrong at one of their steps, or a note of one missed, by their note given. */
  private fumbled = new Set<number>();
  /**
   * The keys a bar named was last heard by - its question, or an answer
   * offered - so that the next heard is heard alone: two answers pressed
   * one after the other rang together, two chords at once, which is the
   * one thing a comparison of them must not be.
   */
  private namedHeardWith: readonly number[] = [];
  /** Every step kept off the page until it is found or answered: those to find, and those of bars to name by ear. */
  private stepsKeptOff: readonly number[] = [];

  constructor(
    host: TheControllerOfTheQuestions,
    deps: Pick<PracticeControllerDependencies, 'clock' | 'fade' | 'history' | 'instrument'>,
    emitter: TypedEventEmitter<ControllerEventMap>,
  ) {
    this.host = host;
    this.deps = deps;
    this.emitter = emitter;
  }

  /** Takes up the questions of the music just opened, each kept off the page until it is found or answered. */
  takeUp(exercise: Exercise, timeline: ExerciseTimeline): void {
    const questions = theQuestionsPlayedBack(timeline);
    this.byTheirStep = new Map(questions.map((question) => [question.given, question]));
    this.stepsToFind = new Set(questions.flatMap((question) => question.found));
    // And every note of a bar to be named by ear, until it is answered.
    this.stepsKeptOff = [
      ...this.stepsToFind,
      ...(exercise.byName ?? []).flatMap((question) => this.theStepsNamedByEar(question.measureIndex)),
    ];
    this.keepOffThePage();
  }

  /** Takes off the page everything still to be found or answered. */
  keepOffThePage(): void {
    this.deps.fade.conceal(this.stepsKeptOff);
  }

  /** Whether any question of the music has more than one note to find. */
  get askForSeveralNotes(): boolean {
    return [...this.byTheirStep.values()].some((question) => question.found.length > 1);
  }

  /** Forgets what was asked and answered, as a run begins. */
  beginAgain(): void {
    this.asked = null;
    this.found = [];
    this.fumbled = new Set();
  }

  /**
   * Plays the question a step is given at, where the music played back is
   * heard - once a run, however many ways the step is reached: as the run
   * begins at it, and as it is entered.
   */
  askAt(stepIndex: number): void {
    const question = this.byTheirStep.get(stepIndex);
    if (question === undefined || this.host.currentExercise?.playedBack?.heard !== true || this.asked === stepIndex) {
      return;
    }
    this.asked = stepIndex;
    this.sound(question);
  }

  /**
   * Plays a question by ear from now, as a dictation is played: the key's
   * cadence first where the music asks for it, a chord a beat and a beat's
   * rest after it, so the melody is heard in its key; then every key of the
   * question as written, from the note given, each for as long as it sounds.
   */
  private sound(question: QuestionPlayedBack, nowMs = this.deps.clock.now()): void {
    const playedBack = this.host.currentExercise?.playedBack;
    const endsAtMs = this.soundTheSteps([question.given, ...question.found], playedBack?.keyFirst === true, nowMs);
    // A rhythm is begun by its downbeat, so a bar is not begun until it has
    // been heard. Played back note by note, an answer given early is still
    // the answer, and nothing waits for it.
    if (playedBack?.inTime === 'each-bar' && endsAtMs !== null) {
      this.host.session?.listenUntil(endsAtMs);
      this.emitter.emit('listeningUntil', { atMs: endsAtMs });
    }
  }

  /**
   * Plays steps of the music from now, as a question is played: the key's
   * cadence first where asked, a chord a beat and a beat's rest; then every
   * key of the steps as written, from the first, each for as long as it
   * sounds.
   */
  private soundTheSteps(indexes: readonly number[], keyFirst: boolean, nowMs: number): number | null {
    const exercise = this.host.currentExercise;
    const timeline = this.host.currentTimeline;
    const given = indexes[0] === undefined ? null : (timeline?.at(indexes[0]) ?? null);
    if (exercise === null || timeline === null || given === null) {
      return null;
    }
    let endsAtMs = nowMs;
    const beatMs = spanMs(exercise, given.onsetTicks, given.onsetTicks + Duration.QUARTER.ticks);
    let fromMs = nowMs;
    if (keyFirst) {
      for (const chord of theCadenceOfTheKey(exercise.key)) {
        for (const key of chord) {
          this.deps.instrument.play(key, QUESTION_VELOCITY, fromMs);
          this.deps.instrument.stop(key, fromMs + beatMs);
        }
        fromMs += beatMs;
      }
      fromMs += beatMs;
    }
    for (const index of indexes) {
      const each = timeline.at(index);
      if (each === null) {
        continue;
      }
      const atMs = fromMs + spanMs(exercise, given.onsetTicks, each.onsetTicks);
      for (const note of each.notes) {
        const stopsAtMs = atMs + spanMs(exercise, each.onsetTicks, each.onsetTicks + soundsFor(note));
        this.deps.instrument.play(note.midi, QUESTION_VELOCITY, atMs);
        this.deps.instrument.stop(note.midi, stopsAtMs);
        endsAtMs = Math.max(endsAtMs, stopsAtMs);
      }
    }
    return endsAtMs;
  }

  /**
   * Plays a bar asked to be named by ear (see `Exercise.namedByEar`), from
   * now: as it is asked, and again when asked again. Nothing for questions
   * read off the page.
   */
  hearTheBarNamed(measureIndex: number): void {
    const steps = this.theStepsNamedByEar(measureIndex);
    const exercise = this.host.currentExercise;
    if (steps.length > 0 && exercise !== null) {
      const nowMs = this.deps.clock.now();
      // After the key's cadence, where the question is heard in its key.
      const keyFirst = exercise.byName?.find((question) => question.measureIndex === measureIndex)?.keyFirst === true;
      this.silenceWhatWasNamed(nowMs);
      this.namedHeardWith = [
        ...(keyFirst ? theCadenceOfTheKey(exercise.key).flat() : []),
        ...steps.flatMap((index) => (this.host.currentTimeline?.at(index)?.notes ?? []).map((note) => note.midi)),
      ];
      this.soundTheSteps(steps, keyFirst, nowMs);
    }
  }

  /** Puts out what a bar named was last heard by, and takes back what of it had yet to begin. */
  private silenceWhatWasNamed(nowMs: number): void {
    this.deps.instrument.takeBackFrom(nowMs);
    for (const key of this.namedHeardWith) {
      this.deps.instrument.stop(key, nowMs);
    }
    this.namedHeardWith = [];
  }

  /**
   * Counts a step of music played back towards its question: a key played
   * wrong at it or a note of it missed, and the question is not found right;
   * its last note done with, the question is answered, and said so. A step
   * found by ear goes on the page.
   */
  judge(result: StepResult): void {
    this.countTowardsItsQuestion(result);
    if (this.stepsToFind.has(result.index)) {
      this.deps.fade.reveal(result.index);
    }
  }

  private countTowardsItsQuestion(result: StepResult): void {
    const question = [...this.byTheirStep.values()].find(
      (each) => each.given === result.index || each.found.includes(result.index),
    );
    if (question === undefined) {
      return;
    }
    if (result.wrong.length > 0 || result.missing.length > 0) {
      this.fumbled.add(question.given);
    }
    if (result.index === question.found.at(-1)) {
      const right = !this.fumbled.has(question.given);
      this.found.push(right);
      this.emitter.emit('questionFound', { right });
    }
  }

  /**
   * How many questions of music played back the run going, or the last,
   * found right one after another to the last answered, and the most it
   * found so; `null` before any was answered.
   */
  get foundInARow(): { readonly inARow: number; readonly most: number } | null {
    return this.found.length === 0
      ? null
      : { inARow: rightInARowAtTheEnd(this.found), most: mostRightInARow(this.found) };
  }

  /**
   * Keeps a round of naming answered to its end among the readings of its
   * music, as a run is kept: the share of its questions answered right, and
   * the grade that share earns. Its notes are not counted - nothing was
   * played - so its reading says how it went and nothing about touch.
   */
  recordTheRoundNamed(score: { readonly right: number; readonly of: number }): void {
    if (!this.host.isAnsweredByName || score.of === 0) {
      return;
    }
    const overall = score.right / score.of;
    // The calendar, as a run's reading is kept by.
    this.deps.history?.record(this.host.practiceKey(), { atMs: Date.now(), overall, grade: gradeFor(overall), completed: true });
  }

  /**
   * Plays a question asked to be named as it would sound with an answer
   * given to one part of it, every other part at its own - read or heard, so
   * the answer picked can be heard beside the right one. Each moment as the
   * note of the question it stands for is written - when it falls and how
   * long it sounds - so a phrase is heard in its own rhythm; where they are
   * not one moment to a note, each for half a bar of the round.
   */
  hearTheAnswerAs(measureIndex: number, part: number, choice: string): void {
    const exercise = this.host.currentExercise;
    const timeline = this.host.currentTimeline;
    const moments = exercise?.byName?.find((question) => question.measureIndex === measureIndex)?.parts[part]?.heardAs?.[choice];
    const steps = this.theStepsOfTheQuestion(measureIndex).map((index) => timeline?.at(index) ?? null);
    const first = steps[0];
    if (exercise === null || moments === undefined || first === null || first === undefined) {
      return;
    }
    const halfABarMs = spanMs(exercise, first.onsetTicks, first.onsetTicks + Duration.HALF.ticks);
    const nowMs = this.deps.clock.now();
    this.silenceWhatWasNamed(nowMs);
    this.namedHeardWith = moments.flat();
    moments.forEach((keys, at) => {
      const step = moments.length === steps.length ? steps[at] : null;
      const note = step?.notes[0];
      const atMs = nowMs + (step === null || step === undefined ? at * halfABarMs : spanMs(exercise, first.onsetTicks, step.onsetTicks));
      const lastsMs =
        step === null || step === undefined || note === undefined ? halfABarMs : spanMs(exercise, step.onsetTicks, step.onsetTicks + soundsFor(note));
      for (const key of keys) {
        this.deps.instrument.play(key, QUESTION_VELOCITY, atMs);
        this.deps.instrument.stop(key, atMs + lastsMs);
      }
    });
  }

  /** Shows a bar named by ear on the page, now that it has been answered. */
  showTheBarNamed(measureIndex: number): void {
    for (const index of this.theStepsNamedByEar(measureIndex)) {
      this.deps.fade.reveal(index);
    }
  }

  /** The steps of a question asked to be named by ear that sound: none where it is read. */
  private theStepsNamedByEar(measureIndex: number): readonly number[] {
    return this.host.currentExercise?.namedByEar === true ? this.theStepsOfTheQuestion(measureIndex) : [];
  }

  /** The steps that sound of a question to be named, over every bar it runs over: none where no question begins there. */
  private theStepsOfTheQuestion(measureIndex: number): readonly number[] {
    const question = this.host.currentExercise?.byName?.find((each) => each.measureIndex === measureIndex);
    if (question === undefined) {
      return [];
    }
    const until = measureIndex + (question.bars ?? 1);
    return (this.host.currentTimeline?.steps ?? [])
      .filter((step) => step.measureIndex >= measureIndex && step.measureIndex < until && step.notes.length > 0)
      .map((step) => step.index);
  }

  /**
   * Plays again the question the run is at - the one of the step it is
   * waiting on, or, between runs, the one it would begin in or after.
   * Nothing for music that is read.
   */
  hearAgain(): void {
    const timeline = this.host.currentTimeline;
    if (timeline === null || this.host.currentExercise?.playedBack?.heard !== true) {
      return;
    }
    const at = this.host.session?.currentStep?.index ?? this.host.whereARunBegins(undefined);
    const questions = [...this.byTheirStep.values()];
    const question =
      questions.find((each) => each.given === at || each.found.includes(at)) ?? questions.find((each) => each.given >= at);
    if (question !== undefined) {
      this.sound(question);
    }
  }
}
