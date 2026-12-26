import { FLOW_MODE_ID } from '../application/modes/FlowMode.js';
import { barsOfThePicture, tiersOfThePicture } from '../domain/scoring/ReadingPicture.js';
import { BAR_MODE_ID } from '../application/modes/BarMode.js';
import { NOTE_MODE_ID } from '../application/modes/NoteMode.js';
import { theStarBand, type HowHard } from '../application/ScoreLibrary.js';
import { barItBeganIn, type PracticeReading } from '../application/PracticeHistory.js';
import type { NoteCounts } from '../domain/scoring/PerformanceReport.js';
import { theHitErrors } from '../domain/scoring/theHitErrors.js';
import { drawTheHitErrors } from './hitErrorBar.js';
import { describeWhen, describeTendency, percent } from './inWords.js';
import { drawTheProfile } from './profileChart.js';
import { FRAME_ICON, FRAME_NAME, FRAME_SLUG } from './framesInWords.js';
import type { AppView } from './AppView.js';

/**
 * The frame the app opens in, and so the one it says nothing about.
 *
 * A corner mark and a badge on Start exist to say "this is not the run you
 * last assumed", so the run a reader gets without asking for anything is the
 * one that needs no saying. Named once because three places ask it, and they
 * would go out of step the first time the app opened on something else.
 */
const PLAIN_FRAME = FLOW_MODE_ID;

/** The piece a key names, as the reader would call it. */
function pieceRead(key: string): string {
  const [what = ''] = key.split(' bars:');
  return what.startsWith('score:')
    ? what.slice('score:'.length)
    : what.startsWith('level:')
      ? 'Exercise'
      : what;
}

/**
 * One reading in a line: what was played, how it went, and how.
 *
 * The key says the piece and the bars in the shape `practiceKey` writes them,
 * so it is unpicked here rather than stored twice. A generated level says so
 * instead of pretending to a name it does not have.
 */
function describeReading(reading: {
  readonly key: string;
  readonly overall: number;
  readonly grade: string;
  readonly completed: boolean;
  readonly tempoPercent?: number;
  readonly hand?: number | null;
}): string {
  const [, bars = ''] = reading.key.split(' bars:');
  const piece = pieceRead(reading.key);
  const how: string[] = [`${Math.round(reading.overall * 100)}% ${reading.grade}`];
  if (!reading.completed) {
    how.push('stopped');
  }
  if (reading.tempoPercent !== undefined && reading.tempoPercent !== 100) {
    how.push(`${reading.tempoPercent}%`);
  }
  if (reading.hand !== undefined && reading.hand !== null) {
    how.push(reading.hand === 1 ? 'right hand' : 'left hand');
  }
  const where = bars === '' ? piece : `${piece} · bars ${bars}`;
  return `${where} · ${how.join(' · ')}`;
}

/**
 * What the list of readings asks of the view: the runtime, whose history it
 * is, its elements, the sheets shown and shut, and the drawing a reading's
 * playing is opened in or heard again from.
 */
export type TheViewOfTheReadings = Pick<
  AppView,
  | 'doc'
  | 'drawing'
  | 'drawingShown'
  | 'el'
  | 'listen'
  | 'replay'
  | 'rollPlayback'
  | 'runtime'
  | 'sheets'
>;

/**
 * The readings that have been played: the list of them, newest or best first,
 * each with the marks of the kind of run it was; and one of them opened over
 * the list - its bars, the shape of the playing, where the hand fell about the
 * beat - to be looked at, heard again or forgotten.
 *
 * Kept here is only which reading is open.
 */
export class ReadingsSheet {
  private readonly host: TheViewOfTheReadings;
  /** The reading the sheet over the list is showing, so its buttons know theirs. */
  private theReadingShowing: PracticeReading | null = null;

  constructor(host: TheViewOfTheReadings) {
    this.host = host;
  }

  /**
   * Lists what has been read, newest first or best first.
   *
   * The score alone says little - eighty-two per cent of a passage at
   * seventy with one hand is a different afternoon from eighty-two at full
   * speed with both - so every row carries the speed and the hand it was
   * played at. Readings from before those were recorded simply do not
   * mention them, which is the truth about them.
   */
  renderReadings(): void {
    const history = this.host.runtime.history;
    const best = this.host.el.readingsBest.checked;
    const piece = this.host.el.readingsThisPiece.checked
      ? this.host.runtime.controller.pieceKey
      : undefined;
    const through = this.host.el.readingsThrough.checked;
    const readings = best
      ? history.bestReadings(50, piece, (key) => this.howHardThePieceIs(key)?.stars ?? null, through)
      : history.lastReadings(50, piece, through);
    this.host.el.readingsEmpty.hidden = readings.length > 0;
    // Whichever order, the list is empty only when nothing has been read:
    // the best of it include the readings that stopped. Unless only those
    // played through are asked for, and then it is those there are none of.
    this.host.el.readingsEmpty.textContent = through
      ? piece === undefined
        ? 'Nothing played through yet, from the start to the end.'
        : 'Nothing of this piece played through yet, from the start to the end.'
      : piece === undefined
        ? 'Nothing read yet. Play something and it is remembered here.'
        : 'Nothing read of this piece yet.';
    this.host.el.readingsList.replaceChildren();

    const now = Date.now();
    for (const reading of readings) {
      const row = this.host.doc.createElement('li');
      row.className = 'readings__row';

      const open = this.host.doc.createElement('button');
      open.type = 'button';
      open.className = 'readings__open';
      // The sentence stays, under the row rather than in it: it is what a
      // reader of the page hears, and what a test asks for.
      open.title = describeReading(reading);
      open.setAttribute('aria-label', `Open the reading: ${describeReading(reading)}`);
      this.host.listen(open, 'click', () => {
        this.showTheReading(reading);
      });

      const lines = this.host.doc.createElement('span');
      lines.className = 'readings__lines';

      const head = this.host.doc.createElement('span');
      head.className = 'readings__head';
      const name = this.host.doc.createElement('span');
      name.className = 'readings__name';
      name.textContent = pieceRead(reading.key);
      head.append(name, ...this.whatTheReadingWas(reading));

      const under = this.host.doc.createElement('span');
      under.className = 'readings__under';
      const grade = this.host.doc.createElement('span');
      grade.className = 'pill pill--grade';
      grade.dataset['grade'] = reading.grade;
      grade.textContent = `${percent(reading.overall)} ${reading.grade}`;
      under.append(grade);
      if (reading.notes !== undefined) {
        under.append(this.theNotesOf(reading.notes));
      }
      if (reading.tempoPercent !== undefined && reading.tempoPercent !== 100) {
        const tempo = this.host.doc.createElement('span');
        tempo.textContent = `${String(reading.tempoPercent)}% speed`;
        under.append(tempo);
      }
      const when = this.host.doc.createElement('span');
      when.className = 'takes__when';
      when.textContent = describeWhen(reading.atMs, now);
      under.append(when);

      lines.append(head, under);
      open.append(lines);
      row.append(open);
      this.host.el.readingsList.append(row);
    }
  }

  /**
   * A reading's notes as four numbers, each behind a dot in the colour it is
   * drawn on the page: Perfect, Good, missed, wrong.
   *
   * Numbers first and words only under the finger, because a row is read
   * against the rows around it and four short numbers line up. The dots and
   * not the digits carry the colour: Good's yellow is the page's own, and
   * as text that small it could not be read.
   */
  private theNotesOf(notes: NoteCounts): HTMLElement {
    const counts = this.host.doc.createElement('span');
    counts.className = 'readings__notes';
    const said = `${notes.perfect} perfect · ${notes.good} good · ${notes.missed} missed · ${notes.wrong} wrong`;
    counts.title = said;
    counts.setAttribute('aria-label', said);
    for (const [kind, count] of [
      ['perfect', notes.perfect],
      ['good', notes.good],
      ['missed', notes.missed],
      ['wrong', notes.wrong],
    ] as const) {
      const one = this.host.doc.createElement('span');
      one.className = 'readings__count';
      one.dataset['kind'] = kind;
      one.textContent = String(count);
      counts.append(one);
    }
    return counts;
  }

  /**
   * What a reading was, as the marks a row and its sheet both wear.
   *
   * Built once for the two of them: a row the reader is comparing against its
   * neighbours and the sheet they open from it are the same reading, and two
   * lists of what to say about one would differ the first time either was
   * touched. Only what was true of that run appears - both hands is the usual
   * way to play and wears no mark, and neither does full speed.
   */
  private whatTheReadingWas(reading: PracticeReading): readonly HTMLElement[] {
    const marks: HTMLElement[] = [];
    const pill = (kind: string, text: string, what: string): HTMLElement => {
      const made = this.host.doc.createElement('span');
      made.className = `pill pill--${kind}`;
      made.textContent = text;
      made.title = what;
      return made;
    };

    const [, bars] = reading.key.split(' bars:');
    // A run picked up partway says where, rather than calling itself the
    // whole piece or the whole passage it was only the end of.
    const began = barItBeganIn(reading);
    marks.push(
      began !== null
        ? pill(
            'slice',
            `from bar ${String(began)}`,
            bars === undefined ? 'Picked up partway through the piece' : `Picked up partway through bars ${bars}`,
          )
        : bars === undefined
          ? pill('slice', 'whole piece', 'Read from beginning to end')
          : pill('slice', `bars ${bars}`, 'A passage of it'),
    );

    if (reading.hand === 1 || reading.hand === 2) {
      const right = reading.hand === 1;
      marks.push(pill('hand', right ? 'RH' : 'LH', right ? 'Right hand alone' : 'Left hand alone'));
    }

    const hard = this.howHardThePieceIs(reading.key);
    if (hard !== null) {
      // The shelf's own mark, colour and all: how hard a piece is has one
      // answer, and a second way of drawing it would drift from the first.
      marks.push(this.aDifficultyMark(hard));
    }

    if (!reading.completed) {
      const where =
        reading.stoppedAtBar === undefined || reading.stoppedAtBar === null
          ? 'stopped'
          : `stopped at bar ${String(reading.stoppedAtBar)}`;
      marks.push(pill('stopped', where, 'The reader did not reach the end'));
    }

    const badges = this.theBadgesOf(reading);
    if (badges.length > 0) {
      const worn = this.host.doc.createElement('span');
      worn.className = 'readings__modes';
      worn.append(...badges);
      marks.push(worn);
    }
    return marks;
  }

  /**
   * The marks of the kind of run it was, drawn as the squares themselves are.
   *
   * The frame from the table the cycling button is drawn from, and each square
   * from the square: cloned rather than drawn again, because a second drawing
   * of a mode is a second answer to what it looks like.
   */
  private theBadgesOf(reading: PracticeReading): readonly HTMLElement[] {
    const badges: HTMLElement[] = [];
    const frame = reading.modeId;
    if (frame !== undefined && frame !== PLAIN_FRAME && FRAME_ICON[frame] !== undefined) {
      const badge = this.host.doc.createElement('span');
      const slug = FRAME_SLUG[frame] ?? 'frame';
      badge.className = `score__mode score__mode--${slug} readings__mode`;
      badge.dataset['mode'] = slug;
      badge.title = FRAME_NAME[frame] ?? slug;
      const drawn = this.host.doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      drawn.setAttribute('viewBox', '0 0 24 24');
      drawn.setAttribute('aria-hidden', 'true');
      const path = this.host.doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', FRAME_ICON[frame] ?? '');
      drawn.append(path);
      badge.append(drawn);
      badges.push(badge);
    }
    for (const mode of reading.modes ?? []) {
      const card = this.host.el.modesGrid.querySelector<HTMLButtonElement>(
        `button[data-mode="${mode}"]`,
      );
      const icon = card?.querySelector('svg');
      if (card === undefined || card === null || icon === null || icon === undefined) {
        continue;
      }
      const badge = this.host.doc.createElement('span');
      badge.className = `score__mode score__mode--${mode} readings__mode`;
      badge.dataset['mode'] = mode;
      badge.title = card.querySelector('.mode-card__name')?.textContent ?? mode;
      badge.append(icon.cloneNode(true));
      badges.push(badge);
    }
    return badges;
  }

  /** How hard the piece of a reading was marked, or nothing for one nobody marked. */
  private howHardThePieceIs(key: string): HowHard | null {
    const [what = ''] = key.split(' bars:');
    return what.startsWith('score:') ? this.host.runtime.scores.howHardIs(what.slice('score:'.length)) : null;
  }

  /**
   * How hard a piece is, as the shelf draws it: a full star where the reader
   * said so, a hollow one where only its notes have, so a guess never passes
   * for a judgement. The colour is the band either way - the same difficulty
   * is the same colour, whoever gave it.
   */
  aDifficultyMark(hard: HowHard): HTMLSpanElement {
    const stars = this.host.doc.createElement('span');
    stars.className = 'scores__stars';
    stars.dataset['band'] = String(theStarBand(hard.stars));
    stars.textContent = `${hard.saidBy === 'the reader' ? '★' : '☆'} ${hard.stars.toFixed(1)}`;
    stars.title =
      hard.saidBy === 'the reader'
        ? 'How hard you marked this piece'
        : 'How hard its notes look: how many come in its busiest few seconds, and how long it is. A mark of your own stands over it.';
    return stars;
  }

  /**
   * One reading, opened over the list.
   *
   * What it was: the bars as they read, the shape of the playing, where the
   * hand fell about the beat. All of it kept with the reading when the run
   * ended, so a reading of a piece that is not even open draws the same
   * picture it drew that afternoon. An older one has given its picture up to
   * make room for newer ones, and says so rather than drawing an empty frame.
   */
  private showTheReading(reading: PracticeReading): void {
    this.theReadingShowing = reading;
    this.host.el.readingTitle.textContent = pieceRead(reading.key);
    this.host.el.readingWhat.replaceChildren(...this.drawTheReading(reading));
    this.host.el.readingRoll.hidden = reading.roll === undefined;
    this.host.el.readingReplay.hidden = !this.host.replay.canReplayTheReading(reading);
    this.host.sheets.showTheSheet(this.host.el.sheetReading);
  }

  /** The parts of the picture a reading kept, in the order the report shows them. */
  private drawTheReading(reading: PracticeReading): readonly HTMLElement[] {
    const drawn: HTMLElement[] = [];
    // The same marks the row wears, so the sheet a reader opens from a row is
    // recognisably the thing they pressed.
    const marks = this.host.doc.createElement('div');
    marks.className = 'reading__marks';
    marks.append(...this.whatTheReadingWas(reading));
    const when = this.host.doc.createElement('span');
    when.className = 'takes__when';
    when.textContent = describeWhen(reading.atMs, Date.now());
    marks.append(when);
    drawn.push(marks);

    const grade = this.host.doc.createElement('div');
    grade.className = 'result__grade';
    grade.dataset['grade'] = reading.grade;
    grade.textContent = `${reading.grade} · ${percent(reading.overall)}${
      reading.tempoPercent === undefined || reading.tempoPercent === 100
        ? ''
        : ` · ${String(reading.tempoPercent)}% speed`
    }`;
    drawn.push(grade);

    const picture = reading.picture;
    if (picture === undefined) {
      const gone = this.host.doc.createElement('p');
      gone.className = 'hint';
      gone.textContent =
        'Only the score of this one is left: its picture was given up to make room for newer readings.';
      drawn.push(gone);
      return drawn;
    }

    const bars = barsOfThePicture(picture);
    if (bars.length >= 2) {
      const strip = this.host.doc.createElement('div');
      strip.className = 'run-strip';
      for (const cell of bars) {
        const box = this.host.doc.createElement('span');
        box.className = 'run-strip__bar';
        box.dataset['state'] = cell.state;
        box.dataset['waited'] = String(cell.waited);
        box.title = cell.label;
        strip.append(box);
      }
      drawn.push(strip);
    }

    if (picture.axes.length >= 3) {
      const figure = this.host.doc.createElement('div');
      figure.className = 'profile-figure';
      figure.append(drawTheProfile(picture.axes));
      const list = this.host.doc.createElement('dl');
      list.className = 'profile-figure__said';
      for (const axis of picture.axes) {
        const name = this.host.doc.createElement('dt');
        name.textContent = axis.name;
        const value = this.host.doc.createElement('dd');
        value.textContent = axis.said;
        list.append(name, value);
      }
      figure.append(list);
      drawn.push(figure);
    }

    const errors = theHitErrors(picture.deviationsMs, picture.toleranceMs, {
      tiers: tiersOfThePicture(picture),
      perfectMs: picture.perfectMs ?? null,
    });
    if (errors !== null) {
      drawn.push(drawTheHitErrors(errors));
      if (picture.pressesJudged > picture.deviationsMs.length) {
        // Said rather than left to be assumed: a strip of six hundred marks
        // standing for three thousand presses is the shape of the playing,
        // but it is not every press, and a reader counting them would be
        // counting the wrong thing.
        const some = this.host.doc.createElement('p');
        some.className = 'hint';
        some.textContent = `${picture.deviationsMs.length} of the ${picture.pressesJudged} presses drawn.`;
        drawn.push(some);
      }
    }

    const { totals } = picture;
    const rows: readonly (readonly [string, string])[] = [
      [
        'Notes',
        `${totals.correctNotes}/${totals.expectedNotes} (${percent(totals.expectedNotes === 0 ? 0 : totals.correctNotes / totals.expectedNotes)})`,
      ],
      ['Wrong notes', String(totals.wrongNotes)],
      // Only where a note was timed, as on the card the run ended with.
      ...(picture.pressesJudged === 0
        ? []
        : ([
            ['Timing', `${Math.round(picture.meanAbsoluteDeviationMs)} ms away on average`],
            [
              'Tendency',
              `${describeTendency(picture.meanDeviationMs)} · ± ${Math.round(picture.deviationSpreadMs)} ms`,
            ],
          ] as const)),
      // Only where there is a gate at the bar line to wait at; see
      // `barsWaitedRow`, which says the same of a run that has just ended.
      ...(reading.modeId === BAR_MODE_ID
        ? ([['Bars it waited at', `${totals.barsWaitedFor} of ${picture.bars.length}`]] as const)
        : reading.modeId === NOTE_MODE_ID
          ? ([['Notes it waited at', `${totals.barsWaitedFor} of ${totals.playableSteps}`]] as const)
          : []),
    ];
    for (const [name, value] of rows) {
      const row = this.host.doc.createElement('div');
      row.className = 'result__row';
      const label = this.host.doc.createElement('span');
      label.textContent = name;
      const number = this.host.doc.createElement('strong');
      number.textContent = value;
      row.append(label, number);
      drawn.push(row);
    }
    return drawn;
  }

  /** Puts the reading away, and the reading it was of with it. */
  shutTheReading(): void {
    this.host.el.sheetReading.hidden = true;
    this.theReadingShowing = null;
  }

  /**
   * Opens the picture on what a kept reading played.
   *
   * The sheet it was asked from steps aside, the way the list of recordings
   * does: asking to look at a reading is asking for the picture, and a sheet
   * standing over what it has just opened is the thing it opened being in the
   * way of itself.
   */
  private showTheReadingRoll(reading: PracticeReading): void {
    const roll = reading.roll;
    if (roll === undefined) {
      return;
    }
    this.host.rollPlayback.stopTheRoll();
    this.host.drawingShown.theOtherRollShowing = {
      roll,
      what: describeReading(reading),
      why: 'A reading kept from before: its bars are not this score’s to practise.',
      ofTheOpenScore: this.host.replay.wasPlayedOnTheOpenScore(reading, roll),
    };
    this.host.rollPlayback.rollAtMs = 0;
    this.host.drawing.rollScroller.to(0, 0);
    this.host.drawing.drawTheRollInto();
    this.host.sheets.showTheSheet(this.host.el.sheetRoll);
    this.host.drawingShown.showTheView();
    this.host.drawingShown.sayWhatWouldBePractised();
    this.host.drawingShown.sayWhatThePictureIsOf();
  }

  /** Listens to how the list is ordered and narrowed, and to the sheet of one reading. */
  listen(): void {
    this.host.listen(this.host.el.readingsBest, 'change', () => {
      this.renderReadings();
    });

    this.host.listen(this.host.el.readingsThisPiece, 'change', () => {
      this.renderReadings();
    });

    this.host.listen(this.host.el.readingsThrough, 'change', () => {
      this.renderReadings();
    });

    this.host.listen(this.host.el.readingClose, 'click', () => {
      this.shutTheReading();
    });

    this.host.listen(this.host.el.readingRoll, 'click', () => {
      if (this.theReadingShowing !== null) {
        this.showTheReadingRoll(this.theReadingShowing);
      }
    });

    this.host.listen(this.host.el.readingReplay, 'click', () => {
      if (this.theReadingShowing !== null) {
        void this.host.replay.replayTheReading(this.theReadingShowing);
      }
    });

    this.host.listen(this.host.el.readingDelete, 'click', () => {
      const reading = this.theReadingShowing;
      if (reading === null) {
        return;
      }
      void this.host.sheets.askToDelete(`Forget this reading of ${describeReading(reading)}?`).then((yes) => {
        if (!yes) {
          return;
        }
        this.host.runtime.history.remove(reading.key, reading.atMs);
        this.shutTheReading();
        this.renderReadings();
      });
    });

    this.host.listen(this.host.el.readingsClose, 'click', () => {
      this.host.el.sheetReadings.hidden = true;
    });
  }
}
