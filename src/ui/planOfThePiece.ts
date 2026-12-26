import type { DrillTask } from '../application/drill/SectionDrill.js';
import type { AppView } from './AppView.js';

/** A step of the section plan in a few words: the bars, the hand, the speed. */
function describeTheDrillTask(task: DrillTask): string {
  const bars = task.fromBar === task.toBar ? `Bar ${String(task.fromBar)}` : `Bars ${String(task.fromBar)}-${String(task.toBar)}`;
  const hand = task.hand === null ? 'both hands' : task.hand === 1 ? 'right hand' : 'left hand';
  return `${bars} · ${hand} · ${String(task.tempoPercent)}%`;
}

/**
 * What the plan of a piece asks of the view: the runtime, whose plan it is,
 * its elements, a question asked over the page, and its sheet shown.
 */
export type TheViewOfThePlan = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'sheets'
  | 'syncControlsFromSettings'
>;

/**
 * The plan of learning a piece by sections, as the page shows it: the pill at
 * the top that says which step it is at, its sheet step by step, and the
 * buttons that begin it, go back in it and put it away.
 *
 * The plan itself is the controller's; nothing of it is kept here.
 */
export class PlanOfThePiece {
  private readonly host: TheViewOfThePlan;

  constructor(host: TheViewOfThePlan) {
    this.host = host;
  }

  /**
   * Starts the section plan from its first step, asking first where one is
   * under way - starting it over forgets where that had got to.
   */
  private async startThePlan(): Promise<void> {
    const controller = this.host.runtime.controller;
    if (
      controller.drill.task !== null &&
      !(await this.host.sheets.ask('Start the plan over? Where it has got to on this piece is forgotten.', null, 'Start over'))
    ) {
      return;
    }
    const bars = Math.max(1, Math.round(Number(this.host.el.drillBars.value) || 4));
    controller.drill.start(bars);
    this.host.syncControlsFromSettings();
    // Straight to the music: the plan is set, and what it asks for is said
    // at the top of the screen.
    this.host.el.sheetModes.hidden = true;
  }

  /**
   * Puts the plan away - asking first where it is under way, since where it
   * has got to on this piece goes with it. One played through is only put
   * away: that it was played through is kept.
   */
  private async stopThePlan(): Promise<void> {
    const controller = this.host.runtime.controller;
    if (
      controller.drill.task !== null &&
      !(await this.host.sheets.ask('Stop the plan? Where it has got to on this piece is forgotten.', null, 'Stop the plan'))
    ) {
      return;
    }
    controller.drill.stop();
    this.host.el.sheetDrill.hidden = true;
    this.showTheDrill();
  }

  /**
   * Says where the plan of learning the piece by sections stands: on the pill
   * at the top of the screen, and step by step in its sheet.
   *
   * At the top and all the time, rather than in a card in the middle of the
   * page between runs: the card stood over the very bars it asked to be
   * played. What it says is the step and what it asks - the bars are in the
   * drawer as well, because the plan sets the ordinary passage rather than a
   * private one of its own.
   */
  showTheDrill(): void {
    const controller = this.host.runtime.controller;
    const plan = controller.drill.plan;
    const { at, of } = controller.drill.progress;
    this.host.el.drillPill.hidden = of === 0;
    const done = of > 0 && at >= of;
    const task = controller.drill.task;
    const said = done
      ? 'Plan done: the whole piece holds together'
      : task === null
        ? ''
        : `Plan ${String(at + 1)}/${String(of)} · ${describeTheDrillTask(task)}`;
    this.host.el.drillPill.textContent = said;
    this.host.el.drillPill.title = `${said}. Press for the whole plan.`;
    this.host.el.drillPill.setAttribute('aria-label', this.host.el.drillPill.title);
    this.host.el.drillWhere.textContent = done
      ? 'Every section, and then all of them together, played through cleanly. Press a step to go back to it.'
      : `Step ${String(at + 1)} of ${String(of)}. Each moves on once it is played through cleanly; press one played already to go back to it.`;
    this.host.el.drillStop.textContent = done ? 'Done' : 'Stop the plan';
    this.host.el.drillStart.textContent = task === null ? 'Start the plan' : 'Start over';
    this.host.el.drillDescription.textContent = this.whereThePieceIsInThePlan();
    this.host.el.drillSteps.replaceChildren(
      ...plan.map((step, index) => {
        const item = this.host.doc.createElement('li');
        item.dataset['state'] = index < at ? 'done' : index === at ? 'now' : 'later';
        if (index === at) {
          item.setAttribute('aria-current', 'step');
        }
        if (index >= at) {
          item.textContent = describeTheDrillTask(step);
          return item;
        }
        // A step behind is one to go back to, if something has gone again.
        const back = this.host.doc.createElement('button');
        back.type = 'button';
        back.className = 'drill-steps__back';
        back.textContent = describeTheDrillTask(step);
        back.title = 'Go back to this step';
        back.dataset['step'] = String(index);
        item.append(back);
        return item;
      }),
    );
  }

  /**
   * What the plan beside the button that starts it says of the piece that is
   * open: how to go about it, where it has got to, and when it was last
   * played through.
   */
  private whereThePieceIsInThePlan(): string {
    const controller = this.host.runtime.controller;
    const { at, of } = controller.drill.progress;
    const finishedAtMs = controller.drill.finishedAtMs;
    const said = [
      'Each section slowly with one hand, then the other, then both; then the sections joined up, until the whole piece holds together.',
    ];
    if (controller.drill.task !== null) {
      said.push(`This piece: step ${String(at + 1)} of ${String(of)}.`);
    }
    if (finishedAtMs !== null) {
      said.push(
        `Played through on ${new Date(finishedAtMs).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}.`,
      );
    }
    return said.join(' ');
  }

  /** Listens to the buttons of the plan and its sheet. */
  listen(): void {
    const { controller } = this.host.runtime;
    this.host.listen(this.host.el.drillStart, 'click', () => {
      void this.startThePlan();
    });

    this.host.listen(this.host.el.drillPill, 'click', () => {
      this.host.sheets.showTheSheet(this.host.el.sheetDrill);
    });

    // On the list rather than on each step: the list is drawn again whenever
    // the plan moves, and a listener on each step drawn would be one more
    // every time.
    this.host.listen(this.host.el.drillSteps, 'click', (event) => {
      const back = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-step]') : null;
      if (back === null) {
        return;
      }
      controller.drill.goBackTo(Number(back.dataset['step']));
      this.host.syncControlsFromSettings();
      this.host.el.sheetDrill.hidden = true;
    });

    this.host.listen(this.host.el.drillClose, 'click', () => {
      this.host.el.sheetDrill.hidden = true;
    });

    this.host.listen(this.host.el.drillStop, 'click', () => {
      void this.stopThePlan();
    });
  }
}
