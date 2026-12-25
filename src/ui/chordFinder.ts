import { nameOfThePitchClass } from '../domain/harmony/chordName.js';
import { CHORD_SIZES, theChordsHaving, type ChordFound, type ChordSize } from '../domain/harmony/chordsHaving.js';
import { eachKeyOnce, sameKeys } from '../domain/harmony/chordsOfTheKey.js';
import { theScaleOfTheKey, type SketchKey } from '../application/SketchLibrary.js';
import { takeWithAChordUnder, theChordLoweredUnder, type ChordPut } from '../application/session/chordUnder.js';
import { A_CHORD_TAPPED_SOUNDS_MS, theUsualLoudness } from './chordsBeside.js';
import { sayWhetherIdle } from './dom.js';
import { LOWEST_KEY } from './replayKeys.js';
import { asItWas, theLoudnessWrittenAt } from './sketchEditing.js';
import type { AppView } from './AppView.js';

/**
 * What the list of all chords asks of the view: the sketch it is read
 * beside, which its chords are heard as loud as and are written into, and
 * the drawer it is in.
 */
export type TheViewOfTheFinder = Pick<
  AppView,
  'chordsBeside' | 'doc' | 'drawingShown' | 'el' | 'listen' | 'runtime' | 'sketchShown'
>;

/**
 * The list of all the chords there are, in the drawer in place of the key's:
 * narrowed to those that have every note chosen on the drawing (see
 * `theChordsHaving`), and to one size.
 *
 * A chord pressed is heard and marked, and nothing is written. The one marked
 * is kept with the drawer's keep button, or written under the notes chosen
 * with a button of its own - which leaves those notes the ones chosen, where
 * a chord written from the drawer is chosen itself: the list would be
 * narrowed to the first chord tried.
 */
export class ChordFinder {
  private readonly host: TheViewOfTheFinder;
  /** Whether the list is open: kept from one sketch to the next, as the drawer it is in is. */
  open = false;
  /** The size the list is narrowed to, or none. */
  private size: ChordSize | null = null;
  /** The chords in the list as it was last drawn, in its order. */
  private found: readonly ChordFound[] = [];
  /** The chord of the list last pressed, for as long as it is in the list. */
  chordMarked: ChordFound | null = null;
  /**
   * The chords written from the list into each sketch, by its id, so that
   * another written under the same notes takes the place of the one there
   * (see `takeWithAChordUnder`). One undone stays among them: a redo, or the
   * undo of what replaced it, brings it back.
   */
  private readonly chordsPut = new Map<string, readonly ChordPut[]>();

  constructor(host: TheViewOfTheFinder) {
    this.host = host;
  }

  /**
   * Shows the list or puts it away, for a key and the notes chosen. Its
   * buttons are built again only when what it lists changes, so a press on
   * one is not lost from under a finger by the mark it leaves.
   */
  showTheChordsFound(key: SketchKey, chosen: readonly number[]): void {
    const { chordFinder, chordFinderList, chordFinderOpen, chordFinderSays, chordFinderSizes, chordFinderWrite, rollChordsOfTheKey } =
      this.host.el;
    chordFinderOpen.setAttribute('aria-pressed', String(this.open));
    chordFinderOpen.title = this.open ? 'Back to the chords of the key' : 'All chords, narrowed to those that have the chosen notes';
    chordFinderOpen.setAttribute('aria-label', chordFinderOpen.title);
    chordFinder.hidden = !this.open;
    // A chord of the key is written by pressing it.
    chordFinderWrite.hidden = !this.open;
    rollChordsOfTheKey.hidden = this.open;
    if (!this.open) {
      return;
    }
    const { fifths } = key;
    const scale = theScaleOfTheKey(key);
    const asked = [...new Set(eachKeyOnce(chosen).map((midi) => nameOfThePitchClass(midi, fifths)))];
    const shows = `${String(fifths)}:${scale} ${this.size ?? 'all'} ${asked.join(' ')}`;
    if (chordFinderList.dataset['shows'] !== shows) {
      chordFinderList.dataset['shows'] = shows;
      this.found = theChordsHaving(chosen, { fifths, scale }, this.size);
      const marked = this.chordMarked;
      this.chordMarked = marked === null ? null : (this.found.find(({ midis }) => sameKeys(midis, marked.midis)) ?? null);
      chordFinderList.replaceChildren(...this.found.map((chord, at) => this.aButtonFor(chord, at)));
      // Another list is read from its top.
      chordFinderList.scrollTop = 0;
    }
    for (const button of chordFinderSizes) {
      button.setAttribute('aria-pressed', String((button.dataset['size'] ?? '') === (this.size ?? '')));
    }
    const kept = this.host.runtime.sketches.keptChords();
    chordFinderList.querySelectorAll<HTMLElement>('[data-found]').forEach((button, at) => {
      const chord = this.found[at];
      button.setAttribute('aria-pressed', String(chord !== undefined && chord === this.chordMarked));
      button.classList.toggle('roll-chords__chord--kept', chord !== undefined && kept.some((each) => sameKeys(each, chord.midis)));
    });
    chordFinderSays.textContent = this.whatTheListSays(asked);
    const writing = this.whatWritingWouldDo(chosen);
    sayWhetherIdle(chordFinderWrite, writing.says, writing.idle);
  }

  /**
   * What the write button would do, or why nothing. Not whether the chord is
   * there already, which takes reading the whole sketch, and this is asked
   * at every note chosen: pressed then, it only sounds.
   */
  private whatWritingWouldDo(chosen: readonly number[]): { readonly says: string; readonly idle: boolean } {
    if (this.chordMarked === null) {
      return { says: 'Write a chord of the list under the chosen notes. Press one first.', idle: true };
    }
    const { name, midis } = this.chordMarked;
    if (chosen.length === 0) {
      return { says: `Write ${name} under the chosen notes. Choose the notes first.`, idle: true };
    }
    return theChordLoweredUnder(midis, chosen.map((midi) => ({ midi })), LOWEST_KEY) === null
      ? { says: `Write ${name} under the chosen notes. They are too low for it: choose higher ones.`, idle: true }
      : { says: `Write ${name} under the chosen notes, for as long as they last`, idle: false };
  }

  /** The line over the list: the notes of the chord marked, or what the list is narrowed to, and what to do where it is empty. */
  private whatTheListSays(asked: readonly string[]): string {
    if (this.chordMarked !== null) {
      return `${this.chordMarked.name}: ${this.chordMarked.notes.join(' ')}`;
    }
    if (asked.length === 0) {
      return 'Choose notes to see only the chords that have them.';
    }
    if (this.found.length > 0) {
      return `With ${asked.join(' ')}`;
    }
    return this.size === null
      ? `No chord has ${asked.join(' ')} together. Choose fewer notes.`
      : `None of this size has ${asked.join(' ')} together. Choose fewer notes, or All.`;
  }

  private aButtonFor(chord: ChordFound, at: number): HTMLButtonElement {
    const button = this.host.doc.createElement('button');
    button.type = 'button';
    button.className = 'button roll-chords__chord chord-finder__chord';
    button.dataset['found'] = String(at);
    button.dataset['ofTheKey'] = String(chord.ofTheKey);
    button.title = `Hear ${chord.name} (${chord.numeral}${chord.ofTheKey ? '' : ', outside the key'}): ${chord.notes.join(' ')}`;
    button.setAttribute('aria-label', button.title);
    const name = this.host.doc.createElement('span');
    name.className = 'roll-chords__name';
    name.textContent = chord.name;
    const under = this.host.doc.createElement('span');
    under.className = 'roll-chords__numeral';
    under.textContent = chord.numeral;
    button.append(name, under);
    return button;
  }

  /**
   * Marks a chord of the list and sounds it, as loud as the sketch is on the
   * whole. Heard whether or not editing sounds, as a scale asked for is: it
   * is nothing done to the notes.
   */
  private hearTheChord(chord: ChordFound): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const velocity = theUsualLoudness((sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id))?.events ?? []);
    this.chordMarked = chord;
    this.host.chordsBeside.soundTheChordTapped(
      chord.midis.map((midi) => ({ midi, velocity })),
      A_CHORD_TAPPED_SOUNDS_MS,
      this.host.runtime.pitchPlayer,
    );
    this.host.chordsBeside.showTheChordsOfTheKey();
  }

  /**
   * Writes the chord marked under the notes chosen (see
   * `takeWithAChordUnder`): one change, put back as one. The notes stay the
   * ones chosen and the cursor where it is, so another can be tried in its
   * place at once. Heard where it was written, as any note written is - and
   * where it is there already, only heard.
   */
  private writeTheChordMarked(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (sketch === undefined || stored === null || this.chordMarked === null) {
      return;
    }
    const putBefore = this.chordsPut.get(sketch.id) ?? [];
    const under = takeWithAChordUnder(stored.events, {
      notes: sketch.chosen,
      midis: this.chordMarked.midis,
      putBefore,
      lowestKey: LOWEST_KEY,
      loudnessAt: (atMs) => theLoudnessWrittenAt(stored.events, atMs),
    });
    if (under === null) {
      return;
    }
    if (under.events !== null) {
      this.chordsPut.set(sketch.id, [...putBefore, under.put]);
      this.host.sketchShown.changeTheSketchShowing(under.events, [...sketch.before, asItWas(stored, sketch.chosen)], sketch.chosen);
    }
    this.host.chordsBeside.soundTheChordTapped(
      under.midis.map((midi) => ({ midi, velocity: under.velocity })),
      under.lengthMs,
    );
  }

  /** Listens to the button that opens the list, its sizes, its chords, and the button that writes one. */
  listenToTheFinder(): void {
    this.host.listen(this.host.el.chordFinderOpen, 'click', () => {
      this.open = !this.open;
      this.host.chordsBeside.showTheChordsOfTheKey();
    });
    for (const button of this.host.el.chordFinderSizes) {
      this.host.listen(button, 'click', () => {
        this.size = CHORD_SIZES.find((each) => each === button.dataset['size']) ?? null;
        this.host.chordsBeside.showTheChordsOfTheKey();
      });
    }
    this.host.listen(this.host.el.chordFinderWrite, 'click', () => {
      this.writeTheChordMarked();
    });
    // On the click and not the press: a finger going down on the list is as
    // often the start of scrolling it.
    this.host.listen(this.host.el.chordFinderList, 'click', (event) => {
      const button = (event.target as Element | null)?.closest<HTMLElement>('[data-found]');
      const chord = this.found[Number(button?.dataset['found'] ?? Number.NaN)];
      if (chord !== undefined) {
        this.hearTheChord(chord);
      }
    });
  }
}
