import { DYNAMIC_VELOCITY } from '../domain/model/Exercise.js';
import {
  SCALES,
  SCALE_NAMES,
  theSignatureOfTheScale,
  theScaleUpAnOctave,
  type ScaleName,
} from '../domain/harmony/scales.js';
import { TimeSignature } from '../domain/model/TimeSignature.js';
import { Duration } from '../domain/model/Duration.js';
import { theClickInAnotherMetre, thePlayingAtAnotherPace } from '../domain/midi/MidiFile.js';
import { aKeyInTheScale, theScaleOfTheKey, type SketchKey } from '../application/SketchLibrary.js';
import { asItWas } from './sketchEditing.js';
import { MILLISECONDS_A_MINUTE } from './rollTiming.js';
import { FASTEST_SKETCH_BPM, SLOWEST_SKETCH_BPM } from './sketchChoices.js';
import { fillSelect } from './dom.js';
import { sayTheKeyIn } from './keyInTheLists.js';
import type { AppView } from './AppView.js';

/** How long each note of a scale asked to be heard sounds before the next: brisk, as a scale is run up. */
export const A_SCALE_NOTE_MS = 220;

/** How many beats of the click a pace is heard by before it is chosen: enough to feel it, and over before a hand is back on the keys. */
export const BEATS_A_PACE_IS_HEARD_BY = 4;

/** How long the tonic at the top of a scale heard is held: long enough to be heard as where it arrived. */
export const A_SCALE_ARRIVES_MS = 700;

/**
 * What the key, the metre and the pace of a sketch ask of the view: the
 * sketch shown, as drawn and changing it, drawing it again, a key said in
 * a pair of lists, the chosen notes followed where they move and their row
 * said again, the drawer's chords, its elements and the runtime.
 */
export type TheViewOfTheKeyMetreAndPace = Pick<
  AppView,
  | 'chordsBeside'
  | 'chosenNotes'
  | 'drawing'
  | 'drawingShown'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'sketchShown'
>;

/**
 * The key, the metre and the pace a sketch is in, from its first bar: each
 * chosen in its list or box beside the drawing, the sketch written in it as
 * one change, put back as one - and heard as it is chosen, the scale of a
 * key run up an octave and a pace clicked, here and in the sheet of a
 * beat beside the same lists.
 *
 * Its own state is the scale being heard; the sketch is the runtime's, and
 * the view is asked through `TheViewOfTheKeyMetreAndPace`.
 */
export class KeyMetreAndPace {
  private readonly host: TheViewOfTheKeyMetreAndPace;
  /** The scale asked to be heard while it runs: the timers of its notes to come, and the key down now. */
  private scaleHeard: { readonly timers: ReturnType<typeof setTimeout>[]; sounding: number | null } | null = null;

  constructor(host: TheViewOfTheKeyMetreAndPace) {
    this.host = host;
  }

  /**
   * Writes the sketch shown in the key the two lists say: the tonic chosen,
   * in the scale chosen, with the signature that scale on that tonic is
   * written with. Its notes stay where they are, spelt in that key.
   */
  writeTheSketchInTheKeyChosen(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const scale = SCALE_NAMES.find((each) => each === this.host.el.rollScale.value);
    if (sketch === undefined || scale === undefined) {
      return;
    }
    const tonic = Number(this.host.el.rollKey.value);
    this.host.runtime.sketches.changeTheKey(sketch.id, aKeyInTheScale(theSignatureOfTheScale(tonic, scale), scale));
    // The key spells the black keys of the chord's name, is what the drawer's
    // chords are of, and lights the rows of its notes.
    this.host.chosenNotes.sayHowLoudTheChosenAre();
    this.host.chordsBeside.nameTheChosenChord();
    this.host.chordsBeside.showTheChordsOfTheKey();
    this.host.drawing.drawTheRollInto();
  }

  /**
   * The two lists of the key, as the sketch is written: its scale, and its
   * tonic among the twelve, each named as that scale on it is spelt - the
   * sketch's own as the sketch spells it, which a score it was begun from
   * may have spelt otherwise.
   */
  sayTheKeyOfTheSketch(key: SketchKey): void {
    sayTheKeyIn(this.host.el.rollKey, this.host.el.rollScale, { fifths: key.fifths, scale: theScaleOfTheKey(key) });
  }

  /**
   * Counts the sketch on the drawing in another metre: its bars laid afresh,
   * its notes where they were. Kept with the sketch, as its key is.
   */
  countTheSketchIn(metre: string): void {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const [beatsInBar, beatType] = metre.split('/').map(Number);
    if (showing === null || stored === null || beatsInBar === undefined || beatType === undefined) {
      return;
    }
    this.host.sketchShown.changeTheSketchShowing(
      stored.events,
      [...(sketch?.before ?? []), asItWas(stored, sketch?.chosen ?? [])],
      sketch?.chosen,
      theClickInAnotherMetre(stored.events, stored.beats, beatsInBar, beatType),
    );
  }

  /**
   * Plays the sketch on the drawing at another pace: its notes keep their
   * places in the bars and go faster or slower. One change, put back as one.
   */
  paceTheSketchAt(crotchetsPerMinute: number): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (sketch === undefined || stored === null) {
      return;
    }
    const paced = thePlayingAtAnotherPace(stored.events, stored.beats, crotchetsPerMinute);
    // The chosen notes are named by when they begin, which has moved with them.
    const chosen = this.host.sketchShown.theChosenMovedWith(stored.events, paced.events, sketch.chosen);
    this.host.sketchShown.changeTheSketchShowing(paced.events, [...sketch.before, asItWas(stored, sketch.chosen)], chosen, paced.beats);
  }

  /**
   * Clicks the pace written in a box a few beats, the first the bar's, to be
   * heard before it is chosen: in the beat its metre is felt in, as a pace
   * is tapped - a dotted crotchet in six-eight - and no faster or slower
   * than the box goes. Nothing for a box with no pace in it.
   */
  hearThePace(field: HTMLInputElement, metre: string): void {
    // A number box holds a number or nothing, and nothing is nought.
    const asked = Number(field.value);
    if (asked <= 0) {
      return;
    }
    const pace = Math.min(Number(field.max), Math.max(Number(field.min), asked));
    const beatMs = (MILLISECONDS_A_MINUTE / pace) * (TimeSignature.parse(metre).ticksPerPulse / Duration.QUARTER.ticks);
    const now = this.host.runtime.clock.now();
    for (let beat = 0; beat < BEATS_A_PACE_IS_HEARD_BY; beat += 1) {
      this.host.runtime.metronomeClick.click(now + beat * beatMs, beat === 0 ? 'downbeat' : 'beat');
    }
  }

  /**
   * Runs up the scale chosen, from its tonic to the tonic an octave above,
   * one note after another and the top one held. A scale asked for again
   * begins again, the one running let go of. Heard whether or not editing
   * sounds, as a playback is: it is asked for to be heard, and is nothing
   * done to the notes.
   *
   * Each note sounded when its moment comes rather than all handed over at
   * once ahead: one begun again has to take back what it had not played yet,
   * and an instrument can take back only everything it holds, a playback's
   * notes with them.
   */
  soundTheScale(tonicPitchClass: number, scale: ScaleName): void {
    this.letGoOfTheScale();
    const keys = theScaleUpAnOctave(tonicPitchClass, scale);
    const heard: { readonly timers: ReturnType<typeof setTimeout>[]; sounding: number | null } = { timers: [], sounding: null };
    this.scaleHeard = heard;
    const velocity = DYNAMIC_VELOCITY.mf;
    keys.forEach((midi, at) => {
      const lastsMs = at === keys.length - 1 ? A_SCALE_ARRIVES_MS : A_SCALE_NOTE_MS;
      heard.timers.push(
        setTimeout(() => {
          const now = this.host.runtime.clock.now();
          this.host.runtime.pitchPlayer.play(midi, velocity, now);
          this.host.runtime.pitchPlayer.stop(midi, now + lastsMs);
          heard.sounding = midi;
        }, at * A_SCALE_NOTE_MS),
      );
    });
    heard.timers.push(
      setTimeout(() => {
        if (this.scaleHeard === heard) {
          this.scaleHeard = null;
        }
      }, (keys.length - 1) * A_SCALE_NOTE_MS + A_SCALE_ARRIVES_MS),
    );
  }

  /** Stops the scale running, if one is: its notes to come, and the one sounding. */
  letGoOfTheScale(): void {
    const heard = this.scaleHeard;
    if (heard === null) {
      return;
    }
    for (const timer of heard.timers) {
      clearTimeout(timer);
    }
    if (heard.sounding !== null) {
      this.host.runtime.pitchPlayer.stop(heard.sounding);
    }
    this.scaleHeard = null;
  }

  /** Fills the lists of the key and listens to them, to the metre and to the pace, and to the buttons that let a key and a pace be heard. */
  listenToTheLists(): void {
    // The tonics are named as the scale chosen spells them, once a sketch is shown: see `sayTheKeyOfTheSketch`.
    fillSelect(
      this.host.el.rollKey,
      Array.from({ length: 12 }, (_, pitchClass) => ({ value: String(pitchClass), label: String(pitchClass) })),
      '0',
    );
    fillSelect(
      this.host.el.rollScale,
      SCALE_NAMES.map((scale) => ({ value: scale, label: SCALES[scale].called })),
      'major',
    );
    for (const select of [this.host.el.rollKey, this.host.el.rollScale]) {
      this.host.listen(select, 'change', () => {
        this.writeTheSketchInTheKeyChosen();
      });
    }
    // Beside each pair of lists a key is chosen with: the sketch's own, and a
    // change of key over a bar.
    for (const [button, tonic, scale] of [
      [this.host.el.rollHearScale, this.host.el.rollKey, this.host.el.rollScale],
      [this.host.el.rollMarkHearScale, this.host.el.rollMarkKey, this.host.el.rollMarkScale],
    ] as const) {
      this.host.listen(button, 'click', () => {
        this.soundTheScale(Number(tonic.value), SCALE_NAMES.find((each) => each === scale.value) ?? 'major');
      });
    }
    this.host.listen(this.host.el.rollMetre, 'change', () => {
      this.countTheSketchIn(this.host.el.rollMetre.value);
    });
    // Beside each box a pace is written in, with the metre it is felt in.
    for (const [button, tempo, metre] of [
      [this.host.el.rollHearPace, this.host.el.rollTempo, this.host.el.rollMetre],
      [this.host.el.rollMarkHearPace, this.host.el.rollMarkTempo, this.host.el.rollMarkMetre],
    ] as const) {
      this.host.listen(button, 'click', () => {
        this.hearThePace(tempo, metre.value);
      });
    }
    this.host.listen(this.host.el.rollTempo, 'change', () => {
      const asked = Math.round(Number(this.host.el.rollTempo.value));
      if (Number.isFinite(asked) && asked > 0) {
        this.paceTheSketchAt(Math.min(FASTEST_SKETCH_BPM, Math.max(SLOWEST_SKETCH_BPM, asked)));
      } else {
        this.host.sketchShown.sayWhatCanBeChanged();
      }
    });
  }
}
