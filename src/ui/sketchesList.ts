import { aKeyInTheScale, theSketchOfTheScore, type StoredSketch } from '../application/SketchLibrary.js';
import { theKeysOfTheScore } from '../application/keysOfTheScore.js';
import { howMuchIsWritten, whyAScoreWasRefused } from './inWords.js';
import { VERSIONS_ICON } from './icons.js';
import { theDayItWas } from './moments.js';
import { reportToTheConsole } from './reportToTheConsole.js';
import { thePlayingAsAFile } from './playingAsAFile.js';
import { anIconButton } from './dom.js';
import type { AppView } from './AppView.js';

/**
 * What the list of sketches asks of the view: the runtime, whose sketches they
 * are, their elements, a sketch shown in the drawing, and what is asked before
 * one is deleted.
 */
export type TheViewOfTheSketches = Pick<
  AppView,
  | 'doc'
  | 'drawingShown'
  | 'driveSyncing'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'scorePage'
  | 'scoreShelf'
  | 'sheets'
  | 'sketchShown'
  | 'sketchVersionsSheet'
  | 'writtenDown'
>;

/**
 * The sketches being written: the list of them, each opened, written down as a
 * page, saved as a file, looked at as it was, or deleted; one begun from
 * nothing, from a recording or from a score; and one given another name over
 * its drawing.
 *
 * Kept here is only the sketch whose name is being written.
 */
export class SketchesList {
  private readonly host: TheViewOfTheSketches;
  /** The sketch whose name is being written over, while it is. */
  private sketchBeingRenamed: string | null = null;

  constructor(host: TheViewOfTheSketches) {
    this.host = host;
  }

  renderSketches(): void {
    const sketches = this.host.runtime.sketches.list();
    this.host.el.sketchesEmpty.hidden = this.host.scoreShelf.scoresListShown !== 'sketches' || sketches.length > 0;
    this.host.el.sketchesList.replaceChildren();
    for (const sketch of sketches) {
      const row = this.host.doc.createElement('li');
      const name = this.host.doc.createElement('span');
      name.className = 'takes__name';
      name.textContent = `${sketch.title} · ${howMuchIsWritten(sketch.events)}`;
      name.title = sketch.title;

      const edit = this.host.doc.createElement('button');
      edit.type = 'button';
      edit.textContent = 'Edit';
      edit.title = 'Edit this sketch';
      edit.setAttribute('aria-label', `Edit ${sketch.title}`);
      this.host.listen(edit, 'click', () => void this.openTheSketchToEdit(sketch.id));

      const write = this.host.doc.createElement('button');
      write.type = 'button';
      write.textContent = 'Score';
      write.title = 'Write this sketch down as a score';
      write.setAttribute('aria-label', `Write ${sketch.title} down as a score`);
      this.host.listen(write, 'click', () => void this.host.writtenDown.writeDownTheSketch(sketch.id, this.host.el.sheetScores));

      const save = this.host.doc.createElement('button');
      save.type = 'button';
      save.textContent = 'MIDI';
      save.title = 'Save this sketch as a MIDI file';
      this.host.listen(save, 'click', () => {
        this.host.runtime.files.save(`${sketch.title}.mid`, thePlayingAsAFile(sketch, sketch.title), 'audio/midi');
      });

      const saveTheScore = this.host.doc.createElement('button');
      saveTheScore.type = 'button';
      saveTheScore.textContent = 'MusicXML';
      saveTheScore.title = 'Save this sketch as a MusicXML file, as its score is written';
      this.host.listen(saveTheScore, 'click', () => void this.saveTheSketchAsMusicXml(sketch.id));

      // Its earlier versions, in a sheet of their own; dimmed, and saying
      // when one is kept, while there are none.
      // An icon, not a word: on a phone the row's words leave its name no room.
      const kept = this.host.runtime.sketchVersions.of(sketch.id).length;
      const versions = anIconButton(this.host.doc, 
        VERSIONS_ICON,
        kept === 0
          ? "Earlier versions of this sketch. None yet: one is kept before it is edited, before the drive's copy is taken over it, and before a version is put back."
          : `Earlier versions of this sketch, kept on this device: ${String(kept)}`,
        `Earlier versions of ${sketch.title}`,
      );
      if (kept === 0) {
        versions.dataset['idle'] = 'true';
      }
      this.host.listen(versions, 'click', () => {
        this.host.sketchVersionsSheet.open(sketch.id);
      });

      const remove = this.host.doc.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Delete this sketch';
      remove.setAttribute('aria-label', `Delete ${sketch.title}`);
      this.host.listen(remove, 'click', () => {
        void this.host.sheets.askToTypeIt(`Delete ${sketch.title}?`).then((yes) => {
          if (yes) {
            this.host.runtime.sketches.remove(sketch.id);
            this.renderSketches();
            this.host.writtenDown.showThePencilBesideThePills();
          }
        });
      });

      row.append(name, edit, write, save, saveTheScore, versions, remove);
      this.host.el.sketchesList.append(row);
    }
    // The drive's list says which of its sketches are here.
    this.host.driveSyncing.showTheSketchesOnTheDrive();
  }

  /**
   * Saves a sketch as a MusicXML file: the score the Score button writes it
   * down as, so any program that reads notation opens the bars, the key and
   * the notes that page shows.
   */
  private async saveTheSketchAsMusicXml(id: string): Promise<void> {
    const sketch = this.host.runtime.sketches.find(id);
    if (sketch === null) {
      return;
    }
    try {
      const { exercise } = await this.host.writtenDown.theScoreOfThePlaying(sketch, sketch.title);
      this.host.runtime.files.save(
        `${sketch.title}.musicxml`,
        new TextEncoder().encode(this.host.runtime.serializer.serialize(exercise)),
        'application/vnd.recordare.musicxml+xml',
      );
    } catch (error) {
      reportToTheConsole(`Could not save ${sketch.title} as MusicXML.`, error);
      this.host.scorePage.sayInTheMiddle(`Could not save ${sketch.title} as MusicXML. ${whyAScoreWasRefused(error)}`);
    }
  }

  /**
   * Opens a sketch in the editor, where a sketch is worked on, over it
   * written down: the page under the editor is the sketch, so shutting the
   * editor shows it as it was changed there - its sections named, its notes
   * moved. Over another score's page, what was changed showed nowhere until
   * the sketch was written down by hand. One with no notes has nothing to
   * write down, and opens over the page as it is.
   */
  async openTheSketchToEdit(id: string): Promise<void> {
    if ((this.host.runtime.sketches.find(id)?.noteCount ?? 0) > 0) {
      await this.host.writtenDown.writeDownTheSketch(id, this.host.el.sheetScores);
    }
    this.host.sketchShown.showTheSketch(id);
  }

  /** Puts a field in place of the name of the sketch on the drawing, its name in it to write over. */
  private beginRenamingTheSketch(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    if (sketch === undefined || this.sketchBeingRenamed !== null) {
      return;
    }
    this.sketchBeingRenamed = sketch.id;
    this.host.el.rollRename.value = this.host.drawingShown.theOtherRollShowing?.what ?? '';
    this.host.el.rollTitle.hidden = true;
    this.host.el.rollRename.hidden = false;
    this.host.el.rollRename.focus();
    this.host.el.rollRename.select();
  }

  /**
   * Puts the name back in place of the field, kept where it was asked to be
   * and says something; a name of nothing is no name, and the old one stays.
   * The sketch is the one the field was opened for, though the viewer has
   * been shut since.
   */
  private endRenamingTheSketch(keep: boolean): void {
    const id = this.sketchBeingRenamed;
    if (id === null) {
      return;
    }
    // Said first: hiding the field takes the focus from it, which ends it again.
    this.sketchBeingRenamed = null;
    this.host.el.rollRename.hidden = true;
    this.host.el.rollTitle.hidden = false;
    const title = this.host.el.rollRename.value.trim();
    if (!keep || title === '') {
      return;
    }
    const renamed = this.host.runtime.sketches.rename(id, title);
    const showing = this.host.drawingShown.theOtherRollShowing;
    if (renamed === null) {
      return;
    }
    if (showing?.sketch?.id === id) {
      this.host.drawingShown.theOtherRollShowing = { ...showing, what: renamed.title };
      this.host.el.rollTitle.textContent = renamed.title;
    }
  }

  /**
   * Begins a sketch of a recording, a copy of it in its bars or the assumed
   * ones, and opens it to be edited. The recording is left as it was played.
   */
  beginASketchOf(id: string): StoredSketch | null {
    const take = this.host.runtime.takes.find(id);
    if (take === null) {
      return null;
    }
    const sketch = this.host.runtime.sketches.begin(
      take,
      `Sketch of a take, ${theDayItWas(take.savedAtMs)}`,
      Date.now(),
      undefined,
      this.host.runtime.controller.settings.yourName,
    );
    this.renderSketches();
    this.host.sketchShown.showTheSketch(sketch.id);
    return sketch;
  }

  /** Begins a sketch of the score open now, and opens it to be edited. */
  beginASketchOfTheScore(): void {
    const timeline = this.host.runtime.controller.currentTimeline;
    const exercise = timeline?.exercise ?? null;
    if (timeline === null || exercise === null) {
      return;
    }
    // Begun in the key the score's music begins in, which its chords are read in.
    const [key] = theKeysOfTheScore(exercise, timeline);
    const sketch = this.host.runtime.sketches.begin(
      theSketchOfTheScore(exercise, timeline),
      `Sketch of ${exercise.title || 'the score'}`,
      Date.now(),
      key === undefined ? { fifths: exercise.key.fifths, mode: exercise.key.mode } : aKeyInTheScale(key.fifths, key.scale),
      // Whoever wrote the score, and not whoever is sketching it.
      exercise.composer,
    );
    this.renderSketches();
    this.host.sketchShown.showTheSketch(sketch.id);
  }

  /** Listens to a sketch begun, and to a name being written over the drawing. */
  listen(): void {
    this.host.listen(this.host.el.rollTitle, 'click', () => {
      this.beginRenamingTheSketch();
    });

    this.host.listen(this.host.el.rollRename, 'keydown', (event) => {
      const key = (event as KeyboardEvent).key;
      if (key === 'Enter' || key === 'Escape') {
        // Escape leaves the name, and not the sheet as well.
        event.preventDefault();
        event.stopPropagation();
        this.endRenamingTheSketch(key === 'Enter');
      }
    });

    this.host.listen(this.host.el.rollRename, 'blur', () => {
      this.endRenamingTheSketch(true);
    });

    this.host.listen(this.host.el.sketchesNew, 'click', () => {
      const now = Date.now();
      const sketch = this.host.runtime.sketches.begin(
        { events: [], beats: [] },
        `Sketch, ${theDayItWas(now)}`,
        now,
        undefined,
        this.host.runtime.controller.settings.yourName,
      );
      this.renderSketches();
      this.host.sketchShown.showTheSketch(sketch.id);
    });
  }
}
