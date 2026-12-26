import type { Exercise } from '../domain/model/Exercise.js';
import type { ExerciseTimeline } from '../domain/timeline/Timeline.js';
import type { DrillTask } from './drill/SectionDrill.js';
import type { RulerMark } from './rhythmRuler.js';
import type { PracticeSession } from './session/PracticeSession.js';
import type { LadderStep } from './ladder/PracticeLadder.js';
import type { PracticeSettings } from './practiceSettings.js';

/** The music now on the page. */
export interface ExerciseLoadedEvent {
  readonly exercise: Exercise;
  readonly timeline: ExerciseTimeline;
  readonly musicXml: string;
}

/** What the controller says as things happen, and what is said with each. */
export interface ControllerEventMap {
  settingsChanged: { readonly settings: PracticeSettings };
  exerciseLoaded: ExerciseLoadedEvent;
  /**
   * A run has been built and may be listened to, but has not begun.
   *
   * Announced separately from {@link sessionCreated} so that binding to a run
   * and *drawing* it are two moments. Binding is a handful of subscriptions;
   * drawing is the transport, the chrome and the verdict being put away, and all
   * of that used to happen between the reader's key going down and the first
   * thing the run does with it. On a frame that runs no pulse that first thing
   * is a click placed at the moment of the press - a moment already gone - so
   * every millisecond of drawing in front of it was a millisecond the reader
   * heard as lateness. His: "щось я відчуваю буд-то є якась затримка у wait for
   * notes режимі".
   */
  sessionBuilt: { readonly session: PracticeSession };
  sessionCreated: { readonly session: PracticeSession };
  /**
   * A run was thrown away without finishing.
   *
   * A run that ends says so through the session's own events, but a run that
   * is *taken away* has no session left to say it with - and everything
   * watching went on believing one was in progress. Starting a playback does
   * exactly that, so Start stayed disabled and Stop went on offering to stop
   * something that no longer existed.
   */
  sessionDiscarded: Record<string, never>;
  /**
   * A run shown again on the page is over, however it ended.
   *
   * Stop ends one, and so does anything that takes the page for something
   * else: another piece opened, a run begun, a performance started. The view
   * puts a keyboard under a replay and raises the bar over it, and hearing
   * only of Stop it left both standing, with a Stop greyed out because there
   * was nothing left to end. His: "як я вмикаю replay - то нема шляху
   * позбутися намальованого піаніно".
   */
  replayEnded: Record<string, never>;
  /**
   * A key or the pedal went down or came up in free play: what is lit and
   * what rises from the keys has changed.
   */
  freePlayed: Record<string, never>;
  /**
   * A beat of the click in free play was placed on the device: which of the
   * bar, from nought, and when on the clock it will be heard - every beat,
   * the ones left out as well, so the count can be seen going through them.
   * Said a look-ahead before it sounds, so whatever shows it can show it on
   * the moment rather than after hearing of it. `null` once the click stops,
   * at the moment it stopped. With how many beats the bar has, which is
   * what a take played to it is written down in.
   */
  freeClickPlaced: { readonly beat: number | null; readonly beatsInBar: number; readonly atMs: number };
  /**
   * Whether the engraver is drawing a page right now.
   *
   * Seconds on a long score, and more of them since the bars can be ruled:
   * room is made in every bar and the engraver has that much more to place.
   * The page it is replacing stays on screen while it works, so without this
   * the reader has asked for something and nothing whatever has happened.
   */
  engraving: { readonly busy: boolean };
  /**
   * What the drill is asking for now, and how far through the plan it is.
   *
   * A `null` task with `at` equal to `of` means the piece has been through
   * the whole plan; a `null` task with both at nought means the reader put
   * the drill away.
   */
  drillChanged: {
    readonly task: DrillTask | null;
    readonly at: number;
    readonly of: number;
  };
  /**
   * The hand the reader is not playing arrives at a step, and when.
   *
   * A moment in the future, because that is how everything the accompaniment
   * does is said: the sound is handed to the instrument ahead of time and the
   * page is told the same number. What acts on it is the view, which is the
   * layer allowed a timer - the run itself has none by design, and the one
   * clock it could borrow is a pulse that only exists when the reader has
   * asked for a click.
   */
  otherHandReached: { readonly stepIndex: number; readonly atMs: number };
  /**
   * The reader came in ahead of the accompaniment laid out for them, and what
   * had not begun of it by `atMs` is taken back.
   *
   * So the page lets go of the places it was going to walk the other hand's
   * marker to: they were in the music the reader has just left, and walked
   * after the reader's own entry they were a second marker going backwards.
   */
  otherHandOvertaken: { readonly atMs: number };
  /**
   * The reader has been at it long enough, and nothing is happening.
   *
   * Both halves matter. A rest falls due on the clock; it is *said* at the
   * first moment the music is not going, because a reminder that interrupts
   * a run is a reminder to be resented and then turned off.
   */
  restDue: { readonly sittingMs: number };
  /**
   * The beats about to pass, and when each of them falls.
   *
   * Said ahead rather than one at a time, because in a mode that waits there
   * is nothing to say them *with*: the music between two of the reader's
   * entries is nobody's to play, and the run reaches it all at once. The
   * moments are on the page's own clock, and timing them is the view's -
   * the application layer has no timer, and never wants one.
   */
  beatsAhead: { readonly beats: readonly { readonly mark: RulerMark; readonly atMs: number }[] };
  /**
   * Where the survival bar stands, `0..1`, and why it moved.
   *
   * The two causes look different and must be drawn differently: a drain is a
   * glide paced by the pulse, a settlement is a step landing at once. Told
   * apart here rather than guessed at from the clock, which is what a view
   * timing itself against "the last update of any kind" ends up doing.
   */
  healthChanged: { readonly health: number; readonly cause: 'drain' | 'settle' };
  ladderMoved: {
    readonly from: LadderStep;
    readonly to: LadderStep;
    readonly direction: 'up' | 'down';
  };
  /** A question of music played back answered, its last note found: right where no key of it was wrong and nothing of it missed. */
  questionFound: { readonly right: boolean };
  /** A bar of a rhythm played back being played to the reader, until then: no press before it begins the bar. */
  listeningUntil: { readonly atMs: number };
  error: { readonly error: Error; readonly context: string };
}
