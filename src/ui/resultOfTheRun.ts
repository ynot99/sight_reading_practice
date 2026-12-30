import { CHORD_WINDOW_MS } from '../domain/matching/ChordMatcher.js';
import { barCells } from '../domain/scoring/barCells.js';
import { BAR_MODE_ID } from '../application/modes/BarMode.js';
import { NOTE_MODE_ID } from '../application/modes/NoteMode.js';
import type { SessionScore } from '../domain/scoring/IScoringStrategy.js';
import type { PerformanceReport } from '../domain/scoring/PerformanceReport.js';
import { worstPassage } from '../domain/scoring/troubleSpots.js';
import { drawTheLadderTrack } from './ladderTrack.js';
import type { PassageHistory } from '../application/PracticeHistory.js';
import { theHitErrors } from '../domain/scoring/theHitErrors.js';
import { theProfile } from '../domain/scoring/theProfile.js';
import { drawTheHitErrors, LiveHitStrip } from './hitErrorBar.js';
import { describeTendency, percent } from './inWords.js';
import { drawTheProfile } from './profileChart.js';
import type { LadderStep } from '../application/ladder/PracticeLadder.js';
import type { AppView } from './AppView.js';

/**
 * How long a tap's mark stands on the strip over the bar, fading over the end
 * of it.
 *
 * The shape of how the reader is tapping now, rather than of the whole run so
 * far: a reader who has corrected a lean sees the correction, and stops
 * tapping to see the strip empty. A few beats at any tempo a rhythm is read.
 */
const LIVE_TICK_MS = 3_000;

/**
 * How this reading compares with the ones before it.
 *
 * The single question a returning reader has - is this getting better - and
 * one the score alone cannot answer, because a number means nothing without
 * the number before it.
 */
function historyRow(
  history: PassageHistory | null,
): readonly (readonly [string, string])[] {
  if (history === null || history.attempts < 2) {
    return [];
  }
  const move = history.previous === null ? 0 : history.last - history.previous;
  const direction = Math.abs(move) < 0.02 ? 'about the same' : move > 0 ? 'better' : 'worse';
  return [
    [
      `Reading ${history.attempts}`,
      `${direction} · best ${Math.round(history.best * 100)}%`,
    ],
  ];
}

/**
 * How often the bar line had to wait, where there is a bar line that waits.
 *
 * Said as a fraction of the bars read, because the number alone means nothing:
 * three in a piece of four bars is a reader who cannot hold the tempo, and
 * three in forty is one nearly ready to do without the gate. Shown at nought
 * too - that is the reading worth arriving at, and a row that vanishes when
 * the news is good is a row nobody trusts.
 */
function barsWaitedRow(report: PerformanceReport): readonly (readonly [string, string])[] {
  if (report.modeId === NOTE_MODE_ID) {
    // Every note it stood at, of the notes asked for: the same fraction, one
    // gate at each note instead of one at each bar.
    return [['Notes it waited at', `${report.totals.barsWaitedFor} of ${report.totals.playableSteps}`]];
  }
  if (report.modeId !== BAR_MODE_ID) {
    return [];
  }
  const bars = new Set(report.steps.map((step) => step.measureIndex)).size;
  return [['Bars it waited at', `${report.totals.barsWaitedFor} of ${bars}`]];
}

/**
 * How a step landing is drawn, and the longest a drain may take to glide.
 *
 * A settlement is a thing that happened, so it arrives; a drain is time
 * passing, so it slides. The cap catches a pulse so slow that the bar would
 * appear frozen between beats.
 */
const SETTLE_MS = 120;

const MAX_GLIDE_MS = 2000;

/**
 * How fast the survival bar should be gliding, given the pulse it is on.
 *
 * A *pace*, not the time since the last thing happened, and that distinction
 * is the whole bug. The pulse fires and the bar begins a glide; a step lands
 * in the same turn and, timed from "just now", overwrote it with a snap. So
 * the bar glided until steps started completing - which is most beats - and
 * then jumped for the rest of the piece. What a reader sees as "smooth, then
 * a sharp fall, then never smooth again".
 *
 * Everything is drawn at the drain's pace instead. A step landing only moves
 * where the bar is heading; how fast it travels is the music's business.
 */
export function healthGlideMs(previousPaceMs: number, nowMs: number, lastDrainAtMs: number | null): number {
  if (lastDrainAtMs === null) {
    return previousPaceMs;
  }
  return Math.min(MAX_GLIDE_MS, Math.max(SETTLE_MS, nowMs - lastDrainAtMs));
}

/**
 * What the result of a run asks of the view: the runtime, whose report it is,
 * its elements, whether something is playing, and the areas a finished run
 * also speaks to - the ladder, the Solfege rounds and the picture of the run.
 */
export type TheViewOfTheResult = Pick<
  AppView,
  | 'doc'
  | 'drawingShown'
  | 'el'
  | 'ladder'
  | 'listen'
  | 'reload'
  | 'replay'
  | 'runtime'
  | 'scorePage'
  | 'solfege'
  | 'syncControlsFromSettings'
  | 'transport'
>;

/**
 * What a run came to, as the page shows it: the bar of survival while it goes;
 * the taps against the beat as they land, in rhythm only; and at its end the
 * verdict in the middle of the page - the grade, the run bar by bar, where the
 * presses fell about the beat, and the shape of the reading - put away and put
 * back up when asked for.
 *
 * Kept here are the last reading, to be put back up, and a promotion waiting to
 * be told with the run that earned it.
 */
export class ResultOfTheRun {
  private readonly host: TheViewOfTheResult;
  /** The strip over the bar of a run's taps as they land; made the first time it is wanted. */
  private liveStripMade: LiveHitStrip | null = null;
  private lastDrainAtMs: number | null = null;
  private healthPaceMs = SETTLE_MS;
  /** A promotion waiting to be reported alongside the run that earned it. */
  private lastLadderMove: { readonly to: LadderStep; readonly direction: 'up' | 'down' } | null =
    null;
  /**
   * The last reading, kept so that it can be read after it has been taken away.
   *
   * His: "я можу поставити на repeat випадково, та в кінці діалог зявляється та
   * дуже швидко зникає - тому я пропустив всю статистику". Which is exactly
   * what happens: the verdict goes up when a run finishes, the repeat begins
   * the next lap at once, and starting a run is what puts the verdict away - so
   * the reading is rendered and hidden inside one frame with no way back to it.
   *
   * The ladder move is kept with it rather than left in its own field, because
   * that field is emptied by the render that consumes it. A reader who missed
   * the reading missed the news that they had moved up, and that is the half of
   * it worth coming back for.
   */
  private lastReading: {
    readonly score: SessionScore;
    readonly report: PerformanceReport;
    readonly move: { readonly to: LadderStep; readonly direction: 'up' | 'down' } | null;
  } | null = null;

  constructor(host: TheViewOfTheResult) {
    this.host = host;
  }

  /**
   * Puts the verdict up in the middle of the page, or takes it away.
   *
   * Contents are still {@link renderResult}'s; this only decides whether the
   * panel holding them is on screen. Away on a tap, and away whenever the
   * music starts again - which is Start, a performance, or a repeat coming
   * round - because a grade over the bar being played is a grade in the way.
   */
  showVerdict(shown: boolean): void {
    this.host.el.scoreVerdict.hidden = !shown;
    this.offerTheLastReading();
    this.host.scorePage.syncCard();
  }

  /**
   * Whether to offer the way back to the last reading.
   *
   * Exactly when it is the only way to one: there is a reading, it is not on
   * screen, and nothing is playing over the page. Beside a verdict already up it
   * would be a button for what the reader is looking at; over a run it would be
   * a button for what they are not.
   */
  offerTheLastReading(): void {
    this.host.el.scoreReading.hidden =
      this.lastReading === null || !this.host.el.scoreVerdict.hidden || this.host.transport.somethingIsPlaying();
  }

  /**
   * Puts the last reading back up, whole.
   *
   * Rendered again rather than merely unhidden: the panel is where messages go
   * too, so what is in it may be anything by now - and rendering is what builds
   * the strip, the numbers and the way in to the drawing.
   */
  private showTheLastReading(): void {
    const reading = this.lastReading;
    if (reading === null) {
      return;
    }
    this.lastLadderMove = reading.move;
    this.renderResult(reading.score, reading.report);
  }

  /**
   * Draws the survival bar, gliding rather than stepping.
   *
   * The pulse arrives once a beat on a calm exercise and four times as often
   * on a busy one, so the glide is timed from the gap between updates rather
   * than fixed: a constant duration would stutter on the slow piece and lag
   * behind on the fast one. Which is the same reasoning as the drain itself -
   * everything here is measured against the music, not the clock.
   */
  renderHealth(health: number, cause: 'drain' | 'settle' = 'settle'): void {
    // His: only once Start has been pressed. Survival being *chosen* is a
    // decision about the next run; the falling bar is that run happening,
    // and a full bar standing over a page nobody is reading yet is the
    // program showing its working.
    const running = this.host.runtime.controller.survival.runs && this.host.transport.isPlaying;
    this.host.el.focusHealth.hidden = !running;
    if (!running) {
      return;
    }
    // Only a drain paces a drain. Timed against "the last update of any
    // kind", a step landing between two pulses left the next glide with
    // almost no time to run, so the bar jumped and went on jumping until the
    // two happened to fall apart again.
    if (cause === 'drain') {
      // Only a drain re-times the glide, and only a drain moves the mark: a
      // step landing changes where the bar is going, never how fast.
      const now = Date.now();
      this.healthPaceMs = healthGlideMs(this.healthPaceMs, now, this.lastDrainAtMs);
      this.lastDrainAtMs = now;
    }
    const duration = this.healthPaceMs;
    this.host.el.focusHealthFill.style.transitionDuration = `${duration}ms`;
    this.host.el.focusHealthFill.style.width = `${Math.round(health * 100)}%`;
    this.host.el.focusHealthFill.dataset['low'] = String(health <= 0.25);
  }

  private renderResult(score: SessionScore, report: PerformanceReport): void {
    this.showVerdict(true);
    // Offered only when the run actually left something to work on; a clean
    // reading has no worst bars, and a button that says otherwise is noise.
    this.host.el.drill.hidden = worstPassage(report) === null;
    // A score is the same score however often it is opened; only a generated
    // page has another one behind it - and a round of the solfege list another
    // round, which is what the button offers there.
    const again = this.host.solfege.anotherRound !== null;
    this.host.el.verdictFresh.hidden = !again && !this.host.ladder.aGeneratedPageIsOpen();
    this.host.el.verdictFresh.textContent = again ? 'Another round' : 'A fresh exercise';
    this.host.el.result.replaceChildren();

    const gradeElement = this.host.doc.createElement('div');
    gradeElement.className = 'result__grade';
    // The letter in its own colour, here as on a reading's row: one walk from
    // green to red, read the same whichever of the two a reader is looking at.
    gradeElement.dataset['grade'] = score.grade;
    gradeElement.textContent = score.grade;
    this.host.el.result.append(gradeElement);
    // Under the letter, where the reading that just moved it is being read.
    const place = this.host.ladder.aGeneratedPageIsOpen() ? this.host.ladder.placeOnTheLadder() : null;
    if (place !== null) {
      this.host.el.result.append(drawTheLadderTrack(this.host.doc, place, { ends: true }));
    }

    const rows: readonly (readonly [string, string])[] = [
      ['Overall', percent(score.overall)],
      [
        'Notes',
        `${report.totals.correctNotes}/${report.totals.expectedNotes} (${percent(score.accuracy)})`,
      ],
      ['Wrong notes', String(report.totals.wrongNotes)],
      // Only where a note was timed: none is where the music waits for the
      // reader, nor where no right one was struck, and the noughts that come of
      // it would say that the reading was dead on the beat.
      ...(report.timing.deviations.length === 0
        ? []
        : ([
            [
              'Timing',
              `${percent(score.timing)} · ${Math.round(report.timing.meanAbsoluteDeviationMs)} ms avg`,
            ],
            [
              'Tendency',
              `${describeTendency(report.timing.meanDeviationMs)} · ± ${Math.round(report.timing.deviationSpreadMs)} ms`,
            ],
          ] as const)),
      ...barsWaitedRow(report),
      ...historyRow(this.host.runtime.controller.passageHistory()),
      ...(this.lastLadderMove === null
        ? []
        : ([
            [
              this.lastLadderMove.direction === 'up' ? 'Moved up' : 'Moved down',
              `${this.lastLadderMove.to.label} · ${this.lastLadderMove.to.description}`,
            ],
          ] as const)),
    ];
    // Said once, about the run that caused it.
    this.lastLadderMove = null;
    this.drawTheBars(report);
    // The shape of a reading - how it flowed, how steady its pace, how evenly
    // the keys were struck - is the shape of music read. Of music found by
    // ear the reader is waited for while they find it, and it says nothing.
    if (this.host.runtime.controller.openedExercise?.playedBack === undefined) {
      this.drawTheProfileOf(report);
    }
    this.drawTheHitErrorsOf(report);
    this.host.replay.offerTheRoll();
    for (const [label, value] of rows) {
      const row = this.host.doc.createElement('div');
      row.className = 'result__row';
      const name = this.host.doc.createElement('span');
      name.textContent = label;
      const strong = this.host.doc.createElement('strong');
      strong.textContent = value;
      row.append(name, strong);
      this.host.el.result.append(row);
    }
  }

  /**
   * The shape of the reading, and the numbers behind it.
   *
   * Both, and not one: a shape says which way a reading leans - what it is good
   * at and what it is not - and never what it actually was. Read alone it is a
   * picture with no scale on it.
   */
  private drawTheProfileOf(report: PerformanceReport): void {
    const axes = theProfile(
      report,
      (this.host.runtime.controller.lastRoll?.presses ?? []).map((press) => press.velocity),
      this.host.drawingShown.theRunKeptTime(),
      this.host.runtime.controller.whereTheJudgedEntriesFall(report),
    );
    if (axes.length < 3) {
      return;
    }
    const figure = this.host.doc.createElement('div');
    figure.className = 'profile-figure';
    figure.id = 'run-profile';
    figure.append(drawTheProfile(axes));
    const said = this.host.doc.createElement('dl');
    said.className = 'profile-figure__said';
    for (const axis of axes) {
      const name = this.host.doc.createElement('dt');
      name.textContent = axis.name;
      const value = this.host.doc.createElement('dd');
      value.textContent = axis.said;
      said.append(name, value);
    }
    figure.append(said);
    this.host.el.result.append(figure);
  }

  /**
   * The strip over the bar of a run's taps as they land, in rhythm only: each
   * mark where it landed, fading by itself. See `LiveHitStrip`.
   */
  get liveStrip(): LiveHitStrip {
    this.liveStripMade ??= new LiveHitStrip(this.host.el.liveHits, {
      fadeMs: LIVE_TICK_MS,
      later: (run, ms) => setTimeout(run, ms),
      cancel: (handle) => {
        clearTimeout(handle);
      },
    });
    return this.liveStripMade;
  }

  /**
   * Draws where the presses of a run landed against the beat.
   *
   * Only where a machine kept it. Where the music waits, a "deviation" is how
   * long the reader took to arrive and not how far off they were - the same
   * confusion that emptied two axes of the shape beside this one - and a row of
   * arrival times placed against a tolerance would draw a patient reading as a
   * wild one, every mark pinned against the late edge.
   *
   * Drawn after the run rather than during it, which is the one thing about
   * this that is not osu!'s answer. There the bar is live because the beatmap
   * is the whole of what the player is looking at; here the page of music is,
   * and a strip that twitches under it is an eye taken off the notes - which is
   * the work the exercise exists for. Except in rhythm only, which is played
   * as a rhythm game is, and where the last taps are shown as they land as
   * well: see `liveStrip`.
   */
  private drawTheHitErrorsOf(report: PerformanceReport): void {
    if (!this.host.drawingShown.theRunKeptTime()) {
      return;
    }
    const errors = theHitErrors(
      report.timing.deviations,
      CHORD_WINDOW_MS,
      { tiers: report.timing.tiers, perfectMs: report.timing.perfectMs },
    );
    if (errors === null) {
      return;
    }
    const drawn = drawTheHitErrors(errors);
    drawn.id = 'run-hits';
    this.host.el.result.append(drawn);
  }

  /**
   * The run as a strip, one cell per bar, above the numbers that explain it.
   *
   * Drawn rather than written, and drawn first: a reader who has just played
   * badly is not going to read a table, and this is the one part of the
   * report that says where to look next.
   */
  private drawTheBars(report: PerformanceReport): void {
    const exercise = this.host.runtime.controller.currentExercise;
    const bars =
      exercise === null
        ? new Set(report.steps.map((step) => step.measureIndex)).size
        : exercise.staves[0]?.measures.length ?? 0;
    const cells = barCells(report, bars);
    if (cells.length < 2) {
      // One bar is not a shape, and nothing can be seen in it.
      return;
    }
    const strip = this.host.doc.createElement('div');
    strip.className = 'run-strip';
    strip.id = 'run-strip';
    for (const cell of cells) {
      const box = this.host.doc.createElement('span');
      box.className = 'run-strip__bar';
      box.dataset['state'] = cell.state;
      box.dataset['waited'] = String(cell.waited);
      box.title = cell.label;
      strip.append(box);
    }
    this.host.el.result.prepend(strip);
  }

  /** A move along the ladder, to be told with the run that earned it. */
  tellOfTheMove(to: LadderStep, direction: 'up' | 'down'): void {
    this.lastLadderMove = { to, direction };
  }

  /** What a run just finished came to: drawn, and kept to be put back up. */
  showWhatItCameTo(score: SessionScore, report: PerformanceReport): void {
    // Before the render, which empties the ladder move as it uses it.
    this.lastReading = { score, report, move: this.lastLadderMove };
    this.renderResult(score, report);
  }

  /** Lets go of the taps still fading, as the view goes. */
  letGo(): void {
    this.liveStripMade?.clear();
  }

  /** Listens to the verdict being put away and put back up. */
  listen(): void {
    /*
     * A tap anywhere on the verdict puts it away.
     *
     * The whole panel and not a close button in its corner: it is over the
     * music, the reader has read it, and the gesture for "yes, I have seen
     * that" is to touch it. The one thing inside it that means something
     * else is the drill button, so that stops the tap before it arrives.
     */
    this.host.listen(this.host.el.scoreVerdict, 'click', (event) => {
      if (event.target instanceof Element && event.target.closest('button') !== null) {
        return;
      }
      this.showVerdict(false);
    });

    this.host.listen(this.host.el.scoreReading, 'click', () => {
      this.showTheLastReading();
    });
    this.host.listen(this.host.el.drill, 'click', () => {
      const passage = this.host.runtime.controller.drillWorstPassage();
      if (passage === null) {
        this.host.el.drill.hidden = true;
        return;
      }
      this.host.syncControlsFromSettings();
      void this.host.reload(false);
    });
  }
}
