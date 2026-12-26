import { theTakesPedalBetween, theTakesPressesBetween } from '../application/takeOnTheKeys.js';
import { whereTheKeysAre } from './replayKeys.js';
import {
  FALLING_AHEAD_MS,
  paintTheLane,
  paintTheFallingPedal,
  theFallingBarLines,
  theFallingNotes,
  theFallingPedal,
  theFallingRuling,
  theRisingClick,
  theRisingNotes,
  theRisingPedal,
  type LanePedal,
  theLaneInks,
  type LaneRuling,
  type LaneBarLine,
  type LaneNote,
  type LaneInks,
} from './fallingNotes.js';
import type { ClosingCue } from '../application/ports/IScoreRenderer.js';
import { noteAFrame, noteTheFramesStopped } from '../shared/playbackTimings.js';
import { LEFT_HAND_STAFF } from './handsPlaying.js';
import { RUN_REPLAY_ID } from './rollTiming.js';
import type { AppView } from './AppView.js';

/**
 * How long before a note's beat the cursors begin to close on it, and how long
 * they stay met on it after: long enough to be seen coming and seen to meet,
 * short enough that a run of quick notes is not a crowd of them.
 */
const CLOSING_LEAD_MS = 1_000;

const CLOSING_MET_MS = 120;

/**
 * What the notes falling over the keys ask of the view: the runtime, whose
 * clock they fall by, their elements, the keys they fall on, and the run
 * played back or the recording watched they are the notes of.
 */
export type TheViewOfTheFallingNotes = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'keysOnThePage'
  | 'replay'
  | 'runtime'
  | 'takesSheet'
>;

/**
 * The lane over the keys, where notes fall onto them as they are to be played,
 * or rise from them as they are played freely: whether there is one, what is in
 * it at a moment, and the frames it is painted on while anything moves; and the
 * two cursors closing on the note a waiting run is at.
 *
 * Kept here are the two frames, let go of as the view goes, and the lane's
 * colours.
 */
export class FallingLane {
  private readonly host: TheViewOfTheFallingNotes;
  /** The frame the notes over the keys are painted on next, while any fall. */
  private fallingFrame: number | null = null;
  /** The frame the closing cursors are next drawn in, while they are. */
  private closingFrame: number | null = null;
  /** The lane's colours, read again each time notes begin to fall. */
  private laneInks: LaneInks | null = null;

  constructor(host: TheViewOfTheFallingNotes) {
    this.host = host;
  }

  /**
   * Says on the page for the stylesheet whether notes are moving, which lets
   * them be seen through the bar while they go behind it. Only while they
   * move: held, the bar is what the reader is about to press.
   */
  sayWhetherNotesFall(): void {
    if (this.notesAreFalling) {
      this.host.doc.body.dataset['notesFalling'] = 'true';
    } else {
      delete this.host.doc.body.dataset['notesFalling'];
    }
  }

  /**
   * The moment the lane over the keyboard stands at, and how much it shows
   * ahead of it.
   *
   * A playback's on the page's clock. A replay's on its own - and at the speed
   * it is played at, so the lane always holds the same few seconds of screen
   * time and a replay slowed down falls as slowly as it sounds.
   */
  private get laneClock(): { readonly nowMs: number; readonly aheadMs: number } {
    // A take watched on the keys is on its own clock, as a replay is.
    if (this.host.takesSheet.takeOnTheKeys !== null) {
      const player = this.host.runtime.takePlayer;
      return { nowMs: player.positionMs, aheadMs: FALLING_AHEAD_MS * player.speed };
    }
    if (this.host.replay.replayRoll !== null) {
      const player = this.host.runtime.takePlayer;
      return {
        nowMs: player.playing === RUN_REPLAY_ID ? player.positionMs : this.host.replay.replayAtMs,
        aheadMs: FALLING_AHEAD_MS * player.speed,
      };
    }
    return { nowMs: this.host.runtime.clock.now(), aheadMs: FALLING_AHEAD_MS };
  }

  /**
   * The notes over the keyboard at this moment: the next few seconds of a
   * playback, or of the run being shown again.
   *
   * A playback's are the notes the player will sound, lit as heard - the
   * left hand's in its own ink. A replay's are the run's presses, in the
   * colours they were judged.
   */
  get fallingScene(): readonly LaneNote[] {
    const controller = this.host.runtime.controller;
    const { nowMs, aheadMs } = this.laneClock;
    if (this.host.keysOnThePage.inFreePlay) {
      // What has been played rises instead, as heard: nobody judged it.
      return theRisingNotes(
        controller.freePlay
          .pressesBetween(nowMs - aheadMs, nowMs)
          .map((note) => ({ ...note, shade: 'heard' as const })),
        nowMs,
        aheadMs,
      );
    }
    const until = nowMs + aheadMs;
    const watched = this.host.takesSheet.takeOnTheKeys;
    if (watched !== null) {
      // As heard: a recording, and nobody judged it.
      return theFallingNotes(
        theTakesPressesBetween(watched.keys, nowMs, until).map((note) => ({ ...note, shade: 'heard' as const })),
        nowMs,
        aheadMs,
      );
    }
    return theFallingNotes(
      this.host.replay.replayRoll !== null
        ? controller.replay.pressesBetween(nowMs, until)
        : controller
            .playbackKeysDownBetween(nowMs, until)
            .map((note) => ({ ...note, shade: note.staffNumber === LEFT_HAND_STAFF ? ('heard-left' as const) : ('heard' as const) })),
      nowMs,
      aheadMs,
    );
  }

  /**
   * The bar lines falling with the notes, each with the number printed over
   * its bar on the page: a playback's where the player begins each bar, a
   * replay's where the run reached it.
   */
  get fallingBarLines(): readonly LaneBarLine[] {
    const controller = this.host.runtime.controller;
    const { nowMs, aheadMs } = this.laneClock;
    if (this.host.keysOnThePage.inFreePlay) {
      return theRisingClick(controller.freePlay.clicksBetween(nowMs - aheadMs, nowMs), nowMs, aheadMs).barLines;
    }
    const until = nowMs + aheadMs;
    const bars =
      this.host.replay.replayRoll !== null
        ? controller.replay.barsBetween(nowMs, until)
        : controller.playbackBarsBetween(nowMs, until);
    return theFallingBarLines(
      // Numbered by their places in the playing, as the page numbers them.
      bars.map((bar) => ({ label: String(bar.measureIndex + 1), atMs: bar.atMs })),
      nowMs,
      aheadMs,
    );
  }

  /**
   * The ruler's beats and their divisions falling with the notes, in the grid
   * the page is ruled in: a playback's where the player reaches them, a
   * replay's where the run did.
   */
  get fallingRuling(): readonly LaneRuling[] {
    const controller = this.host.runtime.controller;
    const { nowMs, aheadMs } = this.laneClock;
    if (this.host.keysOnThePage.inFreePlay) {
      // The click's beats, rising with what was played against them.
      return theRisingClick(controller.freePlay.clicksBetween(nowMs - aheadMs, nowMs), nowMs, aheadMs).ruling;
    }
    const until = nowMs + aheadMs;
    return theFallingRuling(
      this.host.replay.replayRoll !== null
        ? controller.replay.rulingBetween(nowMs, until)
        : controller.playbackRulingBetween(nowMs, until),
      nowMs,
      aheadMs,
    );
  }

  /**
   * The pedal falling onto its mark: a playback's as the player holds it, a
   * replay's as the run did.
   */
  get fallingPedal(): readonly LanePedal[] {
    const controller = this.host.runtime.controller;
    const { nowMs, aheadMs } = this.laneClock;
    if (this.host.keysOnThePage.inFreePlay) {
      return theRisingPedal(controller.freePlay.pedalBetween(nowMs - aheadMs, nowMs), nowMs, aheadMs);
    }
    if (this.host.takesSheet.takeOnTheKeys !== null) {
      return theFallingPedal(theTakesPedalBetween(this.host.takesSheet.takeOnTheKeys.keys, nowMs, nowMs + aheadMs), nowMs, aheadMs);
    }
    const until = nowMs + aheadMs;
    return theFallingPedal(
      this.host.replay.replayRoll !== null
        ? controller.replay.pedalBetween(nowMs, until)
        : controller.playbackPedalBetween(nowMs, until),
      nowMs,
      aheadMs,
    );
  }

  /**
   * Whether notes are moving now, rather than held, put away or gone: falling
   * under a performance or a replay, or rising in free play for as long as
   * anything played is still in the lane - or the click is going, or a beat
   * of it is, since its beats rise with the notes.
   */
  get notesAreFalling(): boolean {
    const controller = this.host.runtime.controller;
    const since = this.host.runtime.clock.now() - FALLING_AHEAD_MS;
    const rising =
      this.host.keysOnThePage.inFreePlay && (controller.freePlay.anythingSince(since) || controller.freePlay.clickHeardSince(since));
    const takeSounding =
      this.host.takesSheet.takeOnTheKeys !== null && this.host.runtime.takePlayer.playing === this.host.takesSheet.takeOnTheKeys.id;
    return (
      !this.host.el.replayKeys.hidden &&
      controller.settings.keysShown === 'falling-notes' &&
      (controller.isListening || this.host.replay.replayIsSounding || rising || takeSounding)
    );
  }

  /**
   * Keeps the notes over the keyboard moving while music goes under it, and
   * stops them where it stops.
   *
   * A frame at a time, and only then. Each frame asks whether anything is
   * still falling, of the controller rather than of whatever last told the
   * page, so the lane stops with the music however the music was stopped.
   * Held, the lane keeps the picture it had, as the page keeps its marks; and
   * nothing is painted while nothing moves, which on a tablet is battery.
   */
  letTheNotesFall(): void {
    const view = this.host.doc.defaultView;
    if (
      !this.notesAreFalling ||
      this.fallingFrame !== null ||
      view === null ||
      typeof view.requestAnimationFrame !== 'function'
    ) {
      return;
    }
    // Read again, since the ground may have turned dark since the last time.
    this.laneInks = null;
    const frame = (): void => {
      this.fallingFrame = null;
      if (!this.notesAreFalling) {
        // Held: the time until the notes fall again is no stall.
        noteTheFramesStopped();
        // Played freely, the last note has risen out of the lane: it is
        // painted once more, empty, and the bar stops letting it through.
        if (this.host.keysOnThePage.inFreePlay) {
          this.paintTheFallingNotes();
          this.sayWhetherNotesFall();
        }
        return;
      }
      this.paintTheFallingNotes();
      noteAFrame();
      this.fallingFrame = view.requestAnimationFrame(frame);
    };
    this.fallingFrame = view.requestAnimationFrame(frame);
  }

  /**
   * The cursors closing on the notes coming, as they stand now: each from
   * where it begins a second before its beat, to meeting on it, and met for a
   * moment after.
   */
  private get closingCues(): readonly ClosingCue[] {
    const now = this.host.runtime.clock.now();
    return this.host.runtime.controller
      .notesClosingBetween(now - CLOSING_MET_MS, now + CLOSING_LEAD_MS)
      .map((notes) => ({
        stepIndex: notes.stepIndex,
        closing: Math.min(1, Math.max(0, 1 - (notes.atMs - now) / CLOSING_LEAD_MS)),
      }));
  }

  /**
   * Keeps the cursors closing while a run goes and they are asked for - and
   * while it is counted in, so the first note is seen coming - and takes them
   * off the page where it stops. A frame at a time, each asking the
   * controller again, so however a run stops the cursors stop with it.
   */
  letTheCursorsClose(): void {
    const view = this.host.doc.defaultView;
    if (this.closingFrame !== null || view === null || typeof view.requestAnimationFrame !== 'function') {
      return;
    }
    const frame = (): void => {
      this.closingFrame = null;
      const controller = this.host.runtime.controller;
      const status = controller.session?.status;
      if (!controller.settings.closingCursors || (status !== 'running' && status !== 'counting-in')) {
        this.host.runtime.renderer.showClosing([]);
        return;
      }
      this.host.runtime.renderer.showClosing(this.closingCues);
      this.closingFrame = view.requestAnimationFrame(frame);
    };
    this.closingFrame = view.requestAnimationFrame(frame);
  }

  private stopTheNotesFalling(): void {
    noteTheFramesStopped();
    if (this.fallingFrame !== null) {
      this.host.doc.defaultView?.cancelAnimationFrame(this.fallingFrame);
      this.fallingFrame = null;
    }
  }

  paintTheFallingNotes(): void {
    this.host.keysOnThePage.keyPlaces ??= whereTheKeysAre(this.host.keysOnThePage.replayKeyboard);
    this.laneInks ??= theLaneInks(this.host.el.replayKeys);
    paintTheLane(
      this.host.keysOnThePage.replayKeyboard.lane,
      { notes: this.fallingScene, barLines: this.fallingBarLines, ruling: this.fallingRuling },
      this.host.keysOnThePage.keyPlaces,
      this.laneInks,
      this.host.doc.defaultView?.devicePixelRatio ?? 1,
    );
    if (this.host.runtime.controller.settings.pedalFalls) {
      paintTheFallingPedal(
        this.host.keysOnThePage.replayKeyboard.pedalLane,
        this.fallingPedal,
        this.laneInks,
        this.host.doc.defaultView?.devicePixelRatio ?? 1,
      );
    }
  }

  /** The lane's colours read again before anything more is painted: the page has changed its own. */
  forgetTheInks(): void {
    this.laneInks = null;
  }

  /** Lets go of the frames the notes and the closing cursors are painted on, as the view goes. */
  letGo(): void {
    this.stopTheNotesFalling();
    if (this.closingFrame !== null) {
      this.host.doc.defaultView?.cancelAnimationFrame(this.closingFrame);
      this.closingFrame = null;
    }
  }
}
