import { DYNAMIC_LEVELS, type DynamicLevel } from '../domain/model/Exercise.js';
import type { KeyFrom } from '../domain/harmony/chordsAlong.js';
import { theNameOfTheKey, thePitchClassesOfTheScale, type ScaleName } from '../domain/harmony/scales.js';
import {
  theChangesOfTheClick,
  theKeyChangesOf,
  theKeyOfTheMusicAt,
  theDynamicsHeldIn,
  theDynamicsOf,
  theSectionsOf,
  type KeyOfTheMusic,
} from '../domain/midi/MidiFile.js';
import { aKeyInTheScale, theScaleOfTheKey, type SketchKey, type StoredSketch } from '../application/SketchLibrary.js';
import { theKeysOfTheScore } from '../application/keysOfTheScore.js';
import { barLines } from '../domain/model/Exercise.js';
import { rollBeganAtMs, momentOfTicks } from '../application/session/RunRoll.js';
import type { AppView } from './AppView.js';

/**
 * A dynamic as its flag says it: its level, after a hairpin opening or
 * closing towards it where it is reached gradually from the one before.
 */
function theNameOfTheDynamic(
  dynamic: { readonly atMs: number; readonly level: DynamicLevel; readonly gradually?: true },
  dynamics: readonly { readonly atMs: number; readonly level: DynamicLevel }[],
): string {
  const from = dynamics.filter((each) => each.atMs < dynamic.atMs).pop();
  if (dynamic.gradually !== true || from === undefined) {
    return dynamic.level;
  }
  return `${DYNAMIC_LEVELS.indexOf(dynamic.level) > DYNAMIC_LEVELS.indexOf(from.level) ? '<' : '>'} ${dynamic.level}`;
}

/**
 * What saying the keys and parts of the music drawn asks of the view: the
 * drawing shown and where its head is, the sketch it is of, and what follows
 * the cursor into another key.
 */
export type TheViewOfTheMusic = Pick<
  AppView,
  | 'chordsBeside'
  | 'drawingShown'
  | 'keysOnTheStrip'
  | 'rollPlayback'
  | 'runtime'
  | 'sketchShown'
>;

/**
 * What the music in the drawing is, by its marks: the keys it is in and the
 * parts it has, each from where it begins, whether it is a sketch or the open
 * score; the key where the cursor is, followed into the next; and whether a
 * sketch's drums are being written rather than its notes.
 *
 * Read off the music each time it is asked. Kept here is only the key last
 * followed.
 */
export class MusicOfTheDrawing {
  private readonly host: TheViewOfTheMusic;
  /** The sketch and the key the head was last found in, so it is followed into another only when it gets there. */
  private keyAtTheHeadFollowed = '';

  constructor(host: TheViewOfTheMusic) {
    this.host = host;
  }

  /**
   * The key signature a chord named over the drawing is spelled in: a
   * sketch's where the cursor is; anything else's none, so as chord charts
   * spell it.
   */
  theKeyTheDrawingSpellsIn(): { readonly fifths: number; readonly scale: ScaleName } | null {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (stored === null) {
      return null;
    }
    const key = this.theKeyAtTheHead(stored);
    return { fifths: key.fifths, scale: theScaleOfTheKey(key) };
  }

  /** Where the sketch shown changes key, metre or pace, from its first beat, and what a mark there says: "G major 3/4 ♩=90". */
  theMarksOfTheSketchShown(): readonly { readonly atMs: number; readonly says: string }[] {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (stored === null) {
      return [];
    }
    const clicked = theChangesOfTheClick(stored.events, stored.beats);
    const begins = clicked[0]?.atMs;
    // The key it begins in at its first bar, and every change of it at its own.
    const keys = [
      ...(begins === undefined ? [] : [{ atMs: begins, ...this.theKeyTheSketchBeginsIn(stored) }]),
      ...theKeyChangesOf(stored.events),
    ];
    const dynamics = theDynamicsOf(stored.events);
    const held = theDynamicsHeldIn(stored.events);
    const sections = theSectionsOf(stored.events);
    const moments = [
      ...new Set([
        ...clicked.map((change) => change.atMs),
        ...keys.map((key) => key.atMs),
        ...dynamics.map((dynamic) => dynamic.atMs),
        ...held.map((dynamic) => dynamic.atMs),
        ...sections.map((section) => section.atMs),
      ]),
    ].sort((one, other) => one - other);
    const near = (one: number, other: number): boolean => Math.abs(one - other) < 1;
    const marks: { atMs: number; says: string }[] = [];
    for (const atMs of moments) {
      if (marks.some((mark) => near(mark.atMs, atMs))) {
        continue;
      }
      const key = keys.find((each) => near(each.atMs, atMs));
      const change = clicked.find((each) => near(each.atMs, atMs));
      // One held to there says the level again, as a score does where a hairpin opens long after its dynamic.
      const dynamic = dynamics.find((each) => near(each.atMs, atMs)) ?? held.find((each) => near(each.atMs, atMs));
      const section = sections.find((each) => near(each.atMs, atMs));
      marks.push({
        atMs,
        says: [
          // A section first, boxed as a score boxes a rehearsal mark.
          ...(section === undefined ? [] : [`[${section.name}]`]),
          ...(key === undefined ? [] : [theNameOfTheKey(key)]),
          ...(change?.metre === undefined ? [] : [`${String(change.metre.beatsInBar)}/${String(change.metre.beatType)}`]),
          ...(change?.crotchetsPerMinute === undefined ? [] : [`\u2669=${String(change.crotchetsPerMinute)}`]),
          ...(dynamic === undefined ? [] : [theNameOfTheDynamic(dynamic, dynamics)]),
        ].join(' '),
      });
    }
    return marks;
  }

  /** The key a sketch begins in: its own, which the drawer's lists say. */
  theKeyTheSketchBeginsIn(stored: StoredSketch): KeyOfTheMusic {
    return { fifths: stored.key.fifths, scale: theScaleOfTheKey(stored.key) };
  }

  /**
   * The key of the sketch shown where the cursor is, as a sketch keeps one:
   * what the drawer's chords are of, and the strip marks.
   */
  theKeyAtTheHead(stored: StoredSketch): SketchKey {
    const roll = this.host.drawingShown.theRoll();
    const atMs = roll === null ? Number.NEGATIVE_INFINITY : this.host.rollPlayback.headIsAtMs() + rollBeganAtMs(roll);
    const key = theKeyOfTheMusicAt(stored.events, this.theKeyTheSketchBeginsIn(stored), atMs);
    return aKeyInTheScale(key.fifths, key.scale);
  }

  /**
   * Follows the head into another key wherever it has gone: put there, or
   * carried past a change of key by a playback or a recording. Only when
   * the key there is another, since this is asked on every step of a
   * playback and the strip and the drawer written again each time would be
   * work for nothing.
   */
  followTheKeyWhereTheHeadGoes(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const found = stored === null ? '' : `${stored.id} ${JSON.stringify(this.theKeyAtTheHead(stored))}`;
    if (found === this.keyAtTheHeadFollowed) {
      return;
    }
    this.keyAtTheHeadFollowed = found;
    this.followTheKeyAtTheHead();
  }

  /** What follows the cursor into another key: the drawer's chords, the strip's marks, the chosen chord's spelling. */
  private followTheKeyAtTheHead(): void {
    this.host.keysOnTheStrip.markTheScaleOnTheStrip();
    this.host.chordsBeside.showTheChordsOfTheKey();
    this.host.chordsBeside.nameTheChosenChord();
  }

  /** The scales the sketch shown is written in, each from where it begins, or none where no sketch is shown. */
  theScalesOfTheSketchShown(): readonly { readonly fromMs: number; readonly pitchClasses: readonly number[] }[] {
    if (this.theDrumsAreWritten()) {
      return [];
    }
    return this.theKeysOfTheSketchShown().map((key) => ({
      fromMs: key.fromMs,
      pitchClasses: thePitchClassesOfTheScale(key.fifths, key.scale),
    }));
  }

  /** The keys the sketch shown is in, each from where it begins: the one it begins in from the very beginning. */
  private theKeysOfTheSketchShown(): readonly KeyFrom[] {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (stored === null) {
      return [];
    }
    const begunIn = this.theKeyTheSketchBeginsIn(stored);
    return [{ atMs: Number.NEGATIVE_INFINITY, ...begunIn }, ...theKeyChangesOf(stored.events)].map((key) => ({
      fromMs: key.atMs,
      fifths: key.fifths,
      scale: key.scale,
    }));
  }

  /**
   * Whether the drums of the sketch shown are being written rather than its
   * notes. Nothing that reads the notes as pitches - the chords, the scale,
   * a chord's name - is asked of them then: a drum is no pitch.
   */
  theDrumsAreWritten(): boolean {
    return this.host.drawingShown.theOtherRollShowing?.sketch?.drums === true;
  }

  /**
   * The keys the music drawn is in, each from where it begins on the run's
   * clock: a sketch's own, or, for a drawing of the open score's music,
   * the score's by its bars, as its music says them (see
   * `theKeysOfTheScore`). None for anything else, a recording's, whose key
   * nothing says.
   */
  theKeysOfTheMusicShown(): readonly KeyFrom[] | null {
    if (!this.theKeysOfTheMusicAreKnown()) {
      return null;
    }
    if (this.host.drawingShown.theOtherRollShowing?.sketch !== undefined) {
      return this.theKeysOfTheSketchShown();
    }
    const timeline = this.host.runtime.controller.currentTimeline;
    const roll = this.host.drawingShown.theRoll();
    if (timeline === null || roll === null) {
      return null;
    }
    const began = rollBeganAtMs(roll);
    const lines = barLines(timeline.exercise);
    return theKeysOfTheScore(timeline.exercise, timeline).flatMap(({ measureIndex, fifths, scale }) => {
      if (measureIndex === 0) {
        return [{ fromMs: Number.NEGATIVE_INFINITY, fifths, scale }];
      }
      const startTicks = lines[measureIndex]?.startTicks;
      const atMs = startTicks === undefined ? null : momentOfTicks(roll, startTicks);
      return atMs === null ? [] : [{ fromMs: atMs + began, fifths, scale }];
    });
  }

  /**
   * Whether the keys of the music drawn are known - a sketch's, or the open
   * score's - asked without working them out: reading a score's keys off
   * its music reads its every chord, which is wanted only where the chords
   * are open.
   */
  theKeysOfTheMusicAreKnown(): boolean {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    if (sketch !== undefined) {
      return this.host.sketchShown.theSketchAsDrawn(sketch.id) !== null;
    }
    return (showing === null || showing.ofTheOpenScore) && this.host.drawingShown.theRoll() !== null;
  }

  /**
   * The parts of the music drawn, each named where it begins on the
   * drawing's clock, as its bars and chords are: a sketch's sections, or the
   * open score's rehearsal marks where the drawing is of its music.
   */
  theSectionsOfTheMusicShown(): readonly { readonly atMs: number; readonly name: string }[] {
    const roll = this.host.drawingShown.theRoll();
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (roll === null) {
      return [];
    }
    if (stored !== null) {
      return theSectionsOf(stored.events).map((section) => ({ atMs: section.atMs - rollBeganAtMs(roll), name: section.name }));
    }
    const exercise = this.host.runtime.controller.currentTimeline?.exercise;
    if (sketch !== undefined || exercise === undefined || !this.theKeysOfTheMusicAreKnown()) {
      return [];
    }
    const lines = barLines(exercise);
    return (exercise.rehearsalMarks ?? []).flatMap((mark) => {
      const startTicks = lines[mark.measureIndex]?.startTicks;
      const atMs = startTicks === undefined ? null : momentOfTicks(roll, startTicks + mark.offsetTicks);
      return atMs === null ? [] : [{ atMs, name: mark.text }];
    });
  }

  /** The key the music drawn is in where the cursor is: see `theKeysOfTheMusicShown`. None where its keys are not known. */
  theKeyAtTheCursor(): { readonly fifths: number; readonly scale: ScaleName } | null {
    const keys = this.theKeysOfTheMusicShown();
    const roll = this.host.drawingShown.theRoll();
    if (keys === null || roll === null) {
      return null;
    }
    const atMs = this.host.rollPlayback.headIsAtMs() + rollBeganAtMs(roll);
    return keys.filter((key) => key.fromMs <= atMs).at(-1) ?? keys[0] ?? null;
  }
}
