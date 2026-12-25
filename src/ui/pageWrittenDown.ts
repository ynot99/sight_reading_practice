import type { HeardBeat, MidiFileEvent } from '../domain/midi/MidiFile.js';
import type { SketchKey, StoredSketch } from '../application/SketchLibrary.js';
import type { Exercise } from '../domain/model/Exercise.js';
import type { ImportedScore } from '../domain/notation/MusicXmlParser.js';
import { whyAScoreWasRefused, BEGIN_A_SKETCH_OF_A_TAKE } from './inWords.js';
import { whenItWas } from './moments.js';
import { reportToTheConsole } from './reportToTheConsole.js';
import { timeTheStart } from '../shared/timeTheStart.js';
import { thePlayingAsAFile, theTakeAsWritten } from './playingAsAFile.js';
import type { AppView } from './AppView.js';

/** A take's name as a score on the shelf, which goes by name: so to the second, and dated. */
function takeTitle(savedAtMs: number): string {
  return `Take ${whenItWas(savedAtMs)}`;
}

/**
 * What writing playing down as a page asks of the view: the runtime, which
 * reads it and opens it, the shelf a page is opened from, and what is said in
 * the middle of the page where it could not be read.
 */
export type TheViewOfThePageWrittenDown = Pick<
  AppView,
  | 'el'
  | 'listen'
  | 'pickUpTheFile'
  | 'runtime'
  | 'sayInTheMiddle'
  | 'sayWhatTheFileLeftOut'
  | 'showTheSketch'
  | 'sketchesList'
>;

/**
 * A recording or a sketch written down as the page on the stand, and which one
 * the page was written down from: so the pencil beside the pills goes back to
 * it, and a sketch changed since is written down again.
 *
 * Kept here are the two it may be: a take, or a sketch as it was then, each
 * with the score it gave - a page opened since is none of theirs.
 */
export class PageWrittenDown {
  private readonly host: TheViewOfThePageWrittenDown;
  /** The sketch the score on the page was written down from, as it was then, and the score it gave. */
  private theSketchOnThePage: { readonly sketch: StoredSketch; readonly exercise: Exercise } | null = null;
  /** The take the score on the page was written down from, and the score it gave. */
  private theTakeOnThePage: { readonly takeId: string; readonly exercise: Exercise } | null = null;

  constructor(host: TheViewOfThePageWrittenDown) {
    this.host = host;
  }

  /**
   * The score some playing is written down as: the file it would be saved
   * as, read the way a chosen MIDI file is.
   */
  async theScoreOfThePlaying(
    playing: {
      readonly events: readonly MidiFileEvent[];
      readonly beats: readonly HeardBeat[];
      readonly key?: SketchKey;
      readonly author?: string;
    },
    title: string,
  ): Promise<ImportedScore> {
    const read = await this.host.runtime.importer.readFile(thePlayingAsAFile(playing, title).slice().buffer, `${title}.mid`);
    // Who wrote it, which a MIDI file has no place for.
    return playing.author === undefined ? read : { ...read, exercise: { ...read.exercise, composer: playing.author } };
  }

  /**
   * Opens a take as a score: the file it would be saved as, read the way a
   * chosen MIDI file is, so its page is the one any other program opening
   * that file is given the bars of - the click's, or common time at 120 where
   * it was played without one.
   *
   * Not kept among the scores, for the reason a sketch's page is not: the
   * take is what is kept, and every take written down was another score in
   * the list. The pencil beside the pills begins a sketch of it instead.
   */
  async writeTheTakeDown(id: string): Promise<void> {
    const take = this.host.runtime.takes.find(id);
    if (take === null) {
      return;
    }
    const opened = await this.writeDown(theTakeAsWritten(take), takeTitle(take.savedAtMs), this.host.el.sheetTakes);
    this.theTakeOnThePage = opened === null ? null : { takeId: take.id, exercise: opened };
    this.showThePencilBesideThePills();
  }

  /**
   * Opens some playing as a score: the file it would be saved as, read the
   * way a chosen MIDI file is, and not kept among the scores - what it was
   * written from is what is kept. The sheet it was asked from goes first: the
   * page is what was asked for.
   */
  private async writeDown(
    playing: {
      readonly events: readonly MidiFileEvent[];
      readonly beats: readonly HeardBeat[];
      readonly key?: SketchKey;
      readonly author?: string;
    },
    title: string,
    from: HTMLElement,
  ): Promise<Exercise | null> {
    from.hidden = true;
    timeTheStart('score asked for', () => title);
    try {
      const { exercise, warnings } = await this.theScoreOfThePlaying(playing, title);
      await this.host.pickUpTheFile(exercise);
      this.host.sayWhatTheFileLeftOut(exercise, warnings);
      this.host.runtime.controller.playOnlyTheScoreOpen();
      return this.host.runtime.controller.openedExercise;
    } catch (error) {
      reportToTheConsole(`Could not write ${title} down.`, error);
      this.host.sayInTheMiddle(`Could not write ${title} down. ${whyAScoreWasRefused(error)}`);
      return null;
    }
  }

  /**
   * Writes a sketch down on the page, and remembers the page is the sketch's.
   *
   * Not kept among the scores: the sketch is what is kept, and a copy of it
   * there was a second answer to what it says, which the sketch's next change
   * would leave behind - and, kept by its name, one that a sketch of the same
   * name wrote over.
   */
  async writeDownTheSketch(id: string, from: HTMLElement): Promise<void> {
    const sketch = this.host.runtime.sketches.find(id);
    if (sketch === null) {
      return;
    }
    this.host.runtime.sketches.opened(id);
    const opened = await this.writeDown(sketch, sketch.title, from);
    this.theSketchOnThePage = opened === null ? null : { sketch, exercise: opened };
    this.showThePencilBesideThePills();
  }

  /**
   * Shows the pencil beside the pills while the page is a sketch's, to edit
   * it, or a take's, to begin a sketch of it; and only then.
   */
  showThePencilBesideThePills(): void {
    const ofASketch = this.theSketchOfThePage() !== null;
    const pencil = ofASketch || this.theTakeOfThePage() !== null;
    this.host.el.focusSketch.hidden = !pencil;
    // And in its place on a score's page, the score in the viewer.
    this.host.el.focusRoll.hidden = pencil;
    this.host.el.focusSketch.title = ofASketch ? 'Edit this sketch' : BEGIN_A_SKETCH_OF_A_TAKE;
    this.host.el.focusSketch.setAttribute('aria-label', this.host.el.focusSketch.title);
  }

  /** The take the page was written down from, while the page is still that writing and the take is still kept. */
  private theTakeOfThePage(): string | null {
    const onThePage = this.theTakeOnThePage;
    return onThePage !== null &&
      onThePage.exercise === this.host.runtime.controller.openedExercise &&
      this.host.runtime.takes.find(onThePage.takeId) !== null
      ? onThePage.takeId
      : null;
  }

  /**
   * The sketch the page was written down from, while the page is still that
   * writing and the sketch is still there.
   */
  theSketchOfThePage(): { readonly sketch: StoredSketch; readonly exercise: Exercise } | null {
    const onThePage = this.theSketchOnThePage;
    return onThePage !== null &&
      onThePage.exercise === this.host.runtime.controller.openedExercise &&
      this.host.runtime.sketches.find(onThePage.sketch.id) !== null
      ? onThePage
      : null;
  }

  /** Listens to the pencil beside the pills. */
  listen(): void {
    this.host.listen(this.host.el.focusSketch, 'click', () => {
      const onThePage = this.theSketchOfThePage();
      if (onThePage !== null) {
        this.host.showTheSketch(onThePage.sketch.id);
        return;
      }
      // A take's page: the sketch begins in the bars the page was written
      // in, so from now on the page is the sketch's, written again from it
      // when the editor shuts.
      const takeId = this.theTakeOfThePage();
      const exercise = this.host.runtime.controller.openedExercise;
      const sketch = takeId === null ? null : this.host.sketchesList.beginASketchOf(takeId);
      if (sketch !== null && exercise !== null) {
        this.theSketchOnThePage = { sketch, exercise };
        this.showThePencilBesideThePills();
      }
    });
  }
}
