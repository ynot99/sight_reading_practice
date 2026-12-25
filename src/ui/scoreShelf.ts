import type { ScoreOrder } from '../application/ScoreLibrary.js';
import { howHardItIs, scoresInOrder, theStarsIn } from '../application/ScoreLibrary.js';
import { reportToTheConsole } from './reportToTheConsole.js';
import { timeTheStart } from '../shared/timeTheStart.js';
import { countOf } from './inWords.js';
import type { AppView } from './AppView.js';
import { describeWhen, whyAScoreWasRefused } from './inWords.js';

/**
 * What the shelf of scores asks of the view: its elements and the runtime,
 * its sheets and a question asked or said in the middle, a difficulty
 * drawn as the view draws one, its controls set again from the settings
 * once a score is open, the drive offered what changed, and listening to
 * what it draws.
 */
export type TheViewOfTheShelf = Pick<
  AppView,
  | 'doc'
  | 'driveSyncing'
  | 'el'
  | 'listen'
  | 'readings'
  | 'reload'
  | 'runtime'
  | 'scorePage'
  | 'sheets'
  | 'sketchesList'
  | 'solfege'
  | 'syncControlsFromSettings'
>;

/**
 * The shelf of scores kept on this device: listed, searched and ordered,
 * and each opened, judged for how hard it is, renamed or forgotten, with
 * the two sheets that ask for a difficulty and for a name.
 *
 * And the sheet they are in, which holds the sketches and the Solfege as
 * well: which of the three it shows is all it keeps. The scores are the
 * runtime's, and the view is asked through `TheViewOfTheShelf`.
 */
export class ScoreShelf {
  private readonly host: TheViewOfTheShelf;
  /** Which of the scores sheet's three lists it shows; see `showTheList`. */
  scoresListShown: 'scores' | 'sketches' | 'solfege' = 'scores';

  constructor(host: TheViewOfTheShelf) {
    this.host = host;
  }

  /**
   * Lists the kept scores, each openable and each removable.
   *
   * Most recently read first, and the row says how long ago that was - an
   * order nobody can see the reason for is one they read as no order at all.
   * The search narrows what is drawn and nothing else: the count on the
   * opener and the "delete all" button both speak for the whole library,
   * which is what they delete.
   */
  renderScores(): void {
    // Whatever changed on the shelf may be something the drive has not had.
    this.host.driveSyncing.offerToSync();
    const all = this.host.runtime.scores.list();
    const query = this.host.el.scoresSearch.value.trim();
    const found = query === '' ? all : this.host.runtime.scores.search(query);
    const order = this.host.runtime.controller.settings.scoreOrder;
    this.host.el.scoresOrder.value = order;
    const scores = scoresInOrder(found, order);
    const now = Date.now();
    this.host.el.scoresEmpty.hidden = scores.length > 0;
    this.host.el.scoresEmpty.textContent =
      all.length > 0
        ? `Nothing kept here is called “${query}”.`
        : 'Nothing kept yet. Open a score and it is remembered here.';
    this.host.el.scoresClear.disabled = all.length === 0;
    this.host.el.scoresList.replaceChildren();

    for (const score of scores) {
      const row = this.host.doc.createElement('li');
      const name = this.host.doc.createElement('span');
      name.className = 'takes__name';
      name.textContent = `${score.title} · ${score.bars} bars`;
      name.title = score.title;

      const when = this.host.doc.createElement('span');
      when.className = 'takes__when';
      when.textContent = describeWhen(score.openedAtMs, now);

      // Nothing at all where nothing is known, rather than a nought or a
      // dash: an unmarked piece and an easy one must not look alike, and the
      // column keeps its width either way so the rows do not go ragged.
      const hard = howHardItIs(score);
      const stars = hard === null ? this.host.doc.createElement('span') : this.host.readings.aDifficultyMark(hard);
      stars.className = 'scores__stars';

      const open = this.host.doc.createElement('button');
      open.type = 'button';
      open.textContent = 'Open';
      this.host.listen(open, 'click', () => {
        void this.openKeptScore(score.id, score.title);
      });

      const judge = this.host.doc.createElement('button');
      judge.type = 'button';
      judge.textContent = '★';
      judge.title = 'How hard is this score?';
      judge.setAttribute('aria-label', `How hard is ${score.title}?`);
      this.host.listen(judge, 'click', () => {
        void this.judgeScore(score.id, score.title);
      });

      const rename = this.host.doc.createElement('button');
      rename.type = 'button';
      rename.textContent = '✎';
      rename.title = 'Rename this score';
      rename.setAttribute('aria-label', `Rename ${score.title}`);
      this.host.listen(rename, 'click', () => {
        void this.renameScore(score.id, score.title);
      });

      const remove = this.host.doc.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Forget this score';
      remove.setAttribute('aria-label', `Forget ${score.title}`);
      this.host.listen(remove, 'click', () => {
        void this.host.sheets.askToDelete(`Forget ${score.title}?`).then((yes) => {
          if (yes) {
            void this.host.runtime.scores.remove(score.id).then(() => this.renderScores());
          }
        });
      });

      // Open stays the first button in the row: it is the one thing a reader
      // reaches for, and it has been in that place since there were rows. The
      // mark goes with what the row *says* rather than with what it does, so
      // it stands before the buttons and not among them.
      row.append(name, stars, when, open, judge, rename, remove);
      this.host.el.scoresList.append(row);
    }
  }

  /**
   * Opens a kept score. `asARead` is false where the program chose it - a
   * playback going on to the next piece - which is not the reader reading
   * it, and does not move it up the shelf.
   */
  async openKeptScore(id: string, title: string, asARead = true): Promise<void> {
    // Out of the way first. Engraving a long score takes the thread for
    // seconds, and nothing on the page can be drawn or pressed while it does -
    // so the shelf stayed up, over music the reader had already asked for,
    // until the browser offered to kill the page. Shutting it here means the
    // last thing drawn before the wait is the page they asked to see, with the
    // engraver's own "working" beside it. His: "у scores кнопку open мабуть
    // зробити асинхронною, зачиняти сам діалог, та показувати loading, бо
    // сторінка просто зависає".
    this.host.el.sheetScores.hidden = true;
    timeTheStart('score asked for', () => title);
    try {
      const exercise = await this.host.runtime.scores.open(id);
      if (exercise === null) {
        this.host.scorePage.sayInTheMiddle(`${title} is no longer stored on this device.`);
        this.renderScores();
        return;
      }
      await this.host.runtime.controller.openScore(exercise);
      timeTheStart('score opened');
      // The click this piece was last read with, where it has one. Only where:
      // a score that has never been chosen for leaves the setting alone, which
      // is what makes this a memory rather than a default.
      const asked = this.host.runtime.scores.theClickFor(exercise.title);
      if (asked !== null) {
        this.host.runtime.controller.updateSettings({ clickPattern: asked });
      }
      // Choosing one from the sheet is a reading, and the calendar is what
      // says so - `IClock` counts from an arbitrary zero for measuring music.
      if (asARead) {
        void this.host.runtime.scores.markRead(exercise.title, Date.now());
      }
      this.host.syncControlsFromSettings();
    } catch (error) {
      reportToTheConsole(`Could not open ${title}.`, error);
      this.host.scorePage.sayInTheMiddle(`Could not open ${title}. ${whyAScoreWasRefused(error)}`);
    }
  }

  /**
   * Asks how hard a piece is, and keeps the answer with the piece.
   *
   * Nothing is written where the reader backs out, which is what makes Cancel
   * different from Auto: one leaves the mark as it was and the other takes
   * the reader's off, leaving what the notes say. Two ways out of a dialog
   * that both do nothing would be one too many. His: "кнопка щоб редагувати
   * складність знаходиться у списку на кожному itemі".
   */
  private async judgeScore(id: string, title: string): Promise<void> {
    // Read now rather than captured when the row was drawn: the row outlives
    // the drawing of it, and a box opening on a mark the piece no longer has
    // is a box that quietly puts it back.
    const looks = await this.host.runtime.scores.howHardItLooks(id);
    const wanted = await this.askHowHard(title, this.host.runtime.scores.theStarsFor(title) ?? looks, looks);
    if (wanted === 'left alone') {
      return;
    }
    await this.host.runtime.scores.keepTheStars(id, wanted, Date.now());
    this.renderScores();
  }

  /**
   * The sheet that asks, answering with a number, `null` for what the notes
   * say, or `'left alone'` where the reader backed out.
   */
  private askHowHard(
    title: string,
    current: number | null,
    looks: number | null,
  ): Promise<number | null | 'left alone'> {
    this.host.el.starsText.textContent = `How hard is “${title}”, from one to ten?`;
    this.host.el.starsValue.value = current === null ? '' : current.toFixed(1);
    this.host.el.starsNone.textContent = looks === null ? 'Auto' : `Auto · ${looks.toFixed(1)}`;
    this.host.sheets.showTheSheet(this.host.el.sheetStars);
    this.host.el.starsValue.focus();
    this.host.el.starsValue.select();

    return new Promise<number | null | 'left alone'>((resolve) => {
      const answer = (value: number | null | 'left alone'): void => {
        this.host.el.sheetStars.hidden = true;
        this.host.el.starsYes.removeEventListener('click', onYes);
        this.host.el.starsNone.removeEventListener('click', onNone);
        this.host.el.starsNo.removeEventListener('click', onNo);
        this.host.el.starsValue.removeEventListener('keydown', onKey);
        this.host.el.sheetStars.removeEventListener('click', onOutside);
        resolve(value);
      };
      // Nothing typed is not nought: it is the reader pressing Set over an
      // empty box, which means they have nothing to say and is Cancel.
      const onYes = (): void => answer(theStarsIn(this.host.el.starsValue.value) ?? 'left alone');
      const onNone = (): void => answer(null);
      const onNo = (): void => answer('left alone');
      // Enter only. Escape is the page's, and shuts this by pressing the
      // Cancel beside it - which is this same answer, given once.
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === 'Enter') {
          onYes();
        }
      };
      const onOutside = (event: Event): void => {
        if (event.target === this.host.el.sheetStars) {
          answer('left alone');
        }
      };
      this.host.el.starsYes.addEventListener('click', onYes);
      this.host.el.starsNone.addEventListener('click', onNone);
      this.host.el.starsNo.addEventListener('click', onNo);
      this.host.el.starsValue.addEventListener('keydown', onKey);
      this.host.el.sheetStars.addEventListener('click', onOutside);
    });
  }

  /**
   * Gives a score the name the reader calls it by.
   *
   * The whole point of it is the library and the page agreeing, so the name
   * goes into the document too and the piece on the stand is opened again
   * where it is the one being renamed - the title is printed in the corner of
   * every page, and one that still said the old name would read as a rename
   * that had not worked.
   */
  private async renameScore(id: string, title: string): Promise<void> {
    const wanted = await this.askForAName(title);
    if (wanted === null) {
      return;
    }
    const outcome = await this.host.runtime.scores.rename(id, wanted);
    if (outcome !== 'renamed') {
      this.host.scorePage.sayInTheMiddle(
        outcome === 'taken'
          ? `There is already a score called “${wanted.trim()}”.`
          : `${title} is no longer stored on this device.`,
      );
      this.renderScores();
      return;
    }
    // What the reader has read, and how well, follows the name: renaming a
    // piece is not starting it again.
    this.host.runtime.controller.followTheRename(title, wanted.trim());
    this.renderScores();
    if (this.host.runtime.controller.openedExercise?.title === title) {
      await this.openKeptScore(this.host.runtime.scores.list().find(
        (score) => score.title === wanted.trim(),
      )?.id ?? id, wanted.trim());
    }
  }

  /**
   * Asks for a name, with the one it has now already in the box.
   *
   * Refused rather than obeyed while the box is empty: an unnamed score
   * cannot be looked for, and there is nothing sensible to fall back to.
   */
  private askForAName(current: string): Promise<string | null> {
    this.host.el.renameText.textContent = `What should “${current}” be called?`;
    this.host.el.renameName.value = current;
    this.host.el.renameProblem.hidden = true;
    this.host.sheets.showTheSheet(this.host.el.sheetRename);
    this.host.el.renameName.focus();
    this.host.el.renameName.select();

    return new Promise<string | null>((resolve) => {
      const answer = (value: string | null): void => {
        this.host.el.sheetRename.hidden = true;
        this.host.el.renameYes.removeEventListener('click', onYes);
        this.host.el.renameNo.removeEventListener('click', onNo);
        this.host.el.renameName.removeEventListener('keydown', onKey);
        this.host.el.sheetRename.removeEventListener('click', onOutside);
        resolve(value);
      };
      const onYes = (): void => {
        const wanted = this.host.el.renameName.value.trim();
        if (wanted === '') {
          this.host.el.renameProblem.textContent = 'A score needs a name to be found under.';
          this.host.el.renameProblem.hidden = false;
          return;
        }
        answer(wanted);
      };
      const onNo = (): void => answer(null);
      // Enter only. Escape is the page's, and shuts this by pressing the
      // Cancel beside it - which is this same answer, given once.
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === 'Enter') {
          onYes();
        }
      };
      const onOutside = (event: Event): void => {
        if (event.target === this.host.el.sheetRename) {
          answer(null);
        }
      };

      this.host.el.renameYes.addEventListener('click', onYes);
      this.host.el.renameNo.addEventListener('click', onNo);
      this.host.el.renameName.addEventListener('keydown', onKey);
      this.host.el.sheetRename.addEventListener('click', onOutside);
    });
  }

  /**
   * Shows one of the three lists of the scores sheet: the scores kept, with
   * the means of finding and adding them, the sketches being written, or the
   * exercises a music school sets.
   */
  showTheList(which: 'scores' | 'sketches' | 'solfege'): void {
    this.scoresListShown = which;
    const scores = which === 'scores';
    const sketches = which === 'sketches';
    const solfege = which === 'solfege';
    this.host.el.scoresShowScores.setAttribute('aria-pressed', String(scores));
    this.host.el.scoresShowSketches.setAttribute('aria-pressed', String(sketches));
    this.host.el.scoresShowSolfege.setAttribute('aria-pressed', String(solfege));
    for (const part of [this.host.el.scoresTools, this.host.el.scoresFreshRow, this.host.el.scoresList]) {
      part.hidden = !scores;
    }
    this.host.el.sketchesList.hidden = !sketches;
    this.host.el.sketchesNew.hidden = !sketches;
    this.host.el.solfege.hidden = !solfege;
    if (!scores) {
      this.host.el.scoresEmpty.hidden = true;
      this.host.el.scoresAdded.hidden = true;
    }
    if (!sketches) {
      this.host.el.sketchesEmpty.hidden = true;
    }
    if (scores) {
      this.renderScores();
    } else if (sketches) {
      this.host.sketchesList.renderSketches();
    } else {
      this.host.solfege.setTheSolfegeListAsItWasLeft();
    }
  }

  /** Listens to the three lists asked for, to how the scores are found and ordered, and to one made or all forgotten. */
  listen(): void {
    this.host.listen(this.host.el.scoresFresh, 'click', () => {
      // The sheet asks what to put on the stand, and this is the answer that
      // needs nothing kept - so it closes behind itself the way choosing a
      // score does.
      this.host.el.sheetScores.hidden = true;
      void this.host.reload(true);
    });

    this.host.listen(this.host.el.scoresSearch, 'input', () => {
      this.renderScores();
    });

    this.host.listen(this.host.el.scoresOrder, 'change', () => {
      // Kept with the rest of what the reader has chosen. A shelf that went
      // back to "recent" every evening is a control nobody uses twice. His:
      // "цей фільтр має запамятовуватись".
      this.host.runtime.controller.updateSettings({
        scoreOrder: this.host.el.scoresOrder.value as ScoreOrder,
      });
      this.renderScores();
    });

    this.host.listen(this.host.el.scoresClear, 'click', () => {
      const kept = this.host.runtime.scores.list().length;
      void this.host.sheets.askToTypeIt(`Delete ${countOf(kept, 'kept score')}?`).then((yes) => {
        if (yes) {
          void this.host.runtime.scores.forget().then(() => this.renderScores());
        }
      });
    });

    this.host.listen(this.host.el.scoresClose, 'click', () => {
      this.host.el.sheetScores.hidden = true;
    });

    this.host.listen(this.host.el.scoresShowScores, 'click', () => {
      this.showTheList('scores');
    });

    this.host.listen(this.host.el.scoresShowSketches, 'click', () => {
      this.showTheList('sketches');
    });

    this.host.listen(this.host.el.scoresShowSolfege, 'click', () => {
      this.showTheList('solfege');
    });
  }
}
