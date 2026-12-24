import { nameOfThePitchClass } from '../domain/harmony/chordName.js';
import { CHORD_SIZES, theChordsHaving, type ChordFound, type ChordSize } from '../domain/harmony/chordsHaving.js';
import { eachKeyOnce, sameKeys } from '../domain/harmony/chordsOfTheKey.js';
import { theScaleOfTheKey, type SketchKey } from '../application/SketchLibrary.js';
import { A_CHORD_TAPPED_SOUNDS_MS, theUsualLoudness } from './chordsBeside.js';
import type { AppView } from './AppView.js';

/**
 * What the list of all chords asks of the view: the sketch it is read
 * beside, for how loud its chords are heard, and the drawer it is in.
 */
export type TheViewOfTheFinder = Pick<
  AppView,
  'chordsBeside' | 'doc' | 'el' | 'listen' | 'runtime' | 'theOtherRollShowing' | 'theSketchAsDrawn'
>;

/**
 * The list of all the chords there are, in the drawer in place of the key's:
 * narrowed to those that have every note chosen on the drawing (see
 * `theChordsHaving`), and to one size.
 *
 * A chord pressed is heard and marked, to be kept with the drawer's keep
 * button, and nothing is written. Written, it would become the notes chosen,
 * and the list would be narrowed to itself by the first chord tried.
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

  constructor(host: TheViewOfTheFinder) {
    this.host = host;
  }

  /**
   * Shows the list or puts it away, for a key and the notes chosen. Its
   * buttons are built again only when what it lists changes, so a press on
   * one is not lost from under a finger by the mark it leaves.
   */
  showTheChordsFound(key: SketchKey, chosen: readonly number[]): void {
    const { chordFinder, chordFinderList, chordFinderOpen, chordFinderSays, chordFinderSizes, rollChordsOfTheKey } = this.host.el;
    chordFinderOpen.setAttribute('aria-pressed', String(this.open));
    chordFinderOpen.title = this.open ? 'Back to the chords of the key' : 'All chords, narrowed to those that have the chosen notes';
    chordFinderOpen.setAttribute('aria-label', chordFinderOpen.title);
    chordFinder.hidden = !this.open;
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
    const sketch = this.host.theOtherRollShowing?.sketch;
    const velocity = theUsualLoudness((sketch === undefined ? null : this.host.theSketchAsDrawn(sketch.id))?.events ?? []);
    this.chordMarked = chord;
    this.host.chordsBeside.soundTheChordTapped(
      chord.midis.map((midi) => ({ midi, velocity })),
      A_CHORD_TAPPED_SOUNDS_MS,
      this.host.runtime.pitchPlayer,
    );
    this.host.chordsBeside.showTheChordsOfTheKey();
  }

  /** Listens to the button that opens the list, its sizes, and its chords. */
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
