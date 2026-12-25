import { DYNAMIC_LEVELS, type DynamicLevel, DYNAMIC_VELOCITY } from '../domain/model/Exercise.js';
import {
  theClickOfTheTake,
  theDynamicAt,
  LOUDNESS_UNMARKED,
  type NoteLoudness,
  thePaceOfTheClick,
  type Hand,
} from '../domain/midi/MidiFile.js';
import { sameKey, asItWas } from './sketchEditing.js';
import { fillSelect, sayWhetherIdle } from './dom.js';
import { DYNAMICS_OFFERED, SKETCH_METRES } from './sketchChoices.js';
import {
  takeWithTheKeysChanged,
  theKeysOfTheTake,
  theKeysOnTheGrid,
  theKeysHumanized,
  HUMANIZED_BY_AT_MOST,
  type KeyChange,
  type KeyOfTheTake,
} from '../application/session/RunRoll.js';
import type { AppView } from './AppView.js';

/** The average of some loudnesses, rounded; the middle of the range where there are none. */
function theMiddleOf(loudness: readonly number[]): number {
  return loudness.length === 0 ? 64 : Math.round(loudness.reduce((sum, level) => sum + level, 0) / loudness.length);
}

/** How hard a mark is struck, from 1 to 127: as a score's notes marked so are played. */
function theLoudnessOfTheDynamic(level: DynamicLevel): number {
  return clampTheLoudness(Math.round(DYNAMIC_VELOCITY[level] * 127));
}

function clampTheLoudness(level: number): number {
  return Math.min(127, Math.max(1, level));
}

/**
 * What the tools for the chosen notes ask of the view: the sketch shown,
 * as drawn and changing it, the grid it is drawn on and whether its drums
 * are written, its key said again, its elements and the runtime.
 */
export type TheViewOfTheChosenNotes = Pick<
  AppView,
  | 'doc'
  | 'drawingShown'
  | 'el'
  | 'keyMetreAndPace'
  | 'listen'
  | 'musicDrawn'
  | 'rollPlayback'
  | 'runtime'
  | 'sketchShown'
>;

/**
 * The tools for the notes chosen on the drawing: how hard they are struck,
 * by a level or by the dynamic marked where they are, which hand plays
 * them, whether they are silenced, and putting them on the grid or off it
 * by a little, as a hand would - each said on its control as it is. The
 * row they are in stands in the passage's place while a sketch is
 * edited, and saying how loud the chosen are says the rest of it too:
 * who wrote the sketch, its key, its metre and its pace.
 *
 * It keeps nothing of its own: the notes chosen are the sketch's, and the
 * view is asked through `TheViewOfTheChosenNotes`.
 */
export class ChosenNotes {
  private readonly host: TheViewOfTheChosenNotes;

  constructor(host: TheViewOfTheChosenNotes) {
    this.host = host;
  }

  /**
   * The slider of how hard the chosen notes are struck: shown, in the
   * passage's place, while a sketch is edited; at their average, with a mark
   * for each; and dimmed, with the reason, while none is chosen.
   */
  sayHowLoudTheChosenAre(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    this.host.el.rollPassage.hidden = sketch !== undefined;
    this.host.el.rollVelocity.hidden = sketch?.editing !== true;
    // Where it begins, and who wrote it, in the options, while it is edited as well.
    this.host.el.rollSketchStart.hidden = sketch?.editing !== true;
    this.host.el.rollAuthorGroup.hidden = sketch?.editing !== true;
    this.host.el.rollAuthor.value = (sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id))?.author ?? '';
    const key = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id)?.key;
    if (key !== undefined && key !== null) {
      this.host.keyMetreAndPace.sayTheKeyOfTheSketch(key);
    }
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const first = stored === null ? undefined : theClickOfTheTake(stored.events, stored.beats)?.[0];
    const pace = stored === null ? null : thePaceOfTheClick(stored.events, stored.beats);
    this.host.el.rollTempo.value = pace === null ? '' : String(Math.round(pace));
    if (first !== undefined) {
      // A score may be in a metre the list does not offer, and it is shown as it is.
      const metre = `${String(first.beatsInBar)}/${String(first.beatType ?? 4)}`;
      const metres: readonly string[] = SKETCH_METRES.includes(metre as never) ? SKETCH_METRES : [metre, ...SKETCH_METRES];
      fillSelect(
        this.host.el.rollMetre,
        metres.map((each) => ({ value: each, label: each })),
        metre,
      );
    }
    const loudness = this.theLoudnessOfTheChosen();
    if (loudness.length === 0) {
      this.host.el.rollVelocity.dataset['idle'] = 'true';
      this.host.el.rollVelocityLevel.title = 'How hard the chosen notes are struck. Choose a note first.';
    } else {
      delete this.host.el.rollVelocity.dataset['idle'];
      this.host.el.rollVelocityLevel.title = 'How hard the chosen notes are struck';
    }
    this.host.el.rollVelocityLevel.setAttribute('aria-label', this.host.el.rollVelocityLevel.title);
    this.host.el.rollVelocityLevel.value = String(theMiddleOf(loudness));
    this.markTheLoudness(loudness);
    this.sayTheDynamicOfTheChosen(loudness);
    this.sayWhichHand();
    this.sayWhetherTheChosenAreSilenced();
    const quantizes = 'Quantize: each chosen note begun on the nearest line of the grid, as long as it was';
    if (loudness.length === 0) {
      this.host.el.rollQuantize.dataset['idle'] = 'true';
      this.host.el.rollQuantize.title = `${quantizes}. Choose a note first.`;
    } else {
      delete this.host.el.rollQuantize.dataset['idle'];
      this.host.el.rollQuantize.title = quantizes;
    }
    this.host.el.rollQuantize.setAttribute('aria-label', this.host.el.rollQuantize.title);
    const humanizes = `Humanize: each chosen note struck up to ${String(HUMANIZED_BY_AT_MOST)} steps harder or softer, as a hand would`;
    sayWhetherIdle(this.host.el.rollHumanize, loudness.length === 0 ? `${humanizes}. Choose a note first.` : humanizes, loudness.length === 0);
  }

  /** The chosen notes each struck a little harder or softer: one change, put back as one. They stay chosen. */
  humanizeTheChosen(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (sketch === undefined || stored === null) {
      return;
    }
    const changes = theKeysHumanized(stored.events, sketch.chosen);
    const events = changes.length === 0 ? null : takeWithTheKeysChanged(stored.events, changes);
    if (events !== null) {
      this.host.sketchShown.changeTheSketchShowing(events, [...sketch.before, asItWas(stored, sketch.chosen)], sketch.chosen);
    }
  }

  /**
   * Puts the chosen notes on the grid shown, whether or not the marker is put
   * on it: one change, put back as one, and none where every one already is
   * or none can go. They stay chosen where they went.
   */
  putTheChosenOnTheGrid(): void {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (showing === null || sketch === undefined || stored === null) {
      return;
    }
    const changes = theKeysOnTheGrid(showing.roll, stored.events, sketch.chosen, this.host.rollPlayback.theRollsGrid());
    const events = changes.length === 0 ? null : takeWithTheKeysChanged(stored.events, changes);
    if (events === null) {
      return;
    }
    const chosen = sketch.chosen.map((each) => {
      const moved = changes.find((change) => sameKey(change.key, each));
      return moved === undefined ? each : { midi: moved.midi, downAtMs: moved.downAtMs };
    });
    this.host.sketchShown.changeTheSketchShowing(events, [...sketch.before, asItWas(stored, sketch.chosen)], chosen);
  }

  /**
   * The three hand buttons: the one the chosen notes all are pressed - by
   * their pitch where none is said - and none where they differ; dimmed, with
   * the reason, while none is chosen.
   */
  private sayWhichHand(): void {
    const hands = this.theChosenKeys().map((key) => key.hand ?? null);
    // A drum has no hand: the staves are the notes'.
    const drums = this.host.musicDrawn.theDrumsAreWritten();
    const idle = hands.length === 0 || drums;
    const all = (hand: Hand | null): boolean => !idle && hands.every((each) => each === hand);
    if (idle) {
      this.host.el.rollHands.dataset['idle'] = 'true';
    } else {
      delete this.host.el.rollHands.dataset['idle'];
    }
    const first = drums ? ' The drums are played by no hand: back to the notes.' : idle ? ' Choose a note first.' : '';
    for (const [button, hand, says] of [
      [this.host.el.rollHandLeft, 'left', 'Left hand: the chosen notes on the lower staff.'],
      [this.host.el.rollHandPitch, null, 'By pitch: below middle C the left hand, from it the right.'],
      [this.host.el.rollHandRight, 'right', 'Right hand: the chosen notes on the upper staff.'],
    ] as const) {
      button.setAttribute('aria-pressed', String(all(hand)));
      button.title = `${says}${first}`;
      button.setAttribute('aria-label', button.title);
    }
  }

  /**
   * The silencing button: pressed where any chosen note is silenced, which a
   * press then lets be heard again; dimmed, with the reason, while none is
   * chosen.
   */
  private sayWhetherTheChosenAreSilenced(): void {
    const keys = this.theChosenKeys();
    const silenced = keys.some((key) => key.muted === true);
    this.host.el.rollMute.setAttribute('aria-pressed', String(silenced));
    sayWhetherIdle(
      this.host.el.rollMute,
      keys.length === 0
        ? 'Silence the chosen notes (0). Choose a note first.'
        : silenced
          ? 'Hear the chosen notes again (0)'
          : 'Silence the chosen notes (0): kept here, and heard, written and read nowhere',
      keys.length === 0,
    );
  }

  /**
   * Silences the chosen notes, or drums, or where any of them is silenced
   * already lets them all be heard again: one change, put back as one, the
   * same notes still chosen.
   */
  silenceTheChosen(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const keys = this.theChosenKeys();
    if (sketch === undefined || stored === null || keys.length === 0) {
      return;
    }
    const muted = !keys.some((key) => key.muted === true);
    const events = takeWithTheKeysChanged(
      stored.events,
      keys.map((key) => ({ key, midi: key.midi, downAtMs: key.downAtMs, upAtMs: key.upAtMs, muted })),
    );
    if (events !== null) {
      this.host.sketchShown.changeTheSketchShowing(events, [...sketch.before, asItWas(stored, sketch.chosen)], sketch.chosen);
    }
  }

  /** The chosen keys of the sketch, as they are in it now. */
  private theChosenKeys(): KeyOfTheTake[] {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    if (sketch === undefined || stored === null) {
      return [];
    }
    return theKeysOfTheTake(stored.events).filter((key) => sketch.chosen.some((each) => sameKey(each, key)));
  }

  /** Gives the chosen notes to a hand, or back to their pitch: one change. */
  giveTheChosenToAHand(hand: Hand | null): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const keys = this.theChosenKeys();
    if (
      sketch === undefined ||
      sketch.drums ||
      stored === null ||
      // None chosen, every one of them is in that hand already.
      keys.every((key) => (key.hand ?? null) === hand)
    ) {
      return;
    }
    const events = takeWithTheKeysChanged(
      stored.events,
      keys.map((key) => ({ key, midi: key.midi, downAtMs: key.downAtMs, upAtMs: key.upAtMs, hand })),
    );
    if (events !== null) {
      this.host.sketchShown.changeTheSketchShowing(events, [...sketch.before, asItWas(stored, sketch.chosen)], sketch.chosen);
    }
  }

  /** How hard each chosen note of the sketch is struck, from 1 to 127. */
  private theLoudnessOfTheChosen(): number[] {
    return this.theChosenKeys().map((key) => Math.round(key.velocity * 127));
  }

  /** The marks over the slider, and the number beside it: one, or the softest to the loudest. */
  private markTheLoudness(loudness: readonly number[]): void {
    this.host.el.rollVelocityTicks.replaceChildren(
      ...loudness.map((level) => {
        const tick = this.host.doc.createElement('span');
        tick.className = 'roll-velocity__tick';
        tick.style.left = `${(((level - 1) / 126) * 100).toFixed(2)}%`;
        return tick;
      }),
    );
    const soft = Math.min(...loudness);
    const loud = Math.max(...loudness);
    this.host.el.rollVelocitySaid.value =
      loudness.length === 0 ? '' : soft === loud ? String(soft) : `${String(soft)}\u2013${String(loud)}`;
  }

  /**
   * The marks in the slider's place, where they are asked for: the one every
   * chosen note is struck at pressed, and none where they differ or are at
   * none of them; each saying what it would do. The switch says which is
   * shown, and what pressing it would show instead.
   */
  private sayTheDynamicOfTheChosen(loudness: readonly number[]): void {
    const asMarks = this.host.runtime.controller.settings.velocityAsDynamics;
    this.host.el.rollVelocityAs.setAttribute('aria-checked', String(asMarks));
    this.host.el.rollVelocityAs.title = asMarks
      ? 'Set how hard by a slider, from 1 to 127'
      : 'Set how hard by the marks a score writes, pp to ff';
    this.host.el.rollVelocityAs.setAttribute('aria-label', this.host.el.rollVelocityAs.title);
    this.host.el.rollDynamics.hidden = !asMarks;
    for (const hidden of [this.host.el.rollVelocityLevel.closest<HTMLElement>('.roll-velocity__track'), this.host.el.rollVelocitySaid]) {
      if (hidden !== null) {
        hidden.hidden = asMarks;
      }
    }
    // Pressed where every chosen note is at that level of its own, or follows
    // the flags; a level's edge dashed where every one follows the flags and
    // a flag over each says that level.
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const chosen = this.theChosenKeys();
    const following = chosen.length > 0 && chosen.every((key) => key.loudness?.level === null);
    const flagsSay = (key: KeyOfTheTake): DynamicLevel => (stored === null ? LOUDNESS_UNMARKED : theDynamicAt(stored.events, key.downAtMs) ?? LOUDNESS_UNMARKED);
    for (const button of this.host.el.rollDynamics.querySelectorAll<HTMLButtonElement>('[data-dynamic]')) {
      const said = button.dataset['dynamic'];
      const level = DYNAMIC_LEVELS.find((each) => each === said) ?? null;
      const pressed = level === null ? following : chosen.length > 0 && chosen.every((key) => key.loudness?.level === level);
      button.setAttribute('aria-pressed', String(pressed));
      if (level !== null && following && chosen.every((key) => flagsSay(key) === level)) {
        button.dataset['fromTheFlags'] = 'true';
      } else {
        delete button.dataset['fromTheFlags'];
      }
      const does =
        level === null
          ? 'Make the chosen notes as loud as the flag over each says'
          : `Write the chosen notes ${level}, a level of their own, at ${String(theLoudnessOfTheDynamic(level))}`;
      button.title = loudness.length === 0 ? `${does}. Choose a note first.` : does;
      button.setAttribute('aria-label', button.title);
    }
  }

  /**
   * Every chosen note written at a level - one of its own, or none, as loud as
   * the flag over it says - and no further from it: one change, and none where
   * all are already. How hard each is then struck follows from it.
   */
  writeTheChosenAt(loudness: NoteLoudness): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const keys = this.theChosenKeys();
    if (
      sketch === undefined ||
      stored === null ||
      keys.every((key) => key.loudness?.level === loudness.level && key.loudness.shade === loudness.shade)
    ) {
      return;
    }
    const changes: KeyChange[] = keys.map((key) => ({
      key,
      midi: key.midi,
      downAtMs: key.downAtMs,
      upAtMs: key.upAtMs,
      loudness,
    }));
    const events = takeWithTheKeysChanged(stored.events, changes);
    if (events !== null) {
      this.host.sketchShown.changeTheSketchShowing(events, [...sketch.before, asItWas(stored, sketch.chosen)], sketch.chosen);
    }
  }

  /** The chosen notes as loud as the slider is being moved to: shown, not kept. */
  showTheLoudnessAsked(): void {
    const loudness = this.theLoudnessOfTheChosen();
    if (loudness.length === 0) {
      this.host.el.rollVelocityLevel.value = String(theMiddleOf(loudness));
      return;
    }
    const by = Number(this.host.el.rollVelocityLevel.value) - theMiddleOf(loudness);
    this.markTheLoudness(loudness.map((level) => clampTheLoudness(level + by)));
  }

  /** The chosen notes made as loud as the slider was let go at, by as much each: one change. */
  setTheLoudnessAsked(): void {
    const sketch = this.host.drawingShown.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.host.sketchShown.theSketchAsDrawn(sketch.id);
    const loudness = this.theLoudnessOfTheChosen();
    if (sketch === undefined || stored === null || loudness.length === 0) {
      return;
    }
    const by = Number(this.host.el.rollVelocityLevel.value) - theMiddleOf(loudness);
    if (by === 0) {
      return;
    }
    const changes: KeyChange[] = this.theChosenKeys().map((key) => ({
      key,
      midi: key.midi,
      downAtMs: key.downAtMs,
      upAtMs: key.upAtMs,
      velocity: clampTheLoudness(Math.round(key.velocity * 127) + by) / 127,
      // Set by a number, a note is as loud as it is, and no longer at a level.
      loudness: null,
    }));
    const events = takeWithTheKeysChanged(stored.events, changes);
    if (events !== null) {
      this.host.sketchShown.changeTheSketchShowing(events, [...sketch.before, asItWas(stored, sketch.chosen)], sketch.chosen);
    }
  }

  /** Listens to the buttons that give the chosen notes to a hand, silence them, and put them on the grid or off it. */
  listenToTheHandsAndTheGrid(): void {
    for (const [button, hand] of [
      [this.host.el.rollHandLeft, 'left'],
      [this.host.el.rollHandPitch, null],
      [this.host.el.rollHandRight, 'right'],
    ] as const) {
      this.host.listen(button, 'click', () => {
        this.giveTheChosenToAHand(hand);
      });
    }
    this.host.listen(this.host.el.rollMute, 'click', () => {
      this.silenceTheChosen();
    });
    this.host.listen(this.host.el.rollQuantize, 'click', () => {
      this.putTheChosenOnTheGrid();
    });
    this.host.listen(this.host.el.rollHumanize, 'click', () => {
      this.humanizeTheChosen();
    });
  }

  /** Makes the buttons of the dynamics a note is struck at, and listens to them, to the level asked and to how the level is said. */
  listenToTheLoudness(): void {
    this.host.listen(this.host.el.rollVelocityLevel, 'input', () => {
      this.showTheLoudnessAsked();
    });
    this.host.listen(this.host.el.rollVelocityLevel, 'change', () => {
      this.setTheLoudnessAsked();
    });
    // First, the notes given back to the flags over them; then a level of their own.
    const toTheFlags = this.host.doc.createElement('button');
    toTheFlags.type = 'button';
    toTheFlags.className = 'button roll-dynamics__flag';
    toTheFlags.dataset['dynamic'] = 'flag';
    toTheFlags.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" class="take-transport__icon"><path d="M14.4 6 14 4H5v17h2v-7h5.6l.4 2h7V6z" /></svg>';
    toTheFlags.setAttribute('aria-pressed', 'false');
    this.host.listen(toTheFlags, 'click', () => {
      this.writeTheChosenAt({ level: null, shade: 0 });
    });
    this.host.el.rollDynamics.replaceChildren(
      toTheFlags,
      ...DYNAMICS_OFFERED.map((level) => {
        const button = this.host.doc.createElement('button');
        button.type = 'button';
        button.className = 'button';
        button.dataset['dynamic'] = level;
        button.textContent = level;
        button.setAttribute('aria-pressed', 'false');
        this.host.listen(button, 'click', () => {
          this.writeTheChosenAt({ level, shade: 0 });
        });
        return button;
      }),
    );
    this.host.listen(this.host.el.rollVelocityAs, 'click', () => {
      this.host.runtime.controller.updateSettings({
        velocityAsDynamics: !this.host.runtime.controller.settings.velocityAsDynamics,
      });
      this.sayHowLoudTheChosenAre();
    });
  }
}
