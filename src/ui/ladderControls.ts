import { drawTheLadderTrack, marksOfThePlace, type PlaceOnTheLadder } from './ladderTrack.js';
import type { AppView } from './AppView.js';
import { LADDER_RUNS_TO_MOVE } from '../application/controller/ladderMoves.js';

/** "a, b and c". */
function listedInWords(items: readonly string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
}

/**
 * What the ladder asks of the view: the runtime, whose ladder it is, its
 * elements, and a page written at the rung gone to.
 */
export type TheViewOfTheLadder = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'reload'
  | 'runtime'
  | 'syncControlsFromSettings'
>;

/**
 * Where the reader stands on the ladder, and the ways along it: the two
 * arrows, a button for each grade, and the rung said after the title of a
 * generated page.
 *
 * The ladder itself is the controller's; nothing of it is kept here.
 */
export class LadderControls {
  private readonly host: TheViewOfTheLadder;

  constructor(host: TheViewOfTheLadder) {
    this.host = host;
  }

  /**
   * Steps the reader along the route and loads what the new rung asks for.
   *
   * The arrows are a decision to read something else *now*, unlike a
   * promotion, which arrives with a report the reader is still looking at.
   */
  private moveLadder(offset: number): void {
    if (this.host.runtime.controller.ladder.move(offset) === null) {
      return;
    }
    this.host.syncControlsFromSettings();
    void this.host.reload(true);
  }

  /**
   * A button for each grade, from the ladder's own list of them.
   *
   * Choosing one puts the reader on its first rung and writes a page there,
   * as the arrows do: a grade is a decision to read something else now.
   */
  private layTheGrades(): void {
    const { controller, ladder } = this.host.runtime;
    this.host.el.grades.replaceChildren(
      ...ladder.gradesInOrder().map((grade) => {
        const button = this.host.doc.createElement('button');
        button.type = 'button';
        button.className = 'grades__grade';
        button.dataset['grade'] = grade.id;
        button.textContent = grade.short;
        button.title = grade.label;
        button.setAttribute('aria-label', grade.label);
        this.host.listen(button, 'click', () => {
          const first = ladder.firstOf(grade.id);
          if (first === null || controller.ladder.standOn(first.id) === null) {
            return;
          }
          this.host.syncControlsFromSettings();
          void this.host.reload(true);
        });
        return button;
      }),
    );
  }

  /** Names the rung, or says plainly that the reader has left the route. */
  describeLadder(): void {
    const { controller, ladder } = this.host.runtime;
    const step = controller.ladder.step;
    const gradeId = step?.grade ?? null;
    for (const button of this.host.el.grades.querySelectorAll<HTMLElement>('.grades__grade')) {
      button.setAttribute('aria-pressed', String(button.dataset['grade'] === gradeId));
    }
    if (step === null) {
      this.host.el.ladderStep.textContent = 'Off the ladder';
      this.host.el.ladderDescription.textContent =
        'The settings below were chosen by hand. A grade or the arrows put you back on.';
      this.host.el.gradeNew.textContent = '';
      this.host.el.gradeNotYet.textContent = '';
      this.host.el.scoresRung.textContent = 'Off the ladder — the settings were chosen by hand';
      this.host.el.ladderDown.disabled = false;
      this.host.el.ladderUp.disabled = false;
      return;
    }
    this.host.el.ladderStep.textContent = `${step.label}, ${ladder.positionOf(step.id)} of ${ladder.list().length}`;
    const grade = ladder.gradeOf(step);
    this.host.el.ladderDescription.textContent = step.description;
    // What the grade adds, and what a test at it would have that these pages
    // cannot write yet: said, so the top of a grade does not claim all of it.
    this.host.el.gradeNew.textContent = `New at ${grade.label}: ${listedInWords(grade.newHere)}.`;
    this.host.el.gradeNotYet.textContent =
      grade.notYet.length === 0 ? '' : `Not written here yet: ${listedInWords(grade.notYet)}.`;
    this.host.el.scoresRung.textContent = `${step.label} — ${step.description}`;
    this.host.el.ladderDown.disabled = !ladder.canStep(step.id, -1);
    this.host.el.ladderUp.disabled = !ladder.canStep(step.id, 1);
  }

  /**
   * Where the reader stands on the ladder, or `null` off it.
   *
   * The two neighbours are the rungs the arrows would go to, and none where
   * there is nowhere further that way.
   */
  placeOnTheLadder(): PlaceOnTheLadder | null {
    const { controller, ladder } = this.host.runtime;
    const step = controller.ladder.step;
    if (step === null) {
      return null;
    }
    const neighbour = (offset: number): string | null =>
      ladder.canStep(step.id, offset) ? ladder.step(step.id, offset).label : null;
    return {
      here: step.label,
      below: neighbour(-1),
      above: neighbour(1),
      streak: controller.settings.ladderStreak,
      toMove: LADDER_RUNS_TO_MOVE,
    };
  }

  /** Whether the music on the stand is a generated page rather than a score. */
  aGeneratedPageIsOpen(): boolean {
    return !this.host.runtime.controller.pieceKey.startsWith('score:');
  }

  /**
   * The rung after the page's title, and the track in the sheet of what an
   * exercise is made of.
   *
   * On the page only over a generated one: a score is not on the ladder. The
   * sheet whatever is open, since what it sets is the next generated page,
   * and with the rungs either side named - without them the marks look the
   * same on every rung, since arriving at one starts its readings afresh.
   * The verdict draws its own, from the same place, as it is put up.
   */
  showTheRung(): void {
    const place = this.placeOnTheLadder();
    this.host.el.ladderTrack.replaceChildren(
      ...(place === null ? [] : [drawTheLadderTrack(this.host.doc, place, { ends: true })]),
    );
    this.host.runtime.renderer.showTheRung(
      place !== null && this.aGeneratedPageIsOpen() ? { label: place.here, marks: marksOfThePlace(place) } : null,
    );
  }

  /** Listens to the arrows, and lays a button for each grade. */
  listen(): void {
    this.host.listen(this.host.el.ladderDown, 'click', () => {
      this.moveLadder(-1);
    });

    this.host.listen(this.host.el.ladderUp, 'click', () => {
      this.moveLadder(1);
    });

    this.layTheGrades();
  }
}
