import type { PlayedWith } from '../application/modes/challengeModes.js';
import { describeTheScrubBar, momentOfTheScrubBar, type ScrubBar } from './scrubBar.js';
import { pieceOfKey, type PracticeReading } from '../application/PracticeHistory.js';
import { keepInView, lightTheKeys, MIDDLE_C } from './replayKeys.js';
import type { StoredScoreSummary } from '../application/ports/IScoreStore.js';
import { replayFits } from '../application/runReplay.js';
import { TAKE_TICK_MS, RUN_REPLAY_ID } from './rollTiming.js';
import { clicksBefore, rollAsEvents, type RunRoll } from '../application/session/RunRoll.js';
import type { AppView } from './AppView.js';

/**
 * What playing a run back on the page asks of the view: the runtime, whose
 * player sounds it, the keys and the falling notes it is shown on, and the
 * beats of the run clicked under it.
 */
export type TheViewOfTheReplay = Pick<
  AppView,
  | 'doc'
  | 'drawingShown'
  | 'el'
  | 'fallingLane'
  | 'keysOnThePage'
  | 'listen'
  | 'listening'
  | 'modesSheet'
  | 'paceAndSize'
  | 'readings'
  | 'result'
  | 'rollPlayback'
  | 'runtime'
  | 'scorePage'
  | 'scoreShelf'
  | 'takesSheet'
>;

/**
 * A run played back on the page it was read from: the one just finished, or a
 * reading kept with its playing; offered where there is one and the page is
 * still its music, sounded with the marker, the keys and the falling notes
 * going along, held, moved through by its slider, and let go of.
 *
 * Kept here are the run being played back, how far it has got, and the timer
 * that follows it: let go of as the view goes.
 */
export class ReplayOfTheRun {
  private readonly host: TheViewOfTheReplay;
  /**
   * A run being shown again on the notes, and where the showing has got to.
   * See `replayTheRun`.
   */
  replayRoll: RunRoll | null = null;
  /** How long the run shown again lasts, to its last event: where its slider ends. */
  private replayLengthMs = 0;
  private replayTick: ReturnType<typeof setInterval> | null = null;
  replayAtMs = 0;
  private replayClicksSent = 0;

  constructor(host: TheViewOfTheReplay) {
    this.host = host;
  }

  /** The slider through a run shown again. */
  private get replayScrubBar(): ScrubBar {
    return { position: this.host.el.replayPosition, scrub: this.host.el.replayScrub, duration: this.host.el.replayDuration };
  }

  /** Says where the run shown again stands, of how long. */
  private describeTheReplaysBar(): void {
    const player = this.host.runtime.takePlayer;
    const at = this.replayIsSounding ? player.positionMs : this.replayAtMs;
    describeTheScrubBar(this.replayScrubBar, at, this.replayLengthMs);
  }

  /**
   * The way in to the picture of the run, where there is a run to picture.
   *
   * A button rather than the drawing itself: the report is read at a glance
   * with a verdict on it, and a grid of every note played is the opposite of a
   * glance. His: "додати кнопку в кінці у статистиці щоб відчинити цей діалог
   * з MIDI viewer".
   */
  offerTheRoll(): void {
    const roll = this.host.runtime.controller.lastRoll;
    if (roll === null || roll.presses.length === 0) {
      return;
    }
    const open = this.host.doc.createElement('button');
    open.type = 'button';
    open.id = 'run-roll-open';
    open.className = 'button button--ghost result__roll';
    open.textContent = 'See what you played';
    this.host.listen(open, 'click', () => {
      this.host.drawingShown.showTheRoll();
    });
    this.host.el.result.append(open);
    // And the way to see it again on the notes, beside the picture of it. His:
    // "See replay щоб перейти у ноти та побачити гру на самих нотах".
    if (!this.host.runtime.controller.replay.canShow(roll)) {
      return;
    }
    const replay = this.host.doc.createElement('button');
    replay.type = 'button';
    replay.id = 'run-replay';
    replay.className = 'button button--ghost result__roll';
    replay.textContent = 'See replay';
    this.host.listen(replay, 'click', () => {
      const controller = this.host.runtime.controller;
      this.replayTheRun(roll, controller.lastPlayedWith ?? { modeId: controller.settings.modeId, modes: [] });
    });
    this.host.el.result.append(replay);
  }

  /**
   * Whether a kept reading can be shown again on the notes.
   *
   * Where it kept what was played, and of a piece that is open or kept on this
   * device - and, where that piece is the one open, where the reading still fits
   * it as it is now. A generated exercise is another one every time, so there is
   * nothing to show one of its readings on.
   */
  canReplayTheReading(reading: PracticeReading): boolean {
    const roll = reading.roll;
    if (roll === undefined) {
      return false;
    }
    const piece = pieceOfKey(reading.key);
    // A level is filed under what it was generated from, and it is generated
    // afresh: the one open now is not the one the reading was of.
    if (!piece.startsWith('score:')) {
      return false;
    }
    if (piece === this.host.runtime.controller.pieceKey) {
      return this.host.runtime.controller.replay.canShow(roll);
    }
    return this.keptScoreFor(piece) !== null;
  }

  /**
   * Whether a kept reading was played on the score open now, as it is now.
   *
   * The same question a replay asks before it puts a reading on the notes. A
   * generated exercise is another one every time it is made, so a reading of
   * one was never played on the one open.
   */
  wasPlayedOnTheOpenScore(reading: PracticeReading, roll: RunRoll): boolean {
    const piece = pieceOfKey(reading.key);
    const timeline = this.host.runtime.controller.currentTimeline;
    return (
      piece.startsWith('score:') &&
      piece === this.host.runtime.controller.pieceKey &&
      timeline !== null &&
      replayFits(roll, timeline)
    );
  }

  /** The kept score a reading's piece is, by the title it was filed under. */
  private keptScoreFor(piece: string): StoredScoreSummary | null {
    if (!piece.startsWith('score:')) {
      return null;
    }
    const title = piece.slice('score:'.length);
    return this.host.runtime.scores.list().find((score) => score.title === title) ?? null;
  }

  /**
   * Shows a kept reading again on the notes, opening its piece first where
   * another is open.
   */
  async replayTheReading(reading: PracticeReading): Promise<void> {
    const roll = reading.roll;
    if (roll === undefined) {
      return;
    }
    this.host.readings.shutTheReading();
    this.host.el.sheetReadings.hidden = true;
    const piece = pieceOfKey(reading.key);
    if (piece !== this.host.runtime.controller.pieceKey) {
      const kept = this.keptScoreFor(piece);
      if (kept === null) {
        return;
      }
      await this.host.scoreShelf.openKeptScore(kept.id, kept.title);
    }
    this.replayTheRun(roll, {
      modeId: reading.modeId ?? this.host.runtime.controller.settings.modeId,
      // A reading kept before the squares were written down says only its frame.
      modes: reading.modes ?? [],
    });
  }

  /**
   * Puts a run on the notes again, and plays it.
   *
   * The page takes it over: the marks come off, the marker goes to where the
   * music began, and the transport is the replay's - Start plays and holds it,
   * Stop ends it and leaves the run's marks where they were made, and the tempo
   * buttons say how fast it is played back.
   */
  private replayTheRun(roll: RunRoll, playedWith: PlayedWith): void {
    this.host.result.showVerdict(false);
    this.endTheReplay();
    // The player is the run's now.
    this.host.takesSheet.letGoOfTheTakeOnTheKeys();
    if (!this.host.runtime.controller.replay.begin(roll, playedWith)) {
      this.host.scorePage.sayInTheMiddle(
        'This run was played on the piece as it was then, and does not fit it as it is now.',
      );
      return;
    }
    this.replayRoll = roll;
    this.replayAtMs = 0;
    this.replayLengthMs = rollAsEvents(roll).reduce((longest, event) => Math.max(longest, event.atMs), 0);
    this.host.el.replayOnKeys.hidden = false;
    this.describeTheReplaysBar();
    this.replayClicksSent = 0;
    this.host.paceAndSize.placeTheSpeed();
    this.host.doc.body.dataset['replaying'] = 'true';
    this.host.modesSheet.showTheModes();
    this.host.keysOnThePage.applyKeyboardVisibility();
    this.showTheReplaysKeys(0);
    this.host.keysOnThePage.standAt(roll.presses[0]?.midi ?? MIDDLE_C);
    this.host.paceAndSize.describeTempo();
    // Going at once: pressing "See replay" was asking to see it, and a replay
    // standing at its first note is one more press before that. His: "коли я
    // починаю "see replay" - я думаю що варто запускати replay автоматично".
    this.toggleTheReplay();
  }

  /**
   * The keys down and the pedal, a moment into the replay.
   *
   * Where the screen is too narrow for the whole keyboard, a key lit out of
   * sight brings the row round to it: a key pressed off the edge is a press
   * nobody sees.
   */
  showTheReplaysKeys(atMs: number): void {
    const state = this.host.runtime.controller.replay.keysAt(atMs);
    if (state === null) {
      return;
    }
    lightTheKeys(this.host.keysOnThePage.replayKeyboard, state.keys, state.pedal);
    if (state.keys.size > 0) {
      keepInView(this.host.keysOnThePage.replayKeyboard, Math.min(...state.keys.keys()));
    }
  }

  /** Whether the replay is sounding now, rather than held or ready. */
  get replayIsSounding(): boolean {
    return this.replayRoll !== null && this.host.runtime.takePlayer.playing === RUN_REPLAY_ID;
  }

  /** Start, over a replay: plays it from where it was held, or holds it. */
  toggleTheReplay(): void {
    const roll = this.replayRoll;
    if (roll === null) {
      return;
    }
    const player = this.host.runtime.takePlayer;
    if (player.playing === RUN_REPLAY_ID) {
      this.holdTheReplay();
      return;
    }
    const from = this.replayAtMs;
    player.setSpeed(this.host.rollPlayback.theRollsSpeed());
    // As it was heard: a run tapped in rhythm only, on the drum its keys were.
    const through = this.host.runtime.controller.replay.wasTapped ? this.host.runtime.hitSound : undefined;
    player.play(RUN_REPLAY_ID, rollAsEvents(roll), from, null, through);
    // Those due at once handed over at once, as the notes are: see `clickAheadOfTheRoll`.
    this.replayClicksSent = this.host.rollPlayback.clickTheRunsBeats(roll, clicksBefore(roll, from, this.host.rollPlayback.theRollsGrid()), from);
    this.host.runtime.controller.replay.showAt(from);
    this.showTheReplaysKeys(from);
    this.host.takesSheet.letTheKeysFollow();
    if (this.replayTick === null) {
      this.replayTick = setInterval(() => {
        this.followTheReplay();
      }, TAKE_TICK_MS);
    }
    this.host.listening.showThePerformance();
  }

  /** Moves the page along with the sound: the marks made by now, and the marker. */
  private followTheReplay(): void {
    const roll = this.replayRoll;
    const player = this.host.runtime.takePlayer;
    if (roll === null) {
      return;
    }
    player.pump();
    if (player.playing !== RUN_REPLAY_ID) {
      // Something else took the player over.
      this.holdTheReplay();
      return;
    }
    const at = player.positionMs;
    this.replayAtMs = at;
    this.replayClicksSent = this.host.rollPlayback.clickTheRunsBeats(roll, this.replayClicksSent, at);
    this.host.runtime.controller.replay.showAt(at);
    this.showTheReplaysKeys(at);
    this.describeTheReplaysBar();
    // Over when it has played out, as a run is: the page comes back with the
    // whole run on it. His: "щоб не треба було додивлюватись до кінця" - Stop
    // is the way out before then.
    if (player.finished) {
      this.endTheReplay();
    }
  }

  /**
   * Puts the replay at the moment the run reached a bar, playing on from
   * there if it was playing and held there if it was held.
   *
   * A hold on a bar is otherwise the reader placing where the next run starts
   * and the ends of its passage. While a run is shown again the reader is
   * looking for a stretch of it, so those are left as they are; and a replay
   * that could only be watched from its beginning made a stretch in the middle
   * of a long run a wait.
   */
  replayFromBar(measureIndex: number): void {
    const controller = this.host.runtime.controller;
    const at = controller.replay.momentOfBar(measureIndex);
    if (at === null) {
      // By its place in the playing, which is the number printed over it.
      this.host.scorePage.sayInTheMiddle(`The run did not get to bar ${String(measureIndex + 1)}.`);
      return;
    }
    this.putTheReplayAt(at);
  }

  /**
   * Puts the replay at a moment of the run, playing on from there if it was
   * playing and held there if it was held: the marks made by then on the
   * page, the marker, the keys down, the notes falling, and the slider.
   */
  private putTheReplayAt(at: number): void {
    if (this.replayRoll === null) {
      return;
    }
    const controller = this.host.runtime.controller;
    const going = this.replayIsSounding;
    this.holdTheReplay();
    this.replayAtMs = at;
    if (going) {
      this.toggleTheReplay();
      return;
    }
    controller.replay.showAt(at);
    this.showTheReplaysKeys(at);
    // Held, the lane stands still, so it is shown once at the new moment.
    if (!this.host.el.replayKeys.hidden && controller.settings.keysShown === 'falling-notes') {
      this.host.fallingLane.paintTheFallingNotes();
    }
    this.describeTheReplaysBar();
    // Held at its start it is ready, and anywhere past it held: the bar says which.
    this.host.listening.showThePerformance();
  }

  /** Play it again, over a replay: the replay from its beginning. */
  replayFromTheTop(): void {
    this.holdTheReplay();
    this.replayAtMs = 0;
    this.toggleTheReplay();
  }

  /** Holds a replay where it is, to be played on from there. */
  private holdTheReplay(): void {
    const player = this.host.runtime.takePlayer;
    if (player.playing === RUN_REPLAY_ID) {
      this.replayAtMs = player.positionMs;
      player.pause();
    }
    if (this.replayTick !== null) {
      clearInterval(this.replayTick);
      this.replayTick = null;
      // Handed over ahead of the sound, as its notes are.
      this.host.runtime.metronomeClick.takeBackTheClicks();
    }
    this.describeTheReplaysBar();
    this.host.listening.showThePerformance();
  }

  /** Ends a replay, leaving the run's marks on the page where they were made. */
  endTheReplay(): void {
    // Which the controller says, and `letGoOfTheReplay` hears.
    this.host.runtime.controller.replay.end();
    this.letGoOfTheReplay();
  }

  /**
   * Takes down what was put up for a replay: its sound, the keyboard under it
   * and the bar raised over that.
   *
   * On the controller saying the replay is over, and not on Stop alone:
   * another piece opened or a run begun ends one as well. See `replayEnded`.
   */
  letGoOfTheReplay(): void {
    if (this.replayRoll === null) {
      return;
    }
    this.holdTheReplay();
    this.replayRoll = null;
    this.host.el.replayOnKeys.hidden = true;
    this.host.paceAndSize.placeTheSpeed();
    this.host.keysOnThePage.putOut();
    delete this.host.doc.body.dataset['replaying'];
    this.host.modesSheet.showTheModes();
    this.host.keysOnThePage.applyKeyboardVisibility();
    this.host.listening.showThePerformance();
    this.host.paceAndSize.describeTempo();
  }

  /**
   * The tempo buttons, over a replay: the next speed it can be played back at.
   *
   * The same speeds the picture of a run is played at, and the same setting -
   * one question, how fast to hear a run back, whichever way it is shown.
   */
  changeTheReplaySpeed(step: number): void {
    const speeds = [...this.host.el.rollSpeed.options].map((option) => option.value);
    const at = speeds.indexOf(this.host.el.rollSpeed.value);
    const next = speeds[Math.min(speeds.length - 1, Math.max(0, at + step))];
    if (next === undefined || next === this.host.el.rollSpeed.value) {
      return;
    }
    this.host.el.rollSpeed.value = next;
    const roll = this.replayRoll;
    const player = this.host.runtime.takePlayer;
    if (roll !== null && player.playing === RUN_REPLAY_ID) {
      player.setSpeed(this.host.rollPlayback.theRollsSpeed());
      // Placed at the old speed, so taken back and handed over again.
      this.host.runtime.metronomeClick.takeBackTheClicks();
      this.replayClicksSent = this.host.rollPlayback.clickTheRunsBeats(
        roll,
        clicksBefore(roll, player.positionMs, this.host.rollPlayback.theRollsGrid()),
        player.positionMs,
      );
    }
    this.host.paceAndSize.describeTempo();
  }

  /** Lets go of the timer that follows it, as the view goes. */
  letGo(): void {
    if (this.replayTick !== null) {
      clearInterval(this.replayTick);
      this.replayTick = null;
    }
  }

  /** Listens to the slider under a run played back. */
  listen(): void {
    this.host.listen(this.host.el.replayScrub, 'input', () => {
      this.putTheReplayAt(momentOfTheScrubBar(this.replayScrubBar, this.replayLengthMs));
    });
  }
}
