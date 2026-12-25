import { withoutTheMuted } from '../domain/midi/MidiFile.js';
import { ROOM_IN_A_SKETCH } from './sketchEditing.js';
import { ROLL_CLICK_LEAD_MS, RUN_ROLL_ID, SLICE_EDGE_MS, TAKE_TICK_MS } from './rollTiming.js';
import {
  clicksBefore,
  clicksUpTo,
  rollAsEvents,
  rollBeganAtMs,
  rollOfTheTake,
  type RunRoll,
  theBeatNearest,
  type GridChoice,
} from '../application/session/RunRoll.js';
import { keepTheHeadInView, theRunScrolledUnderTheHead, timeFromTap } from './rollView.js';
import { PAUSE_ICON, PLAY_ICON } from './icons.js';
import type { AppView } from './AppView.js';

/** The viewer's Back button as a rewind, and as a stop. */
const REWIND_ICON = 'M6 6h2v12H6zM9.5 12l8.5 6V6z';

const STOP_ICON = 'M6 6h12v12H6z';

/**
 * What playing the drawing asks of the view: the runtime, whose player and
 * click it is, the run or the sketch drawn, the slice gone round, and the
 * drawing moved along under the head.
 */
export type TheViewOfThePlayback = Pick<
  AppView,
  | 'chordsBeside'
  | 'drawing'
  | 'drawingShown'
  | 'el'
  | 'listen'
  | 'musicDrawn'
  | 'runtime'
  | 'sketchRecording'
  | 'sliceOnTheRuler'
  | 'takesSheet'
>;

/**
 * The transport of the drawing: played, held, taken back to where the marker was
 * put; the head, where it stands and where it is put; how fast; and the click
 * of the music's own beats laid out a little ahead of the sound.
 *
 * Kept here are where the head and its marker stand, the clicks handed over,
 * and the timer that follows the sound: let go of as the view goes.
 */
export class PlayingTheDrawing {
  private readonly host: TheViewOfThePlayback;
  private rollTick: ReturnType<typeof setInterval> | null = null;
  /**
   * Where the marker was last put on the drawing, which Back returns the head
   * to; the beginning until it is put anywhere.
   */
  rollPlacedAtMs = 0;
  /** Clicks of the run already handed to the metronome by this playback. */
  private rollClicksSent = 0;
  /** The lap of a slice going round those clicks were counted in: see `soundTheBeat`. */
  private rollLapClicked = 0;
  /** And how many clicks of the lap after it were handed over ahead, as its notes are. */
  private rollClicksOfTheNextLap = 0;
  /**
   * Where the head stands while nothing is sounding, in milliseconds.
   *
   * Kept here rather than asked of the player, because the player has no
   * position until it has been given something to play - and the reader may put
   * the head somewhere before ever pressing play. It is where a playback starts
   * from, which is what makes a tap on the grid mean anything at all.
   */
  rollAtMs = 0;

  constructor(host: TheViewOfThePlayback) {
    this.host = host;
  }

  /** Starts the drawing playing, or holds it where it has got to. */
  togglePlayingTheRoll(): void {
    if (this.host.sketchRecording.isRecording) {
      this.host.sketchRecording.writeInWhatWasRecorded();
      return;
    }
    if (this.host.runtime.takePlayer.playing === RUN_ROLL_ID) {
      this.holdTheRoll();
      return;
    }
    this.playTheRoll();
  }

  /**
   * Scrolls the drawing so the head stands in it where a playback would keep
   * it. Measured first: the sheet has only just been shown, and the view it
   * had before was of nothing.
   */
  bringTheHeadIntoView(): void {
    this.host.drawing.measureTheRoll();
    const scrolled = this.host.drawing.rollScroller;
    const headPx = (this.headIsAtMs() / 1000) * Number(this.host.el.rollZoom.value);
    const to = keepTheHeadInView(headPx, scrolled.x, scrolled.viewWidePx);
    if (to !== null) {
      scrolled.to(to, scrolled.y);
    }
  }

  /**
   * How fine a grid the reader has asked for, in the drawing and in the click.
   *
   * The bar-line reading and the number of parts are one control because they
   * are one question - how much detail - and five settings of it are easier to
   * choose between than two controls making fifteen combinations.
   */
  theRollsGrid(): GridChoice {
    const asked = Number(this.host.el.rollGrid.value);
    if (this.host.el.rollGrid.value === 'bars') {
      return { beats: false, parts: 1 };
    }
    return { beats: true, parts: Number.isFinite(asked) && asked >= 1 ? asked : 1 };
  }

  /** Where the head stands, whether something is sounding or not. */
  headIsAtMs(): number {
    const player = this.host.runtime.takePlayer;
    return player.playing === RUN_ROLL_ID ? player.positionMs : this.rollAtMs;
  }

  /**
   * Sounds the run the drawing is of.
   *
   * Through the player that already plays a recording, because a run written
   * down *is* one: the same stream, the same pedal, the same rebasing to its
   * own nought. What it is not is a take, so the take shelf's own transport is
   * let go of first - one player can only be sounding one thing, and a
   * transport still pointing at a take would be describing a performance that
   * had been taken away from it.
   */
  playTheRoll(): void {
    const roll = this.host.drawingShown.theRoll();
    if (roll === null) {
      return;
    }
    // A sketch sounds as it is kept, whichever of it is drawn: its notes on
    // the instrument, and its drums on the kit unless they are silenced -
    // each from the nought of the drawing shown, so what sounds is what is
    // under the head.
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const kept = sketch === undefined ? null : this.host.runtime.sketches.find(sketch.id);
    const origin = rollBeganAtMs(roll);
    const notesRoll = kept === null ? null : rollOfTheTake(kept, ROOM_IN_A_SKETCH);
    const events =
      kept === null || notesRoll === null
        ? rollAsEvents(roll)
        : [
            ...rollAsEvents(notesRoll).map((event) => ({ ...event, atMs: event.atMs + rollBeganAtMs(notesRoll) - origin })),
            ...withoutTheMuted(kept.events).flatMap((event) =>
              event.kind === 'drumOn' || event.kind === 'drumOff' ? [{ ...event, atMs: event.atMs - origin }] : [],
            ),
          ];
    if (!events.some((event) => event.kind === 'noteOn' || event.kind === 'drumOn')) {
      return;
    }
    this.host.takesSheet.giveUpThePlayer();
    // From wherever the head stands, which is nought unless the reader has put
    // it somewhere - and the clicks behind it are already spent.
    this.clicksHandedOver(clicksBefore(roll, this.rollAtMs, this.theRollsGrid()));
    this.host.runtime.takePlayer.setSpeed(this.theRollsSpeed());
    const drums = kept !== null && this.host.runtime.controller.settings.drumsHeard ? this.host.runtime.drumKit : null;
    this.host.runtime.takePlayer.play(RUN_ROLL_ID, events, this.rollAtMs, this.host.sliceOnTheRuler.theSliceGoneRoundFrom(this.rollAtMs), undefined, drums);
    this.clickAheadOfTheRoll();
    if (this.rollTick === null) {
      this.rollTick = setInterval(() => this.followTheRoll(), TAKE_TICK_MS);
    }
    this.describeTheRoll();
  }

  /**
   * Holds the playback where it is, to be picked up from there.
   *
   * The head stays where the sound stopped, which is the whole difference from
   * stopping: a reader working out what happened in one bar plays it, holds it,
   * looks, and plays on from the same place.
   */
  holdTheRoll(): void {
    const player = this.host.runtime.takePlayer;
    if (player.playing === RUN_ROLL_ID) {
      player.pause();
      this.rollAtMs = player.positionMs;
    }
    this.letTheRollTickGo();
    this.describeTheRoll();
  }

  /**
   * Back to where the marker was put, sound stopped; and pressed with the
   * head there already, back to the beginning, the marker with it - a
   * transport's rewind and stop as one button.
   */
  goBackInTheRoll(): void {
    if (this.host.sketchRecording.isRecording) {
      this.host.sketchRecording.writeInWhatWasRecorded();
      return;
    }
    const sounding = this.host.runtime.takePlayer.playing === RUN_ROLL_ID;
    if (!sounding && this.rollAtMs === this.whereTheMarkerGoesBackTo()) {
      this.stopTheRoll();
      return;
    }
    this.goBackToTheMarker();
  }

  /**
   * Where going back takes the marker: to the start of the slice where the
   * marker is inside one - a playback from it goes round the slice, and
   * each lap begins there - and to the marker otherwise.
   */
  private whereTheMarkerGoesBackTo(): number {
    const slice = this.host.sliceOnTheRuler.theSliceGoneRoundFrom(this.rollPlacedAtMs);
    return slice === null ? this.rollPlacedAtMs : slice.fromMs;
  }

  /** Back to where the marker was put, a playback going stopped: what Shift+Space asks for. */
  goBackToTheMarker(): void {
    const sounding = this.host.runtime.takePlayer.playing === RUN_ROLL_ID;
    if (sounding) {
      this.host.runtime.takePlayer.stop();
    }
    this.rollPlacedAtMs = this.whereTheMarkerGoesBackTo();
    this.rollAtMs = this.rollPlacedAtMs;
    this.clicksHandedOver(0);
    this.letTheRollTickGo();
    this.describeTheRoll();
  }

  /** Says which of the two the button would do, and dims it where neither has anywhere to go. */
  private sayWhereBackGoes(sounding: boolean): void {
    const back = sounding || this.rollAtMs !== this.rollPlacedAtMs;
    const icon = back ? REWIND_ICON : STOP_ICON;
    if (this.host.el.rollStopIcon.getAttribute('d') !== icon) {
      this.host.el.rollStopIcon.setAttribute('d', icon);
    }
    if (back) {
      delete this.host.el.rollStop.dataset['idle'];
      this.host.el.rollStop.title = 'Back to where the marker was put (Shift+Space)';
    } else if (this.rollPlacedAtMs !== 0) {
      delete this.host.el.rollStop.dataset['idle'];
      this.host.el.rollStop.title = 'Back to the beginning, and the marker with it';
    } else {
      this.host.el.rollStop.dataset['idle'] = 'true';
      this.host.el.rollStop.title = 'Back to the beginning. It is there already.';
    }
    this.host.el.rollStop.setAttribute('aria-label', this.host.el.rollStop.title);
  }

  stopTheRoll(): void {
    this.host.sketchRecording.writeInWhatWasRecorded();
    if (this.host.runtime.takePlayer.playing === RUN_ROLL_ID) {
      this.host.runtime.takePlayer.stop();
    }
    // Back to the beginning, which is what stopping means and pausing does not.
    this.rollAtMs = 0;
    this.rollPlacedAtMs = 0;
    this.clicksHandedOver(0);
    this.letTheRollTickGo();
    this.describeTheRoll();
  }

  private letTheRollTickGo(): void {
    this.takeBackTheRollsClicks();
    if (this.rollTick !== null) {
      clearInterval(this.rollTick);
      this.rollTick = null;
    }
  }

  /**
   * Takes back the clicks a playback has handed over and nobody has heard yet.
   *
   * They go out a little ahead of the head, as its notes do, and the notes are
   * taken back whenever the playback stops or moves - so these are too, or a
   * pause is followed by a click, and a jump by a click from where it was.
   *
   * Only while the drawing is being played: the metronome's one-off clicks are
   * also how the mode with no pulse places its beats.
   */
  takeBackTheRollsClicks(): void {
    if (this.rollTick !== null) {
      this.host.runtime.metronomeClick.takeBackTheClicks();
    }
  }

  /**
   * Puts the head where the reader tapped, and the sound with it.
   *
   * The grid is the one thing in the sheet worth pointing at, and pointing at a
   * moment is how anybody looks at a recording. Every note is a real element
   * inside it, so a tap on a note is a tap at that note's moment and needs no
   * arithmetic of its own.
   *
   * The clicks behind the new place count as spent: handed over again they
   * would sound the first half of the run over the second.
   */
  putTheHeadWhereItWasTapped(event: MouseEvent): void {
    const drawn = this.host.el.rollBody.firstElementChild;
    const grid = drawn?.querySelector<HTMLElement>('.roll__grid') ?? null;
    const roll = this.host.drawingShown.theRoll();
    if (grid === null || roll === null) {
      return;
    }
    // The grid stands still over the run, which is where the view says.
    const box = grid.getBoundingClientRect();
    const tapped = timeFromTap(
      event.clientX - box.left + this.host.drawing.rollScroller.x,
      Number(this.host.el.rollZoom.value),
    );
    if (tapped === null) {
      return;
    }
    // On the nearest beat rather than under the finger. A finger is worth about
    // a tenth of a second at any readable zoom, and nobody pointing at a run
    // means a moment between two beats - they mean the beat.
    // On the nearest beat unless the reader would rather point exactly.
    const at = this.host.el.rollSnap.checked
      ? theBeatNearest(roll, tapped, this.theRollsGrid())
      : tapped;
    this.putTheHeadAt(at);
  }

  /**
   * Puts the head at a moment of the run, sounding on from there if it was,
   * and marks it as the place a playback goes back to.
   */
  putTheHeadAt(at: number): void {
    const roll = this.host.drawingShown.theRoll();
    if (roll === null) {
      return;
    }
    this.rollAtMs = at;
    this.rollPlacedAtMs = at;
    this.takeBackTheRollsClicks();
    this.clicksHandedOver(clicksBefore(roll, at, this.theRollsGrid()));
    if (this.host.runtime.takePlayer.playing === RUN_ROLL_ID) {
      this.host.runtime.takePlayer.seek(at);
      // Put inside the slice it goes round it; put outside, it plays on.
      this.host.runtime.takePlayer.setLoop(this.host.sliceOnTheRuler.theSliceGoneRoundFrom(at));
      this.clickAheadOfTheRoll();
    }
    this.describeTheRoll();
  }

  private followTheRoll(): void {
    const player = this.host.runtime.takePlayer;
    // The sound before the drawing, as a take's own following does: a frame
    // late on screen is nothing, a frame late in the ear is a gap.
    player.pump();
    if (player.finished && player.playing === RUN_ROLL_ID) {
      // Run out: back to where the marker was put, as a playback stopped
      // there is. Where it last began - the place of the last pause - is
      // nothing the reader can see.
      this.goBackToTheMarker();
      return;
    }
    if (player.finished) {
      player.stop();
    }
    // Something else took the player over, and this is no longer following
    // anything.
    if (player.playing !== RUN_ROLL_ID) {
      this.holdTheRoll();
      return;
    }
    this.soundTheBeat(player.positionMs);
    this.describeTheRoll();
  }

  /**
   * Hands the metronome at once the clicks a playback of the drawing has due
   * from where it now is, as the player hands over its notes the moment it
   * starts or moves. Left to the next tick, a tick later, a beat at the very
   * start was placed that far behind the sound and heard late, while every
   * beat after it went out ahead in time.
   */
  clickAheadOfTheRoll(): void {
    const player = this.host.runtime.takePlayer;
    if (player.playing === RUN_ROLL_ID) {
      this.soundTheBeat(player.positionMs);
    }
  }

  /**
   * Sounds the beat the run was measured against, where the reader wants it.
   *
   * The point of hearing a run back beside its own grid: the picture says how
   * far from the beat a note was, and this is the same fact put to the ear,
   * which is the sense that will be doing the work at the keyboard.
   *
   * Through the metronome's one-off click - the same one a mode without a pulse
   * places the beat with - because nothing here is running a pulse: these
   * moments were recorded, and what they need is sounding at a time, not a
   * tempo to be counted at.
   */
  private soundTheBeat(positionMs: number): void {
    const roll = this.host.drawingShown.theRoll();
    if (roll === null) {
      return;
    }
    const player = this.host.runtime.takePlayer;
    const round = player.playing === RUN_ROLL_ID ? player.goingRound : null;
    if (round === null) {
      this.rollClicksSent = this.clickTheRunsBeats(roll, this.rollClicksSent, positionMs);
      return;
    }
    // Round a slice, each lap clicks its own bars, none past its end; and
    // the first clicks of the next lap go over ahead, as its notes do, or its
    // first beat would be a tick late.
    const grid = this.theRollsGrid();
    const first = clicksBefore(roll, round.fromMs, grid);
    if (player.lap !== this.rollLapClicked) {
      this.rollClicksSent = first + this.rollClicksOfTheNextLap;
      this.rollClicksOfTheNextLap = 0;
      this.rollLapClicked = player.lap;
    }
    this.rollClicksSent = this.clickTheRunsBeats(roll, this.rollClicksSent, positionMs, round.toMs);
    if (positionMs + ROLL_CLICK_LEAD_MS >= round.toMs) {
      // The next lap's beats, a lap's length later than they fall in the run.
      const later = positionMs - (round.toMs - round.fromMs);
      this.rollClicksOfTheNextLap =
        this.clickTheRunsBeats(roll, first + this.rollClicksOfTheNextLap, later, round.toMs) - first;
    }
  }

  /** Counts afresh the clicks handed over, from a place the head was put or began at. */
  clicksHandedOver(sent: number): void {
    this.rollClicksSent = sent;
    this.rollLapClicked = 0;
    this.rollClicksOfTheNextLap = 0;
  }

  /**
   * Hands the metronome the run's clicks due by a moment of it, and says how
   * many of them have been handed over now.
   *
   * Asked by both ways a run is heard back - its picture and the notes - on the
   * one setting that says whether a run is heard back with its beat.
   */
  clickTheRunsBeats(roll: RunRoll, sent: number, positionMs: number, beforeMs = Number.POSITIVE_INFINITY): number {
    if (!this.host.el.rollClick.checked) {
      return sent;
    }
    // The window is a tenth of a second of the *run's* time, which at a slow
    // speed reaches further ahead in the room than that. Harmless, and left
    // alone deliberately: the metronome takes back whatever has not sounded
    // when the reader stops, so placing a click early costs nothing, and a
    // second conversion here would be a rule with no consequence to test.
    const rate = this.host.runtime.takePlayer.speed;
    // Short of the end of a slice going round: the beat on its last bar line
    // is the next lap's first, a lap later.
    const due = clicksUpTo(
      roll,
      sent,
      Math.min(positionMs + ROLL_CLICK_LEAD_MS, beforeMs - SLICE_EDGE_MS),
      this.theRollsGrid(),
    );
    const now = this.host.runtime.clock.now();
    const began = rollBeganAtMs(roll);
    for (const beat of due) {
      // Where it falls relative to the sound that is already going, not where
      // it fell in the run: the two clocks share nothing but a duration.
      this.host.runtime.metronomeClick.click(
        now + (beat.atMs - began - positionMs) / rate,
        beat.weight,
      );
    }
    return sent + due.length;
  }

  /**
   * Puts the head where the sound is, and keeps it on screen.
   *
   * Scrolled only when it has left the middle of the view rather than on every
   * frame: a grid that re-centres continuously is unreadable, and on a long
   * piece a head that never scrolls is a performance watched off-screen.
   */
  describeTheRoll(): void {
    const player = this.host.runtime.takePlayer;
    const sounding = player.playing === RUN_ROLL_ID;
    // Only when it turns over: the same icon set again is a new drawing to the page.
    const icon = sounding ? PAUSE_ICON : PLAY_ICON;
    if (this.host.el.rollPlayIcon.getAttribute('d') !== icon) {
      this.host.el.rollPlayIcon.setAttribute('d', icon);
      const label = `${sounding ? 'Pause' : 'Play'} (Space)`;
      this.host.el.rollPlay.title = label;
      this.host.el.rollPlay.setAttribute('aria-label', label);
    }
    this.sayWhereBackGoes(sounding);
    this.host.musicDrawn.followTheKeyWhereTheHeadGoes();
    // The chord the music is on, round the circle with it, and on the chart.
    this.host.chordsBeside.showTheCircle();
    this.host.chordsBeside.showTheChart();

    const drawn = this.host.el.rollBody.firstElementChild;
    if (!(drawn instanceof HTMLElement)) {
      return;
    }
    drawn.classList.toggle('roll--sounding', sounding);
    const heads = this.host.drawing.rollHeads;
    if (heads === null) {
      return;
    }
    // The head is a place, not a sign that something is playing: it stands
    // where the reader put it or where the sound stopped, and it is there from
    // the moment the drawing opens. His: "чи можливо мати курсор завжди? Бо він
    // наразі пропадає як тільки робиться stop".
    //
    // Written on the two marks and not on the drawing, which every note in it
    // would inherit: see `.roll__head` in the stylesheet.
    const at = (this.headIsAtMs() / 1000).toFixed(3);
    heads.line.style.setProperty('--roll-at', at);
    heads.mark.style.setProperty('--roll-at', at);
    heads.place.style.setProperty('--roll-at', (this.rollPlacedAtMs / 1000).toFixed(3));
    this.host.drawing.sayWhereTheHeadIs();
    this.host.drawing.lightTheSoundingRows();
    if (!sounding) {
      return;
    }
    // Where the head is in the drawing is arithmetic: the moment, at the zoom.
    const headPx = (this.headIsAtMs() / 1000) * Number(this.host.el.rollZoom.value);
    const scrolled = this.host.drawing.rollScroller;
    const to = this.theMusicRunsPastTheHead()
      ? theRunScrolledUnderTheHead(
          headPx,
          scrolled.viewWidePx,
          this.host.runtime.controller.settings.rollHeadAtPercent / 100,
        )
      : keepTheHeadInView(headPx, scrolled.x, scrolled.viewWidePx);
    if (to !== null && scrolled.to(to, scrolled.y)) {
      this.host.drawing.askWhereTheViewIs();
    }
  }

  /** Whether the picture is the one that moves while the cursor stands still. */
  private theMusicRunsPastTheHead(): boolean {
    return this.host.runtime.controller.settings.rollScrollPlayback;
  }

  /** How fast the reader has asked to hear the run, as a multiple of its own time. */
  theRollsSpeed(): number {
    const percent = Number(this.host.el.rollSpeed.value);
    return Number.isFinite(percent) && percent > 0 ? percent / 100 : 1;
  }

  /** Lets go of the timer that follows the sound, as the view goes. */
  letGo(): void {
    if (this.rollTick !== null) {
      clearInterval(this.rollTick);
      this.rollTick = null;
    }
  }

  /** Listens to its buttons, and to the speed and the grid it is clicked on. */
  listen(): void {
    this.host.listen(this.host.el.rollPlay, 'click', () => {
      this.togglePlayingTheRoll();
    });

    this.host.listen(this.host.el.rollStop, 'click', () => {
      this.goBackInTheRoll();
    });

    this.host.listen(this.host.el.rollGrid, 'change', () => {
      this.host.drawing.drawTheRollInto();
      // The count of clicks already handed over indexes into a list that just
      // changed length, so it is asked again rather than carried over.
      const roll = this.host.drawingShown.theRoll();
      if (roll !== null) {
        this.takeBackTheRollsClicks();
        this.clicksHandedOver(clicksBefore(roll, this.headIsAtMs(), this.theRollsGrid()));
        this.clickAheadOfTheRoll();
      }
    });

    this.host.listen(this.host.el.rollSpeed, 'change', () => {
      this.host.runtime.takePlayer.setSpeed(this.theRollsSpeed());
      // The clicks already out were placed at the old speed, so they are taken
      // back and handed over again at the new one.
      const roll = this.host.drawingShown.theRoll();
      if (roll !== null) {
        this.takeBackTheRollsClicks();
        this.clicksHandedOver(clicksBefore(roll, this.headIsAtMs(), this.theRollsGrid()));
        this.clickAheadOfTheRoll();
      }
      this.describeTheRoll();
    });
  }
}
