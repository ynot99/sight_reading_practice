import { tapsWith, tempoOfTaps } from '../application/tapTempo.js';
import { TimeSignature } from '../domain/model/TimeSignature.js';
import { Duration } from '../domain/model/Duration.js';
import { DYNAMIC_LEVELS, type DynamicLevel } from '../domain/model/Exercise.js';
import { SCALE_NAMES, theSignatureOfTheScale, theTonicPitchClass, SCALES } from '../domain/harmony/scales.js';
import {
  takeWithTheKeyFrom,
  theBeatOfTheClickAt,
  theKeyOfTheMusicAt,
  theClickInAnotherMetre,
  takeWithTheDynamicFrom,
  takeWithTheDynamicHeldTo,
  thePlayingWithABarInserted,
  theDynamicAt,
  theDynamicsHeldIn,
  theDynamicsOf,
  theSectionAt,
  takeWithTheSectionAt,
  thePlayingAtAnotherPace,
  type KeyOfTheMusic,
  type MidiFileEvent,
} from '../domain/midi/MidiFile.js';
import { aKeyInTheScale } from '../application/SketchLibrary.js';
import { asItWas } from './sketchEditing.js';
import { sayWhetherIdle, fillSelect } from './dom.js';
import {
  rollBeganAtMs,
  thePlayingWithABarTakenOut,
  theClipboardTextOfTheChange,
  type ChangeCopied,
} from '../application/session/RunRoll.js';
import { sayTheKeyIn } from './keyInTheLists.js';
import type { AppView } from './AppView.js';
import { DYNAMICS_OFFERED, FASTEST_SKETCH_BPM, SKETCH_METRES, SLOWEST_SKETCH_BPM } from './sketchChoices.js';

/**
 * How the dynamic a beat is in is come to: another at once, another
 * gradually, or the one before held as far as the beat, for the next to be
 * reached gradually from there. A beat only in the one before says at once.
 */
type HowTheDynamicIsReached = 'at once' | 'gradually' | 'held';

/**
 * The dynamic marked on a moment and how it is reached, as a change copied
 * says it: none where the moment is only in the one before it.
 */
function theDynamicMarkedAt(events: readonly MidiFileEvent[], atMs: number): Pick<ChangeCopied, 'dynamic' | 'gradually' | 'held'> {
  const here = theDynamicAt(events, atMs);
  const reached = howTheDynamicIsReachedAt(events, atMs);
  if (reached === 'held') {
    return { held: true };
  }
  if (here === null || here === theDynamicAt(events, atMs - 1)) {
    return {};
  }
  return { dynamic: here, ...(reached === 'gradually' ? { gradually: true } : {}) };
}

/** How the dynamic at a moment is come to, by what is marked on it. */
function howTheDynamicIsReachedAt(events: readonly MidiFileEvent[], atMs: number): HowTheDynamicIsReached {
  const marked = theDynamicsOf(events).find((dynamic) => Math.abs(dynamic.atMs - atMs) < 1);
  if (marked !== undefined) {
    return marked.gradually === true ? 'gradually' : 'at once';
  }
  return theDynamicsHeldIn(events).some((held) => Math.abs(held.atMs - atMs) < 1) ? 'held' : 'at once';
}

/** Where a beat is, as a change on it is named: "bar 3", or "bar 3, beat 2" inside the bar. */
function thePlaceOfTheBeat(beat: { readonly bar: number; readonly beat: number }): string {
  return beat.beat === 0 ? `bar ${String(beat.bar)}` : `bar ${String(beat.bar)}, beat ${String(beat.beat + 1)}`;
}

/**
 * What the flags and the sheet of a beat ask of the view: the sketch shown
 * and changing it, the head, the drawing and its sheets, what is copied
 * here, and the chosen notes and their chord said again.
 */
export type TheViewOfTheChanges = Pick<
  AppView,
  | 'chordsBeside'
  | 'chosenNotes'
  | 'doc'
  | 'drawing'
  | 'drawingShown'
  | 'el'
  | 'listen'
  | 'musicDrawn'
  | 'rollPlayback'
  | 'runtime'
  | 'sheets'
  | 'sketchEditing'
  | 'sketchShown'
>;

/**
 * The changes at a beat of a sketch: the flags over the ruler where its
 * key, metre, pace, dynamic or section changes - chosen, copied, cut,
 * pasted and taken away - and the sheet that asks what the music is to
 * change to from a beat, which also puts in a bar and takes one out.
 *
 * Its own state is the beat asked about and what it is in, and the flag
 * chosen; the sketch, its drawing and the head stay the view's, asked of
 * it through `TheViewOfTheChanges`.
 */
export class ChangesAtABeat {
  private readonly host: TheViewOfTheChanges;
  /** The beat a change is being asked about, while the sheet asking is open. */
  beatAskedAbout: ReturnType<typeof theBeatOfTheClickAt> = null;
  /** And the key that beat is in, and the one the beat before it is in - none before the first. */
  private keyAskedAbout: { readonly here: KeyOfTheMusic; readonly before: KeyOfTheMusic | null } | null = null;
  /** The name of the section beginning on the beat asked about in the sheet, or nothing. */
  private sectionAskedAbout = '';
  /** And the dynamic that beat is marked in, and the one the beat before it is: none where none is marked yet. */
  private dynamicAskedAbout: {
    readonly here: DynamicLevel | null;
    readonly before: DynamicLevel | null;
    readonly reached: HowTheDynamicIsReached;
  } | null = null;
  /** The flag over the ruler chosen to be changed or taken away, by its moment on the run's own clock, or none. */
  markChosenAtMs: number | null = null;
  /** The moments the pace of a bar was tapped at in the sheet that asks for it, the latest few. */
  private paceTapped: readonly number[] = [];

  constructor(host: TheViewOfTheChanges) {
    this.host = host;
  }

  /** The key the sheet's two lists say: the tonic chosen in the scale chosen - as the bar is spelt, where it is the bar's own. */
  theKeyAskedFor(): KeyOfTheMusic {
    const scale = SCALE_NAMES.find((each) => each === this.host.el.rollMarkScale.value) ?? 'major';
    const tonic = Number(this.host.el.rollMarkKey.value);
    const here = this.keyAskedAbout?.here;
    return here !== undefined && here.scale === scale && theTonicPitchClass(here.fifths, here.scale) === tonic
      ? here
      : { fifths: theSignatureOfTheScale(tonic, scale), scale };
  }

  /**
   * Asks what the music is to change to from the beat the cursor is on or
   * after: its key, metre and pace, as they are there now, in a sheet over
   * the drawing; and offers to take a change away where one is on that beat.
   */
  askForAChangeAtTheHead(): void {
    const roll = this.host.drawingShown.theRoll();
    if (roll !== null && this.askAboutTheBeatAt(this.host.rollPlayback.headIsAtMs() + rollBeganAtMs(roll))) {
      this.host.sheets.showTheSheet(this.host.el.sheetRollMark);
    }
  }

  /**
   * Sets the sheet to the beat a moment is on or after, on the run's own
   * clock: its key, metre and pace, and whether a change is on it. Says
   * whether there is such a beat to ask about. A metre begins a bar, so
   * chosen on a later beat it is counted from its bar's first, which the
   * dimmed list says.
   */
  private askAboutTheBeatAt(atMs: number): boolean {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const stored = showing?.sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(showing.sketch.id);
    if (showing === null || stored === null) {
      return false;
    }
    const bar = theBeatOfTheClickAt(stored.events, stored.beats, atMs);
    if (bar === null) {
      return false;
    }
    this.beatAskedAbout = bar;
    const begunIn = this.host.musicDrawn.theKeyTheSketchBeginsIn(stored);
    const keyHere = theKeyOfTheMusicAt(stored.events, begunIn, bar.atMs);
    // Just before the beat: what the beat before it is in.
    const keyBefore = bar.before === null ? null : theKeyOfTheMusicAt(stored.events, begunIn, bar.atMs - 1);
    this.keyAskedAbout = { here: keyHere, before: keyBefore };
    sayTheKeyIn(this.host.el.rollMarkKey, this.host.el.rollMarkScale, keyHere);
    const dynamicHere = theDynamicAt(stored.events, bar.atMs);
    const dynamicBefore = theDynamicAt(stored.events, bar.atMs - 1);
    const reached = howTheDynamicIsReachedAt(stored.events, bar.atMs);
    this.dynamicAskedAbout = { here: dynamicHere, before: dynamicBefore, reached };
    this.host.el.rollMarkDynamic.value = dynamicHere ?? '';
    this.sectionAskedAbout = theSectionAt(stored.events, bar.atMs);
    this.host.el.rollMarkSection.value = this.sectionAskedAbout;
    this.offerHowTheDynamicIsReached(reached);
    const metre = `${String(bar.metre.beatsInBar)}/${String(bar.metre.beatType)}`;
    // A metre the list does not offer, as a score may be in, is offered as it is.
    if (![...this.host.el.rollMarkMetre.options].some((option) => option.value === metre)) {
      this.host.el.rollMarkMetre.append(new Option(metre, metre));
    }
    this.host.el.rollMarkMetre.value = metre;
    this.host.el.rollMarkTempo.value = String(bar.crotchetsPerMinute);
    const changesHere =
      bar.before !== null &&
      keyBefore !== null &&
      (keyBefore.fifths !== keyHere.fifths ||
        keyBefore.scale !== keyHere.scale ||
        bar.before.crotchetsPerMinute !== bar.crotchetsPerMinute ||
        bar.before.metre.beatsInBar !== bar.metre.beatsInBar ||
        bar.before.metre.beatType !== bar.metre.beatType);
    const inside = bar.beat > 0;
    sayWhetherIdle(
      this.host.el.rollMarkMetre,
      inside ? `A metre begins a bar: chosen here, it changes from the start of bar ${String(bar.bar)}` : 'Time signature',
      inside,
    );
    // A score writes a key's signature at a bar line, so one changed inside a bar is printed from the next.
    this.host.el.rollMarkTitle.textContent = inside
      ? `From ${thePlaceOfTheBeat(bar)}, until the next change. The score shows a key changed here from the next bar.`
      : `From ${thePlaceOfTheBeat(bar)}, until the next change`;
    // A dynamic is marked on any beat, the first too, which has nothing else to give back.
    this.host.el.rollMarkRemove.hidden =
      !changesHere && dynamicHere === dynamicBefore && reached !== 'held' && this.sectionAskedAbout === '';
    // A sketch begins at the bar its first note is in, so a bar put before that one is not kept.
    sayWhetherIdle(
      this.host.el.rollMarkInsert,
      bar.bar === 1
        ? 'A sketch begins at the bar its first note is in: there is no bar before it to put an empty one after'
        : `Insert an empty bar before bar ${String(bar.bar)}, moving everything from it on by a bar`,
      bar.bar === 1,
    );
    // Its notes all in this bar, a sketch would be left with none.
    const leavesNone = thePlayingWithABarTakenOut(stored.events, stored.beats, bar.atMs) === null;
    sayWhetherIdle(
      this.host.el.rollMarkDeleteBar,
      leavesNone
        ? 'Every note of the sketch is in this bar: deleting it would leave none'
        : `Delete bar ${String(bar.bar)} and everything in it, moving everything after it back by a bar`,
      leavesNone,
    );
    return true;
  }

  /**
   * Puts an empty bar in before the bar of the beat asked about, in its
   * metre and at its pace, and moves everything from it on by as long:
   * one change, put back as one. None before the first.
   */
  insertABarBeforeTheBeatAsked(): void {
    const bar = this.beatAskedAbout;
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    this.host.el.sheetRollMark.hidden = true;
    this.beatAskedAbout = null;
    this.keyAskedAbout = null;
    this.dynamicAskedAbout = null;
    if (bar === null || bar.bar === 1 || sketch === undefined || stored === null) {
      return;
    }
    const inserted = thePlayingWithABarInserted(stored.events, stored.beats, bar.atMs);
    this.host.sketchShown.changeTheSketchShowing(
      inserted.events,
      [...sketch.before, asItWas(stored, sketch.chosen)],
      this.host.sketchShown.theChosenMovedWith(stored.events, inserted.events, sketch.chosen),
      inserted.beats,
    );
  }

  /**
   * Takes the bar of the beat asked about out of the sketch, everything in
   * it with it, and moves everything after it back by as long: one change,
   * put back as one. None where it would leave no note.
   */
  deleteTheBarOfTheBeatAsked(): void {
    const bar = this.beatAskedAbout;
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    this.host.el.sheetRollMark.hidden = true;
    this.beatAskedAbout = null;
    this.keyAskedAbout = null;
    this.dynamicAskedAbout = null;
    const taken = bar === null || stored === null ? null : thePlayingWithABarTakenOut(stored.events, stored.beats, bar.atMs);
    if (taken === null || sketch === undefined || stored === null) {
      return;
    }
    this.host.sketchShown.changeTheSketchShowing(
      taken.events,
      [...sketch.before, asItWas(stored, sketch.chosen)],
      this.host.sketchShown.theChosenMovedWith(stored.events, taken.events, sketch.chosen),
      taken.beats,
    );
  }

  /**
   * Offers the ways the dynamic chosen can be reached, the one said chosen
   * where it is among them: another than the one before, at once or gradually
   * from it; the same, which the music is in already, held to the beat or
   * not. Dimmed where there is nothing to choose: no dynamic before the beat,
   * or none asked for.
   */
  private offerHowTheDynamicIsReached(reached: HowTheDynamicIsReached): void {
    const before = this.dynamicAskedAbout?.before ?? null;
    const chosen = this.theDynamicAskedFor();
    const already = before !== null && chosen === before;
    const ways: { value: HowTheDynamicIsReached; label: string }[] = already
      ? [{ value: 'at once', label: 'already' }, { value: 'held', label: 'held to here' }]
      : [{ value: 'at once', label: 'at once' }, { value: 'gradually', label: 'gradually' }];
    fillSelect(this.host.el.rollMarkReached, ways, ways.some((way) => way.value === reached) ? reached : 'at once');
    const why =
      before === null
        ? 'Nothing is marked before this beat to come from gradually: the dynamic is reached at once'
        : already
          ? `The music is in ${before} already. Held to here, it stays ${before} as far as this beat, and the next dynamic, if reached gradually, is reached from here`
          : chosen === null
            ? `With none marked here, the music stays in ${before}`
            : `Whether ${chosen} is reached at once here, or gradually from ${before}`;
    sayWhetherIdle(this.host.el.rollMarkReached, why, before === null || chosen === null);
  }

  /** How the sheet says the dynamic is reached. */
  private howTheDynamicIsAskedFor(): HowTheDynamicIsReached {
    const said = this.host.el.rollMarkReached.value;
    return said === 'gradually' || said === 'held' ? said : 'at once';
  }

  /** The dynamic the sheet's list says, or none. */
  theDynamicAskedFor(): DynamicLevel | null {
    return DYNAMIC_LEVELS.find((level) => level === this.host.el.rollMarkDynamic.value) ?? null;
  }

  /** The beat asked about given back what the beat before it is in: its changes taken away. */
  takeTheChangeAway(): void {
    const bar = this.beatAskedAbout;
    const before = bar?.before;
    const keyBefore = this.keyAskedAbout?.before;
    const keyHere = this.keyAskedAbout?.here;
    if (bar === null || keyHere === undefined) {
      return;
    }
    // The dynamic of the beat before, or none - the first beat has nothing
    // else to give back, and keeps its own key, metre and pace.
    const dynamicBefore = this.dynamicAskedAbout?.before ?? null;
    // And no section begun here any more.
    if (before !== null && before !== undefined && keyBefore !== null && keyBefore !== undefined) {
      this.changeFromTheBeatAsked(
        `${String(before.metre.beatsInBar)}/${String(before.metre.beatType)}`,
        before.crotchetsPerMinute,
        keyBefore,
        dynamicBefore,
        'at once',
        '',
      );
    } else {
      this.changeFromTheBeatAsked(
        `${String(bar.metre.beatsInBar)}/${String(bar.metre.beatType)}`,
        bar.crotchetsPerMinute,
        keyHere,
        dynamicBefore,
        'at once',
        '',
      );
    }
  }

  /**
   * Answers a tap on a flag over the ruler, or on a button under the chosen
   * one; says whether the tap was one. A flag tapped puts the cursor on its
   * beat; while the sketch is edited it is chosen, and tapped again once
   * chosen it is asked about in the sheet. Under the chosen flag, the pencil
   * asks about it and the bin takes it away.
   */
  answerTheFlags(event: Event): boolean {
    const target = event.target instanceof Element ? event.target : null;
    const scene = this.host.drawing.drawnScene;
    const roll = this.host.drawingShown.theRoll();
    if (target === null || scene === null || roll === null || target.closest('.roll__marks') === null) {
      return false;
    }
    const origin = rollBeganAtMs(roll);
    if (target.closest('.roll__mark-change') !== null && this.markChosenAtMs !== null) {
      if (this.askAboutTheBeatAt(this.markChosenAtMs)) {
        this.host.sheets.showTheSheet(this.host.el.sheetRollMark);
      }
      return true;
    }
    if (target.closest('.roll__mark-delete') !== null && this.markChosenAtMs !== null) {
      this.takeTheMarkAway(this.markChosenAtMs);
      return true;
    }
    if (target.closest('.roll__mark-copy') !== null || target.closest('.roll__mark-cut') !== null) {
      this.copyTheMarkChosen(target.closest('.roll__mark-cut') !== null);
      return true;
    }
    const flag = target.closest<HTMLElement>('.roll__mark');
    const mark = flag === null ? undefined : scene.marks[Number(flag.dataset['mark'])];
    if (mark === undefined) {
      return true;
    }
    const atMs = mark.atMs + origin;
    this.host.rollPlayback.putTheHeadAt(mark.atMs);
    if (this.host.drawingShown.theOtherRollShowing?.sketch?.editing !== true) {
      return true;
    }
    if (this.markChosenAtMs !== null && Math.abs(this.markChosenAtMs - atMs) < 1) {
      if (this.askAboutTheBeatAt(atMs)) {
        this.host.sheets.showTheSheet(this.host.el.sheetRollMark);
      }
    } else {
      this.chooseTheMark(atMs);
    }
    return true;
  }

  /** Chooses the flag at a moment on the run's own clock, or lets go of the one chosen. */
  chooseTheMark(atMs: number | null): void {
    if (atMs === this.markChosenAtMs) {
      return;
    }
    this.markChosenAtMs = atMs;
    // One thing chosen at a time, so a copy, a cut or Delete is never a guess at which.
    if (atMs !== null && this.host.sketchEditing.theNotesChosen().length > 0) {
      this.host.sketchEditing.choose([]);
    }
    this.showTheMarkChosen();
  }

  /**
   * The chosen flag pressed, and the two buttons under it; the bin dimmed,
   * with the reason, over the first beat, whose key, metre and pace are the
   * sketch's own and only changed.
   */
  showTheMarkChosen(): void {
    const scene = this.host.drawing.drawnScene;
    const roll = this.host.drawingShown.theRoll();
    const marks = this.host.drawing.rollHeads?.marks;
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (marks === undefined || scene === null || roll === null) {
      return;
    }
    // Where each flag is, as its title says it: a bar, or a beat inside one.
    const placeOf = (atMs: number): string => {
      const beat = stored === null ? null : theBeatOfTheClickAt(stored.events, stored.beats, atMs);
      return beat === null ? '' : thePlaceOfTheBeat(beat);
    };
    const origin = rollBeganAtMs(roll);
    const chosenAt = this.markChosenAtMs;
    const chosen = chosenAt === null ? -1 : scene.marks.findIndex((mark) => Math.abs(mark.atMs + origin - chosenAt) < 1);
    if (chosen < 0 && chosenAt !== null) {
      // Taken away, or moved off: nothing is chosen any more.
      this.markChosenAtMs = null;
    }
    marks.querySelectorAll<HTMLElement>('.roll__mark').forEach((flag) => {
      flag.setAttribute('aria-pressed', String(Number(flag.dataset['mark']) === chosen));
      const mark = scene.marks[Number(flag.dataset['mark'])];
      const place = placeOf((mark?.atMs ?? 0) + origin);
      flag.title = `${place.charAt(0).toUpperCase()}${place.slice(1)}: ${mark?.says ?? ''}. Tap to choose it, and again to change it.`;
      flag.setAttribute('aria-label', flag.title);
    });
    const tools = marks.querySelector<HTMLElement>('.roll__mark-tools');
    const mark = scene.marks[chosen];
    if (tools === null) {
      return;
    }
    tools.hidden = mark === undefined;
    if (mark === undefined) {
      return;
    }
    tools.style.setProperty('--roll-at', (mark.atMs / 1000).toFixed(3));
    const place = placeOf(mark.atMs + origin);
    const change = tools.querySelector<HTMLButtonElement>('.roll__mark-change');
    const copy = tools.querySelector<HTMLButtonElement>('.roll__mark-copy');
    const cut = tools.querySelector<HTMLButtonElement>('.roll__mark-cut');
    const remove = tools.querySelector<HTMLButtonElement>('.roll__mark-delete');
    if (change !== null) {
      change.title = `Change what ${place} is in`;
      change.setAttribute('aria-label', change.title);
    }
    if (copy !== null) {
      sayWhetherIdle(copy, `Copy the change at ${place}, to paste where the cursor is`, false);
    }
    if (cut !== null) {
      sayWhetherIdle(
        cut,
        chosen === 0
          ? "Cut this change. The first bar's key, metre and pace are the sketch's own: copy them instead."
          : `Cut the change at ${place}, to paste where the cursor is`,
        chosen === 0,
      );
    }
    if (remove !== null) {
      sayWhetherIdle(
        remove,
        chosen === 0
          ? "Take this change away. The first bar's key, metre and pace are the sketch's own: change them instead."
          : `Take the change at ${place} away`,
        chosen === 0,
      );
    }
  }

  /**
   * Copies what the chosen flag changes to the clipboard, as text a paste
   * here can read back - into this sketch or another - and kept in the page
   * for the paste button; cutting, takes it away too. The first beat's are
   * the sketch's own, and are copied but never cut.
   */
  copyTheMarkChosen(cutting: boolean): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const atMs = this.markChosenAtMs;
    const beat = stored === null || atMs === null ? null : theBeatOfTheClickAt(stored.events, stored.beats, atMs);
    if (stored === null || atMs === null || beat === null) {
      return;
    }
    if (cutting && beat.before === null) {
      return;
    }
    const begunIn = this.host.musicDrawn.theKeyTheSketchBeginsIn(stored);
    const key = theKeyOfTheMusicAt(stored.events, begunIn, beat.atMs);
    const keyBefore = beat.before === null ? null : theKeyOfTheMusicAt(stored.events, begunIn, beat.atMs - 1);
    const before = beat.before;
    const change: ChangeCopied = {
      ...(keyBefore === null || keyBefore.fifths !== key.fifths || keyBefore.scale !== key.scale ? { key } : {}),
      ...(before === null || before.metre.beatsInBar !== beat.metre.beatsInBar || before.metre.beatType !== beat.metre.beatType
        ? { metre: beat.metre }
        : {}),
      ...(before === null || before.crotchetsPerMinute !== beat.crotchetsPerMinute ? { crotchetsPerMinute: beat.crotchetsPerMinute } : {}),
      ...theDynamicMarkedAt(stored.events, beat.atMs),
      ...(theSectionAt(stored.events, beat.atMs) === '' ? {} : { section: theSectionAt(stored.events, beat.atMs) }),
    };
    this.host.sketchShown.changeCopiedHere = change;
    this.host.sketchShown.notesCopiedHere = null;
    this.host.sketchShown.sayWhetherThereIsAnythingToPaste();
    // A page not served securely has no clipboard, and a cut there would only take away, as a cut of notes would.
    const clipboard = this.host.doc.defaultView?.navigator?.clipboard;
    if (clipboard === undefined) {
      return;
    }
    void clipboard.writeText(theClipboardTextOfTheChange(change)).catch(() => undefined);
    if (cutting) {
      this.takeTheMarkAway(atMs);
    }
  }

  /**
   * Changes the music from the beat the cursor is on or after to what a
   * change copied says, as the sheet would: what it does not say stays as it
   * is there. One change, put back as one; its flag chosen.
   */
  pasteTheChange(change: ChangeCopied): void {
    const roll = this.host.drawingShown.theRoll();
    if (roll === null || !this.askAboutTheBeatAt(this.host.rollPlayback.headIsAtMs() + rollBeganAtMs(roll))) {
      return;
    }
    const beat = this.beatAskedAbout;
    const keyHere = this.keyAskedAbout?.here;
    if (beat === null || keyHere === undefined) {
      return;
    }
    const metre = change.metre ?? beat.metre;
    this.changeFromTheBeatAsked(
      `${String(metre.beatsInBar)}/${String(metre.beatType)}`,
      change.crotchetsPerMinute ?? beat.crotchetsPerMinute,
      change.key ?? keyHere,
      // Held, it is the dynamic before that is, whichever it is there.
      change.dynamic ?? (change.held === true ? this.dynamicAskedAbout?.before : null) ?? this.dynamicAskedAbout?.here ?? null,
      change.held === true
        ? 'held'
        : change.dynamic === undefined
          ? (this.dynamicAskedAbout?.reached ?? 'at once')
          : change.gradually === true
            ? 'gradually'
            : 'at once',
      // A section where the change copied begins one; otherwise the one here stays.
      change.section ?? this.sectionAskedAbout,
    );
    this.chooseTheMark(beat.atMs);
  }

  /** Takes the changes at a flag away, its beat given back what the beat before it is in. The first has none before it, and keeps its own. */
  takeTheMarkAway(atMs: number): void {
    if (this.askAboutTheBeatAt(atMs)) {
      this.takeTheChangeAway();
    }
  }

  /**
   * Changes the key, the metre, the pace and the dynamic from the beat asked
   * about, as far as the next change of each: one change, put back as one. A
   * metre is counted from the first beat of the beat's bar. A pace past what
   * a metronome offers is held to it. No dynamic takes away the one marked
   * on the beat; one is reached gradually from the dynamic before it only
   * where there is one, and another, and held to the beat only where it is
   * the same.
   */
  changeFromTheBeatAsked(
    metre: string,
    crotchetsPerMinute: number,
    key: KeyOfTheMusic,
    dynamic: DynamicLevel | null,
    reached: HowTheDynamicIsReached,
    section: string,
  ): void {
    const bar = this.beatAskedAbout;
    const sectionHere = this.sectionAskedAbout;
    this.sectionAskedAbout = '';
    const keyHere = this.keyAskedAbout?.here ?? null;
    const dynamicHere = this.dynamicAskedAbout?.here ?? null;
    const dynamicBefore = this.dynamicAskedAbout?.before ?? null;
    const reachedHere = this.dynamicAskedAbout?.reached ?? 'at once';
    this.dynamicAskedAbout = null;
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const [beatsInBar, beatType] = metre.split('/').map(Number);
    this.host.el.sheetRollMark.hidden = true;
    this.beatAskedAbout = null;
    this.keyAskedAbout = null;
    if (bar === null || keyHere === null || sketch === undefined || stored === null || beatsInBar === undefined || beatType === undefined) {
      return;
    }
    const pace = Number.isFinite(crotchetsPerMinute) && crotchetsPerMinute > 0
      ? Math.min(FASTEST_SKETCH_BPM, Math.max(SLOWEST_SKETCH_BPM, Math.round(crotchetsPerMinute)))
      : bar.crotchetsPerMinute;
    const metreChanges = beatsInBar !== bar.metre.beatsInBar || beatType !== bar.metre.beatType;
    const paceChanges = pace !== bar.crotchetsPerMinute;
    const keyChanges = key.fifths !== keyHere.fifths || key.scale !== keyHere.scale;
    // Only the ways there are of reaching this one: see `offerHowTheDynamicIsReached`.
    const theOther = dynamic === dynamicBefore ? 'held' : 'gradually';
    const reachedSo = dynamic !== null && dynamicBefore !== null && reached === theOther ? reached : 'at once';
    const dynamicChanges = dynamic !== dynamicHere || reachedSo !== reachedHere;
    const sectionChanges = section.trim() !== sectionHere;
    if (!metreChanges && !paceChanges && !keyChanges && !dynamicChanges && !sectionChanges) {
      return;
    }
    // The first beat's key is the sketch's own, which the drawer's lists say;
    // any other beat's is a change among the notes, which moves with them.
    let events = stored.events;
    if (keyChanges && bar.before === null) {
      this.host.runtime.sketches.changeTheKey(sketch.id, aKeyInTheScale(key.fifths, key.scale));
      events = takeWithTheKeyFrom(events, key, bar.atMs, key);
    } else if (keyChanges) {
      events = takeWithTheKeyFrom(events, this.host.musicDrawn.theKeyTheSketchBeginsIn(stored), bar.atMs, key);
    }
    if (dynamicChanges) {
      events =
        reachedSo === 'held'
          ? takeWithTheDynamicHeldTo(events, bar.atMs)
          : takeWithTheDynamicFrom(events, bar.atMs, dynamic, reachedSo === 'gradually');
    }
    if (sectionChanges) {
      events = takeWithTheSectionAt(events, bar.atMs, section);
    }
    // The bar keeps its first beat whatever its metre, and its later beats where they fall, so the pace changes from the same place.
    const counted = metreChanges
      ? theClickInAnotherMetre(events, stored.beats, beatsInBar, beatType, bar.atMs)
      : stored.beats;
    const paced = paceChanges
      ? thePlayingAtAnotherPace(events, counted, pace, bar.atMs)
      : { events, beats: counted };
    if (paced.events === stored.events && paced.beats === stored.beats) {
      // Only the sketch's own key changed, which the lists say and the drawing lights.
      this.host.chosenNotes.sayHowLoudTheChosenAre();
      this.host.chordsBeside.nameTheChosenChord();
      this.host.chordsBeside.showTheChordsOfTheKey();
      this.host.drawing.drawTheRollInto();
      return;
    }
    this.host.sketchShown.changeTheSketchShowing(
      paced.events,
      [...sketch.before, asItWas(stored, sketch.chosen)],
      this.host.sketchShown.theChosenMovedWith(stored.events, paced.events, sketch.chosen),
      paced.beats,
    );
  }

  /** Fills the sheet of a beat's lists and listens to it: what the music changes to, the pace tapped, a bar put in or taken out. */
  listenToTheSheet(): void {
    fillSelect(
      this.host.el.rollMarkMetre,
      SKETCH_METRES.map((metre) => ({ value: metre, label: metre })),
      '4/4',
    );
    fillSelect(
      this.host.el.rollMarkKey,
      Array.from({ length: 12 }, (_, pitchClass) => ({ value: String(pitchClass), label: String(pitchClass) })),
      '0',
    );
    fillSelect(
      this.host.el.rollMarkScale,
      SCALE_NAMES.map((scale) => ({ value: scale, label: SCALES[scale].called })),
      'major',
    );
    // The levels a note's buttons strike, and none: a sketch marked nowhere yet.
    fillSelect(
      this.host.el.rollMarkDynamic,
      [{ value: '', label: 'None' }, ...DYNAMICS_OFFERED.map((level) => ({ value: level, label: level }))],
      '',
    );
    // The ways a dynamic can be reached depend on which is chosen.
    this.host.listen(this.host.el.rollMarkDynamic, 'change', () => {
      this.offerHowTheDynamicIsReached(this.howTheDynamicIsAskedFor());
    });
    // Another scale names the tonics again, as that scale on each is spelt.
    this.host.listen(this.host.el.rollMarkScale, 'change', () => {
      const scale = SCALE_NAMES.find((each) => each === this.host.el.rollMarkScale.value) ?? 'major';
      sayTheKeyIn(this.host.el.rollMarkKey, this.host.el.rollMarkScale, {
        fifths: theSignatureOfTheScale(Number(this.host.el.rollMarkKey.value), scale),
        scale,
      });
    });
    this.host.listen(this.host.el.rollMark, 'click', () => {
      this.askForAChangeAtTheHead();
    });
    this.host.listen(this.host.el.rollMarkYes, 'click', () => {
      this.changeFromTheBeatAsked(
        this.host.el.rollMarkMetre.value,
        Number(this.host.el.rollMarkTempo.value),
        this.theKeyAskedFor(),
        this.theDynamicAskedFor(),
        this.howTheDynamicIsAskedFor(),
        this.host.el.rollMarkSection.value,
      );
    });
    // A section named and Enter pressed is the sheet's change, as the pace's is.
    this.host.listen(this.host.el.rollMarkSection, 'keydown', (event) => {
      if (event.key === 'Enter') {
        this.host.el.rollMarkYes.click();
      }
    });
    // On the finger going down, which is the moment the beat is meant: a
    // click arrives on letting go. A click with no pointer behind it is the
    // keyboard's, and counts.
    const tapThePace = (): void => {
      this.paceTapped = tapsWith(this.paceTapped, this.host.runtime.clock.now());
      const tapped = tempoOfTaps(this.paceTapped);
      if (tapped === null) {
        return;
      }
      // Tapped in the beat the bar is felt in - a dotted crotchet in 6/8 - and written in crotchets.
      const felt = TimeSignature.parse(this.host.el.rollMarkMetre.value).ticksPerPulse / Duration.QUARTER.ticks;
      const field = this.host.el.rollMarkTempo;
      field.value = String(Math.min(Number(field.max), Math.max(Number(field.min), Math.round(tapped * felt))));
    };
    this.host.listen(this.host.el.rollMarkTap, 'pointerdown', tapThePace);
    this.host.listen(this.host.el.rollMarkTap, 'click', (event) => {
      if (event.detail === 0) {
        tapThePace();
      }
    });
    this.host.listen(this.host.el.rollMarkTempo, 'keydown', (event) => {
      if (event.key === 'Enter') {
        this.changeFromTheBeatAsked(
          this.host.el.rollMarkMetre.value,
          Number(this.host.el.rollMarkTempo.value),
          this.theKeyAskedFor(),
          this.theDynamicAskedFor(),
          this.howTheDynamicIsAskedFor(),
          this.host.el.rollMarkSection.value,
        );
      }
    });
    // Escape and a tap outside press it too.
    this.host.listen(this.host.el.rollMarkNo, 'click', () => {
      this.host.el.sheetRollMark.hidden = true;
      this.beatAskedAbout = null;
    });
    this.host.listen(this.host.el.rollMarkRemove, 'click', () => {
      this.takeTheChangeAway();
    });
    this.host.listen(this.host.el.rollMarkDeleteBar, 'click', () => {
      this.deleteTheBarOfTheBeatAsked();
    });
    this.host.listen(this.host.el.rollMarkInsert, 'click', () => {
      this.insertABarBeforeTheBeatAsked();
    });
  }
}
