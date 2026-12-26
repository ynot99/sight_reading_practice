import type { Unsubscribe, TypedEventEmitter } from '../../shared/EventEmitter.js';
import { PracticeTimer } from '../PracticeTimer.js';
import type { PracticeController, PracticeControllerDependencies } from '../PracticeController.js';
import type { ControllerEventMap } from '../controllerEvents.js';

/**
 * How long "not now" lasts by default, where nothing says how long.
 *
 * Long enough that the answer is respected and short enough that it is still
 * the same sitting. Skipping is the other answer and asks for the whole
 * interval again; neither restarts the clock, because they have still been
 * sitting for an hour and that is why it was offered.
 */
const REST_PUT_OFF_MS = 3 * 60_000;

/**
 * What the rests ask of the controller: how long the reader said they may sit,
 * and whether anything is going that a word would interrupt.
 */
export type TheControllerOfTheRests = Pick<
  PracticeController,
  | 'isListening'
  | 'isListeningPaused'
  | 'session'
  | 'settings'
>;

/**
 * How long the reader has been at the keyboard, and the rest they are owed.
 *
 * Heard from the keys themselves, run or no run, until the controller goes. A
 * rest falls due by the clock and is said at the first quiet moment; what the
 * reader answers is said back here.
 */
export class RestsOwed {
  private readonly host: TheControllerOfTheRests;
  private readonly deps: Pick<PracticeControllerDependencies, 'midi'>;
  private readonly emitter: TypedEventEmitter<ControllerEventMap>;
  /** How long the reader has been at the keyboard; see {@link PracticeTimer}. */
  private readonly timer = new PracticeTimer();
  /** Whether a rest is owed but has not been said yet. */
  private restOwed = false;
  /** Whether the reader has been told about this one already. */
  private restSaid = false;
  /** How long they must have been sitting before it is offered again. */
  private restDueAtMs: number | null = null;
  private hearingNotes: Unsubscribe | null = null;

  constructor(
    host: TheControllerOfTheRests,
    deps: Pick<PracticeControllerDependencies, 'midi'>,
    emitter: TypedEventEmitter<ControllerEventMap>,
  ) {
    this.host = host;
    this.deps = deps;
    this.emitter = emitter;
  }

  /**
   * Counts the reader's playing, wherever it happens.
   *
   * Not through a session: most of the wear on a pair of hands is put there
   * outside a graded run - trying a bar over, hunting a chord, playing for
   * the pleasure of it - and none of that reaches a session at all.
   */
  listen(): void {
    this.hearingNotes = this.deps.midi.subscribe((event) => {
      if (event.type !== 'noteon') {
        return;
      }
      this.timer.noteHeard(event.timestampMs);
      this.sayWhatIsOwed();
    });
  }

  /** Stops hearing the keys, as the controller goes. */
  letGo(): void {
    this.hearingNotes?.();
    this.hearingNotes = null;
  }

  /**
   * Works out whether a rest is owed, and says so when it may be said.
   *
   * Asked from both directions: when a note is played, which is what moves
   * the clock, and when the music stops, which is what makes it sayable.
   */
  sayWhatIsOwed(): void {
    const every = Math.max(0, this.host.settings.restEveryMinutes) * 60_000;
    // Put off, it falls due again a few minutes on rather than at once or
    // never. The clock is not restarted - they have still been sitting for an
    // hour - so the question is only when to ask a second time.
    const due = this.restDueAtMs ?? every;
    if (every > 0 && this.timer.sittingMs >= due) {
      this.restOwed = true;
    }
    if (!this.restOwed || this.restSaid || !this.nothingIsHappening) {
      return;
    }
    this.restSaid = true;
    this.emitter.emit('restDue', { sittingMs: this.timer.sittingMs });
  }

  /** Whether the music is standing still, so a word would interrupt nothing. */
  private get nothingIsHappening(): boolean {
    const status = this.host.session?.status;
    return (
      status !== 'running' &&
      status !== 'counting-in' &&
      status !== 'paused' &&
      !this.host.isListening &&
      !this.host.isListeningPaused
    );
  }

  /**
   * The reader has taken their rest, or put it off.
   *
   * Taken, the clock starts again from nothing. Put off, it keeps what it
   * has: they have still been playing for an hour, and the next quiet moment
   * should say so again rather than start the hour over.
   */
  taken(): void {
    this.timer.reset();
    this.restOwed = false;
    this.restSaid = false;
    this.restDueAtMs = null;
  }

  /**
   * Not now: the debt is lifted for a few minutes, and the clock keeps what
   * it has.
   *
   * Lifted, and not merely unsaid. "Later" is the reader saying carry on, and
   * a debt left standing stops the things that would start something new -
   * so a passage set to go round again stopped going round, and stayed
   * stopped for the rest of the session. Reported exactly that way: the
   * repeat button no longer worked after a break was offered and declined.
   *
   * And it is asked again rather than dropped. Left said-and-owed, the
   * reminder was spent by the first refusal and never came back, which is
   * the other half of the same line.
   */
  putOff(afterMs: number = REST_PUT_OFF_MS): void {
    this.restSaid = false;
    this.restOwed = false;
    this.restDueAtMs = this.timer.sittingMs + Math.max(0, afterMs);
  }

  /**
   * Passed over: nothing more about this one until another whole interval.
   *
   * Different from putting it off by a few minutes, and the difference is
   * the reader's to say. The clock still keeps what it has - they have been
   * sitting an hour and skipping does not undo that - so what a skip buys is
   * the interval, not the hour.
   */
  skipped(): void {
    this.putOff(Math.max(0, this.host.settings.restEveryMinutes) * 60_000);
  }

  /**
   * Whether a rest is owed, said or not.
   *
   * Different from having been told: a rest falls due in the middle of a run
   * as easily as anywhere, and the run goes on. What this is for is the
   * things that would *start something new* - a repeat coming round again -
   * which should not, with a reader already owed a break.
   */
  get isOwed(): boolean {
    return this.restOwed;
  }

  /** How long the reader has been at the keyboard, for anything showing it. */
  get sittingMs(): number {
    return this.timer.sittingMs;
  }
}
