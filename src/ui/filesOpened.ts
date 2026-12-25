import type { Exercise } from '../domain/model/Exercise.js';
import type { ImportWarning } from '../domain/notation/MusicXmlParser.js';
import { whyAScoreWasRefused } from './inWords.js';
import { reportToTheConsole } from './reportToTheConsole.js';
import { timeTheStart } from '../shared/timeTheStart.js';
import type { AppView } from './AppView.js';

/**
 * What opening a file asks of the view: the runtime, which reads it and keeps
 * it, the shelf it goes on, and what is said in the middle of the page where
 * it could not be read.
 */
export type TheViewOfTheFiles = Pick<
  AppView,
  | 'el'
  | 'listen'
  | 'runtime'
  | 'scorePage'
  | 'scoreShelf'
  | 'sketchesList'
  | 'solfege'
  | 'syncControlsFromSettings'
>;

/**
 * What is put on the stand: a file chosen from the device, or an armful of
 * them, read, kept and opened; and, as the page opens, whatever the reader
 * asked to find there - an exercise, the last score, the last sketch. With what
 * became of the files, and what one of them left out.
 */
export class FilesOpened {
  private readonly host: TheViewOfTheFiles;

  constructor(host: TheViewOfTheFiles) {
    this.host = host;
  }

  /**
   * Puts on the stand whatever the reader asked to find there.
   *
   * Generating is the quick way in and stays the default: the library lives
   * in a database that answers later than the page draws, so anything read
   * out of it has to be waited for. Where a reader has asked for one of their
   * own pieces they would rather wait than watch an exercise appear and be
   * taken away again - two engravings for a piece nobody asked for.
   *
   * Nothing here is a *reading*, so nothing here stamps a score: a random
   * piece the program chose would otherwise push itself to the top of the
   * library and lose the one actually being worked on.
   */
  async openWhatWasAskedFor(): Promise<void> {
    const wanted = this.host.runtime.controller.settings.whatOpens;
    if (wanted === 'generated') {
      // The database answers later than the page draws, so the list arrives
      // when it arrives rather than holding the trainer up for it.
      void this.host.runtime.scores.load().then(() => this.host.scoreShelf.renderScores());
      await this.host.runtime.controller.loadNewExercise();
      return;
    }

    await this.host.runtime.scores.load();
    this.host.scoreShelf.renderScores();
    // The sketch opened last, where it is what was asked for - or, asked for
    // whatever was open last, where it was opened after the score read last.
    const sketch = this.host.runtime.sketches.openedLast;
    const lastRead = this.host.runtime.scores.lastRead;
    const solfege = this.host.solfege.theSolfegeOpenedLast;
    // An exercise of the Solfege list, asked for whatever was open last and
    // opened after both: asked as the list was left, with other notes - it
    // is on no shelf, so there is no keeping the one that was open.
    if (
      wanted === 'lastOfAll' &&
      solfege !== null &&
      solfege.atMs > (lastRead?.openedAtMs ?? Number.NEGATIVE_INFINITY) &&
      solfege.atMs > (sketch?.atMs ?? Number.NEGATIVE_INFINITY)
    ) {
      this.host.solfege.setTheSolfegeListAsItWasLeft();
      if (await solfege.open()) {
        // And the scores sheet opens on the list it came from, as it would
        // have had it been opened from there in this sitting.
        this.host.scoreShelf.scoresListShown = 'solfege';
        return;
      }
    }
    if (
      sketch !== null &&
      (wanted === 'lastSketch' || (wanted === 'lastOfAll' && (lastRead === null || sketch.atMs > lastRead.openedAtMs)))
    ) {
      await this.host.sketchesList.openTheSketchToEdit(sketch.sketch.id);
      this.host.scoreShelf.scoresListShown = 'sketches';
      return;
    }
    const chosen =
      wanted === 'last' || wanted === 'lastOfAll'
        ? lastRead
        : wanted === 'random'
          ? this.host.runtime.scores.oneAtRandom(Math.random())
          : null;
    const exercise = chosen === null ? null : await this.host.runtime.scores.open(chosen.id);
    if (exercise === null) {
      // An empty library, or a score the database no longer has. Either way
      // there is something to read a moment from now, which is the point.
      await this.host.runtime.controller.loadNewExercise();
      return;
    }
    await this.host.runtime.controller.openScore(exercise);
  }

  /**
   * Reads whatever was chosen, and practises it if it was one thing.
   *
   * Several at once are added and none of them opened. Adding a shelf of
   * arrangements is a different act from picking up a piece: opening each in
   * turn engraves every one of them, which on thirty files is minutes of
   * waiting for pages nobody asked to see, and leaves the stand holding
   * whichever happened to be last.
   *
   * One file is still picked up, because choosing one file is choosing that
   * piece.
   *
   * Whatever the importer had to drop is shown rather than swallowed: the
   * model is narrower than MusicXML, and a reader who is not told what was
   * lost will blame the trainer for the difference.
   */
  private async openChosenScore(): Promise<void> {
    const chosen = [...(this.host.el.scoreFile.files ?? [])];
    // Cleared so that choosing the same file twice still fires a change.
    this.host.el.scoreFile.value = '';
    if (chosen.length === 0) {
      return;
    }
    const alone = chosen.length === 1;
    const kept: string[] = [];
    const refused: { readonly name: string; readonly why: string }[] = [];

    for (const file of chosen) {
      try {
        if (alone) {
          timeTheStart('score asked for', () => file.name);
        }
        const { exercise, warnings } = await this.host.runtime.importer.readFile(
          await file.arrayBuffer(),
          file.name,
        );
        timeTheStart('score: read from the file');
        // Kept on the way in, so the file is chosen from the disk once and
        // afterwards the piece is simply there.
        await this.host.runtime.scores.keep(exercise, Date.now());
        timeTheStart('score: kept in the library');
        kept.push(exercise.title);
        if (alone) {
          await this.pickUpTheFile(exercise);
        }
        this.sayWhatTheFileLeftOut(exercise, warnings);
      } catch (error) {
        reportToTheConsole(`Could not open ${file.name}.`, error);
        refused.push({ name: file.name, why: whyAScoreWasRefused(error) });
      }
    }

    this.host.scoreShelf.renderScores();
    this.sayWhatTheFilesDid(kept, refused, alone);
  }

  /** Puts a piece just read from a file on the stand. */
  async pickUpTheFile(exercise: Exercise): Promise<void> {
    await this.host.runtime.controller.openScore(exercise);
    timeTheStart('score opened');
    // Opening a piece can put the passage back to the two ends, and the
    // boxes in the sheet are the same setting seen from another chair.
    this.host.syncControlsFromSettings();
  }

  /**
   * What a file did not bring with it goes to the console and no further. It
   * is worth keeping - several faults here were found through one of these -
   * and it is not worth a line across the music: the page says which piece
   * opened by printing its name in the corner.
   */
  sayWhatTheFileLeftOut(exercise: Exercise, warnings: readonly ImportWarning[]): void {
    for (const warning of warnings) {
      reportToTheConsole(`Opening ${exercise.title}:`, warning.detail);
    }
  }

  /**
   * What became of an armful of files.
   *
   * One that would not open is said in the middle of the page, where every
   * other failure is said - and the library sheet it was chosen from stands
   * over exactly that, so the sheet gets out of the way first. Reported that
   * way: no error popup when an import fails.
   *
   * An armful that all went in says so under the list instead, and leaves the
   * sheet up: the reader is adding a shelf and the list they are watching is
   * the answer. One file that went in says nothing at all - the piece is on
   * the stand, which they can see.
   */
  private sayWhatTheFilesDid(
    kept: readonly string[],
    refused: readonly { readonly name: string; readonly why: string }[],
    alone: boolean,
  ): void {
    this.host.el.scoresAdded.hidden = true;
    if (refused.length === 0) {
      if (!alone) {
        this.host.el.scoresAdded.hidden = false;
        this.host.el.scoresAdded.textContent = `Added ${String(kept.length)} score${kept.length === 1 ? '' : 's'}.`;
      }
      return;
    }
    if (alone) {
      const only = refused[0];
      this.host.el.sheetScores.hidden = true;
      this.host.scorePage.sayInTheMiddle(`Could not open ${only?.name ?? 'that file'}. ${only?.why ?? ''}`.trim());
      return;
    }
    // Named *and* explained. Somebody adding thirty files has no other way to
    // tell which of them was refused, and no way at all to tell why - this
    // line used to stop at the names, so a shelf that had run out of room
    // looked exactly like a file that was not music.
    this.host.el.scoresAdded.hidden = false;
    this.host.el.scoresAdded.textContent = `Added ${String(kept.length)}. ${refused
      .map((one) => `Could not open ${one.name}. ${one.why}`)
      .join(' ')}`.trim();
  }

  /** Listens to the button that asks for a file and to the file chosen. */
  listen(): void {
    this.host.listen(this.host.el.scoreFile, 'change', () => {
      void this.openChosenScore();
    });

    this.host.listen(this.host.el.scoresAdd, 'click', () => {
      // One picker, so a score opened from here is a score opened, with the
      // same reading and the same warnings.
      this.host.el.scoreFile.click();
    });
  }
}
