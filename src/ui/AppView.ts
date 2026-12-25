import type { AppRuntime } from '../composition/createApp.js';
import { theSignatureOfTheScale, theTonicOfTheScale, theTonicPitchClass } from '../domain/harmony/scales.js';
import type { PracticeSession } from '../application/session/PracticeSession.js';
import type { SessionStatus } from '../application/session/SessionState.js';
import type { PositionEvent } from '../application/session/SessionEvents.js';
import {
  CLICK_NOTES_OF,
  CLICK_WHEN_CHOICES,
  CLICK_PATTERNS,
  type ClickNotesOf,
  dropoutCycleBars,
  type ChosenClickWhen,
  type ClickPattern,
} from '../application/ports/IMetronome.js';
import { COMMON_KEYS, KeySignature } from '../domain/model/KeySignature.js';
import { TimeSignature } from '../domain/model/TimeSignature.js';
import { alterationSign, midiToLabel } from '../domain/model/Pitch.js';
import {
  theBeatOfTheClickAt,
  theClickOfTheTake,
  withoutTheMuted,
  type HeardBeat,
  type KeyOfTheMusic,
  type MidiFileEvent,
} from '../domain/midi/MidiFile.js';
import { type StoredSketch } from '../application/SketchLibrary.js';
import { RULER_DIVISIONS, type RulerDivision } from '../application/rhythmRuler.js';
import { WHAT_OPENS, type ScoreOrder, type WhatOpens } from '../application/ScoreLibrary.js';
import { PAGE_TURNS, type PageTurns } from '../application/ports/IScoreRenderer.js';
import { CLICK_SILENCES, COUNT_IN_WHEN, type ClickSilence, type CountInWhen } from '../application/ports/IMetronome.js';
import {
  METRONOME_TAPS,
  DARK_SYSTEM_THEMES,
  PLAYED_NOTE_DISPLAYS,
  THEMES,
  type MetronomeTap,
  type PlayedNoteDisplay,
  type Theme,
} from '../application/PracticeController.js';
import { MIDDLE_C } from './replayKeys.js';
import { barLines, barNumberOf, measureIndexAt } from '../domain/model/Exercise.js';
import {
  SketchEditing,
  ROOM_IN_A_SKETCH,
  type SketchAsItWas,
  theLoudnessWrittenAt,
  theBeatAt,
} from './sketchEditing.js';
import { RollNavigation } from './rollNavigation.js';
import { SketchRecording } from './sketchRecording.js';
import { ChordFinder } from './chordFinder.js';
import { ChordsBeside, theUsualLoudness, type ChordWritten } from './chordsBeside.js';
import { ChangesAtABeat } from './changesAtABeat.js';
import { DriveSyncing } from './driveSyncing.js';
import { ScoreShelf } from './scoreShelf.js';
import { Solfege } from './solfege.js';
import { ChosenNotes } from './chosenNotes.js';
import { KeyMetreAndPace } from './keyMetreAndPace.js';
import { PointerOnTheDrawing } from './pointerOnTheDrawing.js';
import { SliceOnTheRuler } from './sliceOnTheRuler.js';
import { KeysOnTheStrip } from './keysOnTheStrip.js';
import { ColoursOfThePage } from './coloursOfThePage.js';
import { DrawerOfThePage } from './drawerOfThePage.js';
import { FilesOpened } from './filesOpened.js';
import { KeyboardConnected } from './keyboardConnected.js';
import { PaceAndSize } from './paceAndSize.js';
import { SheetsOverThePage } from './sheetsOverThePage.js';
import { MusicOfTheDrawing } from './musicOfTheDrawing.js';
import { SketchesList } from './sketchesList.js';
import { PageWrittenDown } from './pageWrittenDown.js';
import { TakesSheet } from './takesSheet.js';
import { OtherHandsMarker } from './otherHandsMarker.js';
import { ListeningToThePiece } from './listeningToThePiece.js';
import { ReplayOfTheRun } from './replayOfTheRun.js';
import { FallingLane } from './fallingLane.js';
import { KeysOnThePage } from './keysOnThePage.js';
import { BackupAndLogs } from './backupAndLogs.js';
import { SettingsSheet } from './settingsSheet.js';
import { PressDelay } from './pressDelay.js';
import { ResultOfTheRun } from './resultOfTheRun.js';
import { ReadingsSheet } from './readingsSheet.js';
import { TodaysPractice } from './todaysPractice.js';
import { PlanOfThePiece } from './planOfThePiece.js';
import { LadderControls } from './ladderControls.js';
import { ModesSheet } from './modesSheet.js';
import { SoundSettings } from './soundSettings.js';
import { MetronomeOnThePage } from './metronomeOnThePage.js';
import { PlacesInThePiece } from './placesInThePiece.js';
import { countOf, BEGIN_A_SKETCH_OF_A_TAKE } from './inWords.js';
import { sayWhetherIdle } from './dom.js';
import { ROLL_CLICK_LEAD_MS, RUN_ROLL_ID, SLICE_EDGE_MS, TAKE_TICK_MS } from './rollTiming.js';

import { expectedFor, notesStruckAt, soundsFor } from '../domain/timeline/Timeline.js';
import {
  clicksBefore,
  clicksUpTo,
  rollAsEvents,
  rollBeganAtMs,
  rollEndedAtMs,
  rollOfTheScore,
  barsCountedOnItsBeats,
  rollOfTheTake,
  takeWithTheNotesPasted,
  type ArpeggioWay,
  type ChangeCopied,
  type NoteCopied,
  type KeyNamed,
  type RolledPress,
  takeOfTheRun,
  type RunRoll,
  aKeyWasPlayedIn,
  theBeatNearest,
  theNextLineOfTheGrid,
  theLineOfTheGridUnder,
  theMusicsPlaceAt,
  momentOfTicks,
  type GridChoice,
} from '../application/session/RunRoll.js';
import {
  paintTheChords,
  paintThePedal,
  paintTheGrid,
  type NoteShownAhead,
  paintTheRuler,
  theInksOf,
  type RollInks,
  type RollViewport,
  type Surface,
} from './rollPainter.js';
import { RollScroller } from './rollScroller.js';
import {
  drawTheMap,
  drawThePitchMap,
  drawTheRoll,
  rowFromTap,
  theCanvasesOf,
  theKeysStripOf,
  theMapOfThePitches,
  stretchesIn,
  thePitchesOfTheRun,
  theSceneOfTheRoll,
  whatTheChordsSayAt,
  whatThePedalSaysAt,
  theKeyAt,
  whatTheGridSaysAt,
  whatTheRulerSaysAt,
  type RollCanvases,
  type RollPitches,
  type RollScene,
  shareOfTheRun,
  keepTheHeadInView,
  theRunScrolledUnderTheHead,
  scrollForTheWindowAt,
  theWindowOnTheRun,
  timeFromTap,
  theHeadsOf,
  type RollGhost,
  type RollHeads,
} from './rollView.js';
import { whatWasChanged, whereToSeeTheChange, type SketchDrawn } from './theChangeInView.js';
import { drawTheCircle, drawTheKeysUnderTheCircle } from './circleView.js';

import { theKeysOfTheChord } from '../domain/harmony/circleOfFifths.js';

/**
 * How often the waiting bar is drained.
 *
 * Ten times a second, which is smooth enough to watch fall and cheap enough
 * to be doing while somebody plays. The moment is read off the clock rather
 * than counted in ticks, so a late one loses nothing.
 */
const SURVIVAL_TICK_MS = 100;

/** How often a rest may be asked for, and what to call each answer. */
const REST_INTERVALS: readonly { readonly value: string; readonly label: string }[] = [
  { value: '20', label: 'Every 20 minutes' },
  { value: '30', label: 'Every 30 minutes' },
  { value: '45', label: 'Every 45 minutes' },
  { value: '60', label: 'Every 60 minutes' },
  { value: '0', label: 'Never' },
];






import type { Unsubscribe } from '../shared/EventEmitter.js';
import { fillSelect, requireElement, isFormControl } from './dom.js';
import { PAUSE_ICON, PLAY_ICON } from './icons.js';
import { DRUM_KIT, theDrumOf, theNotesAndTheDrumsSwapped } from '../domain/midi/drums.js';
import { takeWithTheDrumLoopsKeptInStep } from '../domain/midi/drumLoops.js';
import { DrumLoopEditing } from './drumLoopEditing.js';
import { DrivesNewerCopy } from './drivesNewerCopy.js';
import { SketchVersionsSheet } from './sketchVersionsSheet.js';
import { keepTheTrail, timeTheStart, traceTheStart } from '../shared/timeTheStart.js';
import { CLICK_LABELS, CLICK_WHEN_LABELS } from './clickInWords.js';
import { SAMPLE_LOADING_HINTS } from './soundInWords.js';
import { handsAfterToggling } from './handsPlaying.js';

/** The viewer's Back button as a rewind, and as a stop. */
const REWIND_ICON = 'M6 6h2v12H6zM9.5 12l8.5 6V6z';
const STOP_ICON = 'M6 6h12v12H6z';

/** How the way a chord is broken is said on its button. */
const ARPEGGIO_WAYS: Readonly<Record<ArpeggioWay, string>> = {
  up: 'up',
  down: 'down',
  upAndDown: 'up and back down',
};

/**
 * A canvas whose size is already known, so the painter is told it rather than
 * made to ask the page.
 */
function sized(canvas: HTMLCanvasElement, widePx: number, tallPx: number): Surface {
  return {
    clientWidth: widePx,
    clientHeight: tallPx,
    get width() {
      return canvas.width;
    },
    set width(value: number) {
      canvas.width = value;
    },
    get height() {
      return canvas.height;
    },
    set height(value: number) {
      canvas.height = value;
    },
    getContext: (kind) => canvas.getContext(kind),
  };
}

const CLICK_NOTES_LABELS: Readonly<Record<ClickNotesOf, string>> = {
  'my-hand': 'The notes I play',
  'both-hands': 'Every note, both hands',
};

/** Whose notes a stored or typed value names, or the reader's own. */
function readClickNotesOf(value: string): ClickNotesOf {
  return CLICK_NOTES_OF.includes(value as ClickNotesOf) ? (value as ClickNotesOf) : 'my-hand';
}

const RULER_LABELS: Readonly<Record<RulerDivision, string>> = {
  off: 'None',
  metronome: 'Follow metronome',
  half: 'Halves',
  quarter: 'Quarters',
  eighth: 'Eighths',
  sixteenth: 'Sixteenths',
  'thirty-second': 'Thirty-seconds',
};

/** When a count-in happens, said for a run and for a playback. */
const CLICK_SILENCE_LABELS: Readonly<Record<ClickSilence, string>> = {
  nothing: 'Nothing - click everything',
  'the-downbeat': 'The first beat of the bar',
  'the-beats': 'The beats, leaving the offbeats',
};

const CLICK_SILENCE_DESCRIPTIONS: Readonly<Record<ClickSilence, string>> = {
  nothing: 'Every click the pattern asks for is sounded.',
  'the-downbeat': 'The bar is yours to hold: nothing marks where it begins.',
  'the-beats':
    'Only what falls between the beats is sounded, so the beats are yours to place. Needs a ' +
    'pattern finer than the beat, and says nothing where there is none.',
};

const COUNT_IN_RUN_LABELS: Readonly<Record<CountInWhen, string>> = {
  never: 'Never',
  once: 'The first time only',
  every: 'Every time round',
};

const COUNT_IN_PLAYBACK_DESCRIPTIONS: Readonly<Record<CountInWhen, string>> = {
  never: 'The playback begins on its first note.',
  once: 'A count-in before it starts, so you can come in with it.',
  every:
    'And again before every repeat - which means each time round starts afresh rather than ' +
    'running straight on.',
};

const PAGE_TURN_LABELS: Readonly<Record<PageTurns, string>> = {
  preview: 'Turn them, and show the next page early',
  automatic: 'Turn them as the music leaves',
  manual: 'I turn them myself',
};

const PAGE_TURN_DESCRIPTIONS: Readonly<Record<PageTurns, string>> = {
  preview:
    'A page turn is the hardest moment to read across, so the top of the next page ' +
    'is drawn where the system you have finished used to be.',
  automatic: 'The page follows the music, and nothing is shown before its time.',
  manual:
    'For a piece already learned: the page waits for you, and arrows appear at the ' +
    'foot of the score. The arrow keys turn it too.',
};

const OPENING_LABELS: Readonly<Record<WhatOpens, string>> = {
  generated: 'A new exercise',
  last: 'The score I read last',
  random: 'One of my scores, at random',
  lastSketch: 'The sketch I worked on last',
  lastOfAll: 'Whatever I had open last',
};

const OPENING_DESCRIPTIONS: Readonly<Record<WhatOpens, string>> = {
  generated: 'Material generated at the level the ladder has reached.',
  last: 'The piece you were working on, where the library has it.',
  random:
    'Something to read is already there, so the question becomes whether to play it. ' +
    'Falls back to a new exercise while nothing is kept.',
  lastSketch:
    'The sketch you last edited or wrote down, open in the editor, and written down as a score ' +
    'under it. Falls back to a new exercise while there is none.',
  lastOfAll:
    'The score you read last, the sketch you worked on last, or the Solfege exercise you opened last, ' +
    'whichever was latest - a Solfege one asked as it was, with other notes. ' +
    'Falls back to a new exercise while there is none of them.',
};

const RULER_DESCRIPTIONS: Readonly<Record<RulerDivision, string>> = {
  off: 'Nothing ruled through the bars.',
  metronome: 'A line wherever the metronome clicks - on the beat, or on its parts - in the metre of each bar, 6/8 as well.',
  half: 'A line at every half note - the broad shape of a slow piece.',
  quarter: 'A line at every quarter, so the beats of the bar can be seen.',
  eighth: 'A line at every eighth, for reading offbeats against the beat.',
  sixteenth: 'A line at every sixteenth, for a bar that is full of them.',
  'thirty-second': 'Every thirty-second, which is a grid more than a ruler.',
};

/** When a stored or typed value says to count in, or the given fallback. */
function readCountIn(value: string, fallback: CountInWhen): CountInWhen {
  return COUNT_IN_WHEN.includes(value as CountInWhen) ? (value as CountInWhen) : fallback;
}

/** The way of turning a stored or typed value names, or the usual one. */
function readPageTurns(value: string): PageTurns {
  return PAGE_TURNS.includes(value as PageTurns) ? (value as PageTurns) : 'preview';
}

const METRONOME_TAP_LABELS: Readonly<Record<MetronomeTap, string>> = {
  'opens-its-sheet': 'Opens this sheet',
  'turns-it-off-and-on': 'Turns the metronome off and on',
};

const METRONOME_TAP_DESCRIPTIONS: Readonly<Record<MetronomeTap, string>> = {
  'opens-its-sheet': 'Holding the button turns the metronome off and on.',
  'turns-it-off-and-on': 'Holding the button, or a right click, opens this sheet.',
};

/** What a tap on the metronome's button does, as a stored or typed value names it. */
function readMetronomeTap(value: string): MetronomeTap {
  return METRONOME_TAPS.includes(value as MetronomeTap) ? (value as MetronomeTap) : 'opens-its-sheet';
}

/** The opening a stored or typed value names, falling back to generating. */
function readWhatOpens(value: string): WhatOpens {
  return WHAT_OPENS.includes(value as WhatOpens) ? (value as WhatOpens) : 'generated';
}

/** The ruling a stored or typed value names, or none at all. */
function readRuler(value: string): RulerDivision {
  return RULER_DIVISIONS.includes(value as RulerDivision) ? (value as RulerDivision) : 'off';
}

function dropoutDescription(when: ChosenClickWhen, countInBars: number): string {
  if (when === 'always') {
    return 'The click plays all the way through.';
  }
  if (when === 'count-in-only') {
    // Chosen together with no count-in, this asks for silence and nothing
    // else, which is worth saying rather than leaving to be discovered.
    return countInBars > 0
      ? 'You are given the tempo and then left with it for the whole run.'
      : 'There is no count-in to give you the tempo, so nothing will sound at all.';
  }
  if (when === 'with-me') {
    // It fell through to the cycle below, which has no bars to name for it and
    // said the click would leave the reader alone for nought bars at a time.
    return 'Every click is where you put it. Nothing sounds until you play.';
  }
  if (when === 'with-my-bars') {
    return 'A steady click inside the bar, started again on your own downbeat at each bar line.';
  }
  const bars = dropoutCycleBars(when) ?? 0;
  return (
    `The click leaves you alone for ${bars} bar${bars === 1 ? '' : 's'} at a time. ` +
    'You find out on its return whether you drifted.'
  );
}

const CLICK_DESCRIPTIONS: Readonly<Record<ClickPattern, string>> = {
  downbeat: 'One click per bar. You keep the pulse inside it.',
  pulse: 'The felt beat: two dotted quarters in 6/8, four quarters in 4/4.',
  division: 'Halves the beat, or thirds it in compound time.',
  subdivision: 'The finest click. Useful for sixteenths, busy everywhere else.',
  notes:
    'A click as each note falls - the rhythm of the music, heard. The count-in is ' +
    'beaten as ever, and where the music waits for you it clicks on the beat.',
};

/**
 * Where the veil sits, as one ordered menu from tidying to demanding.
 *
 * Dimming what is behind and hiding what is under the fingers are the same
 * act at different distances, so they are one control: two checkboxes would
 * let the reader ask for both and mean nothing by it.
 */
const READ_AHEAD_CHOICES: readonly { readonly value: string; readonly label: string }[] = [
  { value: 'off', label: 'Never' },
  { value: '0', label: 'Once I have played them' },
  { value: '1', label: 'As I reach them' },
  { value: '2', label: 'One step before I reach them' },
];

const READ_AHEAD_DESCRIPTIONS: Readonly<Record<string, string>> = {
  off: 'The whole page stays on screen.',
  '0': 'The page empties behind you. Nothing is demanded; there is just less to look at.',
  '1': 'The note under your fingers is already gone, so it has to have been read first.',
  '2': 'Two steps of reading ahead. Harsh, and the fastest way to stop reading note by note.',
};

function readAheadValue(steps: number | null): string {
  return steps === null ? 'off' : String(steps);
}

function parseReadAhead(value: string): number | null {
  const steps = Number.parseInt(value, 10);
  return Number.isFinite(steps) ? steps : null;
}

const THEME_LABELS: Readonly<Record<Theme, string>> = {
  system: 'System',
  light: 'Light',
  'light-dark-dialogs': 'Light, dark dialogs',
  dark: 'Dark',
};

const PLAYED_NOTE_LABELS: Readonly<Record<PlayedNoteDisplay, string>> = {
  live: 'As I play them',
  'at-end': 'Only when the run ends',
  hidden: 'Never',
};

const PLAYED_NOTE_DESCRIPTIONS: Readonly<Record<PlayedNoteDisplay, string>> = {
  live: 'Each press appears on the page the moment it lands.',
  'at-end':
    'The page stays as the engraver drew it, and the whole reading appears at once when you stop.',
  hidden: 'Your presses are judged and scored, but never drawn.',
};

function readPlayedNotes(value: string): PlayedNoteDisplay {
  return PLAYED_NOTE_DISPLAYS.includes(value as PlayedNoteDisplay)
    ? (value as PlayedNoteDisplay)
    : 'live';
}

const TIME_SIGNATURES = ['4/4', '3/4', '2/4', '3/8', '6/8'] as const;

/**
 * The selectors' answer where a rung draws its key or metre afresh for each
 * exercise. Never a value the settings hold: choosing a key by hand is what
 * leaves the route, and this is the route.
 */
const DRAWN = 'drawn';

/** How a selector names the set a rung draws from. */
function drawnFrom(names: readonly string[], noun: string): string {
  return names.length <= 4
    ? `Drawn each time: ${names.join(', ')}`
    : `Drawn each time from ${String(names.length)} ${noun}`;
}

/** Offers, or takes away, the selector's answer for a rung that draws. */
function offerTheDraw(select: HTMLSelectElement, label: string | null): void {
  select.querySelector(`option[value="${DRAWN}"]`)?.remove();
  if (label === null) {
    return;
  }
  const option = select.ownerDocument.createElement('option');
  option.value = DRAWN;
  option.textContent = label;
  select.prepend(option);
  select.value = DRAWN;
}

/**
 * Whether a control is one pressed rather than typed into: a button, a box
 * ticked, a slider dragged, a list chosen from. Pressed by the pointer, the
 * browser leaves the focus on it all the same. A field typed into is never
 * given up so: a key there is text, however the focus came.
 */
function pressedRatherThanTyped(element: Element | null): element is HTMLElement {
  if (element === null) {
    return false;
  }
  const tag = element.tagName;
  const type = tag === 'INPUT' ? (element.getAttribute('type') ?? 'text') : '';
  return tag === 'BUTTON' || tag === 'SELECT' || ['checkbox', 'radio', 'range'].includes(type);
}

function readClickWhen(value: string): ChosenClickWhen {
  return CLICK_WHEN_CHOICES.includes(value as ChosenClickWhen) ? (value as ChosenClickWhen) : 'always';
}

/** Matches what the stored-settings codec will accept back. */
const MIN_BARS = 1;
const MAX_BARS = 32;

function keyValue(key: KeySignature): string {
  return `${key.fifths}:${key.mode}`;
}

function parseKeyValue(value: string): KeySignature {
  const [fifths, mode] = value.split(':');
  return new KeySignature(Number.parseInt(fifths ?? '0', 10), mode === 'minor' ? 'minor' : 'major');
}

/**
 * Vanilla DOM presentation layer.
 *
 * The view only reads controller/session state and writes to elements: it
 * holds no practice logic of its own, which is what allows every rule in the
 * trainer to be tested without a browser.
 */
export class AppView {
  readonly runtime: AppRuntime;
  readonly doc: Document;
  readonly subscriptions: Unsubscribe[] = [];
  private sessionSubscriptions: Unsubscribe[] = [];
  private previewTimer: ReturnType<typeof setInterval> | null = null;

  private survivalTick: ReturnType<typeof setInterval> | null = null;
  private rollTick: ReturnType<typeof setInterval> | null = null;
  /** A frame asked for to redraw the map's box, and not yet arrived. */
  private mapFrame: number | null = null;
  /** The notes of the drawing by pitch, for the map down its side. */
  private rollPitches: RollPitches | null = null;
  /** The head's marks, found once as the drawing is made rather than looked for every frame. */
  rollHeads: RollHeads | null = null;
  /** What the drawing shows, placed in the run's own time: see `RollScene`. */
  drawnScene: RollScene | null = null;
  /** The canvases it is painted on and the strip of keys, found once as it is drawn. */
  rollCanvases: RollCanvases | null = null;
  rollKeysStrip: HTMLElement | null = null;
  /** Where the view stands on the drawing: see `RollScroller`. */
  readonly rollScroller = new RollScroller();
  /** The circle of fifths beside a sketch's chords. See `showTheCircle`. */
  readonly circleDrawing: SVGSVGElement;
  /** The octave of keys under it, by their pitch. */
  readonly circleKeys: ReadonlyMap<number, HTMLElement>;
  /**
   * Where the marker was last put on the drawing, which Back returns the head
   * to; the beginning until it is put anywhere.
   */
  rollPlacedAtMs = 0;
  /** Which of the scores sheet's two lists it shows; see `showTheList`. */
  scoresListShown: 'scores' | 'sketches' | 'solfege' = 'scores';
  /** How tall a row is, and the ruler and the pedal lane, as last measured. */
  rollLook = { rowPx: 13, rulerTallPx: 0, chordsTallPx: 0, pedalTallPx: 0 };
  /** The colours it is painted in, read off the stylesheet once and again when those change. */
  rollInks: RollInks | null = null;
  /** What that map last drew, so a scroll that changes nothing on it redraws nothing. */
  private pitchMarksDrawn = '';
  /** Clicks of the run already handed to the metronome by this playback. */
  private rollClicksSent = 0;
  /** The lap of a slice going round those clicks were counted in: see `soundTheBeat`. */
  private rollLapClicked = 0;
  /** And how many clicks of the lap after it were handed over ahead, as its notes are. */
  private rollClicksOfTheNextLap = 0;
  /** Where the marker stood as the drawing was shown, so shutting it carries the marker only where it was put: see `closeTheRoll`. */
  private headWhereShown: number | null = null;
  /**
   * How tall a row of pitch is drawn, in pixels.
   *
   * Here rather than on a control of its own, because a pinch down the page is
   * the whole of how it is asked for: the width has a slider because he found
   * the gesture first and the slider second, and the height has not been asked
   * for anywhere but under two fingers. The stylesheet's own value is the same
   * number, and is what is drawn until the first pinch.
   */
  rollRowPx = 13;
  /**
   * Whether the gesture that is ending moved something - the drawing under a
   * finger, a note or the pedal dragged. A finger coming up off an element is
   * a click as far as the page is concerned, and a press that moved something
   * was not one.
   */
  panned = false;
  /** The rows of the keys sounding now: see `lightTheSoundingRows`. */
  private soundingRows: readonly number[] = [];

  /** What the rows sounding last were, so a frame that changes nothing draws nothing. */
  private soundingRowsSaid = '';
  /**
   * The drums whose letters are down, one for each: a drum held on both
   * rows of letters is down until both come up. Lit on their rows as keys
   * held are, and nothing else's - not a chord's, which they would be as keys.
   */
  readonly drumsDown: number[] = [];
  /** The stretch of the run the map down the side last marked, to mark again when a key sounds. */
  private pitchWindow: { readonly fromShare: number; readonly widthShare: number } | null = null;
  /**
   * Where the head stands while nothing is sounding, in milliseconds.
   *
   * Kept here rather than asked of the player, because the player has no
   * position until it has been given something to play - and the reader may put
   * the head somewhere before ever pressing play. It is where a playback starts
   * from, which is what makes a tap on the grid mean anything at all.
   */
  rollAtMs = 0;

  /**
   * The notes last copied in this page, for the paste button where the
   * clipboard cannot be read - an app's browser without the API, or a page
   * not served securely - and where it holds something else.
   */
  notesCopiedHere: readonly NoteCopied[] | null = null;

  /**
   * Or the change of key, metre or pace last copied from a flag. Copying it
   * lets go of the notes copied here, and notes copied are pasted before it,
   * so the paste button pastes whichever was copied last.
   */
  changeCopiedHere: ChangeCopied | null = null;

  /**
   * Whether the control with the focus was given it by a pointer pressing
   * it, rather than reached by the keyboard: see `bindSpaceBar`.
   */
  private focusCameByThePointer = false;

  /**
   * Whether a drag from empty space on such a drawing draws a box to choose
   * notes by - a mouse's as a finger's, as the selection tool says on a
   * sketch. Without it a finger moves the drawing and a mouse points.
   */
  boxOnTheViewer = false;
  /**
   * The playing the picture is of, or `null` for the run just played.
   *
   * A kept recording or a reading out of the history: the picture draws
   * presses and pedal spans against time, and both of those are exactly that
   * written down - so looking at one asks for no second drawing, only for a
   * different answer to "which roll". His: "можливість відчинити будь який
   * recording у MIDI viewer". Each carries what it is and why there is no
   * passage in it to practise, since neither is of the score in front of the
   * reader now.
   */
  theOtherRollShowing: {
    readonly roll: RunRoll;
    readonly what: string;
    readonly why: string;
    readonly isScore?: boolean;
    /**
     * Whether it was played against the score open now, as that score is now -
     * so that the notes the score asks for belong under it.
     */
    readonly ofTheOpenScore: boolean;
    /** What its bars are called, where the open score's numbers are not theirs. */
    readonly barLabel?: (positionTicks: number) => string | null;
    /** The recording it is, where it is one, which a sketch can be begun from. */
    readonly recording?: string;
    /**
     * Where it is a sketch only to be looked at - as the drive has it, or a
     * version of one kept here - what the edit button says about it.
     */
    readonly onlyToLookAt?: string;
    /**
     * The recording it is, where it is one: which, the key chosen on it to be
     * changed, and what it was before each change, the last change last.
     */
    readonly sketch?: {
      readonly id: string;
      /** Whether a touch on the drawing edits the notes rather than placing the marker. */
      readonly editing: boolean;
      /** The keys chosen on it to be changed, a tap at a time. */
      readonly chosen: readonly KeyNamed[];
      /**
       * What a press on empty space does while it is edited: the pencil
       * writes a note, and a finger moves the drawing; selection draws a box
       * around the notes to choose, with a finger as with the mouse.
       */
      readonly tool: 'pencil' | 'selection';
      /**
       * Whether its drums are being written rather than its notes: drawn and
       * changed in their place, the notes left as they are. See
       * `theSketchAsDrawn`.
       */
      readonly drums: boolean;
      /** What it was before each change, the last last: its notes, its beats and the notes chosen. */
      readonly before: readonly SketchAsItWas[];
      /** What each undo took it back from, the last last, for a redo to bring back; gone at the next change. */
      readonly after: readonly SketchAsItWas[];
    };
  } | null = null;

  /** How far down the notes of a sketch were looked at, while its drums are written: see `writeTheDrums`. */
  private notesLookedAtFrom: number | null = null;
  /** Whether the reader has already been given this page. */
  hasLooked = false;

  readonly el: {
    app: HTMLElement;
    focusBar: HTMLElement;
    liveHits: HTMLElement;
    score: HTMLElement;
    scoreCover: HTMLElement;
    scoreCoverText: HTMLElement;
    scoreCard: HTMLElement;
    scoreCount: HTMLElement;
    scoreEngraving: HTMLElement;
    drillPill: HTMLButtonElement;
    sheetDrill: HTMLElement;
    drillWhere: HTMLElement;
    drillSteps: HTMLOListElement;
    drillClose: HTMLButtonElement;
    drillStop: HTMLButtonElement;
    drillStart: HTMLButtonElement;
    drillDescription: HTMLElement;
    drillBars: HTMLInputElement;
    scoreRest: HTMLElement;
    restHeading: HTMLElement;
    restTip: HTMLElement;
    restRing: SVGElement;
    restRingArc: SVGCircleElement;
    restLeft: HTMLOutputElement;
    restEvery: HTMLSelectElement;
    restEverySettings: HTMLSelectElement;
    restTake: HTMLButtonElement;
    restLater: HTMLButtonElement;
    restSnooze: HTMLElement;
    scoreVerdict: HTMLElement;
    focusPlay: HTMLButtonElement;
    focusPlayIcon: SVGPathElement;
    focusReplay: HTMLButtonElement;
    focusHandle: HTMLButtonElement;
    focusHealth: HTMLElement;
    focusPlayFrame: HTMLElement;
    focusHands: HTMLButtonElement;
    focusPassage: HTMLElement;
    focusMetronome: HTMLButtonElement;
    freeBeatsFewer: HTMLButtonElement;
    freeBeatsMore: HTMLButtonElement;
    freeBeatsCount: HTMLOutputElement;
    freeFromScore: HTMLButtonElement;
    freeBeatsDots: HTMLElement;
    freeTap: HTMLButtonElement;
    metronomeOn: HTMLButtonElement;
    scoreListening: HTMLButtonElement;
    freeChord: HTMLOutputElement;
    focusChordNames: HTMLButtonElement;
    scoreListeningText: HTMLElement;
    focusRepeat: HTMLButtonElement;
    focusBare: HTMLButtonElement;
    pagedScore: HTMLInputElement;
    repeatNumbers: HTMLInputElement;
    traceTheStart: HTMLInputElement;
    timingTrail: HTMLElement;
    timingTrailLines: HTMLElement;
    driveSync: HTMLButtonElement;
    driveCode: HTMLButtonElement;
    driveStatus: HTMLElement;
    driveOnly: HTMLUListElement;
    driveSketches: HTMLUListElement;
    driveSketchesSaid: HTMLElement;
    offerToSync: HTMLInputElement;
    yourName: HTMLInputElement;
    settingsSearch: HTMLInputElement;
    settingsSearchCount: HTMLOutputElement;
    settingsSearchPrevious: HTMLButtonElement;
    settingsSearchNext: HTMLButtonElement;
    scoreSync: HTMLButtonElement;
    scoreSyncText: HTMLElement;
    storageTotal: HTMLElement;
    storageBar: HTMLElement;
    storageLegend: HTMLUListElement;
    storageKept: HTMLElement;
    storageSmall: HTMLElement;
    focusSmaller: HTMLButtonElement;
    focusBigger: HTMLButtonElement;
    focusZoom: HTMLOutputElement;
    focusHandLeft: SVGElement;
    focusHandRight: SVGElement;
    focusHealthFill: HTMLElement;
    playingAhead: HTMLSelectElement;
    immediateStart: HTMLInputElement;
    dimUnplayed: HTMLInputElement;
    pageTurns: HTMLSelectElement;
    pageTurnsDescription: HTMLElement;
    scoreToday: HTMLElement;
    scoreTodayText: HTMLOutputElement;
    scoreWeek: HTMLElement;
    scoreModes: HTMLElement;
    scorePages: HTMLElement;
    scorePageBack: HTMLButtonElement;
    scorePageOn: HTMLButtonElement;
    scorePageAt: HTMLOutputElement;
    hearOtherHand: HTMLInputElement;
    rushingCounts: HTMLInputElement;
    markListening: HTMLInputElement;
    showPlaybackNotes: HTMLInputElement;
    rulerCursor: HTMLInputElement;
    rulerStrength: HTMLInputElement;
    rulerStrengthValue: HTMLOutputElement;
    rhythmRuler: HTMLSelectElement;
    rhythmRulerDescription: HTMLElement;
    focusDrawer: HTMLElement;
    focusRow: HTMLElement;
    focusSpeed: HTMLElement;
    focusStop: HTMLButtonElement;
    focusKeyboard: HTMLButtonElement;
    focusRewind: HTMLButtonElement;
    focusSlower: HTMLButtonElement;
    focusFaster: HTMLButtonElement;
    focusTempo: HTMLOutputElement;
    scoresFresh: HTMLButtonElement;
    scoresFreshRow: HTMLElement;
    scoresTools: HTMLElement;
    scoresShowScores: HTMLButtonElement;
    scoresShowSketches: HTMLButtonElement;
    scoresShowSolfege: HTMLButtonElement;
    solfege: HTMLElement;
    solfegeComplexKey: HTMLSelectElement;
    solfegeComplexScale: HTMLSelectElement;
    solfegeComplexOpen: HTMLButtonElement;
    solfegeIntervalsWhich: HTMLElement;
    solfegeIntervalsWay: HTMLSelectElement;
    solfegeIntervalsOpen: HTMLButtonElement;
    scoreHearAgain: HTMLButtonElement;
    scoreAnswers: HTMLElement;
    scoreAnswersStreak: HTMLOutputElement;
    scoreAnswersNext: HTMLButtonElement;
    scoreAnswersAgain: HTMLButtonElement;
    scoreAnswersTap: HTMLButtonElement;
    scoreAnswersAsks: HTMLElement;
    scoreAnswersParts: HTMLElement;
    solfegeIntervalsNameThem: HTMLButtonElement;
    solfegeIntervalsHearName: HTMLButtonElement;
    solfegeChordsAsks: HTMLSelectElement;
    solfegeChordsOpen: HTMLButtonElement;
    solfegeChordsByEar: HTMLButtonElement;
    solfegeFunctionsByEar: HTMLButtonElement;
    solfegeCadencesKey: HTMLSelectElement;
    solfegeCadencesMode: HTMLSelectElement;
    solfegeCadencesOpen: HTMLButtonElement;
    solfegeCadencesByEar: HTMLButtonElement;
    solfegeRhythmLevel: HTMLSelectElement;
    solfegeRhythmOpen: HTMLButtonElement;
    solfegeRhythmRead: HTMLButtonElement;
    solfegeKeysAs: HTMLSelectElement;
    solfegeKeysOpen: HTMLButtonElement;
    solfegeFunctionsKey: HTMLSelectElement;
    solfegeFunctionsMode: HTMLSelectElement;
    solfegeFunctionsOpen: HTMLButtonElement;
    solfegeProgressionsWhich: HTMLSelectElement;
    solfegeProgressionsKey: HTMLSelectElement;
    solfegeProgressionsMode: HTMLSelectElement;
    solfegeProgressionsWhere: HTMLSelectElement;
    solfegeProgressionsOpen: HTMLButtonElement;
    solfegeTransposeKey: HTMLSelectElement;
    solfegeTransposeMode: HTMLSelectElement;
    solfegeTransposeBy: HTMLSelectElement;
    solfegeTransposeOpen: HTMLButtonElement;
    solfegeDictationKey: HTMLSelectElement;
    solfegeDictationMode: HTMLSelectElement;
    solfegeDictationBars: HTMLSelectElement;
    solfegeDictationRhythm: HTMLSelectElement;
    solfegeDictationOpen: HTMLButtonElement;
    solfegeDictationName: HTMLButtonElement;
    sketchesList: HTMLElement;
    sketchesEmpty: HTMLElement;
    sketchesNew: HTMLButtonElement;
    scoresRung: HTMLElement;
    scoresExercise: HTMLButtonElement;
    sheetExercise: HTMLElement;
    exerciseClose: HTMLElement;
    ladderTrack: HTMLElement;
    grades: HTMLElement;
    gradeNew: HTMLElement;
    gradeNotYet: HTMLElement;
    midiStatus: HTMLElement;
    pedalStatus: HTMLElement;
    connectMidi: HTMLButtonElement;
    midiInput: HTMLSelectElement;
    midiHint: HTMLElement;
    result: HTMLElement;
    drill: HTMLButtonElement;
    verdictFresh: HTMLButtonElement;
    focusKeep: HTMLButtonElement;
    focusKeepText: HTMLElement;
    focusRecord: HTMLElement;
    focusRecordEye: HTMLButtonElement;
    focusTakes: HTMLButtonElement;
    focusScores: HTMLButtonElement;
    sheetMetronome: HTMLElement;
    metronomeClose: HTMLButtonElement;
    sheetTakes: HTMLElement;
    sheetScores: HTMLElement;
    scoreReading: HTMLButtonElement;
    sheetRoll: HTMLElement;
    rollBody: HTMLElement;
    rollKeep: HTMLButtonElement;
    rollEdit: HTMLButtonElement;
    rollPassage: HTMLElement;
    rollVelocity: HTMLElement;
    rollVelocityLevel: HTMLInputElement;
    rollVelocityAs: HTMLButtonElement;
    rollDynamics: HTMLElement;
    rollVelocityTicks: HTMLElement;
    rollVelocitySaid: HTMLOutputElement;
    rollHands: HTMLElement;
    rollMute: HTMLButtonElement;
    rollSketchStart: HTMLElement;
    rollAuthorGroup: HTMLElement;
    rollAuthor: HTMLInputElement;
    rollKey: HTMLSelectElement;
    rollScale: HTMLSelectElement;
    rollHearScale: HTMLButtonElement;
    rollMetre: HTMLSelectElement;
    rollTempo: HTMLInputElement;
    rollHearPace: HTMLButtonElement;
    rollHandLeft: HTMLButtonElement;
    rollHandPitch: HTMLButtonElement;
    rollHandRight: HTMLButtonElement;
    rollQuantize: HTMLButtonElement;
    rollHumanize: HTMLButtonElement;
    rollDelete: HTMLButtonElement;
    rollSelect: HTMLButtonElement;
    rollDrums: HTMLButtonElement;
    rollDrumsHeard: HTMLButtonElement;
    rollDrumLoop: HTMLButtonElement;
    rollUndo: HTMLButtonElement;
    rollRedo: HTMLButtonElement;
    rollChordsOpen: HTMLButtonElement;
    rollChartOpen: HTMLButtonElement;
    rollGoals: readonly HTMLButtonElement[];
    rollGoalsSays: HTMLElement;
    rollChart: HTMLElement;
    rollMark: HTMLButtonElement;
    sheetRollMark: HTMLElement;
    rollMarkTitle: HTMLElement;
    rollMarkMetre: HTMLSelectElement;
    rollMarkKey: HTMLSelectElement;
    rollMarkScale: HTMLSelectElement;
    rollMarkHearScale: HTMLButtonElement;
    rollMarkTempo: HTMLInputElement;
    rollMarkTap: HTMLButtonElement;
    rollMarkHearPace: HTMLButtonElement;
    rollMarkDynamic: HTMLSelectElement;
    rollMarkSection: HTMLInputElement;
    rollMarkReached: HTMLSelectElement;
    rollMarkRemove: HTMLButtonElement;
    rollMarkInsert: HTMLButtonElement;
    rollMarkDeleteBar: HTMLButtonElement;
    rollMarkYes: HTMLButtonElement;
    rollMarkNo: HTMLButtonElement;
    rollChords: HTMLElement;
    rollSide: HTMLElement;
    rollCircle: HTMLElement;
    rollCircleNames: HTMLButtonElement;
    rollCircleKeysShown: HTMLButtonElement;
    rollCircleKeys: HTMLElement;
    rollCircleDraft: HTMLElement;
    rollCircleDraftYes: HTMLButtonElement;
    rollCircleDraftNo: HTMLButtonElement;
    rollChordsOfTheKey: HTMLElement;
    rollChordsList: HTMLElement;
    chordFinder: HTMLElement;
    chordFinderOpen: HTMLButtonElement;
    chordFinderSizes: readonly HTMLButtonElement[];
    chordFinderSays: HTMLElement;
    chordFinderList: HTMLElement;
    chordFinderWrite: HTMLButtonElement;
    rollChordsKeep: HTMLButtonElement;
    rollChordsForget: HTMLButtonElement;
    rollCopyChosen: HTMLButtonElement;
    rollArpeggioUp: HTMLButtonElement;
    rollArpeggioDown: HTMLButtonElement;
    rollArpeggioUpAndDown: HTMLButtonElement;
    rollPaste: HTMLButtonElement;
    rollTitle: HTMLElement;
    rollBox: HTMLElement;
    rollChord: HTMLOutputElement;
    rollChordHeld: HTMLOutputElement;
    rollChordHeldName: HTMLElement;
    rollRename: HTMLInputElement;
    rollMap: HTMLElement;
    rollMapWindow: HTMLElement;
    rollMapHead: HTMLElement;
    rollPitchMap: HTMLElement;
    rollPitchMapWindow: HTMLElement;
    rollFrom: HTMLButtonElement;
    rollTo: HTMLButtonElement;
    rollPassageWhat: HTMLElement;
    rollPractise: HTMLButtonElement;
    rollZoom: HTMLInputElement;
    rollSnap: HTMLInputElement;
    rollGhosts: HTMLInputElement;
    rollSlips: HTMLInputElement;
    rollScrollPlayback: HTMLInputElement;
    rollSounds: HTMLButtonElement;
    rollHeadAt: HTMLInputElement;
    rollHeadAtValue: HTMLOutputElement;
    rollOptions: HTMLButtonElement;
    sheetRollOptions: HTMLElement;
    rollOptionsClose: HTMLButtonElement;
    rollSpeed: HTMLSelectElement;
    rollClick: HTMLInputElement;
    rollGrid: HTMLSelectElement;
    rollPlay: HTMLButtonElement;
    rollPlayIcon: SVGPathElement;
    rollStop: HTMLButtonElement;
    rollRecord: HTMLButtonElement;
    rollStopIcon: SVGPathElement;
    rollClose: HTMLElement;
    sheetSettings: HTMLElement;
    settingsSections: HTMLElement;
    sheetPlaces: HTMLElement;
    focusPlaces: HTMLButtonElement;
    focusRoll: HTMLButtonElement;
    focusSketch: HTMLButtonElement;
    placesClose: HTMLButtonElement;
    sheetModes: HTMLElement;
    modesGrid: HTMLElement;
    frameChoices: readonly HTMLButtonElement[];
    modesClose: HTMLButtonElement;
    focusModes: HTMLButtonElement;
    settingsMetronome: HTMLButtonElement;
    focusSettings: HTMLButtonElement;
    settingsClose: HTMLButtonElement;
    takesClose: HTMLButtonElement;
    scoresClose: HTMLButtonElement;
    takesEmpty: HTMLElement;
    takeTransport: HTMLElement;
    takePlay: HTMLButtonElement;
    takePlayIcon: SVGPathElement;
    takePosition: HTMLOutputElement;
    takeDuration: HTMLOutputElement;
    takeScrub: HTMLInputElement;
    takeOnTheKeys: HTMLButtonElement;
    takeOffTheKeys: HTMLButtonElement;
    takeOnKeys: HTMLElement;
    replayOnKeys: HTMLElement;
    listenOnKeys: HTMLElement;
    listenGoesOn: HTMLButtonElement;
    listenGoesOnIcon: SVGPathElement;
    listenPrevious: HTMLButtonElement;
    listenNext: HTMLButtonElement;
    listenPosition: HTMLOutputElement;
    listenScrub: HTMLInputElement;
    listenDuration: HTMLOutputElement;
    replayPosition: HTMLOutputElement;
    replayScrub: HTMLInputElement;
    replayDuration: HTMLOutputElement;
    scoresEmpty: HTMLElement;
    scoresAdded: HTMLElement;
    sheetConfirm: HTMLElement;
    confirmText: HTMLElement;
    confirmYes: HTMLButtonElement;
    confirmNo: HTMLButtonElement;
    scoresList: HTMLUListElement;
    scoresOrder: HTMLSelectElement;
    sheetStars: HTMLElement;
    starsText: HTMLElement;
    starsValue: HTMLInputElement;
    starsNone: HTMLButtonElement;
    starsNo: HTMLButtonElement;
    starsYes: HTMLButtonElement;
    scoresSearch: HTMLInputElement;
    sheetReadings: HTMLElement;
    readingsList: HTMLUListElement;
    readingsEmpty: HTMLElement;
    readingsBest: HTMLInputElement;
    readingsThisPiece: HTMLInputElement;
    readingsThrough: HTMLInputElement;
    sheetReading: HTMLElement;
    readingTitle: HTMLElement;
    readingWhat: HTMLElement;
    readingRoll: HTMLButtonElement;
    readingReplay: HTMLButtonElement;
    replayKeys: HTMLElement;
    readingDelete: HTMLButtonElement;
    readingClose: HTMLButtonElement;
    readingsClose: HTMLButtonElement;
    focusReadings: HTMLButtonElement;
    sheetOffer: HTMLElement;
    offerText: HTMLElement;
    offerTake: HTMLButtonElement;
    offerKeep: HTMLButtonElement;
    offerLater: HTMLButtonElement;
    sheetVersions: HTMLElement;
    versionsText: HTMLElement;
    versionsList: HTMLElement;
    versionsEmpty: HTMLElement;
    versionsClose: HTMLButtonElement;
    sheetRename: HTMLElement;
    renameText: HTMLElement;
    renameName: HTMLInputElement;
    renameProblem: HTMLElement;
    confirmTyped: HTMLInputElement;
    renameYes: HTMLButtonElement;
    renameNo: HTMLButtonElement;
    whatOpens: HTMLSelectElement;
    whatOpensDescription: HTMLElement;
    scoresClear: HTMLButtonElement;
    takesList: HTMLUListElement;
    takesClear: HTMLButtonElement;
    takesKeptOnly: HTMLInputElement;
    scoresAdd: HTMLButtonElement;
    scoreFile: HTMLInputElement;
    ladderDown: HTMLButtonElement;
    ladderUp: HTMLButtonElement;
    ladderStep: HTMLElement;
    ladderDescription: HTMLElement;
    preset: HTMLSelectElement;
    presetDescription: HTMLElement;
    rhythm: HTMLSelectElement;
    rhythmDescription: HTMLElement;
    key: HTMLSelectElement;
    timeSignature: HTMLSelectElement;
    measures: HTMLInputElement;
    measuresValue: HTMLInputElement;
    tempo: HTMLInputElement;
    tempoValue: HTMLOutputElement;
    click: HTMLSelectElement;
    clickDescription: HTMLElement;
    clickNotesGroup: HTMLElement;
    clickNotes: HTMLSelectElement;
    dropout: HTMLSelectElement;
    dropoutDescription: HTMLElement;
    focusFrom: HTMLInputElement;
    focusTo: HTMLInputElement;
    focusBars: HTMLOutputElement;
    focusWhole: HTMLButtonElement;
    preview: HTMLInputElement;
    previewValue: HTMLOutputElement;
    countIn: HTMLInputElement;
    passageList: HTMLUListElement;
    passageEmpty: HTMLElement;
    passageName: HTMLInputElement;
    passageSave: HTMLButtonElement;
    clickSilences: HTMLSelectElement;
    clickSilencesDescription: HTMLElement;
    countInRun: HTMLSelectElement;
    countInPlayback: HTMLSelectElement;
    countInPlaybackDescription: HTMLElement;
    metronomeTap: HTMLSelectElement;
    metronomeTapDescription: HTMLElement;
    countInValue: HTMLOutputElement;
    tolerance: HTMLInputElement;
    latency: HTMLInputElement;
    latencyValue: HTMLOutputElement;
    latencyMeasure: HTMLButtonElement;
    latencyTest: HTMLButtonElement;
    latencyDescription: HTMLElement;
    saveBackup: HTMLButtonElement;
    openBackup: HTMLButtonElement;
    backupFile: HTMLInputElement;
    backupDescription: HTMLElement;
    saveJudging: HTMLButtonElement;
    copyJudging: HTMLButtonElement;
    saveTimings: HTMLButtonElement;
    copyTimings: HTMLButtonElement;
    toleranceValue: HTMLOutputElement;
    zoom: HTMLInputElement;
    zoomValue: HTMLOutputElement;
    showPlayed: HTMLSelectElement;
    theme: HTMLSelectElement;
    darkSystemTheme: HTMLSelectElement;
    showPlayedDescription: HTMLElement;
    readAhead: HTMLSelectElement;
    readAheadDescription: HTMLElement;
    cursorListening: HTMLInputElement;
    cursorRest: HTMLInputElement;
    sampleLoading: HTMLSelectElement;
    instrumentSound: HTMLSelectElement;
    soundFontFile: HTMLInputElement;
    instrumentSoundHint: HTMLElement;
    sampleLoadingHint: HTMLElement;
    networkState: HTMLElement;
    metronomeVolume: HTMLInputElement;
    metronomeVolumeValue: HTMLOutputElement;
    soundMetronomeVolume: HTMLInputElement;
    soundMetronomeVolumeValue: HTMLOutputElement;
    instrumentVolume: HTMLInputElement;
    instrumentVolumeValue: HTMLOutputElement;
    learnKnob: HTMLButtonElement;
    knobStatus: HTMLElement;
    learnMetronomeKnob: HTMLButtonElement;
    metronomeKnobStatus: HTMLElement;
    pitchClass: HTMLInputElement;
    audioFeedback: HTMLInputElement;
    computerKeyboard: HTMLInputElement;
  };

  /** What a pointer and the keys do to the notes of a sketch being edited: see `SketchEditing`. */
  readonly sketchEditing = new SketchEditing(this);
  readonly rollNavigation = new RollNavigation(this);
  readonly sketchRecording = new SketchRecording(this);
  readonly chordsBeside = new ChordsBeside(this);
  readonly chordFinder = new ChordFinder(this);
  readonly changesAtABeat = new ChangesAtABeat(this);
  readonly driveSyncing = new DriveSyncing(this);
  readonly scoreShelf = new ScoreShelf(this);
  readonly solfege = new Solfege(this);
  readonly chosenNotes = new ChosenNotes(this);
  readonly keyMetreAndPace = new KeyMetreAndPace(this);
  readonly pointerOnTheDrawing = new PointerOnTheDrawing(this);
  readonly sliceOnTheRuler = new SliceOnTheRuler(this);
  readonly keysOnTheStrip = new KeysOnTheStrip(this);
  readonly colours = new ColoursOfThePage(this);
  readonly drawer = new DrawerOfThePage(this);
  readonly files = new FilesOpened(this);
  readonly keyboard = new KeyboardConnected(this);
  readonly paceAndSize = new PaceAndSize(this);
  readonly sheets = new SheetsOverThePage(this);
  readonly musicDrawn = new MusicOfTheDrawing(this);
  readonly sketchesList = new SketchesList(this);
  readonly writtenDown = new PageWrittenDown(this);
  readonly takesSheet = new TakesSheet(this);
  readonly otherHandsMarker = new OtherHandsMarker(this);
  readonly listening = new ListeningToThePiece(this);
  readonly replay = new ReplayOfTheRun(this);
  readonly fallingLane = new FallingLane(this);
  readonly keysOnThePage = new KeysOnThePage(this);
  readonly backup = new BackupAndLogs(this);
  readonly settingsSheet = new SettingsSheet(this);
  readonly pressDelay = new PressDelay(this);
  readonly result = new ResultOfTheRun(this);
  readonly readings = new ReadingsSheet(this);
  readonly todaysPractice = new TodaysPractice(this);
  readonly plan = new PlanOfThePiece(this);
  readonly ladder = new LadderControls(this);
  readonly modesSheet = new ModesSheet(this);
  readonly soundSettings = new SoundSettings(this);
  readonly metronomeOnThePage = new MetronomeOnThePage(this);
  readonly places = new PlacesInThePiece(this);
  /** The loops of a sketch's drums, drawn and pulled: see `DrumLoopEditing`. */
  readonly drumLoops = new DrumLoopEditing(this);
  readonly sketchVersionsSheet = new SketchVersionsSheet(this);
  private readonly drivesNewerCopy = new DrivesNewerCopy(this);

  constructor(runtime: AppRuntime, doc: Document = document) {
    this.runtime = runtime;
    this.doc = doc;
    this.el = {
      app: requireElement(doc, 'app'),
      focusBar: requireElement(doc, 'focus-bar'),
      liveHits: requireElement(doc, 'live-hits'),
      score: requireElement(doc, 'score'),
      scoreCover: requireElement(doc, 'score-cover'),
      scoreCoverText: requireElement(doc, 'score-cover-text'),
      scoreCard: requireElement(doc, 'score-card'),
      scoreCount: requireElement(doc, 'score-count'),
      scoreEngraving: requireElement(doc, 'score-engraving'),
      drillPill: requireElement(doc, 'drill-pill'),
      sheetDrill: requireElement(doc, 'sheet-drill'),
      drillWhere: requireElement(doc, 'drill-where'),
      drillSteps: requireElement(doc, 'drill-steps'),
      drillClose: requireElement(doc, 'drill-close'),
      drillStop: requireElement(doc, 'drill-stop'),
      drillStart: requireElement(doc, 'drill-start'),
      drillDescription: requireElement(doc, 'drill-description'),
      drillBars: requireElement(doc, 'drill-bars'),
      scoreRest: requireElement(doc, 'score-rest'),
      restHeading: requireElement(doc, 'rest-heading'),
      restTip: requireElement(doc, 'rest-tip'),
      restRing: requireElement(doc, 'rest-ring'),
      restRingArc: requireElement(doc, 'rest-ring-arc'),
      restLeft: requireElement(doc, 'rest-left'),
      restEvery: requireElement(doc, 'rest-every'),
      restEverySettings: requireElement(doc, 'rest-every-settings'),
      restTake: requireElement(doc, 'rest-take'),
      restLater: requireElement(doc, 'rest-later'),
      restSnooze: requireElement(doc, 'rest-snooze'),
      scoreVerdict: requireElement(doc, 'score-verdict'),
      focusPlay: requireElement(doc, 'focus-play'),
      focusPlayIcon: requireElement(doc, 'focus-play-icon'),
      focusReplay: requireElement(doc, 'focus-replay'),
      focusHandle: requireElement(doc, 'focus-handle'),
      focusHealth: requireElement(doc, 'focus-health'),
      focusPlayFrame: requireElement(doc, 'focus-play-frame'),
      focusHands: requireElement(doc, 'focus-hands'),
      focusPassage: requireElement(doc, 'focus-passage'),
      focusMetronome: requireElement(doc, 'focus-metronome'),
      freeBeatsFewer: requireElement(doc, 'free-beats-fewer'),
      freeBeatsMore: requireElement(doc, 'free-beats-more'),
      freeBeatsCount: requireElement(doc, 'free-beats-count'),
      freeFromScore: requireElement(doc, 'free-from-score'),
      freeBeatsDots: requireElement(doc, 'free-beats-dots'),
      freeTap: requireElement(doc, 'free-tap'),
      metronomeOn: requireElement(doc, 'metronome-on'),
      scoreListening: requireElement(doc, 'score-listening'),
      freeChord: requireElement(doc, 'free-chord'),
      focusChordNames: requireElement(doc, 'focus-chord-names'),
      scoreListeningText: requireElement(doc, 'score-listening-text'),
      focusRepeat: requireElement(doc, 'focus-repeat'),
      focusBare: requireElement(doc, 'focus-bare'),
      pagedScore: requireElement(doc, 'paged-score'),
      repeatNumbers: requireElement(doc, 'repeat-numbers'),
      traceTheStart: requireElement(doc, 'trace-the-start'),
      timingTrail: requireElement(doc, 'timing-trail'),
      timingTrailLines: requireElement(doc, 'timing-trail-lines'),
      driveSync: requireElement(doc, 'drive-sync'),
      driveCode: requireElement(doc, 'drive-code'),
      driveStatus: requireElement(doc, 'drive-status'),
      driveOnly: requireElement(doc, 'drive-only'),
      driveSketches: requireElement(doc, 'drive-sketches'),
      driveSketchesSaid: requireElement(doc, 'drive-sketches-said'),
      offerToSync: requireElement(doc, 'offer-to-sync'),
      yourName: requireElement(doc, 'your-name'),
      settingsSearch: requireElement(doc, 'settings-search'),
      settingsSearchCount: requireElement(doc, 'settings-search-count'),
      settingsSearchPrevious: requireElement(doc, 'settings-search-previous'),
      settingsSearchNext: requireElement(doc, 'settings-search-next'),
      scoreSync: requireElement(doc, 'score-sync'),
      scoreSyncText: requireElement(doc, 'score-sync-text'),
      storageTotal: requireElement(doc, 'storage-total'),
      storageBar: requireElement(doc, 'storage-bar'),
      storageLegend: requireElement(doc, 'storage-legend'),
      storageKept: requireElement(doc, 'storage-kept'),
      storageSmall: requireElement(doc, 'storage-small'),
      focusSmaller: requireElement(doc, 'focus-smaller'),
      focusBigger: requireElement(doc, 'focus-bigger'),
      focusZoom: requireElement(doc, 'focus-zoom'),
      focusHandLeft: requireElement(doc, 'focus-hand-left'),
      focusHandRight: requireElement(doc, 'focus-hand-right'),
      focusHealthFill: requireElement(doc, 'focus-health-fill'),
      playingAhead: requireElement(doc, 'playing-ahead'),
      immediateStart: requireElement(doc, 'immediate-start'),
      dimUnplayed: requireElement(doc, 'dim-unplayed'),
      pageTurns: requireElement(doc, 'page-turns'),
      pageTurnsDescription: requireElement(doc, 'page-turns-description'),
      scoreToday: requireElement(doc, 'score-today'),
      scoreTodayText: requireElement(doc, 'score-today-text'),
      scoreWeek: requireElement(doc, 'score-week'),
      scoreModes: requireElement(doc, 'score-modes'),
      scorePages: requireElement(doc, 'score-pages'),
      scorePageBack: requireElement(doc, 'score-page-back'),
      scorePageOn: requireElement(doc, 'score-page-on'),
      scorePageAt: requireElement(doc, 'score-page-at'),
      hearOtherHand: requireElement(doc, 'hear-other-hand'),
      rushingCounts: requireElement(doc, 'rushing-counts'),
      markListening: requireElement(doc, 'mark-listening'),
      showPlaybackNotes: requireElement(doc, 'show-playback-notes'),
      rulerCursor: requireElement(doc, 'ruler-cursor'),
      rulerStrength: requireElement(doc, 'ruler-strength'),
      rulerStrengthValue: requireElement(doc, 'ruler-strength-value'),
      rhythmRuler: requireElement(doc, 'rhythm-ruler'),
      rhythmRulerDescription: requireElement(doc, 'rhythm-ruler-description'),
      focusDrawer: requireElement(doc, 'focus-drawer'),
      focusRow: requireElement(doc, 'focus-row'),
      focusSpeed: requireElement(doc, 'focus-speed'),
      focusStop: requireElement(doc, 'focus-stop'),
      focusKeyboard: requireElement(doc, 'focus-keyboard'),
      focusRewind: requireElement(doc, 'focus-rewind'),
      focusSlower: requireElement(doc, 'focus-slower'),
      focusFaster: requireElement(doc, 'focus-faster'),
      focusTempo: requireElement(doc, 'focus-tempo'),
      scoresFresh: requireElement(doc, 'scores-fresh'),
      scoresFreshRow: requireElement(doc, 'scores-fresh-row'),
      scoresTools: requireElement(doc, 'scores-tools'),
      scoresShowScores: requireElement(doc, 'scores-show-scores'),
      scoresShowSketches: requireElement(doc, 'scores-show-sketches'),
      scoresShowSolfege: requireElement(doc, 'scores-show-solfege'),
      solfege: requireElement(doc, 'solfege'),
      solfegeComplexKey: requireElement(doc, 'solfege-complex-key'),
      solfegeComplexScale: requireElement(doc, 'solfege-complex-scale'),
      solfegeComplexOpen: requireElement(doc, 'solfege-complex-open'),
      solfegeIntervalsWhich: requireElement(doc, 'solfege-intervals-which'),
      solfegeIntervalsWay: requireElement(doc, 'solfege-intervals-way'),
      solfegeIntervalsOpen: requireElement(doc, 'solfege-intervals-open'),
      scoreHearAgain: requireElement(doc, 'score-hear-again'),
      scoreAnswers: requireElement(doc, 'score-answers'),
      scoreAnswersStreak: requireElement(doc, 'score-answers-streak'),
      scoreAnswersNext: requireElement(doc, 'score-answers-next'),
      scoreAnswersAgain: requireElement(doc, 'score-answers-again'),
      scoreAnswersTap: requireElement(doc, 'score-answers-tap'),
      scoreAnswersAsks: requireElement(doc, 'score-answers-asks'),
      scoreAnswersParts: requireElement(doc, 'score-answers-parts'),
      solfegeIntervalsNameThem: requireElement(doc, 'solfege-intervals-name-them'),
      solfegeIntervalsHearName: requireElement(doc, 'solfege-intervals-hear-name'),
      solfegeChordsAsks: requireElement(doc, 'solfege-chords-asks'),
      solfegeChordsOpen: requireElement(doc, 'solfege-chords-open'),
      solfegeChordsByEar: requireElement(doc, 'solfege-chords-by-ear'),
      solfegeFunctionsByEar: requireElement(doc, 'solfege-functions-by-ear'),
      solfegeCadencesKey: requireElement(doc, 'solfege-cadences-key'),
      solfegeCadencesMode: requireElement(doc, 'solfege-cadences-mode'),
      solfegeCadencesOpen: requireElement(doc, 'solfege-cadences-open'),
      solfegeCadencesByEar: requireElement(doc, 'solfege-cadences-by-ear'),
      solfegeRhythmLevel: requireElement(doc, 'solfege-rhythm-level'),
      solfegeRhythmOpen: requireElement(doc, 'solfege-rhythm-open'),
      solfegeRhythmRead: requireElement(doc, 'solfege-rhythm-read'),
      solfegeKeysAs: requireElement(doc, 'solfege-keys-as'),
      solfegeKeysOpen: requireElement(doc, 'solfege-keys-open'),
      solfegeFunctionsKey: requireElement(doc, 'solfege-functions-key'),
      solfegeFunctionsMode: requireElement(doc, 'solfege-functions-mode'),
      solfegeFunctionsOpen: requireElement(doc, 'solfege-functions-open'),
      solfegeProgressionsWhich: requireElement(doc, 'solfege-progressions-which'),
      solfegeProgressionsKey: requireElement(doc, 'solfege-progressions-key'),
      solfegeProgressionsMode: requireElement(doc, 'solfege-progressions-mode'),
      solfegeProgressionsWhere: requireElement(doc, 'solfege-progressions-where'),
      solfegeProgressionsOpen: requireElement(doc, 'solfege-progressions-open'),
      solfegeTransposeKey: requireElement(doc, 'solfege-transpose-key'),
      solfegeTransposeMode: requireElement(doc, 'solfege-transpose-mode'),
      solfegeTransposeBy: requireElement(doc, 'solfege-transpose-by'),
      solfegeTransposeOpen: requireElement(doc, 'solfege-transpose-open'),
      solfegeDictationKey: requireElement(doc, 'solfege-dictation-key'),
      solfegeDictationMode: requireElement(doc, 'solfege-dictation-mode'),
      solfegeDictationBars: requireElement(doc, 'solfege-dictation-bars'),
      solfegeDictationRhythm: requireElement(doc, 'solfege-dictation-rhythm'),
      solfegeDictationOpen: requireElement(doc, 'solfege-dictation-open'),
      solfegeDictationName: requireElement(doc, 'solfege-dictation-hear-name'),
      sketchesList: requireElement(doc, 'sketches-list'),
      sketchesEmpty: requireElement(doc, 'sketches-empty'),
      sketchesNew: requireElement(doc, 'sketches-new'),
      scoresRung: requireElement(doc, 'scores-rung'),
      scoresExercise: requireElement(doc, 'scores-exercise'),
      sheetExercise: requireElement(doc, 'sheet-exercise'),
      exerciseClose: requireElement(doc, 'exercise-close'),
      ladderTrack: requireElement(doc, 'ladder-track'),
      grades: requireElement(doc, 'grades'),
      gradeNew: requireElement(doc, 'grade-new'),
      gradeNotYet: requireElement(doc, 'grade-not-yet'),
      midiStatus: requireElement(doc, 'midi-status'),
      pedalStatus: requireElement(doc, 'pedal-status'),
      connectMidi: requireElement(doc, 'connect-midi'),
      midiInput: requireElement(doc, 'midi-input'),
      midiHint: requireElement(doc, 'midi-hint'),
      result: requireElement(doc, 'result'),
      drill: requireElement(doc, 'drill'),
      verdictFresh: requireElement(doc, 'verdict-fresh'),
      focusKeep: requireElement(doc, 'focus-keep'),
      focusKeepText: requireElement(doc, 'focus-keep-text'),
      focusRecord: requireElement(doc, 'focus-record'),
      focusRecordEye: requireElement(doc, 'focus-record-eye'),
      focusTakes: requireElement(doc, 'focus-takes'),
      focusScores: requireElement(doc, 'focus-scores'),
      sheetMetronome: requireElement(doc, 'sheet-metronome'),
      metronomeClose: requireElement(doc, 'metronome-close'),
      sheetTakes: requireElement(doc, 'sheet-takes'),
      sheetScores: requireElement(doc, 'sheet-scores'),
      scoreReading: requireElement(doc, 'score-reading'),
      sheetRoll: requireElement(doc, 'sheet-roll'),
      rollBody: requireElement(doc, 'roll-body'),
      rollKeep: requireElement(doc, 'roll-keep'),
      rollEdit: requireElement(doc, 'roll-edit'),
      rollPassage: requireElement(doc, 'roll-passage'),
      rollVelocity: requireElement(doc, 'roll-velocity'),
      rollVelocityLevel: requireElement(doc, 'roll-velocity-level'),
      rollVelocityAs: requireElement(doc, 'roll-velocity-as'),
      rollDynamics: requireElement(doc, 'roll-dynamics'),
      rollVelocityTicks: requireElement(doc, 'roll-velocity-ticks'),
      rollVelocitySaid: requireElement(doc, 'roll-velocity-said'),
      rollHands: requireElement(doc, 'roll-hands'),
      rollMute: requireElement(doc, 'roll-mute'),
      rollSketchStart: requireElement(doc, 'roll-sketch-start'),
      rollAuthorGroup: requireElement(doc, 'roll-author-group'),
      rollAuthor: requireElement(doc, 'roll-author'),
      rollKey: requireElement(doc, 'roll-key'),
      rollScale: requireElement(doc, 'roll-scale'),
      rollHearScale: requireElement(doc, 'roll-hear-scale'),
      rollMetre: requireElement(doc, 'roll-metre'),
      rollTempo: requireElement(doc, 'roll-tempo'),
      rollHearPace: requireElement(doc, 'roll-hear-pace'),
      rollHandLeft: requireElement(doc, 'roll-hand-left'),
      rollHandPitch: requireElement(doc, 'roll-hand-pitch'),
      rollHandRight: requireElement(doc, 'roll-hand-right'),
      rollQuantize: requireElement(doc, 'roll-quantize'),
      rollHumanize: requireElement(doc, 'roll-humanize'),
      rollDelete: requireElement(doc, 'roll-delete'),
      rollSelect: requireElement(doc, 'roll-select'),
      rollDrums: requireElement(doc, 'roll-drums'),
      rollDrumsHeard: requireElement(doc, 'roll-drums-heard'),
      rollDrumLoop: requireElement(doc, 'roll-drum-loop'),
      rollUndo: requireElement(doc, 'roll-undo'),
      rollRedo: requireElement(doc, 'roll-redo'),
      rollChordsOpen: requireElement(doc, 'roll-chords-open'),
      rollChartOpen: requireElement(doc, 'roll-chart-open'),
      rollGoals: [...doc.querySelectorAll<HTMLButtonElement>('.roll-goals__goal')],
      rollGoalsSays: requireElement(doc, 'roll-goals-says'),
      rollChart: requireElement(doc, 'roll-chart'),
      rollMark: requireElement(doc, 'roll-mark'),
      sheetRollMark: requireElement(doc, 'sheet-roll-mark'),
      rollMarkTitle: requireElement(doc, 'roll-mark-title'),
      rollMarkMetre: requireElement(doc, 'roll-mark-metre'),
      rollMarkKey: requireElement(doc, 'roll-mark-key'),
      rollMarkScale: requireElement(doc, 'roll-mark-scale'),
      rollMarkHearScale: requireElement(doc, 'roll-mark-hear-scale'),
      rollMarkTempo: requireElement(doc, 'roll-mark-tempo'),
      rollMarkTap: requireElement(doc, 'roll-mark-tap'),
      rollMarkHearPace: requireElement(doc, 'roll-mark-hear-pace'),
      rollMarkDynamic: requireElement(doc, 'roll-mark-dynamic'),
      rollMarkSection: requireElement(doc, 'roll-mark-section'),
      rollMarkReached: requireElement(doc, 'roll-mark-reached'),
      rollMarkRemove: requireElement(doc, 'roll-mark-remove'),
      rollMarkInsert: requireElement(doc, 'roll-mark-insert'),
      rollMarkDeleteBar: requireElement(doc, 'roll-mark-delete-bar'),
      rollMarkYes: requireElement(doc, 'roll-mark-yes'),
      rollMarkNo: requireElement(doc, 'roll-mark-no'),
      rollChords: requireElement(doc, 'roll-chords'),
      rollSide: requireElement(doc, 'roll-side'),
      rollCircle: requireElement(doc, 'roll-circle'),
      rollCircleNames: requireElement(doc, 'roll-circle-names'),
      rollCircleKeysShown: requireElement(doc, 'roll-circle-keys-shown'),
      rollCircleKeys: requireElement(doc, 'roll-circle-keys'),
      rollCircleDraft: requireElement(doc, 'roll-circle-draft'),
      rollCircleDraftYes: requireElement(doc, 'roll-circle-draft-yes'),
      rollCircleDraftNo: requireElement(doc, 'roll-circle-draft-no'),
      rollChordsOfTheKey: requireElement(doc, 'roll-chords-of-the-key'),
      rollChordsList: requireElement(doc, 'roll-chords-list'),
      chordFinder: requireElement(doc, 'chord-finder'),
      chordFinderOpen: requireElement(doc, 'chord-finder-open'),
      chordFinderSizes: [...doc.querySelectorAll<HTMLButtonElement>('.chord-finder__size')],
      chordFinderSays: requireElement(doc, 'chord-finder-says'),
      chordFinderList: requireElement(doc, 'chord-finder-list'),
      chordFinderWrite: requireElement(doc, 'chord-finder-write'),
      rollChordsKeep: requireElement(doc, 'roll-chords-keep'),
      rollChordsForget: requireElement(doc, 'roll-chords-forget'),
      rollCopyChosen: requireElement(doc, 'roll-copy-chosen'),
      rollArpeggioUp: requireElement(doc, 'roll-arpeggio-up'),
      rollArpeggioDown: requireElement(doc, 'roll-arpeggio-down'),
      rollArpeggioUpAndDown: requireElement(doc, 'roll-arpeggio-up-and-down'),
      rollPaste: requireElement(doc, 'roll-paste'),
      rollTitle: requireElement(doc, 'roll-title'),
      rollBox: requireElement(doc, 'roll-box'),
      rollChord: requireElement(doc, 'roll-chord'),
      rollChordHeld: requireElement(doc, 'roll-chord-held'),
      rollChordHeldName: requireElement(doc, 'roll-chord-held-name'),
      rollRename: requireElement(doc, 'roll-rename'),
      rollMap: requireElement(doc, 'roll-map'),
      rollMapWindow: requireElement(doc, 'roll-map-window'),
      rollMapHead: requireElement(doc, 'roll-map-head'),
      rollPitchMap: requireElement(doc, 'roll-pitch-map'),
      rollPitchMapWindow: requireElement(doc, 'roll-pitch-map-window'),
      rollFrom: requireElement(doc, 'roll-from'),
      rollTo: requireElement(doc, 'roll-to'),
      rollPassageWhat: requireElement(doc, 'roll-passage-what'),
      rollPractise: requireElement(doc, 'roll-practise'),
      rollZoom: requireElement(doc, 'roll-zoom'),
      rollSnap: requireElement(doc, 'roll-snap'),
      rollGhosts: requireElement(doc, 'roll-ghosts'),
      rollSlips: requireElement(doc, 'roll-slips'),
      rollScrollPlayback: requireElement(doc, 'roll-scroll-playback'),
      rollSounds: requireElement(doc, 'roll-sounds'),
      rollHeadAt: requireElement(doc, 'roll-head-at'),
      rollHeadAtValue: requireElement(doc, 'roll-head-at-value'),
      rollOptions: requireElement(doc, 'roll-options'),
      sheetRollOptions: requireElement(doc, 'sheet-roll-options'),
      rollOptionsClose: requireElement(doc, 'roll-options-close'),
      rollSpeed: requireElement(doc, 'roll-speed'),
      rollClick: requireElement(doc, 'roll-click'),
      rollGrid: requireElement(doc, 'roll-grid'),
      rollPlay: requireElement(doc, 'roll-play'),
      rollPlayIcon: requireElement(doc, 'roll-play-icon'),
      rollStop: requireElement(doc, 'roll-stop'),
      rollRecord: requireElement(doc, 'roll-record'),
      rollStopIcon: requireElement(doc, 'roll-stop-icon'),
      rollClose: requireElement(doc, 'roll-close'),
      sheetSettings: requireElement(doc, 'sheet-settings'),
      settingsSections: requireElement(doc, 'settings-sections'),
      sheetPlaces: requireElement(doc, 'sheet-places'),
      focusPlaces: requireElement(doc, 'focus-places'),
      focusRoll: requireElement(doc, 'focus-roll'),
      focusSketch: requireElement(doc, 'focus-sketch'),
      placesClose: requireElement(doc, 'places-close'),
      sheetModes: requireElement(doc, 'sheet-modes'),
      modesGrid: requireElement(doc, 'modes-grid'),
      frameChoices: [
        ...requireElement(doc, 'modes-grid').querySelectorAll<HTMLButtonElement>('button[data-frame]'),
      ],
      modesClose: requireElement(doc, 'modes-close'),
      focusModes: requireElement(doc, 'focus-modes'),
      settingsMetronome: requireElement(doc, 'settings-metronome'),
      focusSettings: requireElement(doc, 'focus-settings'),
      settingsClose: requireElement(doc, 'settings-close'),
      takesClose: requireElement(doc, 'takes-close'),
      scoresClose: requireElement(doc, 'scores-close'),
      takesEmpty: requireElement(doc, 'takes-empty'),
      takeTransport: requireElement(doc, 'take-transport'),
      takeOnTheKeys: requireElement(doc, 'take-on-the-keys'),
      takeOffTheKeys: requireElement(doc, 'take-off-the-keys'),
      takeOnKeys: requireElement(doc, 'take-on-keys'),
      replayOnKeys: requireElement(doc, 'replay-on-keys'),
      listenOnKeys: requireElement(doc, 'listen-on-keys'),
      listenGoesOn: requireElement(doc, 'listen-goes-on'),
      listenGoesOnIcon: requireElement(doc, 'listen-goes-on-icon'),
      listenPrevious: requireElement(doc, 'listen-previous'),
      listenNext: requireElement(doc, 'listen-next'),
      listenPosition: requireElement(doc, 'listen-position'),
      listenScrub: requireElement(doc, 'listen-scrub'),
      listenDuration: requireElement(doc, 'listen-duration'),
      replayPosition: requireElement(doc, 'replay-position'),
      replayScrub: requireElement(doc, 'replay-scrub'),
      replayDuration: requireElement(doc, 'replay-duration'),
      takePlay: requireElement(doc, 'take-play'),
      takePlayIcon: requireElement(doc, 'take-play-icon'),
      takePosition: requireElement(doc, 'take-position'),
      takeDuration: requireElement(doc, 'take-duration'),
      takeScrub: requireElement(doc, 'take-scrub'),
      scoresEmpty: requireElement(doc, 'scores-empty'),
      scoresAdded: requireElement(doc, 'scores-added'),
      sheetConfirm: requireElement(doc, 'sheet-confirm'),
      confirmText: requireElement(doc, 'confirm-text'),
      confirmYes: requireElement(doc, 'confirm-yes'),
      confirmNo: requireElement(doc, 'confirm-no'),
      scoresList: requireElement(doc, 'scores-list'),
      scoresOrder: requireElement(doc, 'scores-order'),
      sheetStars: requireElement(doc, 'sheet-stars'),
      starsText: requireElement(doc, 'stars-text'),
      starsValue: requireElement(doc, 'stars-value'),
      starsNone: requireElement(doc, 'stars-none'),
      starsNo: requireElement(doc, 'stars-no'),
      starsYes: requireElement(doc, 'stars-yes'),
      scoresSearch: requireElement(doc, 'scores-search'),
      sheetReadings: requireElement(doc, 'sheet-readings'),
      readingsList: requireElement(doc, 'readings-list'),
      readingsEmpty: requireElement(doc, 'readings-empty'),
      readingsBest: requireElement(doc, 'readings-best'),
      readingsThisPiece: requireElement(doc, 'readings-this-piece'),
      readingsThrough: requireElement(doc, 'readings-through'),
      sheetReading: requireElement(doc, 'sheet-reading'),
      readingTitle: requireElement(doc, 'reading-title'),
      readingWhat: requireElement(doc, 'reading-what'),
      readingRoll: requireElement(doc, 'reading-roll'),
      readingReplay: requireElement(doc, 'reading-replay'),
      replayKeys: requireElement(doc, 'replay-keys'),
      readingDelete: requireElement(doc, 'reading-delete'),
      readingClose: requireElement(doc, 'reading-close'),
      readingsClose: requireElement(doc, 'readings-close'),
      focusReadings: requireElement(doc, 'focus-readings'),
      sheetOffer: requireElement(doc, 'sheet-offer'),
      offerText: requireElement(doc, 'offer-text'),
      offerTake: requireElement(doc, 'offer-take'),
      offerKeep: requireElement(doc, 'offer-keep'),
      offerLater: requireElement(doc, 'offer-later'),
      sheetVersions: requireElement(doc, 'sheet-versions'),
      versionsText: requireElement(doc, 'versions-text'),
      versionsList: requireElement(doc, 'versions-list'),
      versionsEmpty: requireElement(doc, 'versions-empty'),
      versionsClose: requireElement(doc, 'versions-close'),
      sheetRename: requireElement(doc, 'sheet-rename'),
      renameText: requireElement(doc, 'rename-text'),
      renameName: requireElement(doc, 'rename-name'),
      renameProblem: requireElement(doc, 'rename-problem'),
      confirmTyped: requireElement(doc, 'confirm-typed'),
      renameYes: requireElement(doc, 'rename-yes'),
      renameNo: requireElement(doc, 'rename-no'),
      whatOpens: requireElement(doc, 'what-opens'),
      whatOpensDescription: requireElement(doc, 'what-opens-description'),
      scoresClear: requireElement(doc, 'scores-clear'),
      takesList: requireElement(doc, 'takes-list'),
      takesClear: requireElement(doc, 'takes-clear'),
      takesKeptOnly: requireElement(doc, 'takes-kept-only'),
      scoresAdd: requireElement(doc, 'scores-add'),
      scoreFile: requireElement(doc, 'score-file'),
      ladderDown: requireElement(doc, 'ladder-down'),
      ladderUp: requireElement(doc, 'ladder-up'),
      ladderStep: requireElement(doc, 'ladder-step'),
      ladderDescription: requireElement(doc, 'ladder-description'),
      preset: requireElement(doc, 'preset'),
      presetDescription: requireElement(doc, 'preset-description'),
      rhythm: requireElement(doc, 'rhythm'),
      rhythmDescription: requireElement(doc, 'rhythm-description'),
      key: requireElement(doc, 'key'),
      timeSignature: requireElement(doc, 'time-signature'),
      measures: requireElement(doc, 'measures'),
      measuresValue: requireElement(doc, 'measures-value'),
      tempo: requireElement(doc, 'tempo'),
      tempoValue: requireElement(doc, 'tempo-value'),
      click: requireElement(doc, 'click'),
      clickDescription: requireElement(doc, 'click-description'),
      clickNotesGroup: requireElement(doc, 'click-notes-group'),
      clickNotes: requireElement(doc, 'click-notes'),
      dropout: requireElement(doc, 'dropout'),
      dropoutDescription: requireElement(doc, 'dropout-description'),
      focusFrom: requireElement(doc, 'focus-from'),
      focusTo: requireElement(doc, 'focus-to'),
      focusBars: requireElement(doc, 'focus-bars'),
      focusWhole: requireElement(doc, 'focus-whole'),
      preview: requireElement(doc, 'preview'),
      previewValue: requireElement(doc, 'preview-value'),
      countIn: requireElement(doc, 'count-in'),
      passageList: requireElement(doc, 'passage-list'),
      passageEmpty: requireElement(doc, 'passage-empty'),
      passageName: requireElement(doc, 'passage-name'),
      passageSave: requireElement(doc, 'passage-save'),
      clickSilences: requireElement(doc, 'click-silences'),
      clickSilencesDescription: requireElement(doc, 'click-silences-description'),
      countInRun: requireElement(doc, 'count-in-run'),
      countInPlayback: requireElement(doc, 'count-in-playback'),
      countInPlaybackDescription: requireElement(doc, 'count-in-playback-description'),
      metronomeTap: requireElement(doc, 'metronome-tap'),
      metronomeTapDescription: requireElement(doc, 'metronome-tap-description'),
      countInValue: requireElement(doc, 'count-in-value'),
      tolerance: requireElement(doc, 'tolerance'),
      latency: requireElement(doc, 'latency'),
      latencyValue: requireElement(doc, 'latency-value'),
      latencyMeasure: requireElement(doc, 'latency-measure'),
      latencyTest: requireElement(doc, 'latency-test'),
      latencyDescription: requireElement(doc, 'latency-description'),
      saveBackup: requireElement(doc, 'save-backup'),
      openBackup: requireElement(doc, 'open-backup'),
      backupFile: requireElement(doc, 'backup-file'),
      backupDescription: requireElement(doc, 'backup-description'),
      saveJudging: requireElement(doc, 'save-judging'),
      copyJudging: requireElement(doc, 'copy-judging'),
      saveTimings: requireElement(doc, 'save-timings'),
      copyTimings: requireElement(doc, 'copy-timings'),
      toleranceValue: requireElement(doc, 'tolerance-value'),
      zoom: requireElement(doc, 'zoom'),
      zoomValue: requireElement(doc, 'zoom-value'),
      showPlayed: requireElement(doc, 'show-played'),
      theme: requireElement(doc, 'theme'),
      darkSystemTheme: requireElement(doc, 'dark-system-theme'),
      showPlayedDescription: requireElement(doc, 'show-played-description'),
      readAhead: requireElement(doc, 'read-ahead'),
      readAheadDescription: requireElement(doc, 'read-ahead-description'),
      cursorListening: requireElement(doc, 'cursor-listening'),
      cursorRest: requireElement(doc, 'cursor-rest'),
      sampleLoading: requireElement(doc, 'sample-loading'),
      instrumentSound: requireElement(doc, 'instrument-sound'),
      soundFontFile: requireElement(doc, 'soundfont-file'),
      instrumentSoundHint: requireElement(doc, 'instrument-sound-hint'),
      sampleLoadingHint: requireElement(doc, 'sample-loading-hint'),
      networkState: requireElement(doc, 'network-state'),
      metronomeVolume: requireElement(doc, 'metronome-volume'),
      metronomeVolumeValue: requireElement(doc, 'metronome-volume-value'),
      soundMetronomeVolume: requireElement(doc, 'sound-metronome-volume'),
      soundMetronomeVolumeValue: requireElement(doc, 'sound-metronome-volume-value'),
      instrumentVolume: requireElement(doc, 'instrument-volume'),
      instrumentVolumeValue: requireElement(doc, 'instrument-volume-value'),
      learnKnob: requireElement(doc, 'learn-knob'),
      knobStatus: requireElement(doc, 'knob-status'),
      learnMetronomeKnob: requireElement(doc, 'learn-metronome-knob'),
      metronomeKnobStatus: requireElement(doc, 'metronome-knob-status'),
      pitchClass: requireElement(doc, 'pitch-class'),
      audioFeedback: requireElement(doc, 'audio-feedback'),
      computerKeyboard: requireElement(doc, 'computer-keyboard'),
    };
    this.circleDrawing = drawTheCircle(doc);
    // Over the keys, which stand under it.
    this.el.rollCircleKeys.before(this.circleDrawing);
    this.circleKeys = drawTheKeysUnderTheCircle(this.el.rollCircleKeys);
  }

  async initialize(): Promise<void> {
    // First, before anything this visit prints over them: what the last one
    // kept may be the only word there is on why it ended.
    this.backup.showTheLastTimings();
    // And every line from here on kept as it is printed - which is only while
    // the timings are asked for, since nothing is printed otherwise.
    keepTheTrail((lines) => {
      this.runtime.trail.keep(lines);
    });
    this.populateSelects();
    this.bindControls();
    this.bindTransport();
    this.bindControllerEvents();
    this.keyboard.bindMidi();
    this.places.listenToThePage();
    this.subscriptions.push(
      // However the page was turned - the music, the arrows, the arrow keys,
      // a bar chosen by hand - the numbers under the score have to agree
      // with it, and so does which arrow is left to press.
      this.runtime.renderer.onPagesChanged(() => {
        this.showThePages();
      }),
    );
    // Before the music, because the music is the slow half. Opening what the
    // reader asked to find on the stand waits on a database and then on an
    // engraving, and asking for the keyboard waits on neither - so a request
    // made after all that left the instrument deaf for as long as the page
    // took to draw. A reader whose hands were already on the keys played into
    // nothing: his, about the run that starts when you play the first notes.
    //
    // Safe here and not before `bindMidi`: the list of inputs is kept by a
    // subscription rather than read once, so whenever the devices arrive the
    // picker is told.
    void this.runtime.webMidi.connect();
    this.syncControlsFromSettings();
    this.updateButtons('idle');
    this.takesSheet.describeTake();
    this.takesSheet.renderTakes();
    this.soundSettings.bindTheKnobs();
    this.todaysPractice.countTheTime();
    await this.files.openWhatWasAskedFor();
    this.driveSyncing.syncOnComingBack();
    const onVisibility = (): void => {
      this.driveSyncing.syncOnComingBack();
    };
    this.doc.addEventListener('visibilitychange', onVisibility);
    this.subscriptions.push(() => {
      this.doc.removeEventListener('visibilitychange', onVisibility);
    });
    // Again, and after the material this time. Opening material settles
    // things the reader left set on a visit that is over - the passage of a
    // piece not on the stand is not a passage of this one - and the boxes
    // are a view of those settings, not a second copy of them. Drawn only
    // beforehand they went on showing bars 12 to 16 of a piece nobody had
    // opened, and the next thing the reader touched wrote them back.
    this.syncControlsFromSettings();
  }

  dispose(): void {
    this.solfege.dispose();
    this.sliceOnTheRuler.dispose();
    this.keyMetreAndPace.letGoOfTheScale();
    this.result.letGo();
    this.metronomeOnThePage.letGo();
    this.cancelPreview();
    this.paceAndSize.letGo();
    this.todaysPractice.letGo();
    this.takesSheet.letGo();
    if (this.rollTick !== null) {
      clearInterval(this.rollTick);
      this.rollTick = null;
    }
    this.replay.letGo();
    this.listening.letGo();
    this.forgetTheMapFrame();
    this.fallingLane.letGo();
    this.rollNavigation.stopTheFling();
    this.driveSyncing.dispose();
    if (this.survivalTick !== null) {
      clearInterval(this.survivalTick);
      this.survivalTick = null;
    }
    this.otherHandsMarker.stopTheOtherHandsMarker();
    // Given back before the page goes, or they are swallowed from whatever the
    // reader plays next by a view that is no longer there to answer them.
    this.runtime.mediaKeys.sounding(null);
    this.runtime.takePlayer.stop();
    for (const unsubscribe of [...this.subscriptions, ...this.sessionSubscriptions]) {
      unsubscribe();
    }
    this.subscriptions.length = 0;
    this.sessionSubscriptions = [];
  }

  /**
   * Writes the click back to the score it was chosen for.
   *
   * The score being read, found the way the passages beside it are found - by
   * the title of what is open - so that nothing has to carry an id around for
   * this. Nothing kept, nothing remembered: a generated exercise is not a
   * piece anybody comes back to.
   */
  private async letTheScoreKeepTheClick(pattern: ClickPattern): Promise<void> {
    const opened = this.runtime.controller.openedExercise;
    const kept = this.runtime.scores.list().find((score) => score.title === opened?.title);
    if (kept === undefined) {
      return;
    }
    await this.runtime.scores.keepTheClick(kept.id, pattern, Date.now());
  }

  /**
   * Shows the top of the next page only while there is music moving.
   *
   * It exists to soften a page turn, and nothing is about to turn when
   * nothing is playing: what the reader has then is a page with the top of
   * the *next* one standing over the system they may well want to read
   * again - the one they have just played. Reported from the page: the run
   * stopped and the preview stayed hanging there.
   *
   * A held run and a held playback both count. The reader means to pick
   * them up, and the music will go on from where it is.
   */
  private applyPreview(): void {
    this.todaysPractice.showToday();
    this.plan.showTheDrill();
    const controller = this.runtime.controller;
    const moving =
      this.isPlaying || this.isPreviewing || controller.isListening || controller.isListeningPaused;
    this.runtime.renderer.showNextPagePreview(controller.settings.pageTurns === 'preview' && moving);
  }

  /**
   * Says, in the start timings, when the browser has actually drawn the page.
   *
   * Everything the page does in answer to a start is timed as it is done, and
   * none of it is the browser laying the page out again or painting it - which
   * happens afterwards, where no line can see it. On a long score that can be
   * the largest part of the wait. Two frames, because the first is the one the
   * change is already in.
   */
  private markWhenPainted(): void {
    const view = this.doc.defaultView;
    if (view === null || typeof view.requestAnimationFrame !== 'function') {
      return;
    }
    view.requestAnimationFrame(() => {
      view.requestAnimationFrame(() => {
        timeTheStart('page painted');
      });
    });
  }

  private populateSelects(): void {
    fillSelect(
      this.el.preset,
      this.runtime.presets.list().map((preset) => ({ value: preset.id, label: preset.label })),
      this.runtime.controller.settings.presetId,
    );
    fillSelect(
      this.el.rhythm,
      this.runtime.rhythms
        .list()
        .map((profile) => ({ value: profile.id, label: profile.label })),
      this.runtime.controller.settings.rhythmProfileId,
    );
    fillSelect(
      this.el.click,
      CLICK_PATTERNS.map((pattern) => ({ value: pattern, label: CLICK_LABELS[pattern] })),
      this.runtime.controller.settings.clickPattern,
    );
    fillSelect(
      this.el.clickNotes,
      CLICK_NOTES_OF.map((whose) => ({ value: whose, label: CLICK_NOTES_LABELS[whose] })),
      this.runtime.controller.settings.clickNotesOf,
    );
    fillSelect(
      this.el.dropout,
      CLICK_WHEN_CHOICES.map((choice) => ({ value: choice, label: CLICK_WHEN_LABELS[choice] })),
      this.runtime.controller.settings.clickWhen,
    );
    fillSelect(
      this.el.rhythmRuler,
      RULER_DIVISIONS.map((choice) => ({ value: choice, label: RULER_LABELS[choice] })),
      this.runtime.controller.settings.rhythmRuler,
    );
    // "Never" belongs to the length rather than to the when: nought bars is
    // no count-in, and two answers for one thing would let them disagree.
    fillSelect(
      this.el.clickSilences,
      CLICK_SILENCES.map((choice) => ({ value: choice, label: CLICK_SILENCE_LABELS[choice] })),
      this.runtime.controller.settings.clickSilences,
    );
    fillSelect(
      this.el.countInRun,
      (['once', 'every'] as const).map((choice) => ({
        value: choice,
        label: COUNT_IN_RUN_LABELS[choice],
      })),
      this.runtime.controller.settings.countInRun,
    );
    fillSelect(
      this.el.countInPlayback,
      COUNT_IN_WHEN.map((choice) => ({ value: choice, label: COUNT_IN_RUN_LABELS[choice] })),
      this.runtime.controller.settings.countInPlayback,
    );
    fillSelect(
      this.el.pageTurns,
      PAGE_TURNS.map((choice) => ({ value: choice, label: PAGE_TURN_LABELS[choice] })),
      this.runtime.controller.settings.pageTurns,
    );
    fillSelect(
      this.el.whatOpens,
      WHAT_OPENS.map((choice) => ({ value: choice, label: OPENING_LABELS[choice] })),
      this.runtime.controller.settings.whatOpens,
    );
    fillSelect(
      this.el.metronomeTap,
      METRONOME_TAPS.map((choice) => ({ value: choice, label: METRONOME_TAP_LABELS[choice] })),
      this.runtime.controller.settings.metronomeTap,
    );
    for (const select of [this.el.restEvery, this.el.restEverySettings]) {
      fillSelect(
        select,
        REST_INTERVALS.map((choice) => ({ ...choice })),
        String(this.runtime.controller.settings.restEveryMinutes),
      );
    }
    fillSelect(
      this.el.theme,
      THEMES.map((choice) => ({ value: choice, label: THEME_LABELS[choice] })),
      this.runtime.controller.settings.theme,
    );
    fillSelect(
      this.el.darkSystemTheme,
      DARK_SYSTEM_THEMES.map((choice) => ({ value: choice, label: THEME_LABELS[choice] })),
      this.runtime.controller.settings.darkSystemTheme,
    );
    fillSelect(
      this.el.showPlayed,
      PLAYED_NOTE_DISPLAYS.map((choice) => ({ value: choice, label: PLAYED_NOTE_LABELS[choice] })),
      this.runtime.controller.settings.playedNotes,
    );
    fillSelect(
      this.el.readAhead,
      READ_AHEAD_CHOICES.map((choice) => ({ value: choice.value, label: choice.label })),
      readAheadValue(this.runtime.controller.settings.readAheadSteps),
    );
    fillSelect(
      this.el.key,
      COMMON_KEYS.map((key) => ({ value: keyValue(key), label: key.name })),
      keyValue(this.runtime.controller.settings.key),
    );
    fillSelect(
      this.el.timeSignature,
      TIME_SIGNATURES.map((value) => ({ value, label: value })),
      this.runtime.controller.settings.timeSignature.toString(),
    );
  }

  private bindControls(): void {
    const { controller } = this.runtime;

    this.files.listen();

    this.listen(this.el.preset, 'change', () => {
      if (this.el.preset.value === DRAWN) {
        return;
      }
      controller.updateSettings({ presetId: this.el.preset.value });
      this.syncControlsFromSettings();
      void this.reload(true);
    });

    this.listen(this.el.rhythm, 'change', () => {
      controller.updateSettings({ rhythmProfileId: this.el.rhythm.value });
      this.syncControlsFromSettings();
      void this.reload(true);
    });

    this.listen(this.el.click, 'change', () => {
      const pattern = this.el.click.value as ClickPattern;
      controller.updateSettings({ clickPattern: pattern });
      // And the piece keeps it. Choosing here is the only way this setting
      // ever moves, so it is the only place that has to remember.
      void this.letTheScoreKeepTheClick(pattern);
      this.syncControlsFromSettings();
    });

    this.listen(this.el.clickNotes, 'change', () => {
      controller.updateSettings({ clickNotesOf: readClickNotesOf(this.el.clickNotes.value) });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.dropout, 'change', () => {
      controller.updateSettings({ clickWhen: readClickWhen(this.el.dropout.value) });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.key, 'change', () => {
      if (this.el.key.value === DRAWN) {
        return;
      }
      controller.updateSettings({ key: parseKeyValue(this.el.key.value) });
      void this.reload(true);
    });

    this.listen(this.el.timeSignature, 'change', () => {
      if (this.el.timeSignature.value === DRAWN) {
        return;
      }
      controller.updateSettings({
        timeSignature: TimeSignature.parse(this.el.timeSignature.value),
      });
      void this.reload(true);
    });

    this.listen(this.el.measures, 'input', () => {
      this.el.measuresValue.value = this.el.measures.value;
    });

    this.listen(this.el.measures, 'change', () => {
      this.applyMeasures(Number.parseInt(this.el.measures.value, 10));
    });

    // Typing a number reaches lengths that are tedious to drag to.
    this.listen(this.el.measuresValue, 'change', () => {
      this.applyMeasures(Number.parseInt(this.el.measuresValue.value, 10));
    });

    this.paceAndSize.listen();

    this.places.listen();

    this.writtenDown.listen();
    this.listen(this.el.focusRoll, 'click', () => {
      this.showTheScoreRoll();
    });

    this.listen(this.el.drill, 'click', () => {
      const passage = controller.drillWorstPassage();
      if (passage === null) {
        this.el.drill.hidden = true;
        return;
      }
      this.syncControlsFromSettings();
      void this.reload(false);
    });

    this.listen(this.el.verdictFresh, 'click', () => {
      if (this.solfege.anotherRound !== null) {
        void this.solfege.openAnotherRound();
        return;
      }
      void this.reload(true);
    });

    /*
     * A tap anywhere on the verdict puts it away.
     *
     * The whole panel and not a close button in its corner: it is over the
     * music, the reader has read it, and the gesture for "yes, I have seen
     * that" is to touch it. The one thing inside it that means something
     * else is the drill button, so that stops the tap before it arrives.
     */
    this.result.listen();

    this.drawer.listen();

    this.listen(this.el.countIn, 'input', () => {
      this.el.countInValue.value = this.el.countIn.value;
      controller.updateSettings({ countInBars: Number.parseInt(this.el.countIn.value, 10) });
      // "Only the count-in" means something different once there is not one.
      this.describeDropout();
    });

    this.pressDelay.listen();

    this.listen(this.el.tolerance, 'input', () => {
      this.el.toleranceValue.value = this.el.tolerance.value;
      controller.updateSettings({
        matchToleranceMs: Number.parseInt(this.el.tolerance.value, 10),
      });
    });

    this.ladder.listen();

    this.colours.listen();

    this.listen(this.el.showPlayed, 'change', () => {
      controller.updateSettings({ playedNotes: readPlayedNotes(this.el.showPlayed.value) });
      // Everything that shows this setting has to be told: the switch in the
      // fullscreen drawer is the same value seen from the stand, and two
      // controls that disagree about one setting is worse than either.
      this.syncControlsFromSettings();
    });

    this.listen(this.el.readAhead, 'change', () => {
      controller.updateSettings({ readAheadSteps: parseReadAhead(this.el.readAhead.value) });
      this.el.readAheadDescription.textContent = READ_AHEAD_DESCRIPTIONS[this.el.readAhead.value] ?? '';
      // The veil is also a mode square, and one answer read in two places has
      // to be written to both: set here and left alone, the square went on
      // saying the opposite of what the setting said.
      this.syncControlsFromSettings();
    });

    this.listen(this.el.cursorListening, 'change', () => {
      controller.updateSettings({ cursorWhileListening: this.el.cursorListening.checked });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.cursorRest, 'change', () => {
      controller.updateSettings({ cursorAtRest: this.el.cursorRest.checked });
      this.syncControlsFromSettings();
    });

    this.soundSettings.listen();

    this.listen(this.el.playingAhead, 'change', () => {
      controller.updateSettings({
        playingAhead: this.el.playingAhead.value === 'moves-on' ? 'moves-on' : 'a-mistake',
      });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.immediateStart, 'change', () => {
      controller.updateSettings({ immediateStart: this.el.immediateStart.checked });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.whatOpens, 'change', () => {
      controller.updateSettings({ whatOpens: readWhatOpens(this.el.whatOpens.value) });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.metronomeTap, 'change', () => {
      controller.updateSettings({ metronomeTap: readMetronomeTap(this.el.metronomeTap.value) });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.clickSilences, 'change', () => {
      const wanted = this.el.clickSilences.value as ClickSilence;
      controller.updateSettings({
        clickSilences: CLICK_SILENCES.includes(wanted) ? wanted : 'nothing',
      });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.countInRun, 'change', () => {
      controller.updateSettings({ countInRun: readCountIn(this.el.countInRun.value, 'every') });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.countInPlayback, 'change', () => {
      controller.updateSettings({
        countInPlayback: readCountIn(this.el.countInPlayback.value, 'never'),
      });
      this.syncControlsFromSettings();
    });

    this.readings.listen();

    this.listen(this.el.versionsClose, 'click', () => {
      this.sketchVersionsSheet.shut();
    });

    this.listen(this.el.offerTake, 'click', () => {
      this.drivesNewerCopy.take();
    });
    this.listen(this.el.offerKeep, 'click', () => {
      this.drivesNewerCopy.keepThisOne();
    });
    this.listen(this.el.offerLater, 'click', () => {
      this.drivesNewerCopy.notNow();
    });

    this.listen(this.el.scoresSearch, 'input', () => {
      this.scoreShelf.renderScores();
    });

    this.listen(this.el.scoresOrder, 'change', () => {
      // Kept with the rest of what the reader has chosen. A shelf that went
      // back to "recent" every evening is a control nobody uses twice. His:
      // "цей фільтр має запамятовуватись".
      this.runtime.controller.updateSettings({
        scoreOrder: this.el.scoresOrder.value as ScoreOrder,
      });
      this.scoreShelf.renderScores();
    });

    this.plan.listen();

    this.todaysPractice.listen();

    this.listen(this.el.rulerStrength, 'input', () => {
      controller.updateSettings({ rulerStrength: Number(this.el.rulerStrength.value) / 100 });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.rulerCursor, 'change', () => {
      controller.updateSettings({ rulerCursor: this.el.rulerCursor.checked });
      this.syncControlsFromSettings();
      if (!this.el.rulerCursor.checked) {
        this.metronomeOnThePage.forgetTheBeats();
      }
    });

    this.listen(this.el.rhythmRuler, 'change', () => {
      controller.updateSettings({ rhythmRuler: readRuler(this.el.rhythmRuler.value) });
      this.syncControlsFromSettings();
      // The page is engraved differently for a ruled score - room is made in
      // every bar for the beats to stand at even distances - so this is one
      // of the few settings that has to be drawn again to be seen.
      void this.reload(false);
    });

    this.listen(this.el.hearOtherHand, 'change', () => {
      controller.updateSettings({ hearTheOtherHand: this.el.hearOtherHand.checked });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.rushingCounts, 'change', () => {
      controller.updateSettings({ rushingCounts: this.el.rushingCounts.checked });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.markListening, 'change', () => {
      controller.updateSettings({ markWhileListening: this.el.markListening.checked });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.showPlaybackNotes, 'change', () => {
      controller.updateSettings({ showPlaybackNotes: this.el.showPlaybackNotes.checked });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.pageTurns, 'change', () => {
      controller.updateSettings({ pageTurns: readPageTurns(this.el.pageTurns.value) });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.scorePageBack, 'click', () => {
      this.runtime.renderer.turnPages(-1);
      this.showThePages();
    });

    this.listen(this.el.scorePageOn, 'click', () => {
      this.runtime.renderer.turnPages(1);
      this.showThePages();
    });

    this.listen(this.el.dimUnplayed, 'change', () => {
      controller.updateSettings({ dimUnplayed: this.el.dimUnplayed.checked });
    });

    this.listen(this.el.pitchClass, 'change', () => {
      controller.updateSettings({ pitchClassOnly: this.el.pitchClass.checked });
    });

    this.keyboard.listen();

    this.takesSheet.listen();

    this.listen(this.el.scoresClear, 'click', () => {
      const kept = this.runtime.scores.list().length;
      void this.sheets.askToTypeIt(`Delete ${countOf(kept, 'kept score')}?`).then((yes) => {
        if (yes) {
          void this.runtime.scores.forget().then(() => this.scoreShelf.renderScores());
        }
      });
    });

    this.bindSheets();
    this.backup.bindBackup();

    this.listen(this.el.preview, 'input', () => {
      this.el.previewValue.value = this.el.preview.value;
      controller.updateSettings({ previewSeconds: Number.parseInt(this.el.preview.value, 10) });
      // Asking for a look while staring at the page would be asking for
      // nothing, so the page goes back under until the look is taken.
      this.applyScoreCover();
    });

    // The hint is the thing to press. A browser will only start audio inside a
    // gesture it believes in, and the page cannot manufacture one - so rather
    // than ask the reader to tap somewhere and hope, it asks them to tap the
    // words that are asking.
    this.listen(this.el.scoreListening, 'click', () => {
      this.runtime.audio.wake();
    });
    // And the words stop asking the moment the device is awake, however it was
    // woken: a tap anywhere does it, and nothing else on the page changes to
    // say so.
    this.subscriptions.push(
      this.runtime.audio.onChange(() => {
        this.showTheListening();
      }),
    );

    this.bindSpaceBar();

  }

  /**
   * Watches for the network coming and going.
   *
   * On the window, because that is where the browser says it. Read once at
   * the start as well: a page opened with no network has had no event to
   * hear, and would sit there claiming to be online.
   */
  private bindTheNetwork(): void {
    const view = this.doc.defaultView;
    this.showTheNetwork();
    if (view === null) {
      return;
    }
    const changed = (): void => {
      this.showTheNetwork();
    };
    view.addEventListener('online', changed);
    view.addEventListener('offline', changed);
    this.subscriptions.push(() => {
      view.removeEventListener('online', changed);
      view.removeEventListener('offline', changed);
    });
  }

  /**
   * Whether the page is listening for the chord that would begin a run.
   *
   * Its own method because two different things change the answer - a run
   * starting or ending, and the setting itself - and a mark that only follows
   * one of them is a mark that is wrong half the time.
   */
  private showTheListening(): void {
    const waiting = this.runtime.controller.waitingForTheOpening;
    // Where the machine plays, the same place says the opposite: the frame
    // is Listen, and playing starts nothing. Still, so as not to say "live".
    const refused = this.runtime.controller.openingRefusedWhileTheMachinePlays;
    this.el.scoreListening.hidden = !waiting && !refused;
    if (refused) {
      this.el.scoreListening.dataset['refused'] = 'true';
      this.el.scoreListeningText.textContent = 'Listening';
      this.el.scoreListening.title = 'Listen is chosen: playing starts nothing.';
      return;
    }
    delete this.el.scoreListening.dataset['refused'];
    this.el.scoreListening.removeAttribute('title');
    if (!waiting) {
      return;
    }
    // And whether the device can answer at once. A browser will not start
    // audio outside a user gesture and a key on a piano is not one, so a page
    // nobody has touched will be a moment late with its first click however
    // early the reader plays - and the honest thing is to ask for the one tap
    // rather than to seem slow. It is asked once a session and never again.
    // Only where a run begun now would actually wait on the device. A frame
    // that keeps time waits for the pulse's first tick and a sleeping device
    // never gives one; a frame that waits for the reader, with no count and no
    // click, waits on nothing at all - and asking that reader for a tap is
    // asking for nothing.
    const awake =
      this.runtime.audio.awake() || !this.runtime.controller.needsTheAudioClock;
    this.el.scoreListening.dataset['awake'] = String(awake);
    this.el.scoreListeningText.textContent = awake ? 'Play to start' : 'Tap once, then play';
  }

  /**
   * Puts where a run would begin back at the top.
   *
   * A place can be set anywhere by holding a finger on a bar, so the way back
   * must not be "find bar one and hold a finger on that". Lifted out of its
   * button because the key that stops a run does this when there is no run to
   * stop, and two copies of it would drift.
   */
  private rewindToTheStart(): void {
    const { controller } = this.runtime;
    if (this.isPlaying) {
      controller.stop();
    }
    controller.beginAtTheStart();
    // The place is gone, so no bar is standing ready to open a passage.
    this.places.placedOnBar = null;
    controller.cursorToStart();
    this.places.showPassageMarkers();
  }

  private bindTransport(): void {
    const { controller } = this.runtime;
    this.bindTheNetwork();
    this.settingsSheet.listen();
    this.modesSheet.bindTheModes();

    this.listen(this.el.focusPlay, 'click', () => {
      this.togglePlayback();
    });

    this.listen(this.el.focusStop, 'click', () => {
      this.stopEverything();
    });

    this.keysOnThePage.listen();

    this.listen(this.el.focusReplay, 'click', () => {
      this.replayRun();
    });

    this.listen(this.el.focusRewind, 'click', () => {
      this.rewindToTheStart();
    });

    this.listen(this.el.repeatNumbers, 'change', () => {
      controller.updateSettings({ showRepeatNumbers: this.el.repeatNumbers.checked });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.traceTheStart, 'change', () => {
      controller.updateSettings({ traceTheStart: this.el.traceTheStart.checked });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.driveSync, 'click', () => {
      void this.driveSyncing.syncWithTheDrive();
    });

    this.el.driveCode.hidden = !this.runtime.codeSignIn.available;
    this.listen(this.el.driveCode, 'click', () => {
      void this.driveSyncing.signInWithACode();
    });

    this.listen(this.el.scoreSync, 'click', () => {
      void this.driveSyncing.syncWithTheDrive();
    });

    this.listen(this.el.yourName, 'change', () => {
      controller.updateSettings({ yourName: this.el.yourName.value.trim() });
      this.syncControlsFromSettings();
    });

    this.listen(this.el.offerToSync, 'change', () => {
      controller.updateSettings({ offerToSync: this.el.offerToSync.checked });
      this.syncControlsFromSettings();
      this.driveSyncing.offerToSync();
    });

    this.listen(this.el.pagedScore, 'change', () => {
      controller.updateSettings({ pagedScore: this.el.pagedScore.checked });
      this.syncControlsFromSettings();
    });

    this.subscriptions.push(
      // A switch beside a staff, pressed. The same setting the drawer's
      // button cycles, said as the two halves it is made of.
      this.runtime.renderer.onHandToggled((staffNumber) => {
        controller.updateSettings({
          handStaff: handsAfterToggling(controller.settings.handStaff, staffNumber),
        });
        this.syncControlsFromSettings();
      }),
    );

    this.listen(this.el.scoresFresh, 'click', () => {
      // The sheet asks what to put on the stand, and this is the answer that
      // needs nothing kept - so it closes behind itself the way choosing a
      // score does.
      this.el.sheetScores.hidden = true;
      void this.reload(true);
    });
  }

  /**
   * Start, pause or resume, depending on where the run is.
   *
   * Shared by the pill and the space bar, so the two can never disagree about
   * what pressing "play" means.
   */
  private togglePlayback(): void {
    const { controller } = this.runtime;
    // Answered with the buttons above the music: nothing here to begin, and
    // nor the look before a run, which would count down to nothing.
    if (controller.isAnsweredByName) {
      return;
    }
    // A run being shown again has the transport until it is stopped.
    if (controller.replaying) {
      this.replay.toggleTheReplay();
      return;
    }
    // His: Start replaces playback. In the listening frame there is no
    // session to ask about - the performance is the run - so the one button
    // hands over to the one that has always driven it.
    if (controller.machinePlays) {
      void this.listening.toggleListening();
      return;
    }
    const status = controller.session?.status;

    if (status === 'running' || status === 'counting-in') {
      controller.pause();
      return;
    }
    if (status === 'paused') {
      controller.resume();
      return;
    }
    this.beginRun();
  }

  /**
   * Starts a run, after the look if one was asked for.
   *
   * The wait lives here rather than in the session for the same reason the
   * repeat does: the application layer has no timer, and a phase that only
   * shows a number and then gets out of the way is a view's business.
   */
  private beginRun(): void {
    this.result.showVerdict(false);
    this.cancelPreview();
    this.hasLooked = true;
    this.applyScoreCover();

    const seconds = this.runtime.controller.settings.previewSeconds;
    if (seconds <= 0) {
      this.runtime.controller.start();
      return;
    }

    let left = seconds;
    const show = (): void => {
      this.showCount(left);
    };
    show();
    this.previewTimer = setInterval(() => {
      left -= 1;
      if (left > 0) {
        show();
        return;
      }
      this.cancelPreview();
      this.runtime.controller.start();
    }, 1000);
    // After the timer exists, not before: the look is what makes this a
    // playing state and there is no session to read it off, so asking any
    // earlier gets the answer for a page with nothing happening on it. Stop
    // is asked the same question and for the same reason - it is how the
    // reader says they have seen enough, and a phase they cannot leave is a
    // trap.
    this.applyPlayingChrome();
    this.listening.describeStopping();
  }

  /**
   * Reads it again from the top, in one press.
   *
   * Which is stop and then start, and deliberately nothing cleverer: the
   * same place, the same look, the same count-in the reader gets by pressing
   * the two buttons themselves. What it saves is the two presses - and a
   * passage gone wrong in its second bar is a passage to begin again rather
   * than one to sit through to the end.
   *
   * Rewind is left alone. That one puts the *place* back to the top and is
   * for between runs; this one begins the reading that is already going.
   * They are near enough to look like one button and far enough apart that
   * making them one would lose one of the two.
   */
  private replayRun(): void {
    // Over a replay, the replay again: a run begun here would take the page
    // from under the one being watched.
    if (this.replay.replayRoll !== null) {
      this.replay.replayFromTheTop();
      return;
    }
    this.stopEverything();
    this.beginRun();
  }

  /**
   * Keeps the page back until the reader has actually asked for their look.
   *
   * Without this the look enforces nothing: the score sits on screen from the
   * moment it is generated, so the unlimited staring happens *before* Start
   * and the countdown only delays the beginning. Covering it is what makes
   * the number the whole time the reader gets with the music.
   */
  applyScoreCover(): void {
    const seconds = this.runtime.controller.settings.previewSeconds;
    const covered = seconds > 0 && !this.hasLooked;
    this.el.scoreCover.hidden = !covered;
    this.el.score.classList.toggle('is-covered', covered);
    this.el.scoreCoverText.textContent = covered
      ? `The music is face down. Press Start and you have ${seconds} second${seconds === 1 ? '' : 's'} with it before the run begins.`
      : '';
  }

  /**
   * The number in the middle of the page, or `null` to take it away.
   *
   * Both countdowns come through here - the look before a run and the count
   * the metronome beats in - because they are the same thing to a reader:
   * how long until they have to play. Said in two places they would be two
   * mechanisms, and the pill said them in the corner of an eye that is on
   * the music.
   */
  private showCount(count: number | null): void {
    this.el.scoreCount.textContent = count === null ? '' : String(count);
    this.el.scoreCount.hidden = count === null;
    this.syncCard();
  }

  /**
   * The card is only there when it has something in it.
   *
   * Empty it would still be a transparent sheet over the whole score, and
   * although it lets touches through, `hidden` is the honest way to say a
   * thing is not on the page - and the one every test can read.
   */
  syncCard(): void {
    this.el.scoreCard.hidden =
      this.el.scoreCount.hidden &&
      this.el.scoreVerdict.hidden &&
      this.el.scoreEngraving.hidden &&
      this.el.scoreRest.hidden;
  }

  /**
   * Keeps the page under the music, whoever is playing it.
   *
   * It used to say the place in words as well - "bar 12 · beat 2.5" - in the
   * pill and again in the panel. On music of any density that line changes
   * several times a second and its width changes with it, so what it
   * actually produced was a smear too unstable to read a number out of. The
   * cursor is already on the note and the bar numbers are already printed:
   * the reader has the answer in front of them, more precisely than a line
   * of text could give it.
   */
  private followMusic({ measureIndex }: PositionEvent): void {
    // Turned once, when the music has actually left the page, rather than
    // scrolled a little on every beat. That is what a page turn is for: the
    // reader looks at one thing until it is finished with.
    this.runtime.renderer.showMeasure(measureIndex);
  }

  /**
   * Stops whatever is going: a run, a look, a performance.
   *
   * One button for all three, because from where the reader is sitting there
   * is only one thing happening and Stop is what ends it. Wired to the
   * session alone it did nothing at all during a look or a performance -
   * neither of which *is* a session - and in fullscreen, where Stop is one of
   * the two buttons left on the page, that made the look a phase with no way
   * out. The desk's Stop knew about the look; the one beside the music did
   * not, which is exactly the wrong way round.
   */
  stopEverything(): void {
    const controller = this.runtime.controller;
    this.listening.callOffGoingOn();
    this.metronomeOnThePage.forgetTheBeats();
    this.cancelPreview();
    this.replay.endTheReplay();
    controller.stop();
    // A performance ends too, whichever frame Stop was pressed in - and this
    // is a no-op where there is none, which is cheaper than a branch that
    // has to be kept in step with what Stop already did.
    controller.stopListening();
    this.listening.showThePerformance();
  }

  /** Ends a look in progress, whether it ran out or the reader stopped it. */
  private cancelPreview(): void {
    if (this.previewTimer === null) {
      return;
    }
    clearInterval(this.previewTimer);
    this.previewTimer = null;
    // Whether the look ran out or the reader cut it short, the number it was
    // counting has nothing left to say.
    this.showCount(null);
    this.updateButtons(this.runtime.controller.session?.status ?? 'idle');
  }

  /**
   * The arrows, where the reader has said they will turn the pages.
   *
   * Only with a score read as pages and more than one of them: two arrows
   * over a single page would be furniture that never did anything. The
   * numbers are there because a reader who turns pages by hand is the one
   * person who needs to know which page they are on.
   */
  showThePages(): void {
    const pages = this.runtime.renderer.pages;
    const wanted = this.runtime.controller.settings.pageTurns === 'manual' && pages.count > 1;
    this.el.scorePages.hidden = !wanted;
    if (!wanted) {
      return;
    }
    this.el.scorePageAt.value = `${pages.at + 1} / ${pages.count}`;
    this.el.scorePageBack.disabled = pages.at <= 0;
    this.el.scorePageOn.disabled = pages.at >= pages.count - 1;
  }

  /**
   * Keeps the waiting bar falling, or stops it.
   *
   * The page owns the timer because the application layer owns none - the
   * whole practice loop runs headlessly on a manual clock, and a mode that
   * waits for the reader has nothing of its own to measure time with.
   */
  private keepDrainingWhileWaiting(running: boolean): void {
    const wanted =
      running &&
      this.runtime.controller.survivalRuns &&
      !this.runtime.controller.survivalKeepsTime;
    if (!wanted) {
      if (this.survivalTick !== null) {
        clearInterval(this.survivalTick);
        this.survivalTick = null;
      }
      return;
    }
    if (this.survivalTick !== null) {
      return;
    }
    this.survivalTick = setInterval(() => {
      this.runtime.controller.drainWhileWaiting();
    }, SURVIVAL_TICK_MS);
  }

  /**
   * What the MIDI viewer is painting, placed in the run's own time.
   *
   * For whoever needs to know what is on a canvas without reading its pixels:
   * the tests, which can read a scene and cannot read a painting.
   */
  get rollScene(): RollScene | null {
    return this.drawnScene;
  }

  /** And the notes it shows ahead, where a chord pointed at would write them: see `showTheChordAhead`. */
  get rollNotesShownAhead(): readonly NoteShownAhead[] {
    return this.chordsBeside.notesShownAhead;
  }

  /** And those of a recording under way: see `showWhatIsBeingRecorded`. */
  get rollNotesBeingRecorded(): readonly NoteShownAhead[] {
    return this.sketchRecording.notesBeingRecorded;
  }

  /** True while the reader is being given their look at the page. */
  get isPreviewing(): boolean {
    return this.previewTimer !== null;
  }

  /** Starts the drawing playing, or holds it where it has got to. */
  private togglePlayingTheRoll(): void {
    if (this.sketchRecording.isRecording) {
      this.sketchRecording.writeInWhatWasRecorded();
      return;
    }
    if (this.runtime.takePlayer.playing === RUN_ROLL_ID) {
      this.holdTheRoll();
      return;
    }
    this.playTheRoll();
  }

  /**
   * The space bar starts and pauses, and the arrows turn the pages.
   *
   * Ignored while a control has focus - space is how a button is pressed and
   * how a checkbox is ticked, a number box needs it even less disturbed, and
   * the arrows belong to a slider or a select entirely - unless the pointer
   * put the focus there. At a desk there is no swipe, so without this a score
   * read as pages could only be turned with a mouse held down and dragged
   * across it.
   *
   * Space held down with the command key is the other half of the pair a
   * transport is: the plain key is the one that goes and stops going, and
   * the held one is the square button beside it. In front of the
   * music that is Stop where something is going and Rewind where nothing is -
   * one key for "put me back", because the two are never both on offer and a
   * reader reaching for the keyboard mid-run does not want to pick. Over the
   * picture of a run it is that sheet's own Stop. His: "ctrl+space шорткат для
   * нот щоб зупиняти гру коли гра у прогресі, та rewind коли гра не у
   * прогресі, та у MIDI viewer це має бути stop кнопка".
   */
  private bindSpaceBar(): void {
    const handler = (event: KeyboardEvent): void => {
      if (event.altKey) {
        return;
      }
      // Either key, as everywhere else here that takes a held gesture: which
      // of the two is the command key is the platform's business.
      const held = event.metaKey || event.ctrlKey;
      const focused = this.doc.activeElement;
      if (event.code === 'Space' && this.focusCameByThePointer && pressedRatherThanTyped(focused)) {
        // Pressed by the pointer, it keeps the focus, and the browser would
        // press it again at the space bar - which was meant for the music.
        focused.blur();
      } else if (isFormControl(focused)) {
        return;
      }
      // Nor while a sheet stands over the page. These keys belong to whatever
      // is in front of the reader, and a sheet is in front of everything: he
      // pressed space over the picture of a run expecting the picture to play,
      // and started a *run* behind it - with the sheet still hanging there over
      // music that had begun without him. His: "прибрати пробіл shortcut щоб
      // почати гру коли відчинені діалоги". The arrows go with it, for the same
      // reason: turning a page behind a dialog is the same fault.
      if (this.sheets.aSheetIsOpen()) {
        // Except over the picture of a run, which has something of its own to
        // start and stop. The rule is the same one either way - the key belongs
        // to whatever is in front of the reader - and in front of them here is a
        // drawing with a transport on it. His: "я думав запустити playback по
        // space".
        if (event.code === 'Space' && this.sheets.thePictureIsInFront()) {
          event.preventDefault();
          if (held) {
            // The sheet's square button: back to the marker first, where
            // there is anywhere to go back to, and from there to the beginning.
            this.goBackInTheRoll();
          } else if (event.shiftKey) {
            this.goBackToTheMarker();
          } else {
            this.togglePlayingTheRoll();
          }
        }
        return;
      }
      if (held) {
        // Nothing else is spoken for while a key is held, so the arrows below
        // stay the browser's and only space is taken.
        if (event.code === 'Space') {
          event.preventDefault();
          if (this.listening.anythingToStop) {
            this.stopEverything();
          } else {
            this.rewindToTheStart();
          }
        }
        return;
      }
      const turn = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (turn !== 0) {
        // Only where there are pages to turn. Left alone otherwise, so the
        // arrows go on doing whatever the browser does with them.
        if (this.runtime.renderer.pages.count > 1) {
          event.preventDefault();
          this.runtime.renderer.turnPages(turn);
        }
        return;
      }
      if (event.code !== 'Space') {
        return;
      }
      event.preventDefault();
      this.togglePlayback();
    };

    this.doc.addEventListener('keydown', handler);
    this.subscriptions.push(() => {
      this.doc.removeEventListener('keydown', handler);
    });

    // How the focus came, as it comes: by a pointer pressed last, or by a
    // key. The browser's own word for it, a visible focus, is no use here -
    // it turns visible at the very key that asks, before anyone hears it.
    let thePointerLast = false;
    const pointed = (): void => {
      thePointerLast = true;
    };
    const keyed = (): void => {
      thePointerLast = false;
    };
    const focusCame = (): void => {
      this.focusCameByThePointer = thePointerLast;
    };
    this.doc.addEventListener('pointerdown', pointed, true);
    this.doc.addEventListener('keydown', keyed, true);
    this.doc.addEventListener('focusin', focusCame, true);
    this.subscriptions.push(() => {
      this.doc.removeEventListener('pointerdown', pointed, true);
      this.doc.removeEventListener('keydown', keyed, true);
      this.doc.removeEventListener('focusin', focusCame, true);
    });
  }

  private bindControllerEvents(): void {
    const { controller } = this.runtime;

    this.subscriptions.push(
      // Whoever changed it. The mark follows the *answer*, not the control
      // that happened to be pressed: the setting has a checkbox at the desk,
      // and a run beginning or ending changes it without any control at all.
      controller.events.on('settingsChanged', ({ settings }) => {
        this.showTheListening();
        this.sliceOnTheRuler.forgetTheWholeWhereAPassageIs(settings);
        // Asked from the circle of fifths as well: the button in free play says so.
        this.chordsBeside.showWhetherTheChordIsNamed();
        // The rung and the readings in a row at it are both settings.
        this.ladder.showTheRung();
        // A shared setting changed is something the drive has not had.
        this.driveSyncing.offerToSync();
      }),
    );
    this.subscriptions.push(
      controller.events.on('questionFound', () => {
        this.solfege.sayHowManyInARow();
      }),
    );
    this.subscriptions.push(
      controller.events.on('listeningUntil', ({ atMs }) => {
        this.solfege.showTheBarBeingHeard(atMs);
      }),
    );
    this.subscriptions.push(
      controller.events.on('exerciseLoaded', ({ exercise }) => {
        this.hasLooked = false;
        this.places.placedOnBar = null;
        this.sliceOnTheRuler.forgetTheWholeOfAnotherPiece();
        // The verdict is of a run of the music as it was, and stood over
        // whatever was opened after it - another round of the Solfege list
        // from its own button, another piece from the list - where only the
        // music drawn again had put it away.
        this.result.showVerdict(false);
        // Its place is a step of the piece it walked, and on another piece
        // the same number is some other step that nothing is playing.
        this.otherHandsMarker.stopTheOtherHandsMarker();
        // The places marked out belong to the piece, so they are drawn again
        // whenever the piece changes - however it was opened.
        this.places.renderPassages();
        // Around whatever was just engraved, which *is* the passage: the
        // markers belong at its two ends after every reload, wherever the
        // reader last left them on the page before it.
        this.places.showPassageMarkers();
        // Which bars the reader has seen before. A repeat is written out
        // rather than jumped back to, so without this the music simply looks
        // like a piece that says the same thing twice.
        this.runtime.renderer.showRepeatedBars(
          exercise.barLabels
            .map((label, at) => (label.repeated ? at : -1))
            .filter((at) => at >= 0),
        );
        this.applyScoreCover();
        // A performance does not survive its own score being replaced, so the
        // button that offers to stop one has to stop saying so.
        this.listening.showThePerformance();
        // A score opened or a page generated: the corner is about the second.
        this.ladder.showTheRung();
        // Another score on the page is no sketch's.
        this.writtenDown.showThePencilBesideThePills();
        this.solfege.showWhatIsPlayedBack(exercise);
        this.solfege.askToNameIt(exercise);
      }),
    );

    this.subscriptions.push(
      controller.events.on('sessionBuilt', ({ session }) => {
        // Only the listening, and nothing that draws: this happens before the
        // run has begun, and what a run does first is the one thing nothing may
        // be put in front of.
        this.bindSession(session);
      }),
    );

    this.subscriptions.push(
      controller.events.on('sessionCreated', () => {
        // A run takes the pulse from a playback, so the button has to admit it.
        this.listening.showThePerformance();
        this.markWhenPainted();
        // Every way of starting a run arrives here - the button, the repeat
        // coming round, a drill - so the verdict on the last one is put away
        // in one place rather than at each of them.
        this.result.showVerdict(false);
      }),
    );

    this.subscriptions.push(
      controller.events.on('drillChanged', () => {
        // The plan sets the passage, the hand and the speed - taken up as a
        // piece opens as well as started here - and the drawer shows them.
        this.syncControlsFromSettings();
        this.plan.showTheDrill();
      }),
    );

    this.subscriptions.push(
      controller.events.on('otherHandReached', ({ stepIndex, atMs }) => {
        this.otherHandsMarker.walkTheOtherHandTo(stepIndex, atMs);
      }),
    );

    this.subscriptions.push(
      controller.events.on('otherHandOvertaken', ({ atMs }) => {
        this.otherHandsMarker.forgetTheOtherHandsWalkFrom(atMs);
      }),
    );

    this.subscriptions.push(
      controller.events.on('restDue', ({ sittingMs }) => {
        this.todaysPractice.showTheRest(sittingMs);
      }),
    );

    this.subscriptions.push(
      controller.events.on('engraving', ({ busy }) => {
        this.el.scoreEngraving.hidden = !busy;
        this.syncCard();
      }),
    );

    this.subscriptions.push(
      controller.events.on('beatsAhead', ({ beats }) => {
        this.metronomeOnThePage.runTheBeats(beats);
      }),
    );

    this.subscriptions.push(
      controller.events.on('replayEnded', () => {
        this.replay.letGoOfTheReplay();
      }),
    );

    this.subscriptions.push(
      controller.events.on('freePlayed', () => {
        this.keysOnThePage.showTheFreePlay();
      }),
    );

    this.subscriptions.push(
      // A key played lights its row on the drawing, whatever the page is doing.
      this.runtime.recorder.events.on('keysChanged', () => {
        this.lightTheSoundingRows();
      }),
    );

    this.subscriptions.push(
      controller.events.on('freeClickPlaced', ({ beat, atMs }) => {
        this.metronomeOnThePage.waitForTheFreeBeat(beat, atMs);
      }),
    );

    this.subscriptions.push(
      controller.events.on('sessionDiscarded', () => {
        // Asked rather than assumed: this fires on the way into starting a
        // run as well as on the way out of one, and the answer differs.
        this.updateButtons(controller.session?.status ?? 'idle');
        this.listening.showThePerformance();
      }),
    );

    this.subscriptions.push(
      controller.playbackEvents.on('positionChanged', (at) => {
        this.followMusic(at);
      }),
    );

    this.subscriptions.push(
      // Every way a performance begins, rather than only the button that
      // begins most of them. A repeat starts the next round from inside the
      // last one's `finished`, which the button knows nothing about - so the
      // transport went back to offering Listen, and Stop went grey, over a
      // performance that was playing.
      controller.playbackEvents.on('started', ({ stepIndex }) => {
        // Up before it is scrolled: a keyboard not shown has no width to
        // scroll across.
        this.keysOnThePage.applyKeyboardVisibility();
        // The first notes it will sound, from where it begins: a passage deep
        // in the piece was shown the keys of its first bar.
        const hand = controller.settings.handStaff;
        const firstStruck = controller.currentTimeline?.steps
          .slice(stepIndex)
          .find((step) => expectedFor(step, hand).length > 0);
        const notes = firstStruck === undefined ? [] : expectedFor(firstStruck, hand);
        const initialLowest = notes.length > 0 ? Math.min(...notes) : MIDDLE_C;
        this.keysOnThePage.standAt(initialLowest);
        this.listening.showThePerformance();
        this.markWhenPainted();
      }),
    );

    this.subscriptions.push(
      controller.playbackEvents.on('stepReached', ({ stepIndex }) => {
        this.keysOnThePage.showThePlaybackKeys(stepIndex);
        // Where it stands, told again at every step: a panel outside the
        // page carries the position on by itself, and a lap going round, a
        // change of tempo or a skip is where it would come to disagree.
        this.listening.sayWhatIsSounding();
      }),
    );

    this.subscriptions.push(
      controller.playbackEvents.on('finished', () => {
        // A playback that counts itself in on every lap goes round from
        // here rather than inside the player: a count-in between laps is a
        // break by definition, and starting again is how a break is made.
        // Deferred for the reason the run's repeat is - beginning a
        // performance from inside its own finish is how re-entrancy bugs are
        // made, and this layer is the one with a timer.
        if (!controller.countsInEveryLap || !controller.playbackRepeats) {
          return;
        }
        setTimeout(() => {
          if (controller.countsInEveryLap && controller.playbackRepeats) {
            controller.listen();
          }
        }, 0);
      }),
    );

    this.subscriptions.push(
      // On to the next piece, where the playback goes on: deferred, for the
      // reason the lap above is.
      controller.playbackEvents.on('finished', () => {
        this.listening.goOnAsSet();
      }),
    );

    this.subscriptions.push(
      // Nothing to restart here any more. A repeating performance goes round
      // inside itself and never finishes, so this fires only when the music
      // has actually run out - and starting it again from here is where the
      // gap on a repeat came from: a stop and a start re-anchor the metronome
      // to the audio clock a fixed lead ahead of now.
      controller.playbackEvents.on('finished', () => {
        // The beats it had promised go with it: they were promises about a
        // performance that is over.
        this.metronomeOnThePage.forgetTheBeats();
        this.listening.showThePerformance();
      }),
    );

    this.subscriptions.push(
      controller.events.on('healthChanged', ({ health, cause }) => {
        this.result.renderHealth(health, cause);
      }),
    );

    this.subscriptions.push(
      // Fired from inside the run's own `finished`, so it lands before the
      // report is drawn and the report can carry it.
      controller.events.on('ladderMoved', ({ to, direction }) => {
        this.result.tellOfTheMove(to, direction);
        this.syncControlsFromSettings();
      }),
    );

    this.subscriptions.push(
      controller.events.on('error', ({ error, context }) => {
        this.sayInTheMiddle(`${context}: ${error.message}`);
      }),
    );
  }

  private bindSession(session: PracticeSession): void {
    for (const unsubscribe of this.sessionSubscriptions) {
      unsubscribe();
    }
    this.sessionSubscriptions = [];

    this.sessionSubscriptions.push(
      session.events.on('noteJudged', ({ deviationMs, tier, windowMs }) => {
        // A tap that was judged for its moment, as the strip after the run
        // counts them: not one judged for nothing, nor a wrong one.
        if (!this.runtime.controller.theRunIsTapped || deviationMs === null || tier === undefined) {
          return;
        }
        this.result.liveStrip.land({ deviationMs, tier, windowMs }, this.runtime.controller.settings.matchToleranceMs);
      }),
      session.events.on('statusChanged', ({ status }) => {
        // Over, the strip under the verdict says it for the whole run.
        if (status === 'completed' || status === 'aborted') {
          this.result.liveStrip.clear();
        }
      }),
    );

    this.sessionSubscriptions.push(
      session.events.on('statusChanged', ({ status }) => {
        this.updateButtons(status);
        this.keepDrainingWhileWaiting(status === 'running');
        this.fallingLane.letTheCursorsClose();
        // Begun, the run of answers found starts again; over, it says the most there were.
        this.solfege.sayHowManyInARow();
        if (status === 'completed' || status === 'aborted') {
          this.solfege.showTheBarBeingHeard(null);
        }
        // And begun, it is no longer the one played through.
        if (status !== 'completed' && status !== 'aborted' && this.solfege.playedThrough !== null) {
          this.solfege.playedThrough = null;
          this.solfege.showTheQuestion();
        }
        if (status === 'completed' || status === 'aborted') {
          this.otherHandsMarker.stopTheOtherHandsMarker();
        }
        // Playing a piece is the plainest way of saying it is the one being
        // worked on - and the only way to say it about a score the program
        // put on the stand by itself.
        const opened = this.runtime.controller.openedExercise;
        if (status === 'running' && opened !== null) {
          void this.runtime.scores.markRead(opened.title, Date.now());
        }
      }),
      // The number itself and nowhere else. It was said in words beside the
      // bar as well, which is the same count twice - and the words were in
      // the corner of an eye that is on the music.
      session.events.on('countIn', ({ beatsRemaining }) => {
        this.showCount(beatsRemaining);
      }),
      session.events.on('statusChanged', ({ status }) => {
        // The number in the middle of the page is the count-in and nothing
        // else, so every way out of counting in takes it away: the music
        // beginning, and equally the reader stopping the run while it counts.
        // Told by the first step of the music instead, a run stopped during
        // the count-in never reached one - and the number stood on the page
        // afterwards with nothing counting it down.
        if (status !== 'counting-in') {
          this.showCount(null);
        }
        // Restarting is the view's job, not the controller's: tearing a
        // session down from inside its own event is how re-entrancy bugs are
        // made, and the application layer has no timer to defer with.
        if (status === 'completed' && this.runtime.controller.settings.repeatRange) {
          setTimeout(() => {
            // Not over a rest that is owed: going round again is starting
            // something new, and his own note asks for the repeat to be held
            // when it is time to stop. The reading that was going finishes -
            // nothing is cut off - and then the page says so.
            if (this.runtime.controller.restIsOwed) {
              return;
            }
            if (this.runtime.controller.settings.repeatRange) {
              // Counted in again only where he asked for that: the first time
              // round is always counted in, and every one after it is a
              // question about how a passage is drilled.
              this.runtime.controller.start({
                countIn: this.runtime.controller.settings.countInRun === 'every',
              });
            }
          }, 0);
        }
      }),
      // Where the music is, which under the metronome goes on moving through a
      // held note - the step is what the reader has to play, not where the
      // count has got to, and the pill was asked the second question.
      session.events.on('positionChanged', (at) => {
        this.followMusic(at);
      }),
      session.events.on('finished', ({ report, score }) => {
        // Nothing played, nothing to say: a verdict of F over a run nobody
        // played, and the last reading become that one.
        if (!aKeyWasPlayedIn(session.roll)) {
          return;
        }
        this.result.showWhatItCameTo(score, report);
        this.solfege.playedThrough = this.runtime.controller.openedExercise;
        this.solfege.showTheQuestion();
        // The run just measured what it measured; the delay control can say
        // so, and offer to settle itself from it.
        this.pressDelay.describeLatency();
      }),
    );
  }

  async reload(fresh: boolean): Promise<void> {
    try {
      await (fresh
        ? this.runtime.controller.loadNewExercise()
        : this.runtime.controller.reloadExercise());
      // New material clears the practised bars, and a box still showing the
      // old ones would name a passage of a piece that is no longer open.
      this.syncControlsFromSettings();
    } catch (error) {
      this.sayInTheMiddle(
        error instanceof Error ? error.message : 'Failed to build an exercise.',
      );
    }
  }

  /**
   * Puts a plain sentence where the verdict goes.
   *
   * Which is where a failure has to be said, because the panel it used to be
   * written into is not on the page in fullscreen at all - so the reader
   * whose import failed was told nothing whatsoever, on the layout they
   * actually practise in.
   */
  sayInTheMiddle(message: string): void {
    this.el.result.replaceChildren(this.doc.createTextNode(message));
    this.el.drill.hidden = true;
    this.el.verdictFresh.hidden = true;
    this.result.showVerdict(true);
  }

  /**
   * Whether there is a network, said where it decides anything.
   *
   * The application itself is on the device - it is kept there by a worker,
   * which is the whole of his "open it without the internet" - so the only
   * thing a lost network costs is a recording not yet fetched. Said here, by
   * the control that asks for them, and said plainly rather than as an alarm:
   * offline is a fact about the room, not a fault.
   */
  private showTheNetwork(): void {
    const online = this.doc.defaultView?.navigator.onLine ?? true;
    this.el.networkState.textContent = online
      ? 'Online: recordings not yet fetched can still be downloaded.'
      : 'Offline: the recordings already fetched still play; the rest will wait.';
    this.el.networkState.dataset['online'] = String(online);
  }

  /**
   * Accepts a bar count from either the slider or the box.
   *
   * Typed input can be empty, negative or absurd, so it is clamped to what the
   * generator will actually accept and both controls are put back in step.
   */
  private applyMeasures(requested: number): void {
    const bounded = Number.isFinite(requested)
      ? Math.min(MAX_BARS, Math.max(MIN_BARS, Math.round(requested)))
      : this.runtime.controller.settings.measures;

    this.el.measures.value = String(bounded);
    this.el.measuresValue.value = String(bounded);

    if (bounded === this.runtime.controller.settings.measures) {
      return;
    }
    this.runtime.controller.updateSettings({ measures: bounded });
    void this.reload(true);
  }

  /**
   * Draws a sketch again as it is kept now, where it is the one in the
   * editor and something other than the editor changed it: the notes chosen
   * let go of, since they were chosen among notes that are not there now.
   */
  showTheSketchAgain(id: string): void {
    const showing = this.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = this.theSketchAsDrawn(id);
    if (showing === null || sketch?.id !== id || stored === null) {
      return;
    }
    this.holdTheRoll();
    const roll = this.theRollOfTheSketch(stored);
    this.theOtherRollShowing = { ...showing, roll, barLabel: barsCountedOnItsBeats(roll), sketch: { ...sketch, chosen: [] } };
    this.drawTheRollInto();
    this.sayWhatCanBeChanged();
  }

  /**
   * Opens the drawing on a sketch only to be looked at and listened to - as
   * the drive has it, or a version of one kept here - saying why it is not
   * edited there, and what the edit button says about it. Over whatever it
   * was asked from, so shutting it goes back there.
   */
  lookAtASketchAsItWas(sketch: StoredSketch, why: string, onlyToLookAt: string): void {
    this.stopTheRoll();
    const roll = rollOfTheTake(sketch, ROOM_IN_A_SKETCH);
    this.theOtherRollShowing = {
      roll,
      what: sketch.title,
      why,
      ofTheOpenScore: false,
      barLabel: barsCountedOnItsBeats(roll),
      onlyToLookAt,
    };
    this.rollAtMs = 0;
    this.rollScroller.to(0, 0);
    this.drawTheRollInto();
    // Raised over the sheet it was asked from, where it was open beneath it.
    this.el.sheetRoll.hidden = true;
    this.sheets.showTheSheet(this.el.sheetRoll);
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
  }

  /** A button drawn as an icon alone, saying what it does in its title and to a screen reader. */
  anIconButton(icon: string, title: string, label: string): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'button button--ghost drive-only__way';
    button.title = title;
    button.setAttribute('aria-label', label);
    const drawn = this.doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    drawn.setAttribute('viewBox', '0 0 24 24');
    drawn.setAttribute('aria-hidden', 'true');
    drawn.setAttribute('focusable', 'false');
    drawn.setAttribute('class', 'take-transport__icon');
    const path = this.doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', icon);
    drawn.append(path);
    button.append(drawn);
    return button;
  }

  syncControlsFromSettings(): void {
    const settings = this.runtime.controller.settings;
    this.el.preset.value = settings.presetId;
    this.el.rhythm.value = settings.rhythmProfileId;
    this.el.key.value = keyValue(settings.key);
    this.el.timeSignature.value = settings.timeSignature.toString();
    // After the settings' own key, which a rung that draws does not use.
    const draws = this.runtime.controller.ladderStep?.draws;
    offerTheDraw(
      this.el.preset,
      draws?.materials === undefined
        ? null
        : drawnFrom(
            draws.materials.map((id) => this.runtime.presets.get(id).label),
            'materials',
          ),
    );
    offerTheDraw(
      this.el.key,
      draws?.keys === undefined ? null : drawnFrom(draws.keys.map((key) => key.name), 'keys'),
    );
    offerTheDraw(
      this.el.timeSignature,
      draws?.times === undefined ? null : drawnFrom(draws.times.map(String), 'metres'),
    );
    this.el.measures.value = String(settings.measures);
    this.el.measuresValue.value = String(settings.measures);
    this.el.tempo.value = String(this.runtime.controller.tempoBpm);
    this.paceAndSize.describeTempo();
    this.el.tempoValue.value = String(this.runtime.controller.tempoBpm);
    this.paceAndSize.describeHands(settings.handStaff);
    this.el.click.value = settings.clickPattern;
    this.el.clickDescription.textContent = CLICK_DESCRIPTIONS[settings.clickPattern];
    // Shown, not dimmed: it is a question about the notes and nothing else.
    this.el.clickNotesGroup.hidden = settings.clickPattern !== 'notes';
    this.el.clickNotes.value = settings.clickNotesOf;
    this.el.dropout.value = settings.clickWhen;
    this.describeDropout();
    this.places.describePassageRange();
    // Here as well as on a new engraving: the repeat button changes what the
    // markers say without changing what is on the page.
    this.places.showPassageMarkers();
    this.listening.describeTheRepeat();
    this.listening.describeWhatPlaysNext();
    this.el.preview.value = String(settings.previewSeconds);
    this.el.previewValue.value = String(settings.previewSeconds);
    this.el.countIn.value = String(settings.countInBars);
    this.el.countInValue.value = String(settings.countInBars);
    this.el.tolerance.value = String(settings.matchToleranceMs);
    this.el.toleranceValue.value = String(settings.matchToleranceMs);
    this.el.latency.value = String(settings.inputLatencyMs);
    this.pressDelay.describeLatency();
    this.el.zoom.value = String(Math.round(settings.zoom * 100));
    this.paceAndSize.describeZoom();
    this.el.zoomValue.value = this.el.zoom.value;
    this.el.showPlayed.value = settings.playedNotes;
    this.el.theme.value = settings.theme;
    this.el.darkSystemTheme.value = settings.darkSystemTheme;
    // Said on the root, where the stylesheet's tokens are, and said as they
    // are: which of them the system's theme makes of System is the
    // stylesheet's to ask the system, so a change of it needs nobody here.
    this.doc.documentElement.dataset['theme'] = settings.theme;
    this.doc.documentElement.dataset['darkSystem'] = settings.darkSystemTheme;
    this.colours.colourTheSystemBar();
    this.el.showPlayedDescription.textContent = PLAYED_NOTE_DESCRIPTIONS[settings.playedNotes];
    this.el.readAhead.value = readAheadValue(settings.readAheadSteps);
    this.el.readAheadDescription.textContent =
      READ_AHEAD_DESCRIPTIONS[this.el.readAhead.value] ?? '';
    this.el.cursorListening.checked = settings.cursorWhileListening;
    this.el.cursorRest.checked = settings.cursorAtRest;
    this.el.pagedScore.checked = settings.pagedScore;
    this.el.repeatNumbers.checked = settings.showRepeatNumbers;
    // The switch as well as the box, and from here: this is where every setting
    // reaches the page, so a reader who left it on finds it on the next visit
    // without having touched it.
    this.el.traceTheStart.checked = settings.traceTheStart;
    traceTheStart(settings.traceTheStart);
    // Said on the page rather than drawn again: the marks belong to the
    // engraving and outlive a setting being changed, so what changes is
    // whether they are shown - no re-engraving for a checkbox.
    this.doc.body.dataset['repeats'] = settings.showRepeatNumbers ? 'shown' : 'hidden';
    this.runtime.renderer.setPaged(settings.pagedScore);
    this.el.pitchClass.checked = settings.pitchClassOnly;
    this.el.playingAhead.value = settings.playingAhead;
    this.el.offerToSync.checked = settings.offerToSync;
    this.el.yourName.value = settings.yourName;
    this.el.immediateStart.checked = settings.immediateStart;
    this.el.dimUnplayed.checked = settings.dimUnplayed;
    this.places.renderPassages();
    this.el.clickSilences.value = settings.clickSilences;
    this.el.clickSilencesDescription.textContent =
      CLICK_SILENCE_DESCRIPTIONS[settings.clickSilences];
    this.el.countInRun.value = settings.countInRun;
    this.el.countInPlayback.value = settings.countInPlayback;
    this.el.countInPlaybackDescription.textContent =
      COUNT_IN_PLAYBACK_DESCRIPTIONS[settings.countInPlayback];
    this.el.pageTurns.value = settings.pageTurns;
    this.el.pageTurnsDescription.textContent = PAGE_TURN_DESCRIPTIONS[settings.pageTurns];
    // Said rather than hidden: the answer means nothing while the score is
    // one long strip, and a control that disappears is one the reader goes
    // looking for.
    this.el.pageTurns.disabled = !settings.pagedScore;
    this.runtime.renderer.turnPagesWithTheMusic(settings.pageTurns !== 'manual');
    this.showThePages();
    this.el.hearOtherHand.checked = settings.hearTheOtherHand;
    this.chordsBeside.showWhetherTheChordIsNamed();
    this.el.rushingCounts.checked = settings.rushingCounts;
    this.el.markListening.checked = settings.markWhileListening;
    this.modesSheet.showTheModes();
    this.showTheListening();
    this.keysOnThePage.applyKeyboardVisibility();
    this.modesSheet.dimWhatHasNothingToSay();
    this.el.showPlaybackNotes.checked = settings.showPlaybackNotes;
    this.el.rollScrollPlayback.checked = settings.rollScrollPlayback;
    this.sayWhetherTheEditingIsHeard();
    this.sayWhereTheHeadStands();
    this.el.restEvery.value = String(settings.restEveryMinutes);
    this.el.restEverySettings.value = this.el.restEvery.value;
    this.el.rulerCursor.checked = settings.rulerCursor;
    this.el.rulerStrength.value = String(Math.round(settings.rulerStrength * 100));
    this.el.rulerStrengthValue.value = this.el.rulerStrength.value;
    // A display decision, so the stylesheet is told and does the rest: the
    // three weights keep their difference from one another whatever it is
    // turned down to.
    this.el.score.style.setProperty('--ruler-strength', String(settings.rulerStrength));
    this.el.rhythmRuler.value = settings.rhythmRuler;
    this.el.rhythmRulerDescription.textContent = RULER_DESCRIPTIONS[settings.rhythmRuler];
    this.el.whatOpens.value = settings.whatOpens;
    this.el.whatOpensDescription.textContent = OPENING_DESCRIPTIONS[settings.whatOpens];
    this.el.metronomeTap.value = settings.metronomeTap;
    this.el.metronomeTapDescription.textContent = METRONOME_TAP_DESCRIPTIONS[settings.metronomeTap];
    this.applyPreview();
    this.metronomeOnThePage.describeMetronomeButton(settings);
    this.metronomeOnThePage.describeTheFreeBeats(settings);
    // What it would take, said before it is pressed.
    const fromThePiece = this.runtime.controller.theFreeClickOfThePiece();
    this.el.freeFromScore.title =
      fromThePiece === null
        ? 'Beat as the score on the page does'
        : `Beat as the score on the page does: ${countOf(fromThePiece.beats.length, 'beat')} a bar at ${String(fromThePiece.bpm)}`;
    this.el.freeFromScore.setAttribute('aria-label', this.el.freeFromScore.title);
    this.result.renderHealth(this.runtime.controller.health);
    this.ladder.describeLadder();
    this.ladder.showTheRung();
    this.applyScoreCover();
    this.el.presetDescription.textContent = this.runtime.presets.get(settings.presetId).description;
    this.el.rhythmDescription.textContent = this.runtime.rhythms.get(
      settings.rhythmProfileId,
    ).description;

    const audio = this.runtime.settings.currentAudio;
    this.el.audioFeedback.checked = audio.audioFeedback;
    this.el.computerKeyboard.checked = audio.computerKeyboard;
    this.keyboard.applyInputSettings(false);
    this.el.metronomeVolume.value = String(Math.round(audio.metronomeVolume * 100));
    this.el.metronomeVolumeValue.value = this.el.metronomeVolume.value;
    this.el.instrumentVolume.value = String(Math.round(audio.instrumentVolume * 100));
    this.el.instrumentVolumeValue.value = this.el.instrumentVolume.value;
    this.soundSettings.applyVolumes(false);

    const mode = this.runtime.settings.currentAudio.sampleLoading;
    this.el.sampleLoading.value = mode;
    this.el.sampleLoadingHint.textContent = SAMPLE_LOADING_HINTS[mode];
    this.runtime.samples?.setLoading(mode);

  }

  /**
   * Restates what the dropout choice means for the count-in now set.
   *
   * Its own method because two controls change the answer: the dropout menu
   * and the count-in slider, which would otherwise leave the line lying.
   */
  private describeDropout(): void {
    const settings = this.runtime.controller.settings;
    this.el.dropoutDescription.textContent = dropoutDescription(
      settings.clickWhen,
      settings.countInBars,
    );
  }

  /**
   * Raises and drops the sheets, from either place that can reach them.
   *
   * The lists live in one place and are opened from two, which is the whole
   * reason they are sheets: in fullscreen the panel is not on the page, and
   * leaving fullscreen to look at a list and coming back is a re-engraving
   * each way.
   */
  private bindSheets(): void {
    const pairs: readonly [HTMLElement, readonly HTMLButtonElement[], () => void][] = [
      [
        this.el.sheetTakes,
        [this.el.focusTakes],
        () => {
          // The list takes its transport back, and goes on playing what it played.
          this.takesSheet.letGoOfTheTakeOnTheKeys();
          this.takesSheet.renderTakes();
        },
      ],
      [
        this.el.sheetReadings,
        [this.el.focusReadings],
        () => this.readings.renderReadings(),
      ],
      [
        this.el.sheetScores,
        [this.el.focusScores],
        () => {
          this.el.scoresSearch.value = '';
          // Last time's tally is not this time's news.
          this.el.scoresAdded.hidden = true;
          this.showTheList(this.scoresListShown);
        },
      ],
      [
        // Beside the two bar numbers, which is where a passage is chosen.
        // Down the settings sheet it was nowhere near the thing it is about,
        // and a reader who has just marked a stretch out would have had to
        // leave the page to write it down.
        this.el.sheetPlaces,
        [this.el.focusPlaces],
        () => this.places.renderPassages(),
      ],
      [
        this.el.sheetModes,
        [this.el.focusModes],
        () => this.modesSheet.showTheModes(),
      ],
      [
        // Over the scores it was opened from, so shutting it goes back to
        // the button that makes the exercise it describes.
        this.el.sheetExercise,
        [this.el.scoresExercise],
        () => this.syncControlsFromSettings(),
      ],
      [
        // The picture's own options.
        this.el.sheetRollOptions,
        [this.el.rollOptions],
        () => undefined,
      ],
      [
        this.el.sheetSettings,
        [this.el.focusSettings],
        // Opened onto whatever the settings actually are, since a run can
        // have moved them - the ladder does, and so does opening a score.
        () => this.syncControlsFromSettings(),
      ],
    ];

    for (const [sheet, openers, render] of pairs) {
      for (const opener of openers) {
        this.listen(opener, 'click', () => {
          render();
          this.sheets.showTheSheet(sheet);
        });
      }
    }
    this.metronomeOnThePage.listen();

    this.sheets.listen();

    this.listen(this.el.scoresClose, 'click', () => {
      this.el.sheetScores.hidden = true;
    });
    this.listen(this.el.exerciseClose, 'click', () => {
      this.el.sheetExercise.hidden = true;
    });
    this.listen(this.el.rollClose, 'click', () => {
      this.closeTheRoll();
    });
    this.sketchesList.listen();
    this.listen(this.el.rollOptionsClose, 'click', () => {
      this.el.sheetRollOptions.hidden = true;
    });
    this.listen(this.el.rollPlay, 'click', () => {
      this.togglePlayingTheRoll();
    });
    this.listen(this.el.rollStop, 'click', () => {
      this.goBackInTheRoll();
    });
    this.listen(this.el.rollRecord, 'click', () => {
      if (this.sketchRecording.isRecording) {
        this.sketchRecording.writeInWhatWasRecorded();
      } else {
        this.sketchRecording.recordIntoTheSketch();
      }
    });
    this.el.rollBody.addEventListener(
      'wheel',
      (event) => {
        this.rollNavigation.scrollOrZoomTheRollByWheel(event);
      },
      // Said, so that a zoom does not zoom the page under it as well.
      { passive: false },
    );
    // The maps say how much of the run, and how many of its rows, are on the
    // screen - so a wheel over either changes that, along its own axis.
    this.el.rollMap.addEventListener(
      'wheel',
      (event) => {
        this.rollNavigation.zoomByAWheelOverAMap(event, 'along');
      },
      { passive: false },
    );
    this.el.rollPitchMap.addEventListener(
      'wheel',
      (event) => {
        this.rollNavigation.zoomByAWheelOverAMap(event, 'down');
      },
      { passive: false },
    );
    this.listen(this.el.rollMap, 'pointerdown', (event) => {
      this.el.rollMap.setPointerCapture(event.pointerId);
      this.showTheRunWhereItWasPointedAt(event);
    });
    this.listen(this.el.rollMap, 'pointermove', (event) => {
      if (!this.el.rollMap.hasPointerCapture(event.pointerId)) {
        return;
      }
      this.showTheRunWhereItWasPointedAt(event);
    });
    this.listen(this.el.rollPitchMap, 'pointerdown', (event) => {
      this.el.rollPitchMap.setPointerCapture(event.pointerId);
      this.showTheRowsWhereTheyWerePointedAt(event);
    });
    this.listen(this.el.rollPitchMap, 'pointermove', (event) => {
      if (!this.el.rollPitchMap.hasPointerCapture(event.pointerId)) {
        return;
      }
      this.showTheRowsWhereTheyWerePointedAt(event);
    });
    this.listen(this.el.rollSounds, 'click', () => {
      this.runtime.controller.updateSettings({ rollSounds: !this.runtime.controller.settings.rollSounds });
      this.sayWhetherTheEditingIsHeard();
    });
    this.listen(this.el.rollScrollPlayback, 'change', () => {
      this.runtime.controller.updateSettings({
        rollScrollPlayback: this.el.rollScrollPlayback.checked,
      });
      this.sayWhereTheHeadStands();
      this.describeTheRoll();
    });
    this.listen(this.el.rollHeadAt, 'input', () => {
      this.runtime.controller.updateSettings({
        rollHeadAtPercent: Number(this.el.rollHeadAt.value),
      });
      this.sayWhereTheHeadStands();
      this.describeTheRoll();
    });
    this.listen(this.el.rollKeep, 'click', () => {
      this.keepTheRun();
    });
    this.listen(this.el.rollFrom, 'click', () => {
      this.takeAnEndFromTheMarker('from');
    });
    this.listen(this.el.rollTo, 'click', () => {
      this.takeAnEndFromTheMarker('to');
    });
    this.listen(this.el.rollPractise, 'click', () => {
      this.goAndPractiseThePassage();
    });
    this.pointerOnTheDrawing.listenToTheDrawing();
    this.listen(this.el.rollEdit, 'click', () => {
      const showing = this.theOtherRollShowing;
      if (showing?.sketch !== undefined) {
        this.editTheSketch(!showing.sketch.editing);
      } else if (showing?.recording !== undefined) {
        this.sketchesList.beginASketchOf(showing.recording);
      } else if (showing?.isScore === true) {
        this.sketchesList.beginASketchOfTheScore();
      }
    });
    this.chosenNotes.listenToTheLoudness();
    this.keyMetreAndPace.listenToTheLists();
    this.chosenNotes.listenToTheHandsAndTheGrid();
    this.listen(this.el.rollAuthor, 'change', () => {
      const sketch = this.theOtherRollShowing?.sketch;
      if (sketch !== undefined) {
        this.runtime.sketches.changeTheAuthor(sketch.id, this.el.rollAuthor.value);
      }
      this.chosenNotes.sayHowLoudTheChosenAre();
    });
    this.listen(this.el.scoresShowScores, 'click', () => {
      this.showTheList('scores');
    });
    this.listen(this.el.scoresShowSketches, 'click', () => {
      this.showTheList('sketches');
    });
    this.listen(this.el.scoresShowSolfege, 'click', () => {
      this.showTheList('solfege');
    });
    this.solfege.listenToTheList();
    this.listen(this.el.rollDelete, 'click', () => {
      this.sketchEditing.deleteTheChosenKeys();
    });
    this.listen(this.el.rollSelect, 'click', () => {
      const showing = this.theOtherRollShowing;
      const sketch = showing?.sketch;
      if (sketch === undefined) {
        this.boxOnTheViewer = !this.boxOnTheViewer;
        this.sayWhatCanBeChanged();
        return;
      }
      if (showing === null) {
        return;
      }
      const tool = sketch.tool === 'selection' ? 'pencil' : 'selection';
      this.theOtherRollShowing = { ...showing, sketch: { ...sketch, tool } };
      this.sayWhatCanBeChanged();
    });
    this.listen(this.el.rollDrumLoop, 'click', () => {
      this.drumLoops.makeOrLetGo();
    });
    this.listen(this.el.rollDrums, 'click', () => {
      this.writeTheDrums(this.theOtherRollShowing?.sketch?.drums !== true);
    });
    this.listen(this.el.rollDrumsHeard, 'click', () => {
      this.runtime.controller.updateSettings({ drumsHeard: !this.runtime.controller.settings.drumsHeard });
      this.sayWhatCanBeChanged();
      // Heard from now on as asked, a playback going picked up where it is.
      if (this.runtime.takePlayer.playing === RUN_ROLL_ID) {
        this.holdTheRoll();
        this.playTheRoll();
      }
    });
    this.listen(this.el.rollUndo, 'click', () => {
      this.sketchEditing.putBackTheLastChange();
    });
    this.changesAtABeat.listenToTheSheet();
    this.chordsBeside.listenToTheChords();
    this.chordFinder.listenToTheFinder();
    this.listen(this.el.rollCopyChosen, 'click', () => {
      this.sketchEditing.copyTheChosenKeys(false);
    });
    this.listen(this.el.rollPaste, 'click', () => {
      this.sketchEditing.pasteWithTheButton();
    });
    for (const [button, way] of this.theArpeggioButtons()) {
      this.listen(button, 'click', () => {
        this.chordsBeside.breakTheChosenChords(way);
      });
    }
    this.listen(this.el.rollRedo, 'click', () => {
      this.sketchEditing.bringBackTheLastPutBack();
    });
    this.listen(this.el.rollZoom, 'input', () => {
      this.applyTheZoom();
    });
    for (const layer of [this.el.rollGhosts, this.el.rollSlips]) {
      this.listen(layer, 'change', () => {
        this.drawTheRollInto();
      });
    }
    this.listen(this.el.rollGrid, 'change', () => {
      this.drawTheRollInto();
      // The count of clicks already handed over indexes into a list that just
      // changed length, so it is asked again rather than carried over.
      const roll = this.theRoll();
      if (roll !== null) {
        this.takeBackTheRollsClicks();
        this.clicksHandedOver(clicksBefore(roll, this.headIsAtMs(), this.theRollsGrid()));
        this.clickAheadOfTheRoll();
      }
    });
    this.listen(this.el.rollSpeed, 'change', () => {
      this.runtime.takePlayer.setSpeed(this.theRollsSpeed());
      // The clicks already out were placed at the old speed, so they are taken
      // back and handed over again at the new one.
      const roll = this.theRoll();
      if (roll !== null) {
        this.takeBackTheRollsClicks();
        this.clicksHandedOver(clicksBefore(roll, this.headIsAtMs(), this.theRollsGrid()));
        this.clickAheadOfTheRoll();
      }
      this.describeTheRoll();
    });

    this.listen(this.doc, 'keydown', (event) => {
      this.sketchEditing.editByTheKeys(event as KeyboardEvent);
    });
    this.listen(this.doc, 'paste', (event) => {
      this.sketchEditing.pasteTheNotesCopied(event as ClipboardEvent);
    });
    this.listen(this.doc, 'keydown', (event) => {
      if ((event as KeyboardEvent).key !== 'Escape') {
        return;
      }
      // Before focus mode sees it: a sheet is the innermost thing open, and
      // Escape should shut that rather than the layout underneath it.
      if (this.sheets.shutTheInnermostSheet()) {
        event.stopPropagation();
      }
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

  /**
   * Shows one of the three lists of the scores sheet: the scores kept, with
   * the means of finding and adding them, the sketches being written, or the
   * exercises a music school sets.
   */
  private showTheList(which: 'scores' | 'sketches' | 'solfege'): void {
    this.scoresListShown = which;
    const scores = which === 'scores';
    const sketches = which === 'sketches';
    const solfege = which === 'solfege';
    this.el.scoresShowScores.setAttribute('aria-pressed', String(scores));
    this.el.scoresShowSketches.setAttribute('aria-pressed', String(sketches));
    this.el.scoresShowSolfege.setAttribute('aria-pressed', String(solfege));
    for (const part of [this.el.scoresTools, this.el.scoresFreshRow, this.el.scoresList]) {
      part.hidden = !scores;
    }
    this.el.sketchesList.hidden = !sketches;
    this.el.sketchesNew.hidden = !sketches;
    this.el.solfege.hidden = !solfege;
    if (!scores) {
      this.el.scoresEmpty.hidden = true;
      this.el.scoresAdded.hidden = true;
    }
    if (!sketches) {
      this.el.sketchesEmpty.hidden = true;
    }
    if (scores) {
      this.scoreShelf.renderScores();
    } else if (sketches) {
      this.sketchesList.renderSketches();
    } else {
      this.solfege.setTheSolfegeListAsItWasLeft();
    }
  }

  /** True while a run is under way, paused included: it is still that run. */
  get isPlaying(): boolean {
    const status = this.runtime.controller.session?.status;
    return status === 'running' || status === 'counting-in' || status === 'paused';
  }

  updateButtons(status: SessionStatus): void {
    // A performance counts as a run here. It is what Start starts in the
    // listening frame, so it is what Start has to say next about - the
    // button used to have a twin beside it saying this for the performance
    // alone, which is the twin this replaces.
    const controller = this.runtime.controller;
    // And a replay, which is not a session either: held part way through it
    // is held, and ready at its start it is ready.
    const replaySounding = this.replay.replayIsSounding;
    const running =
      status === 'running' || status === 'counting-in' || controller.isListening || replaySounding;
    const paused =
      status === 'paused' ||
      controller.isListeningPaused ||
      (controller.replaying && !replaySounding && this.replay.replayAtMs > 0);
    // What is being practised is settled before a run and not during one: a
    // run is graded, and a passage moved halfway through makes the report a
    // report of nothing in particular. The markers stay on the page saying
    // what is being read; only the handles go.
    for (const input of [
      this.el.focusFrom,
      this.el.focusTo,
    ]) {
      input.disabled = running || paused;
    }
    this.places.showPassageMarkers();
    this.places.describePassageRange();


    // One button for all three, as a transport has: an icon says which of
    // them it is now, and the accessible name says it in words.
    const label = running ? 'Pause' : paused ? 'Resume' : 'Start';
    const named = controller.isAnsweredByName;
    sayWhetherIdle(this.el.focusPlay, named ? 'Start: this page is answered with the buttons above, not played' : label, named);
    this.el.focusPlayIcon.setAttribute('d', running ? PAUSE_ICON : PLAY_ICON);
    this.listening.describeStopping();
    this.applyPlayingChrome();
  }

  /**
   * Whether anything is happening to the music.
   *
   * One answer, because everything that stands over the page has to agree about
   * it: a performance counts, and so does a run held part way through - a reader
   * who stopped to work something out is still at the keyboard.
   *
   * And a run being shown again, held or going: the page is the replay's, and
   * the bar folds away to its buttons as it does for a run. His: "я очікував
   * побачити 3 кнопки посеред екрану як у грі коли стартуєш грати".
   */
  somethingIsPlaying(): boolean {
    const controller = this.runtime.controller;
    return (
      this.isPlaying ||
      this.isPreviewing ||
      controller.isListening ||
      controller.isListeningPaused ||
      controller.replaying
    );
  }

  /**
   * Takes the interface away while there is music to attend to.
   *
   * What is left is two buttons floating over the score - the one that
   * pauses and the one that stops - and nothing else: no pill, no drawer, no
   * handle, and not even the bar they sat in. A reader mid-piece has their
   * hands on the keys and their eyes on the page, so every control that is
   * not one of those two is something to look past.
   *
   * A pause does not bring it back. Stopping does, which is the difference
   * between the two buttons: a pause is a place held inside a reading and
   * the reading is still what is happening.
   *
   * The look before a run counts as playing, because the whole point of the
   * look is to read the page.
   *
   * One attribute, and the stylesheet does the rest - nothing here measures
   * or moves anything.
   */
  applyPlayingChrome(): void {
    // A performance counts as playing. It is not a session, so the bar used
    // to keep all its chrome over music that was going - and Stop, which now
    // stands only while there is something to stop, would have been the one
    // button missing exactly where it is needed.
    const playing = this.somethingIsPlaying();
    this.applyPreview();
    // The way back to the last reading goes with the rest of the chrome: over
    // music that is playing it is a button for something the reader is not
    // looking at, and the page should be the page. His: "коли гра почалась -
    // можеш і пілюлю з last run теж ховати?".
    this.result.offerTheLastReading();
    this.el.focusBar.dataset['playing'] = String(playing);
    this.keysOnThePage.applyKeyboardVisibility();
    // His: hold the screen while there is a run, and let it go when there is
    // not - including while one is paused, because a reader who has stopped to
    // work something out is still at the keyboard. Asked here because this is
    // already the one place that answers "is anything happening to the music",
    // and a second answer to that question could only disagree with this one.
    // A replay being watched holds it too, since it counts as playing.
    if (playing) {
      this.runtime.screenWake.hold();
    } else {
      this.runtime.screenWake.release();
    }
    // Said on the page as well as on the bar, because things standing over
    // the music are not all inside it - the corner that names the modes is
    // at the other end of the layout and has to fade with the rest.
    this.doc.body.dataset['playing'] = String(playing);
    this.showTheListening();
    // The falling bar belongs to a run, so it comes and goes with one. Health
    // itself only reports when it moves, and a run that has just begun has
    // not moved anything yet.
    this.result.renderHealth(this.runtime.controller.health);
    if (playing) {
      // Shut rather than merely hidden, so what comes back when the music
      // stops is the bar the reader left, not a drawer they never opened.
      this.drawer.setDrawerOpen(false);
      this.todaysPractice.putTheRestAwayForTheMusic();
    }
  }

  /**
   * Draws the last run into its sheet and puts it up.
   *
   * Built on opening rather than kept: a roll is a few thousand elements, and
   * the reader who never presses the button should not be paying for them.
   */
  showTheRoll(): void {
    this.theOtherRollShowing = null;
    // A different run is a different thing to keep.
    this.el.rollKeep.disabled = false;
    if (this.theRoll() === null) {
      return;
    }
    this.stopTheRoll();
    this.rollAtMs = 0;
    this.rollScroller.to(0, 0);
    this.drawTheRollInto();
    this.sheets.showTheSheet(this.el.sheetRoll);
    this.putTheHeadWhereThePageBegins();
    // Measured after it is on the screen and not before. A hidden sheet has no
    // width, so the box saying which part of the run is in view was worked out
    // against nothing, found nothing to say, and stayed away until the first
    // scroll re-measured it. His: "minimap синій прямокутник не зявляється при
    // відчинені діалогу, а тільки при першому скролі".
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
  }

  /**
   * Stands the head on the map where it stands in the drawing.
   *
   * The map is where the reader looks to find a place; leaving off the one
   * place they have already chosen made them look back at the drawing to see
   * where they were. His: "можеш до мінімапу додати позицію курсору".
   */
  private sayWhereTheHeadIs(): void {
    const roll = this.theRoll();
    if (roll === null) {
      return;
    }
    // Moved, not placed, for the same reason the box beside it is: the head is
    // written to on every tick of a playback, and `left` is a layout each time.
    // The element is as wide as the map and all of it is transparent but its
    // left edge, so a share of the map is a share of the element.
    //
    // On the clock the run was played by, which is what every mark on the map
    // is placed on: the head counts from the run's own nought. Handed over as
    // it was, it read as a moment long before the run began - a minute into a
    // session, a minute before - and was held at the left edge whatever it
    // did. His: "курсор на ньому не оновлюється, а завжди стоїть на самому
    // початку".
    const share = shareOfTheRun(roll, rollBeganAtMs(roll) + this.headIsAtMs());
    this.el.rollMapHead.style.transform = `translateX(${(share * 100).toFixed(3)}%)`;
  }

  /**
   * Asks for the view to be shown again - the tiles and the boxes - and at
   * most once a frame.
   *
   * A scroll can fire many times between two frames, and every one of them used
   * to redraw the box. Drawn more often than the screen is painted, the extra
   * ones are thrown away - and they are not free, because each measures the
   * drawing again.
   *
   * The frame is what the scrolling goes through, and a zoom as well: measuring
   * the drawing straight after resizing it lays the whole of it out there and
   * then, and a pinch asks several times a frame. A redraw and the sheet
   * opening show it straight away, being single events with nothing to
   * coalesce.
   */
  askWhereTheViewIs(): void {
    const view = this.doc.defaultView;
    if (view === null || typeof view.requestAnimationFrame !== 'function') {
      this.showTheView();
      return;
    }
    if (this.mapFrame !== null) {
      return;
    }
    this.mapFrame = view.requestAnimationFrame(() => {
      this.mapFrame = null;
      this.showTheView();
    });
  }

  /**
   * Everything that follows the part of the run on the screen, in one frame:
   * the tiles near it, and then the boxes on the maps saying where it is.
   *
   * The tiles first, because they measure the drawing and then write only
   * inside it; the boxes after, measuring a drawing already laid out. The
   * other way round, the boxes' writes made the tiles' measuring lay the page
   * out a second time.
   */
  showTheView(): void {
    this.measureTheRoll();
    this.paintTheRoll();
    this.sayWhereTheViewIs();
  }

  /**
   * Tells the scroller how big the view and the drawing are, off the page.
   *
   * Read before anything in the frame is written, so reading it lays nothing
   * out that a write had just unsettled. The lanes do not change size when the
   * run is scrolled or zoomed, so this is the same answer every frame until
   * the sheet itself does.
   */
  private measureTheRoll(): void {
    const scene = this.drawnScene;
    const canvases = this.rollCanvases;
    if (scene === null || canvases === null) {
      return;
    }
    const lane = (canvas: HTMLCanvasElement): { widePx: number; tallPx: number } => ({
      widePx: canvas.parentElement?.clientWidth ?? 0,
      tallPx: canvas.parentElement?.clientHeight ?? 0,
    });
    const grid = lane(canvases.grid);
    const rowPx = this.theRowAsDrawn();
    this.rollLook = {
      rowPx,
      rulerTallPx: lane(canvases.ruler).tallPx,
      chordsTallPx: lane(canvases.chords).tallPx,
      pedalTallPx: lane(canvases.pedal).tallPx,
    };
    this.rollScroller.size(grid, {
      widePx: (scene.lengthMs / 1000) * Number(this.el.rollZoom.value),
      tallPx: scene.rows * rowPx,
    });
  }

  private forgetTheMapFrame(): void {
    const view = this.doc.defaultView;
    if (this.mapFrame !== null && view !== null) {
      view.cancelAnimationFrame(this.mapFrame);
    }
    this.mapFrame = null;
  }

  /**
   * Draws the box saying which part of the run is on the screen.
   *
   * Hidden rather than guessed at where nothing has been laid out: a box
   * claiming to show the whole run at the moment the reader can see none of it
   * is worse than no box.
   */
  private sayWhereTheViewIs(): void {
    const widths = this.theRunsWidths();
    const heights = this.theRunsHeights();
    this.showTheWindow(theWindowOnTheRun(widths.scrolledToPx, widths.viewWidePx, widths.wholeWidePx));
    this.showTheRowsInView(
      theWindowOnTheRun(heights.scrolledDownPx, heights.viewTallPx, heights.wholeTallPx),
    );
  }

  /**
   * Draws the box, given where it goes.
   *
   * Told rather than measuring for itself, so that a zoom can hand it numbers
   * it has already read and nothing reads the drawing after writing to it.
   */
  showTheWindow(window: { readonly fromShare: number; readonly widthShare: number } | null): void {
    // Whatever moves this box moves the stretch of time on the screen, and
    // that is what the map down the side marks the notes of.
    this.markThePitchesIn(window);
    this.el.rollMapWindow.hidden = window === null;
    if (window === null) {
      return;
    }
    // The width is still a width: it changes when the zoom or the screen does,
    // and a box whose width were a scale would wear a scaled border with it.
    this.el.rollMapWindow.style.width = `${(window.widthShare * 100).toFixed(3)}%`;
    // Moved rather than placed. A transform is handed to the compositor and
    // changes no layout at all, where `left` is a layout on the map and makes
    // the next measurement of the drawing wait for one. That was the whole of
    // it: read the drawing, write a percentage, read it again - and each read
    // after a write had to lay out a drawing that can be thousands of notes
    // wide, on every scroll event. His: "чи можна якось швидкість оновлення
    // зони minimap прискорити? Я хочу щоб все йшло плавно".
    //
    // The share is of the *map*, and a transform's per cent is of the element
    // being moved, which is the window - so it is put in the window's own
    // widths. The division is safe: a window is drawn only where it has width.
    const along = (window.fromShare / window.widthShare) * 100;
    this.el.rollMapWindow.style.transform = `translateX(${along.toFixed(3)}%)`;
  }

  /**
   * Marks, down the side, the rows with a note in the stretch of time on the screen.
   *
   * Nothing where that stretch is not known: marks for a view nobody can see
   * would be marks of nothing in particular.
   */
  private markThePitchesIn(
    window: { readonly fromShare: number; readonly widthShare: number } | null,
  ): void {
    this.pitchWindow = window;
    const marks =
      window === null || this.rollPitches === null
        ? []
        : theMapOfThePitches(this.rollPitches, window, this.soundingRows);
    const said = marks.map((mark) => `${mark.kind}@${mark.fromShare}/${mark.heightShare}`).join();
    if (said === this.pitchMarksDrawn) {
      return;
    }
    this.pitchMarksDrawn = said;
    // The box stays over the marks, and stays the same element.
    this.el.rollPitchMap.replaceChildren(drawThePitchMap(marks), this.el.rollPitchMapWindow);
  }

  /**
   * Draws the box saying which rows are on the screen.
   *
   * The same box as the one under the drawing, turned on its side: a height
   * where that has a width, and moved by a transform for the same reason.
   */
  private showTheRowsInView(window: { readonly fromShare: number; readonly widthShare: number } | null): void {
    this.el.rollPitchMapWindow.hidden = window === null;
    if (window === null) {
      return;
    }
    this.el.rollPitchMapWindow.style.height = `${(window.widthShare * 100).toFixed(3)}%`;
    const along = (window.fromShare / window.widthShare) * 100;
    this.el.rollPitchMapWindow.style.transform = `translateY(${along.toFixed(3)}%)`;
  }

  /** Scrolls the drawing up or down to the rows a finger is on, down the side. */
  private showTheRowsWhereTheyWerePointedAt(event: PointerEvent): void {
    const box = this.el.rollPitchMap.getBoundingClientRect();
    if (box.height <= 0) {
      return;
    }
    const share = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    const heights = this.theRunsHeights();
    const to = scrollForTheWindowAt(share, heights.viewTallPx, heights.wholeTallPx);
    this.rollScroller.to(this.rollScroller.x, to);
    this.showTheRowsInView(theWindowOnTheRun(to, heights.viewTallPx, heights.wholeTallPx));
    this.askWhereTheViewIs();
  }

  /** Scrolls the drawing to the part of the run a finger is on the map. */
  private showTheRunWhereItWasPointedAt(event: PointerEvent): void {
    const box = this.el.rollMap.getBoundingClientRect();
    if (box.width <= 0) {
      return;
    }
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const widths = this.theRunsWidths();
    const to = scrollForTheWindowAt(share, widths.viewWidePx, widths.wholeWidePx);
    this.rollScroller.to(to, this.rollScroller.y);
    this.showTheWindow(theWindowOnTheRun(to, widths.viewWidePx, widths.wholeWidePx));
    this.askWhereTheViewIs();
  }

  /** The drawing measured along the run: where the view stands, how wide it is, and the whole. */
  theRunsWidths(): {
    readonly scrolledToPx: number;
    readonly viewWidePx: number;
    readonly wholeWidePx: number;
  } {
    const scrolled = this.rollScroller;
    return {
      scrolledToPx: scrolled.x,
      viewWidePx: scrolled.viewWidePx,
      wholeWidePx: scrolled.wholeWidePx,
    };
  }

  /** And down it, as rows of pitch. */
  theRunsHeights(): {
    readonly scrolledDownPx: number;
    readonly viewTallPx: number;
    readonly wholeTallPx: number;
  } {
    const scrolled = this.rollScroller;
    return {
      scrolledDownPx: scrolled.y,
      viewTallPx: scrolled.viewTallPx,
      wholeTallPx: scrolled.wholeTallPx,
    };
  }

  /**
   * Files the run being looked at with the recordings.
   *
   * The same list, the same player and the same file format as anything played
   * outside a run: what was kept is a stream of notes with times on it, and
   * where it came from is not something the list has to know.
   */
  private keepTheRun(): void {
    const roll = this.theRoll();
    // Which never refuses from here: the picture cannot be opened for a run
    // with nothing played in it, so the button is never on offer for one. The
    // branch is the type's, not a rule of its own.
    const take = roll === null ? null : takeOfTheRun(roll);
    if (take === null) {
      return;
    }
    this.runtime.takes.keepTake(take, Date.now());
    // Kept, and the button says so. Pressed again it would file a second copy
    // of the same run under a second name, and the list is short enough that
    // two of everything is the whole of what makes it useless. His: "коли
    // натискається Keep - можеш зробити щоб кнопка становилась disabled".
    this.el.rollKeep.disabled = true;
    this.takesSheet.renderTakes();
  }

  /**
   * Moves one end of the passage to where the marker stands.
   *
   * The marker and not the finger: it is already the one thing in this sheet
   * that means "here", it snaps to the beat the reader meant, and it is what
   * the playback is following - so there is one answer to "where" rather than
   * two that can disagree.
   *
   * Applied at once, the way the markers on the score are. There is nothing to
   * confirm: a passage is a setting, and the button beside these is for going
   * to it rather than for agreeing to it.
   */
  private takeAnEndFromTheMarker(end: 'from' | 'to'): void {
    const controller = this.runtime.controller;
    const measureIndex = this.theBarOnThePageAt(this.headIsAtMs());
    if (measureIndex === null) {
      return;
    }
    const bar = measureIndex + 1;
    const { firstBar, lastBar } = controller.pieceBarRange;
    const settings = controller.settings;
    const from = end === 'from' ? bar : (settings.rangeFromBar ?? firstBar);
    const to = end === 'to' ? bar : (settings.rangeToBar ?? lastBar);
    controller.choosePassage(from, to);
    // The same as dragging a marker on the score, because it is the same act:
    // everything that draws the passage is drawn again. Without it the setting
    // changed and the page did not - the markers stood round the passage that
    // was there before, and stayed there until something else happened to
    // redraw them. His: "слайси ставляться з MIDI editor - але одразу не
    // перемальовуються... коли натискаю Practise this".
    this.syncControlsFromSettings();
    this.sayWhatWouldBePractised();
    // And the slice in the drawing, which is the passage.
    this.sliceOnTheRuler.followTheSlice();
  }

  /**
   * Closes the picture and puts the reader in front of the music it named.
   *
   * The whole point of choosing a passage here: the stretch that went wrong is
   * visible in the drawing and nowhere else, and reaching it afterwards meant
   * finding it again on the page. His: "кнопку apply and jump to the slice щоб
   * перемкнутись на слайс з нот, та гравець міг ще раз спробувати цю частину".
   */
  private goAndPractiseThePassage(): void {
    // To the passage's beginning, and not where the marker was left.
    this.closeTheRoll(false);
    this.runtime.controller.cursorToStart();
  }

  /**
   * Puts the picture away, however the reader asked for it to go.
   *
   * One place, because closing it is three things and not one: the playback
   * stops, its own options go with it - a sheet left standing over a picture
   * that has been put away is a dialog about nothing - and the sheet closes.
   * Written at each way out instead, the ways out drift apart, which is how
   * one of them ended up not being a way out at all.
   */
  private closeTheRoll(carryTheMarker = true): void {
    // Where the marker was put, the page's music begins: the bar it is in,
    // since a run begins on a bar line - asked before the playback stops,
    // which takes it back to the beginning, and before the sheet goes, while
    // the drawing is still the one it is in. Only where it was put: shown
    // and shut, a drawing changes nothing, and one of a run begun later in
    // the piece would otherwise move the page's beginning to the run's.
    const placed = this.rollPlacedAtMs;
    const bar = carryTheMarker && placed !== this.headWhereShown ? this.theBarOnThePageAt(placed) : null;
    // And the bar the page begins at now, for a page written again with the
    // marker left alone: the writing is a new score, which would begin at its
    // first bar. Asked before the playback stops, as the marker is.
    const controller = this.runtime.controller;
    const pageBegan = carryTheMarker ? (controller.currentTimeline?.steps[controller.beginsAt]?.measureIndex ?? null) : null;
    this.stopTheRoll();
    // And shown there: put in the drawing, it may be on a page not showing.
    const beginAtThe = (at: number | null): void => {
      if (at !== null) {
        this.places.beginAt(at);
        this.runtime.renderer.showTheMarker();
      }
    };
    this.el.sheetRollOptions.hidden = true;
    this.el.sheetRoll.hidden = true;
    // The page written from a sketch changed in it is written again, so the
    // page and the sketch never disagree - and begins at the marker once it
    // is, or where it began before.
    const onThePage = this.writtenDown.theSketchOfThePage();
    const now = onThePage === null ? null : this.runtime.sketches.find(onThePage.sketch.id);
    if (onThePage !== null && now !== null && now !== onThePage.sketch) {
      void this.writtenDown.writeDownTheSketch(now.id, this.el.sheetRoll).then(() => {
        beginAtThe(bar ?? pageBegan);
      });
      return;
    }
    beginAtThe(bar);
  }

  /**
   * The bar of the music on the page that a moment of the drawing shown is
   * in, by its place in the playing from nought; none where the drawing is
   * not of the page's music. The run just played and the score's own
   * drawing are of the score, and say so by the beats they carry; a sketch
   * is of the page written down from it, whose bars are its bars counted on
   * its beats, as the writing counts them.
   */
  theBarOnThePageAt(atMs: number): number | null {
    const roll = this.theRoll();
    const showing = this.theOtherRollShowing;
    if (roll === null) {
      return null;
    }
    const stored = this.theSketchShownOnThePage();
    if (stored !== null) {
      const beat = theBeatOfTheClickAt(stored.events, stored.beats, atMs + rollBeganAtMs(roll));
      return beat === null ? null : beat.bar - 1;
    }
    const exercise = this.runtime.controller.currentTimeline?.exercise;
    // A beat carries the run's own clock, and a moment of the drawing is from its beginning.
    const ticks = showing !== null && !showing.ofTheOpenScore ? null : theMusicsPlaceAt(roll, atMs + rollBeganAtMs(roll));
    return exercise === undefined || ticks === null ? null : measureIndexAt(exercise, ticks);
  }

  /** Where a bar of the music on the page begins in the drawing shown, from its beginning: see `theBarOnThePageAt`. */
  theMomentOfTheBarOnThePage(measureIndex: number): number | null {
    const roll = this.theRoll();
    const showing = this.theOtherRollShowing;
    if (roll === null) {
      return null;
    }
    const stored = this.theSketchShownOnThePage();
    if (stored !== null) {
      const downbeat = (theClickOfTheTake(stored.events, stored.beats) ?? []).filter((beat) => beat.beat === 0)[measureIndex];
      return downbeat === undefined ? null : downbeat.atMs - rollBeganAtMs(roll);
    }
    const exercise = this.runtime.controller.currentTimeline?.exercise;
    const startTicks = exercise === undefined ? undefined : barLines(exercise)[measureIndex]?.startTicks;
    return (showing !== null && !showing.ofTheOpenScore) || startTicks === undefined ? null : momentOfTicks(roll, startTicks);
  }

  /** The sketch shown, as it is kept, where the page is the one written down from it; none otherwise. */
  theSketchShownOnThePage(): StoredSketch | null {
    const sketch = this.theOtherRollShowing?.sketch;
    return sketch === undefined || this.writtenDown.theSketchOfThePage()?.sketch.id !== sketch.id ? null : this.runtime.sketches.find(sketch.id);
  }

  /** Puts the marker of the drawing just shown where a run of the page's music would begin, where the drawing is of it. */
  private putTheHeadWhereThePageBegins(): void {
    const bar = this.runtime.controller.barARunBeginsAt;
    const at = bar === null ? null : this.theMomentOfTheBarOnThePage(bar);
    if (at !== null && at > 0) {
      this.putTheHeadAt(at);
      this.bringTheHeadIntoView();
    }
    this.headWhereShown = this.rollPlacedAtMs;
  }

  /**
   * Scrolls the drawing so the head stands in it where a playback would keep
   * it. Measured first: the sheet has only just been shown, and the view it
   * had before was of nothing.
   */
  bringTheHeadIntoView(): void {
    this.measureTheRoll();
    const scrolled = this.rollScroller;
    const headPx = (this.headIsAtMs() / 1000) * Number(this.el.rollZoom.value);
    const to = keepTheHeadInView(headPx, scrolled.x, scrolled.viewWidePx);
    if (to !== null) {
      scrolled.to(to, scrolled.y);
    }
  }

  /**
   * The roll the picture is of: a recording if one was opened, else the run.
   *
   * One accessor and not a question asked in nine places, because the answer
   * has to be the same for the drawing, the marker, the playback and the map.
   */
  theRoll(): RunRoll | null {
    return this.theOtherRollShowing?.roll ?? this.runtime.controller.lastRoll;
  }

  /**
   * Opens the picture on a kept recording instead of on the last run.
   *
   * Nothing is drawn differently. What is missing is the grid, and it is
   * missing by itself: a recording has no beats written down, because nothing
   * was keeping its time. Lines across free playing would be a metre nobody
   * played claiming to be the one that was.
   */
  showTheTake(id: string): void {
    const take = this.runtime.takes.find(id);
    if (take === null) {
      return;
    }
    this.stopTheRoll();
    // The list steps aside. Asking to look at a recording is asking for the
    // picture, and the sheet it was asked from stood over the thing it had just
    // opened. His: "діалог з recordings перекриває сам MIDI viewer коли я обрав
    // look at this take".
    this.el.sheetTakes.hidden = true;
    const roll = rollOfTheTake(take);
    this.theOtherRollShowing = {
      roll,
      what: 'A recording',
      why: 'Free playing: no bars to practise.',
      ofTheOpenScore: false,
      // Played to the click, its bars are its own, counted from its first.
      barLabel: barsCountedOnItsBeats(roll),
      recording: id,
    };
    this.rollAtMs = 0;
    this.rollScroller.to(0, 0);
    this.drawTheRollInto();
    this.sheets.showTheSheet(this.el.sheetRoll);
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
  }

  /**
   * Opens the picture on the score itself: its written notes, pedal spans and
   * bars, with no performance to measure.
   */
  private showTheScoreRoll(): void {
    // A page written from a sketch is looked at as the sketch, to be edited.
    const onThePage = this.writtenDown.theSketchOfThePage();
    if (onThePage !== null) {
      this.showTheSketch(onThePage.sketch.id);
      return;
    }
    const timeline = this.runtime.controller.currentTimeline;
    const exercise = timeline?.exercise ?? this.runtime.controller.currentExercise;
    if (exercise === null || timeline === null) {
      return;
    }
    this.stopTheRoll();
    this.theOtherRollShowing = {
      roll: rollOfTheScore(exercise, timeline),
      what: exercise.title || 'The score',
      why: '',
      isScore: true,
      ofTheOpenScore: true,
    };
    this.rollAtMs = 0;
    this.rollScroller.to(0, 0);
    this.drawTheRollInto();
    this.sheets.showTheSheet(this.el.sheetRoll);
    this.putTheHeadWhereThePageBegins();
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
  }

  /**
   * Puts away what only a run can answer.
   *
   * A recording has no passage to practise and no bar to point at - it is not
   * of this score, or of any - and keeping it again would file a second copy of
   * something already in the list.
   *
   * A score on the other hand *is* of this music: its bars are available to
   * choose from and practise, though keeping it again is still hidden since it
   * is already in the library.
   */
  sayWhatThePictureIsOf(): void {
    const other = this.theOtherRollShowing;
    this.el.rollKeep.hidden = other !== null;
    this.sayWhatCanBeChanged();
    const isScore = other?.isScore ?? false;
    this.el.rollFrom.disabled = other !== null && !isScore;
    this.el.rollTo.disabled = other !== null && !isScore;
    this.el.rollTitle.textContent = other?.what ?? 'What you played';
    // Only a sketch is named by the reader; a recording and a score are what
    // they were.
    if (other?.sketch === undefined) {
      delete this.el.rollTitle.dataset['renamable'];
      this.el.rollTitle.removeAttribute('title');
    } else {
      this.el.rollTitle.dataset['renamable'] = 'true';
      this.el.rollTitle.title = 'Rename this sketch';
    }
    if (other !== null) {
      if (isScore) {
        this.sayWhatWouldBePractised();
      } else {
        this.el.rollPractise.disabled = true;
        this.el.rollPassageWhat.textContent = other.why;
      }
    }
  }

  /**
   * The two buttons that change a recording, as the drawing stands: deleting
   * needs a recording and a key chosen on it that is not its only one, and
   * putting back needs something deleted or moved. Each says what it is waiting for
   * rather than going grey without a word.
   */
  sayWhatCanBeChanged(): void {
    const sketch = this.theOtherRollShowing?.sketch;
    const editing = sketch?.editing === true;
    this.el.rollEdit.setAttribute('aria-pressed', String(editing));
    if (this.theOtherRollShowing?.recording !== undefined) {
      // A recording is a record of what was played: what is edited is a sketch
      // begun from it.
      delete this.el.rollEdit.dataset['idle'];
      this.el.rollEdit.title = BEGIN_A_SKETCH_OF_A_TAKE;
    } else if (this.theOtherRollShowing?.isScore === true) {
      // And a score is what was written, for the same reason.
      delete this.el.rollEdit.dataset['idle'];
      this.el.rollEdit.title = 'Begin a sketch of this score to edit; the score stays as it is written';
    } else if (this.theOtherRollShowing?.onlyToLookAt !== undefined) {
      this.el.rollEdit.dataset['idle'] = 'true';
      this.el.rollEdit.title = this.theOtherRollShowing.onlyToLookAt;
    } else if (sketch === undefined) {
      this.el.rollEdit.dataset['idle'] = 'true';
      this.el.rollEdit.title = 'Edit the notes. Only a sketch is edited: begin one from a recording or a score.';
    } else {
      delete this.el.rollEdit.dataset['idle'];
      this.el.rollEdit.title = editing
        ? 'Back to listening: a tap puts the marker'
        : 'Edit the notes: a tap chooses one, a drag moves it';
    }
    this.el.rollEdit.setAttribute('aria-label', this.el.rollEdit.title);
    this.el.rollSelect.setAttribute('aria-pressed', String(sketch === undefined ? this.boxOnTheViewer : sketch.tool === 'selection'));
    // Only a sketch has them, and they are there only while it is edited.
    for (const button of [
      this.el.rollDelete,
      this.el.rollPaste,
      this.el.rollUndo,
      this.el.rollRedo,
      this.el.rollMark,
      this.el.rollRecord,
      this.el.rollDrums,
      this.el.rollDrumsHeard,
    ]) {
      button.hidden = sketch === undefined;
      if (editing) {
        delete button.dataset['away'];
      } else {
        button.dataset['away'] = 'true';
      }
    }
    this.sketchRecording.sayWhetherItRecords();
    this.sayWhetherTheDrumsAreWritten();
    // The box chooses notes on any drawing: on a sketch while it is edited,
    // and on anything else to copy them out of.
    this.el.rollSelect.hidden = false;
    if (editing || sketch === undefined) {
      delete this.el.rollSelect.dataset['away'];
    } else {
      this.el.rollSelect.dataset['away'] = 'true';
    }
    // Copied out of any drawing; a sketch's notes are chosen only while it is edited.
    if (editing || sketch === undefined) {
      delete this.el.rollCopyChosen.dataset['away'];
    } else {
      this.el.rollCopyChosen.dataset['away'] = 'true';
    }
    const toCopy = this.sketchEditing.theNotesChosen().length > 0;
    const copies = sketch === undefined ? 'Copy the chosen notes, to paste into a sketch' : 'Copy the chosen notes';
    sayWhetherIdle(
      this.el.rollCopyChosen,
      toCopy
        ? copies
        : sketch === undefined
          ? `${copies}. Choose some first: draw a box around them.`
          : `${copies}. Choose one first.`,
      !toCopy,
    );
    this.sayWhetherThereIsAnythingToPaste();
    // A chord is two keys or more chosen that go down together.
    const struckTogether = (sketch?.chosen ?? []).some((key) =>
      (sketch?.chosen ?? []).some((other) => other.downAtMs === key.downAtMs && other.midi !== key.midi),
    );
    for (const [button, way] of this.theArpeggioButtons()) {
      const breaks = `Break the chosen chords ${ARPEGGIO_WAYS[way]}, a key a step of the grid`;
      sayWhetherIdle(button, struckTogether ? breaks : `${breaks}. Choose a chord first: notes struck together.`, !struckTogether);
    }

    const chosen = sketch?.chosen ?? [];
    const [only] = chosen;
    if (chosen.length === 0) {
      this.el.rollDelete.dataset['idle'] = 'true';
      this.el.rollDelete.title = 'Delete a note (Delete). Tap one to choose it.';
    } else {
      delete this.el.rollDelete.dataset['idle'];
      this.el.rollDelete.title =
        chosen.length === 1 && only !== undefined
          ? `Delete the chosen note, ${this.theNameOfTheRow(only.midi)} (Delete)`
          : `Delete the ${String(chosen.length)} chosen notes (Delete)`;
    }
    this.el.rollDelete.setAttribute('aria-label', this.el.rollDelete.title);

    this.chosenNotes.sayHowLoudTheChosenAre();
    this.chordsBeside.nameTheChosenChord();
    this.chordsBeside.showTheChordsOfTheKey();

    if ((sketch?.before.length ?? 0) > 0) {
      delete this.el.rollUndo.dataset['idle'];
      this.el.rollUndo.title = `Put back the last change (${this.theCommandKey()}Z; again with Shift)`;
    } else {
      this.el.rollUndo.dataset['idle'] = 'true';
      this.el.rollUndo.title = `Undo (${this.theCommandKey()}Z). Nothing has been changed to put back.`;
    }
    this.el.rollUndo.setAttribute('aria-label', this.el.rollUndo.title);

    if ((sketch?.after.length ?? 0) > 0) {
      delete this.el.rollRedo.dataset['idle'];
      this.el.rollRedo.title = `Bring back the last change put back (Shift+${this.theCommandKey()}Z)`;
    } else {
      this.el.rollRedo.dataset['idle'] = 'true';
      this.el.rollRedo.title = `Redo (Shift+${this.theCommandKey()}Z). Nothing has been put back to bring back.`;
    }
    this.el.rollRedo.setAttribute('aria-label', this.el.rollRedo.title);
  }

  /** The keys held down now: on any input, on the strip beside the drawing, and on a row of it. */
  theKeysHeld(): readonly number[] {
    return [
      ...this.runtime.recorder.keysDown,
      ...[this.keysOnTheStrip.keyHeldOnTheStrip, this.sketchEditing.rowHeld].flatMap((key) => (key === null ? [] : [key.midi])),
    ];
  }

  /** Dims the paste where there is nothing to paste: no clipboard to read, and nothing copied here. */
  sayWhetherThereIsAnythingToPaste(): void {
    const canRead = typeof this.doc.defaultView?.navigator?.clipboard?.readText === 'function';
    const toPaste = canRead || this.notesCopiedHere !== null || this.changeCopiedHere !== null;
    sayWhetherIdle(
      this.el.rollPaste,
      toPaste ? 'Paste where the cursor is' : 'Paste where the cursor is. Copy notes or a change first.',
      !toPaste,
    );
  }

  /** The drawer's buttons that break a chord, and which way each goes. */
  private theArpeggioButtons(): readonly (readonly [HTMLButtonElement, ArpeggioWay])[] {
    return [
      [this.el.rollArpeggioUp, 'up'],
      [this.el.rollArpeggioDown, 'down'],
      [this.el.rollArpeggioUpAndDown, 'upAndDown'],
    ];
  }

  /** A key in a tonic's list and a scale's, the tonics named as the scale on each is spelt, the key's own as it is. */
  sayTheKeyIn(tonics: HTMLSelectElement, scales: HTMLSelectElement, key: KeyOfTheMusic): void {
    const tonic = theTonicPitchClass(key.fifths, key.scale);
    for (const option of tonics.options) {
      const pitchClass = Number(option.value);
      const { step, alter } = theTonicOfTheScale(
        pitchClass === tonic ? key.fifths : theSignatureOfTheScale(pitchClass, key.scale),
        key.scale,
      );
      option.textContent = `${step}${alterationSign(alter)}`;
    }
    tonics.value = String(tonic);
    scales.value = key.scale;
  }

  /**
   * A key under the circle pressed while a chord of the lane is chosen: the
   * draft - begun as the chosen chord's own notes - takes the key in, or
   * gives it back where it has it, and is heard as it now is.
   */
  draftTheKey(midi: number): void {
    const over = this.chordsBeside.theChordChosenInTheLane();
    const sketch = this.theOtherRollShowing?.sketch;
    const stored = sketch === undefined ? null : this.theSketchAsDrawn(sketch.id);
    if (over === null || stored === null) {
      return;
    }
    const was = this.chordsBeside.theDraft() ?? theKeysOfTheChord(over.root, over.kind).map((key) => key % 12);
    const pitchClass = ((midi % 12) + 12) % 12;
    const now = was.includes(pitchClass) ? was.filter((each) => each !== pitchClass) : [...was, pitchClass];
    this.chordsBeside.chordDraft = { overFromMs: over.fromMs, pitchClasses: now };
    const velocity = theUsualLoudness(stored.events);
    this.chordsBeside.soundTheChordTapped(
      this.chordsBeside.theKeysOfTheDraft(now).map((key) => ({ midi: key, velocity })),
      over.untilMs - over.fromMs,
    );
    this.chordsBeside.showTheCircle();
  }

  /** What a chord's keys would make of the sketch: see `theChordWrittenAtTheHead`. */
  theKeysWrittenAtTheHead(keys: readonly number[]): ChordWritten | null {
    const showing = this.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = sketch === undefined ? null : this.theSketchAsDrawn(sketch.id);
    if (showing === null || sketch === undefined || stored === null) {
      return null;
    }
    const over = this.chordsBeside.theChordChosenInTheLane();
    if (over !== null) {
      return this.chordsBeside.theChordWrittenOver(over, keys);
    }
    const roll = showing.roll;
    const origin = rollBeganAtMs(roll);
    const grid = this.theRollsGrid();
    const head = this.headIsAtMs();
    const fromMs = this.el.rollSnap.checked ? theLineOfTheGridUnder(roll, head, grid) : head;
    const untilMs = theNextLineOfTheGrid(roll, fromMs, grid, 1) ?? fromMs + theBeatAt(roll, fromMs + origin);
    const velocity = theLoudnessWrittenAt(stored.events, fromMs + origin);
    const { events, pasted } = takeWithTheNotesPasted(
      stored.events,
      keys.map((midi) => ({ afterMs: 0, lengthMs: untilMs - fromMs, midi, velocity, loudness: { level: null, shade: 0 } })),
      fromMs + origin,
    );
    return {
      changes: pasted.length > 0,
      heard: keys,
      struck: pasted.map((key) => key.midi),
      events,
      chosen: pasted,
      shown: pasted.map((key) => ({ midi: key.midi, fromMs, untilMs })),
      velocity,
      lengthMs: untilMs - fromMs,
      headAfterMs: untilMs,
    };
  }

  /** The chosen notes, named by when they begin, as far as the notes have moved. */
  theChosenMovedWith(
    was: readonly MidiFileEvent[],
    now: readonly MidiFileEvent[],
    chosen: readonly KeyNamed[],
  ): readonly KeyNamed[] {
    return chosen.flatMap((key) => {
      const at = was.findIndex((event) => event.kind === 'noteOn' && event.midi === key.midi && event.atMs === key.downAtMs);
      const moved = now[at];
      return moved === undefined ? [] : [{ midi: key.midi, downAtMs: moved.atMs }];
    });
  }

  /**
   * How the command key is written where a title names a shortcut: the Mac's
   * and an iPad's sign, or Ctrl and a plus elsewhere. Asked of the browser,
   * which knows the machine.
   */
  private theCommandKey(): string {
    const platform = this.doc.defaultView?.navigator.platform ?? '';
    return /Mac|iPhone|iPad/.test(platform) ? '\u2318' : 'Ctrl+';
  }

  /**
   * Opens a sketch in the viewer, being edited: that is what a sketch is for,
   * and the pencil turns it to listening. Drawn first as it is listened to and
   * then turned to editing, as the pencil turns it, so it opens on its notes
   * rather than at the top of the keyboard.
   */
  showTheSketch(id: string): void {
    const sketch = this.runtime.sketches.find(id);
    if (sketch === null) {
      return;
    }
    this.runtime.sketches.opened(id);
    this.stopTheRoll();
    this.el.sheetTakes.hidden = true;
    this.el.sheetScores.hidden = true;
    const roll = this.theRollOfTheSketch(sketch);
    this.theOtherRollShowing = {
      roll,
      what: sketch.title,
      why: 'A sketch: no bars to practise until it is written down.',
      ofTheOpenScore: false,
      barLabel: barsCountedOnItsBeats(roll),
      sketch: { id, editing: false, chosen: [], before: [], after: [], tool: 'pencil', drums: false },
    };
    this.rollAtMs = 0;
    this.rollScroller.to(0, 0);
    this.drawTheRollInto();
    this.sheets.showTheSheet(this.el.sheetRoll);
    this.putTheHeadWhereThePageBegins();
    this.showTheView();
    this.sayWhatWouldBePractised();
    this.sayWhatThePictureIsOf();
    this.editTheSketch(true);
    // And whether another device has changed it since: asked as it opens, offered if so.
    void this.drivesNewerCopy.askAbout(id);
  }

  /**
   * Turns editing a sketch on or off. What was chosen is let go of either
   * way: a choice belongs to the editing it was made in.
   */
  private editTheSketch(editing: boolean): void {
    // Listened to from here, what was being recorded is written in first.
    this.sketchRecording.writeInWhatWasRecorded();
    const showing = this.theOtherRollShowing;
    const sketch = showing?.sketch;
    if (showing === null || sketch === undefined) {
      return;
    }
    const highest = this.drawnScene?.highest ?? null;
    // The rows asked for are the rows as drawn, as a pinch starts from them:
    // the stylesheet stretches a few rows to fill the room, and eighty-eight
    // would otherwise come back thinner than the notes the finger was on.
    this.rollRowPx = this.theRowAsDrawn();
    this.theOtherRollShowing = { ...showing, sketch: { ...sketch, editing, chosen: [] } };
    this.drawTheRollInto();
    // The rows above grow or go, and the notes on the screen stay where they
    // were on it.
    const now = this.drawnScene?.highest ?? null;
    if (highest !== null && now !== null) {
      this.rollScroller.to(this.rollScroller.x, this.rollScroller.y + (now - highest) * this.rollLook.rowPx);
      this.paintTheRoll();
    }
    this.sayWhatCanBeChanged();
  }

  /** Says on the corner's switch whether what is done to the notes is heard. */
  private sayWhetherTheEditingIsHeard(): void {
    const heard = this.runtime.controller.settings.rollSounds;
    this.el.rollSounds.setAttribute('aria-pressed', String(heard));
    this.el.rollSounds.title = heard ? 'Notes sound as they are edited' : 'Notes are silent as they are edited: press to hear them';
    this.el.rollSounds.setAttribute('aria-label', this.el.rollSounds.title);
  }

  /**
   * Whether the drawing is of playing nobody judged - a recording or a
   * sketch - whose notes are coloured by the hand that plays them, on the
   * drawing and on the strip beside it alike.
   */
  private nothingOnTheDrawingIsJudged(): boolean {
    return this.theOtherRollShowing?.recording !== undefined || this.theOtherRollShowing?.sketch !== undefined;
  }

  /** The key of the drawing under a point on the screen, as the pointer's hover finds it. */
  theKeyUnder(point: { readonly clientX: number; readonly clientY: number }): RolledPress | null {
    const roll = this.theRoll();
    const scene = this.drawnScene;
    const at = this.thePointOnTheDrawing(point);
    return roll === null || scene === null || at === null
      ? null
      : theKeyAt(roll, scene, at.atMs, at.row, Number(this.el.rollZoom.value));
  }

  /** Where a point on the screen is on the drawing: a moment of the run, and a row. */
  thePointOnTheDrawing(point: {
    readonly clientX: number;
    readonly clientY: number;
  }): { readonly atMs: number; readonly row: number } | null {
    const grid = this.el.rollBody.firstElementChild?.querySelector<HTMLElement>('.roll__grid') ?? null;
    if (grid === null) {
      return null;
    }
    // The grid stands still over the run, which is where the view says.
    const box = grid.getBoundingClientRect();
    const atMs = timeFromTap(point.clientX - box.left + this.rollScroller.x, Number(this.el.rollZoom.value));
    const row = rowFromTap(point.clientY - box.top + this.rollScroller.y, this.rollLook.rowPx);
    return atMs === null || row === null ? null : { atMs, row };
  }

  /**
   * Whether an event is on the ruler over the notes. The ruler stands over
   * the top of them, so a note scrolled under it is not to be taken hold of
   * through it: pressed there, it was chosen and the drawing drawn again
   * under the pointer, and the click on the ruler never came.
   */
  isOnTheRuler(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('.roll__ruler') !== null;
  }

  /** Whether an event is on the lane of chords under the notes. */
  isOnTheChords(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('.roll__chords') !== null;
  }

  /** Whether an event is on the pedal's lane under the notes. */
  isOnThePedal(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('.roll__pedal') !== null;
  }

  /** The moment of the run under a point across the drawing, from its start; `null` off it. */
  theMomentUnder(clientX: number): number | null {
    const grid = this.el.rollBody.firstElementChild?.querySelector<HTMLElement>('.roll__grid') ?? null;
    if (grid === null) {
      return null;
    }
    // The grid stands still over the run, which is where the view says.
    return timeFromTap(clientX - grid.getBoundingClientRect().left + this.rollScroller.x, Number(this.el.rollZoom.value));
  }

  /**
   * Keeps a press on the drawing the drawing's until it is let go of, wherever
   * the pointer goes by then: a note, the pedal, a box, a slice or the
   * drawing itself dragged past its edge goes on following it, and a key
   * held on the strip goes on sounding. Without it a mouse leaving the
   * drawing ended whatever it was dragging there - a finger the browser
   * keeps to where it went down anyway.
   */
  followThePointerPastTheDrawing(event: PointerEvent): void {
    if (typeof this.el.rollBody.setPointerCapture !== 'function') {
      return;
    }
    try {
      this.el.rollBody.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the page no longer has: what it began ends where it leaves.
    }
  }

  /**
   * A sketch as the drawing has it: as it is kept, or - where its drums are
   * being written - with its drums and its notes changed places, so that
   * everything that finds and changes notes finds and changes the drums.
   * What changes it goes back through `changeTheSketchShowing`, which
   * changes them back. Saving, writing down and syncing read it as it is
   * kept.
   */
  theSketchAsDrawn(id: string): StoredSketch | null {
    const stored = this.runtime.sketches.find(id);
    const sketch = this.theOtherRollShowing?.sketch;
    return stored !== null && sketch?.id === id && sketch.drums ? { ...stored, events: theNotesAndTheDrumsSwapped(stored.events) } : stored;
  }

  /**
   * The drawing of a sketch: its notes, and the room for more after them -
   * past the last of them, or past what is reached for in the room, where
   * that is further: the end of the slice laid on it, and the end of a loop
   * being pulled. Taken to the last bar line there is, either is given more
   * bars past it, so it can be taken on as far as it is wanted.
   */
  theRollOfTheSketch(take: Pick<StoredSketch, 'id' | 'events' | 'beats'>): RunRoll {
    const roll = rollOfTheTake(take, ROOM_IN_A_SKETCH);
    const slice = this.sliceOnTheRuler.rollSlice;
    const reached = Math.max(
      slice === null || slice.of !== take.id ? Number.NEGATIVE_INFINITY : slice.toMs + rollBeganAtMs(roll),
      this.drumLoops.theEndHeldMs() ?? Number.NEGATIVE_INFINITY,
    );
    return Number.isFinite(reached) ? rollOfTheTake(take, ROOM_IN_A_SKETCH, reached) : roll;
  }

  /**
   * Draws the sketch shown again where what is reached for in its room has
   * moved, and the room with it - the sound, unlike where its notes change,
   * going on, since nothing it plays has.
   */
  makeRoomForWhatIsReached(): void {
    const showing = this.theOtherRollShowing;
    const sketch = showing?.sketch;
    const drawn = sketch === undefined ? null : this.theSketchAsDrawn(sketch.id);
    if (showing === null || drawn === null) {
      return;
    }
    const roll = this.theRollOfTheSketch(drawn);
    if (rollEndedAtMs(roll) === rollEndedAtMs(showing.roll)) {
      return;
    }
    this.theOtherRollShowing = { ...showing, roll, barLabel: barsCountedOnItsBeats(roll) };
    this.drawTheRollInto();
  }

  /**
   * Turns the drawing of a sketch to its drums, or back to its notes. What
   * was chosen is let go of, as it was chosen among the others; what can be
   * put back is turned with it, so an undo puts back the change it says,
   * whichever is written now.
   */
  private writeTheDrums(drums: boolean): void {
    // What was being recorded is written in first, among the notes.
    this.sketchRecording.writeInWhatWasRecorded();
    const showing = this.theOtherRollShowing;
    const sketch = showing?.sketch;
    if (showing === null || sketch === undefined || sketch.drums === drums) {
      return;
    }
    const turned = (changes: readonly SketchAsItWas[]): readonly SketchAsItWas[] =>
      changes.map((change) => ({ ...change, events: theNotesAndTheDrumsSwapped(change.events), chosen: [] }));
    this.theOtherRollShowing = {
      ...showing,
      sketch: { ...sketch, drums, chosen: [], before: turned(sketch.before), after: turned(sketch.after) },
    };
    const drawn = this.theSketchAsDrawn(sketch.id);
    if (drawn !== null) {
      const roll = this.theRollOfTheSketch(drawn);
      this.theOtherRollShowing = { ...this.theOtherRollShowing, roll, barLabel: barsCountedOnItsBeats(roll) };
    }
    // The notes are kept where they were looked at, for coming back to; the
    // kit is a few rows, drawn from its top. Scrolled once drawn, so the
    // drawing it is scrolled over is the one it is kept for.
    const y = this.rollScroller.y;
    this.drawTheRollInto();
    this.rollScroller.to(this.rollScroller.x, drums ? 0 : (this.notesLookedAtFrom ?? y));
    this.notesLookedAtFrom = drums ? y : null;
    this.paintTheRoll();
    this.sayWhatCanBeChanged();
  }

  /**
   * Changes the sketch on the drawing, and everything drawn from it: the
   * sketch kept, its drawing and its row in the list. A playback going is
   * held where it stands, since it was sounding the sketch before the change.
   */
  changeTheSketchShowing(
    events: readonly MidiFileEvent[],
    before: readonly SketchAsItWas[],
    chosen: readonly KeyNamed[] = [],
    beats?: readonly HeardBeat[],
    after: readonly SketchAsItWas[] = [],
  ): void {
    const showing = this.theOtherRollShowing;
    const sketch = showing?.sketch;
    // Not while the drive's is being taken underneath it: a change worked
    // out from the notes drawn would put back the notes the drive's replaced.
    if (showing === null || sketch === undefined || this.driveSyncing.sketchTakenUnderTheEditor === sketch.id) {
      return;
    }
    // Changed where its drums are written, they go back to being drums; and
    // a lap of a loop of them changed, every lap is.
    const kept = this.runtime.sketches.find(sketch.id);
    // The first change since it was opened, or since every change was put
    // back: what it was is kept as a version, to be gone back to whatever
    // has been done to it since.
    if (kept !== null && sketch.before.length === 0) {
      this.runtime.sketchVersions.keep(kept, 'editing');
    }
    const asKept = sketch.drums ? theNotesAndTheDrumsSwapped(events) : events;
    const changed = this.runtime.sketches.changeTheNotes(
      sketch.id,
      kept === null ? asKept : takeWithTheDrumLoopsKeptInStep(kept.events, asKept),
      beats,
    );
    const drawn = changed === null ? null : this.theSketchAsDrawn(sketch.id);
    if (drawn === null) {
      return;
    }
    this.holdTheRoll();
    const roll = this.theRollOfTheSketch(drawn);
    this.theOtherRollShowing = {
      ...showing,
      roll,
      barLabel: barsCountedOnItsBeats(roll),
      sketch: { ...sketch, chosen, before, after },
    };
    this.drawTheRollInto();
    this.sayWhatCanBeChanged();
    this.sketchesList.renderSketches();
  }

  /**
   * Scrolls the drawing to what an undo or a redo changed in the sketch
   * shown, where none of it is on the screen - otherwise the change is made
   * out of sight, and nothing says where: see `whereToSeeTheChange`.
   */
  showWhereTheSketchChanged(was: SketchDrawn): void {
    const showing = this.theOtherRollShowing;
    const now = showing?.sketch === undefined ? null : this.theSketchAsDrawn(showing.sketch.id);
    const scene = this.drawnScene;
    if (showing === null || now === null || scene === null) {
      return;
    }
    // Measured as the sketch changed was drawn again, just before.
    const scrolled = this.rollScroller;
    const to = whereToSeeTheChange(
      whatWasChanged(was, now),
      { x: scrolled.x, y: scrolled.y, widePx: scrolled.viewWidePx, tallPx: scrolled.viewTallPx },
      {
        beganAtMs: rollBeganAtMs(showing.roll),
        pxPerSecond: Number(this.el.rollZoom.value),
        rowPx: this.rollLook.rowPx,
        highest: scene.highest,
      },
    );
    if (to !== null && scrolled.to(to.x, to.y)) {
      this.askWhereTheViewIs();
    }
  }

  /** Says which bars the buttons have settled on, and whether there is one. */
  sayWhatWouldBePractised(): void {
    const { rangeFromBar, rangeToBar } = this.runtime.controller.settings;
    const chosen = rangeFromBar !== null || rangeToBar !== null;
    const { firstBar, lastBar } = this.runtime.controller.pieceBarRange;
    this.el.rollPassageWhat.textContent = chosen
      ? `Bars ${rangeFromBar ?? firstBar}\u2013${rangeToBar ?? lastBar}`
      : 'The whole piece';
    this.el.rollPractise.disabled = !chosen;
  }

  /** What a roll is drawn as, as the options in the sheet stand. */
  theSceneToDraw(
    roll: RunRoll,
    chosen: readonly KeyNamed[],
    ghosts: readonly RollGhost[] = this.theNotesAskedFor(),
  ): RollScene {
    return theSceneOfTheRoll({
      roll,
      barLabel: this.barNamer(),
      grid: this.theRollsGrid(),
      ghosts,
      slips: this.el.rollSlips.checked,
      keepsTime: this.theRunKeptTime(),
      chosen,
      wholeKeyboard: this.theOtherRollShowing?.sketch?.editing === true,
      ...(this.musicDrawn.theDrumsAreWritten() ? { kit: DRUM_KIT } : {}),
      freely: this.nothingOnTheDrawingIsJudged(),
      scales: this.musicDrawn.theScalesOfTheSketchShown(),
      marks: this.musicDrawn.theMarksOfTheSketchShown(),
      chordsIn: this.chordsBeside.theChordsOfTheKeyAreOpen() ? (this.musicDrawn.theKeysOfTheMusicShown() ?? undefined) : undefined,
    });
  }

  /**
   * Builds the drawing again, leaving the playback alone.
   *
   * Separate from opening the sheet because the grid can be made finer while
   * something is sounding, and that is a redraw rather than a fresh start: the
   * head stays where it is and the sound goes on.
   */
  drawTheRollInto(): void {
    const roll = this.theRoll();
    if (roll === null) {
      return;
    }
    const ghosts = this.theNotesAskedFor();
    const scene = this.theSceneToDraw(roll, this.sketchEditing.theNotesChosen(), ghosts);
    this.drawnScene = scene;
    // Said before the drawing is measured: editing, the pedal's lane is
    // taller, to be drawn on with a finger.
    const stage = this.el.rollBody.closest<HTMLElement>('.roll-stage');
    if (stage !== null) {
      stage.dataset['editing'] = String(this.theOtherRollShowing?.sketch?.editing === true);
      // And with the drums written, the strip wide enough for their names.
      stage.dataset['drums'] = String(this.musicDrawn.theDrumsAreWritten());
      // And with the chords open, the lane naming those the notes make -
      // said on the sheet as well, for the rows under the drawing.
      stage.dataset['chords'] = String(this.chordsBeside.theChordsOfTheKeyAreOpen());
      this.el.sheetRoll.dataset['chords'] = String(this.chordsBeside.theChordsOfTheKeyAreOpen());
    }
    this.el.rollBody.replaceChildren(drawTheRoll(scene));
    this.rollHeads = theHeadsOf(this.el.rollBody);
    this.rollCanvases = theCanvasesOf(this.el.rollBody);
    this.rollKeysStrip = theKeysStripOf(this.el.rollBody);
    this.rollInks = null;
    // A new strip of keys, none of them lit yet, but for those of the scale the cursor is in.
    this.soundingRowsSaid = '';
    this.keysOnTheStrip.markTheScaleOnTheStrip();
    this.changesAtABeat.showTheMarkChosen();
    this.sliceOnTheRuler.showTheSlice();
    this.drumLoops.showTheLoops();
    this.rollPitches = thePitchesOfTheRun(roll, ghosts, this.theOtherRollShowing?.sketch?.editing === true, {
      freely: this.nothingOnTheDrawingIsJudged(),
      chosen: this.sketchEditing.theNotesChosen(),
      ...(this.musicDrawn.theDrumsAreWritten() ? { kit: DRUM_KIT } : {}),
    });
    this.applyTheZoom();
    this.el.rollMap.replaceChildren(
      drawTheMap(roll),
      this.el.rollMapWindow,
      this.el.rollMapHead,
    );
    // The drawing is thrown away and built again on every redraw, so what its
    // canvases listen for goes with it and there is nothing to unsubscribe.
    this.tellThePointerWhatIsUnderIt();
    this.showTheView();
    this.describeTheRoll();
  }

  /**
   * Tells a pointer resting on the drawing what the mark under it is.
   *
   * Each mark drawn as an element carried a title of its own. Painted, the
   * lane it is painted in has one, and it is changed to say whatever mark the
   * pointer is over - so a note still says what it was and how far off the
   * beat it came. His: "а чи неможливо буде hover робити на canvas?".
   */
  private tellThePointerWhatIsUnderIt(): void {
    const canvases = this.rollCanvases;
    if (canvases === null) {
      return;
    }
    const answer = (
      canvas: HTMLCanvasElement,
      ask: (scene: RollScene, atMs: number, row: number | null, pxPerSecond: number) => string | null,
    ): void => {
      canvas.addEventListener('pointermove', (event) => {
        const scene = this.drawnScene;
        const pxPerSecond = Number(this.el.rollZoom.value);
        // The canvas stands still over the run, which is where the view says.
        const box = canvas.getBoundingClientRect();
        const atMs = timeFromTap(event.clientX - box.left + this.rollScroller.x, pxPerSecond);
        const row = rowFromTap(event.clientY - box.top + this.rollScroller.y, this.rollLook.rowPx);
        const says = scene === null || atMs === null ? null : ask(scene, atMs, row, pxPerSecond);
        if (canvas.title !== (says ?? '')) {
          canvas.title = says ?? '';
        }
      });
    };
    answer(canvases.grid, (scene, atMs, row, pxPerSecond) =>
      row === null ? null : whatTheGridSaysAt(scene, atMs, row, pxPerSecond),
    );
    answer(canvases.ruler, (scene, atMs, _row, pxPerSecond) =>
      whatTheRulerSaysAt(scene, atMs, pxPerSecond),
    );
    answer(canvases.chords, (scene, atMs) => whatTheChordsSayAt(scene, atMs));
    answer(canvases.pedal, (scene, atMs, _row, pxPerSecond) =>
      whatThePedalSaysAt(scene, atMs, pxPerSecond),
    );
  }


  /**
   * Paints the part of the run in view on the three canvases, and moves the
   * head and the keys to where the view stands - all in one frame, so nothing
   * on the screen is a frame behind anything else.
   *
   * Only that part, and that is the whole of why it is painted at all: laid out
   * as an element a mark, a run of five thousand notes took a second to open
   * and most of one to zoom, every mark of it being placed whether it was on
   * the screen or not.
   */
  paintTheRoll(): void {
    const scene = this.drawnScene;
    const canvases = this.rollCanvases;
    const drawn = this.el.rollBody.firstElementChild;
    const scrolled = this.rollScroller;
    if (scene === null || canvases === null || !(drawn instanceof HTMLElement)) {
      return;
    }
    const along = `${String(scrolled.x)}px`;
    this.rollHeads?.line.style.setProperty('--roll-x', along);
    this.rollHeads?.mark.style.setProperty('--roll-x', along);
    this.rollHeads?.place.style.setProperty('--roll-x', along);
    this.rollHeads?.marks.style.setProperty('--roll-x', along);
    this.rollHeads?.loops.style.setProperty('--roll-x', along);
    this.rollKeysStrip?.style.setProperty('--roll-y', `${String(scrolled.y)}px`);
    // Nothing on the screen to paint for: the sheet is shut, or nothing has
    // been laid out yet.
    if (scrolled.viewWidePx <= 0 || scrolled.viewTallPx <= 0) {
      return;
    }
    this.rollInks ??= theInksOf(drawn);
    const look = this.rollLook;
    const view: RollViewport = {
      scrolledPx: scrolled.x,
      scrolledDownPx: scrolled.y,
      pxPerSecond: Number(this.el.rollZoom.value),
      rowPx: look.rowPx,
    };
    const density = this.doc.defaultView?.devicePixelRatio ?? 1;
    paintTheGrid(
      sized(canvases.grid, scrolled.viewWidePx, scrolled.viewTallPx),
      scene,
      view,
      this.rollInks,
      density,
      this.soundingRows,
      this.chordsBeside.notesShownAhead,
      this.sketchRecording.notesBeingRecorded,
    );
    paintTheRuler(sized(canvases.ruler, scrolled.viewWidePx, look.rulerTallPx), scene, view, this.rollInks, density);
    paintTheChords(sized(canvases.chords, scrolled.viewWidePx, look.chordsTallPx), scene, view, this.rollInks, density);
    paintThePedal(sized(canvases.pedal, scrolled.viewWidePx, look.pedalTallPx), scene, view, this.rollInks, density);
  }

  /**
   * Whether a machine kept the time of the run being drawn.
   *
   * A property of the frame it was played in rather than of anything the reader
   * chose, and read off the report rather than off the current setting, because
   * the setting may have moved since the run. Unknown counts as keeping time:
   * that is what every mode but one does.
   */
  theRunKeptTime(): boolean {
    const frame = this.runtime.controller.lastReport?.modeId;
    return frame === undefined || this.runtime.modes.get(frame).requiresMetronome;
  }

  /**
   * The notes the music asked for, where the reader wants to see them.
   *
   * Read off the timeline rather than the run, because that is what the run was
   * measured against - including the notes it never got, which are the ones
   * worth seeing. The hand is the one being practised: a reader working the left
   * hand is not being shown the right hand's notes as something they missed.
   * For the score itself, both hands are shown so the outlines match what was
   * written across the whole piece.
   */
  private theNotesAskedFor(): readonly RollGhost[] {
    const timeline = this.runtime.controller.currentTimeline;
    if (!this.el.rollGhosts.checked || timeline === null) {
      return [];
    }
    // Only under what was played on this score. Under a reading of another
    // piece the open score's notes are somebody else's question drawn beneath
    // its answer.
    if (this.theOtherRollShowing?.ofTheOpenScore === false) {
      return [];
    }
    const isScore = this.theOtherRollShowing?.isScore ?? false;
    const hand = isScore ? null : this.runtime.controller.settings.handStaff;
    const asked: RollGhost[] = [];
    for (const step of timeline.steps) {
      // The same notes, for the same lengths, that the score's own roll is
      // drawn from and the playback sounds: worked out in one place.
      for (const note of notesStruckAt(step, hand)) {
        asked.push({
          midi: note.midi,
          fromTicks: step.onsetTicks,
          untilTicks: step.onsetTicks + soundsFor(note),
          stepIndex: step.index,
        });
      }
    }
    return asked;
  }

  /**
   * How fine a grid the reader has asked for, in the drawing and in the click.
   *
   * The bar-line reading and the number of parts are one control because they
   * are one question - how much detail - and five settings of it are easier to
   * choose between than two controls making fifteen combinations.
   */
  theRollsGrid(): GridChoice {
    const asked = Number(this.el.rollGrid.value);
    if (this.el.rollGrid.value === 'bars') {
      return { beats: false, parts: 1 };
    }
    return { beats: true, parts: Number.isFinite(asked) && asked >= 1 ? asked : 1 };
  }

  /** Where the head stands, whether something is sounding or not. */
  headIsAtMs(): number {
    const player = this.runtime.takePlayer;
    return player.playing === RUN_ROLL_ID ? player.positionMs : this.rollAtMs;
  }

  /**
   * What the writer called the bar a position in the music begins, if it does.
   *
   * Read off the printed bar lines rather than counted: a repeat is written out
   * and a re-read bar keeps the number it has in the file. No calibration
   * either, because the roll carries positions in the music - the arithmetic
   * that used to be needed here was an attempt to undo the metronome's own bar
   * counter, which a frame with gates resets at every bar line.
   */
  private barNamer(): (positionTicks: number) => string | null {
    const own = this.theOtherRollShowing?.barLabel;
    if (own !== undefined) {
      return own;
    }
    const exercise = this.runtime.controller.currentExercise;
    if (exercise === null) {
      return () => null;
    }
    const bars = barLines(exercise);
    return (positionTicks) => {
      const index = bars.findIndex((bar) => bar.startTicks === positionTicks);
      return index < 0 ? null : String(barNumberOf(exercise, index));
    };
  }

  /**
   * Sounds the run the drawing is of.
   *
   * Through the player that already plays a recording, because a run written
   * down *is* one: the same stream, the same pedal, the same rebasing to its
   * own nought. What it is not is a take, so the take shelf's own transport is
   * let go of first - one player can only be sounding one thing, and a
   * transport still pointing at a take would be describing a performance that
   * had been taken away from it.
   */
  private playTheRoll(): void {
    const roll = this.theRoll();
    if (roll === null) {
      return;
    }
    // A sketch sounds as it is kept, whichever of it is drawn: its notes on
    // the instrument, and its drums on the kit unless they are silenced -
    // each from the nought of the drawing shown, so what sounds is what is
    // under the head.
    const sketch = this.theOtherRollShowing?.sketch;
    const kept = sketch === undefined ? null : this.runtime.sketches.find(sketch.id);
    const origin = rollBeganAtMs(roll);
    const notesRoll = kept === null ? null : rollOfTheTake(kept, ROOM_IN_A_SKETCH);
    const events =
      kept === null || notesRoll === null
        ? rollAsEvents(roll)
        : [
            ...rollAsEvents(notesRoll).map((event) => ({ ...event, atMs: event.atMs + rollBeganAtMs(notesRoll) - origin })),
            ...withoutTheMuted(kept.events).flatMap((event) =>
              event.kind === 'drumOn' || event.kind === 'drumOff' ? [{ ...event, atMs: event.atMs - origin }] : [],
            ),
          ];
    if (!events.some((event) => event.kind === 'noteOn' || event.kind === 'drumOn')) {
      return;
    }
    this.takesSheet.giveUpThePlayer();
    // From wherever the head stands, which is nought unless the reader has put
    // it somewhere - and the clicks behind it are already spent.
    this.clicksHandedOver(clicksBefore(roll, this.rollAtMs, this.theRollsGrid()));
    this.runtime.takePlayer.setSpeed(this.theRollsSpeed());
    const drums = kept !== null && this.runtime.controller.settings.drumsHeard ? this.runtime.drumKit : null;
    this.runtime.takePlayer.play(RUN_ROLL_ID, events, this.rollAtMs, this.sliceOnTheRuler.theSliceGoneRoundFrom(this.rollAtMs), undefined, drums);
    this.clickAheadOfTheRoll();
    if (this.rollTick === null) {
      this.rollTick = setInterval(() => this.followTheRoll(), TAKE_TICK_MS);
    }
    this.describeTheRoll();
  }

  /**
   * Holds the playback where it is, to be picked up from there.
   *
   * The head stays where the sound stopped, which is the whole difference from
   * stopping: a reader working out what happened in one bar plays it, holds it,
   * looks, and plays on from the same place.
   */
  holdTheRoll(): void {
    const player = this.runtime.takePlayer;
    if (player.playing === RUN_ROLL_ID) {
      player.pause();
      this.rollAtMs = player.positionMs;
    }
    this.letTheRollTickGo();
    this.describeTheRoll();
  }

  /**
   * Back to where the marker was put, sound stopped; and pressed with the
   * head there already, back to the beginning, the marker with it - a
   * transport's rewind and stop as one button.
   */
  private goBackInTheRoll(): void {
    if (this.sketchRecording.isRecording) {
      this.sketchRecording.writeInWhatWasRecorded();
      return;
    }
    const sounding = this.runtime.takePlayer.playing === RUN_ROLL_ID;
    if (!sounding && this.rollAtMs === this.whereTheMarkerGoesBackTo()) {
      this.stopTheRoll();
      return;
    }
    this.goBackToTheMarker();
  }

  /**
   * Where going back takes the marker: to the start of the slice where the
   * marker is inside one - a playback from it goes round the slice, and
   * each lap begins there - and to the marker otherwise.
   */
  private whereTheMarkerGoesBackTo(): number {
    const slice = this.sliceOnTheRuler.theSliceGoneRoundFrom(this.rollPlacedAtMs);
    return slice === null ? this.rollPlacedAtMs : slice.fromMs;
  }

  /** Back to where the marker was put, a playback going stopped: what Shift+Space asks for. */
  private goBackToTheMarker(): void {
    const sounding = this.runtime.takePlayer.playing === RUN_ROLL_ID;
    if (sounding) {
      this.runtime.takePlayer.stop();
    }
    this.rollPlacedAtMs = this.whereTheMarkerGoesBackTo();
    this.rollAtMs = this.rollPlacedAtMs;
    this.clicksHandedOver(0);
    this.letTheRollTickGo();
    this.describeTheRoll();
  }

  /** Says on its switches whether the drums are written, and whether they are heard. */
  private sayWhetherTheDrumsAreWritten(): void {
    const drums = this.musicDrawn.theDrumsAreWritten();
    this.el.rollDrums.setAttribute('aria-pressed', String(drums));
    this.el.rollDrums.title = drums
      ? 'Back to the notes'
      : 'Write the drums: a row for each drum, to feel the music by. They go into no file and onto no page.';
    this.el.rollDrums.setAttribute('aria-label', this.el.rollDrums.title);
    const heard = this.runtime.controller.settings.drumsHeard;
    this.el.rollDrumsHeard.setAttribute('aria-pressed', String(heard));
    this.el.rollDrumsHeard.title = heard ? 'The drums are heard: press to silence them' : 'The drums are silent: press to hear them';
    this.el.rollDrumsHeard.setAttribute('aria-label', this.el.rollDrumsHeard.title);
    // Loops are of the drums, and made and let go of while they are written.
    this.el.rollDrumLoop.hidden = !drums || this.theOtherRollShowing?.sketch?.editing !== true;
    this.drumLoops.sayWhatTheButtonDoes();
  }

  /** What a row of the drawing is called: its key, or where the drums are written, its drum. */
  private theNameOfTheRow(midi: number): string {
    return this.musicDrawn.theDrumsAreWritten() ? (theDrumOf(midi)?.name ?? midiToLabel(midi)) : midiToLabel(midi);
  }

  /** Says which of the two the button would do, and dims it where neither has anywhere to go. */
  private sayWhereBackGoes(sounding: boolean): void {
    const back = sounding || this.rollAtMs !== this.rollPlacedAtMs;
    const icon = back ? REWIND_ICON : STOP_ICON;
    if (this.el.rollStopIcon.getAttribute('d') !== icon) {
      this.el.rollStopIcon.setAttribute('d', icon);
    }
    if (back) {
      delete this.el.rollStop.dataset['idle'];
      this.el.rollStop.title = 'Back to where the marker was put (Shift+Space)';
    } else if (this.rollPlacedAtMs !== 0) {
      delete this.el.rollStop.dataset['idle'];
      this.el.rollStop.title = 'Back to the beginning, and the marker with it';
    } else {
      this.el.rollStop.dataset['idle'] = 'true';
      this.el.rollStop.title = 'Back to the beginning. It is there already.';
    }
    this.el.rollStop.setAttribute('aria-label', this.el.rollStop.title);
  }

  stopTheRoll(): void {
    this.sketchRecording.writeInWhatWasRecorded();
    if (this.runtime.takePlayer.playing === RUN_ROLL_ID) {
      this.runtime.takePlayer.stop();
    }
    // Back to the beginning, which is what stopping means and pausing does not.
    this.rollAtMs = 0;
    this.rollPlacedAtMs = 0;
    this.clicksHandedOver(0);
    this.letTheRollTickGo();
    this.describeTheRoll();
  }

  private letTheRollTickGo(): void {
    this.takeBackTheRollsClicks();
    if (this.rollTick !== null) {
      clearInterval(this.rollTick);
      this.rollTick = null;
    }
  }

  /**
   * Takes back the clicks a playback has handed over and nobody has heard yet.
   *
   * They go out a little ahead of the head, as its notes do, and the notes are
   * taken back whenever the playback stops or moves - so these are too, or a
   * pause is followed by a click, and a jump by a click from where it was.
   *
   * Only while the drawing is being played: the metronome's one-off clicks are
   * also how the mode with no pulse places its beats.
   */
  takeBackTheRollsClicks(): void {
    if (this.rollTick !== null) {
      this.runtime.metronomeClick.takeBackTheClicks();
    }
  }

  /**
   * Puts the head where the reader tapped, and the sound with it.
   *
   * The grid is the one thing in the sheet worth pointing at, and pointing at a
   * moment is how anybody looks at a recording. Every note is a real element
   * inside it, so a tap on a note is a tap at that note's moment and needs no
   * arithmetic of its own.
   *
   * The clicks behind the new place count as spent: handed over again they
   * would sound the first half of the run over the second.
   */
  putTheHeadWhereItWasTapped(event: MouseEvent): void {
    const drawn = this.el.rollBody.firstElementChild;
    const grid = drawn?.querySelector<HTMLElement>('.roll__grid') ?? null;
    const roll = this.theRoll();
    if (grid === null || roll === null) {
      return;
    }
    // The grid stands still over the run, which is where the view says.
    const box = grid.getBoundingClientRect();
    const tapped = timeFromTap(
      event.clientX - box.left + this.rollScroller.x,
      Number(this.el.rollZoom.value),
    );
    if (tapped === null) {
      return;
    }
    // On the nearest beat rather than under the finger. A finger is worth about
    // a tenth of a second at any readable zoom, and nobody pointing at a run
    // means a moment between two beats - they mean the beat.
    // On the nearest beat unless the reader would rather point exactly.
    const at = this.el.rollSnap.checked
      ? theBeatNearest(roll, tapped, this.theRollsGrid())
      : tapped;
    this.putTheHeadAt(at);
  }

  /**
   * Puts the head at a moment of the run, sounding on from there if it was,
   * and marks it as the place a playback goes back to.
   */
  putTheHeadAt(at: number): void {
    const roll = this.theRoll();
    if (roll === null) {
      return;
    }
    this.rollAtMs = at;
    this.rollPlacedAtMs = at;
    this.takeBackTheRollsClicks();
    this.clicksHandedOver(clicksBefore(roll, at, this.theRollsGrid()));
    if (this.runtime.takePlayer.playing === RUN_ROLL_ID) {
      this.runtime.takePlayer.seek(at);
      // Put inside the slice it goes round it; put outside, it plays on.
      this.runtime.takePlayer.setLoop(this.sliceOnTheRuler.theSliceGoneRoundFrom(at));
      this.clickAheadOfTheRoll();
    }
    this.describeTheRoll();
  }

  private followTheRoll(): void {
    const player = this.runtime.takePlayer;
    // The sound before the drawing, as a take's own following does: a frame
    // late on screen is nothing, a frame late in the ear is a gap.
    player.pump();
    if (player.finished && player.playing === RUN_ROLL_ID) {
      // Run out: back to where the marker was put, as a playback stopped
      // there is. Where it last began - the place of the last pause - is
      // nothing the reader can see.
      this.goBackToTheMarker();
      return;
    }
    if (player.finished) {
      player.stop();
    }
    // Something else took the player over, and this is no longer following
    // anything.
    if (player.playing !== RUN_ROLL_ID) {
      this.holdTheRoll();
      return;
    }
    this.soundTheBeat(player.positionMs);
    this.describeTheRoll();
  }

  /**
   * Hands the metronome at once the clicks a playback of the drawing has due
   * from where it now is, as the player hands over its notes the moment it
   * starts or moves. Left to the next tick, a tick later, a beat at the very
   * start was placed that far behind the sound and heard late, while every
   * beat after it went out ahead in time.
   */
  clickAheadOfTheRoll(): void {
    const player = this.runtime.takePlayer;
    if (player.playing === RUN_ROLL_ID) {
      this.soundTheBeat(player.positionMs);
    }
  }

  /**
   * Sounds the beat the run was measured against, where the reader wants it.
   *
   * The point of hearing a run back beside its own grid: the picture says how
   * far from the beat a note was, and this is the same fact put to the ear,
   * which is the sense that will be doing the work at the keyboard.
   *
   * Through the metronome's one-off click - the same one a mode without a pulse
   * places the beat with - because nothing here is running a pulse: these
   * moments were recorded, and what they need is sounding at a time, not a
   * tempo to be counted at.
   */
  private soundTheBeat(positionMs: number): void {
    const roll = this.theRoll();
    if (roll === null) {
      return;
    }
    const player = this.runtime.takePlayer;
    const round = player.playing === RUN_ROLL_ID ? player.goingRound : null;
    if (round === null) {
      this.rollClicksSent = this.clickTheRunsBeats(roll, this.rollClicksSent, positionMs);
      return;
    }
    // Round a slice, each lap clicks its own bars, none past its end; and
    // the first clicks of the next lap go over ahead, as its notes do, or its
    // first beat would be a tick late.
    const grid = this.theRollsGrid();
    const first = clicksBefore(roll, round.fromMs, grid);
    if (player.lap !== this.rollLapClicked) {
      this.rollClicksSent = first + this.rollClicksOfTheNextLap;
      this.rollClicksOfTheNextLap = 0;
      this.rollLapClicked = player.lap;
    }
    this.rollClicksSent = this.clickTheRunsBeats(roll, this.rollClicksSent, positionMs, round.toMs);
    if (positionMs + ROLL_CLICK_LEAD_MS >= round.toMs) {
      // The next lap's beats, a lap's length later than they fall in the run.
      const later = positionMs - (round.toMs - round.fromMs);
      this.rollClicksOfTheNextLap =
        this.clickTheRunsBeats(roll, first + this.rollClicksOfTheNextLap, later, round.toMs) - first;
    }
  }

  /** Counts afresh the clicks handed over, from a place the head was put or began at. */
  clicksHandedOver(sent: number): void {
    this.rollClicksSent = sent;
    this.rollLapClicked = 0;
    this.rollClicksOfTheNextLap = 0;
  }

  /**
   * Hands the metronome the run's clicks due by a moment of it, and says how
   * many of them have been handed over now.
   *
   * Asked by both ways a run is heard back - its picture and the notes - on the
   * one setting that says whether a run is heard back with its beat.
   */
  clickTheRunsBeats(roll: RunRoll, sent: number, positionMs: number, beforeMs = Number.POSITIVE_INFINITY): number {
    if (!this.el.rollClick.checked) {
      return sent;
    }
    // The window is a tenth of a second of the *run's* time, which at a slow
    // speed reaches further ahead in the room than that. Harmless, and left
    // alone deliberately: the metronome takes back whatever has not sounded
    // when the reader stops, so placing a click early costs nothing, and a
    // second conversion here would be a rule with no consequence to test.
    const rate = this.runtime.takePlayer.speed;
    // Short of the end of a slice going round: the beat on its last bar line
    // is the next lap's first, a lap later.
    const due = clicksUpTo(
      roll,
      sent,
      Math.min(positionMs + ROLL_CLICK_LEAD_MS, beforeMs - SLICE_EDGE_MS),
      this.theRollsGrid(),
    );
    const now = this.runtime.clock.now();
    const began = rollBeganAtMs(roll);
    for (const beat of due) {
      // Where it falls relative to the sound that is already going, not where
      // it fell in the run: the two clocks share nothing but a duration.
      this.runtime.metronomeClick.click(
        now + (beat.atMs - began - positionMs) / rate,
        beat.weight,
      );
    }
    return sent + due.length;
  }

  /**
   * Lights the rows of the keys sounding now - held down on any input, or
   * struck by the drawing's own playback where the head is - across the
   * drawing, on its keys and down the map beside it, and names the chord the
   * keys held make, over the drawing or round the circle. The rows only when
   * they change: it is asked on every frame of a playback.
   */
  lightTheSoundingRows(): void {
    const scene = this.drawnScene;
    const rows = new Set<number>();
    const held = this.theKeysHeld();
    this.chordsBeside.nameTheChordHeld();
    this.chordsBeside.showTheCircle();
    if (scene !== null && !this.el.sheetRoll.hidden) {
      for (const midi of [...held, ...(this.musicDrawn.theDrumsAreWritten() ? this.drumsDown : [])]) {
        const row = scene.highest - midi;
        if (row >= 0 && row < scene.rows) {
          rows.add(row);
        }
      }
      if (this.runtime.takePlayer.playing === RUN_ROLL_ID) {
        const at = this.headIsAtMs();
        for (const note of stretchesIn(scene.notes, at, at)) {
          if (note.untilMs > at && note.muted !== true) {
            rows.add(note.row);
          }
        }
      }
    }
    const sounding = [...rows].sort((above, below) => above - below);
    const said = sounding.join();
    if (said === this.soundingRowsSaid) {
      return;
    }
    this.soundingRowsSaid = said;
    this.soundingRows = sounding;
    this.rollKeysStrip?.querySelectorAll<HTMLElement>('.roll__key').forEach((key, row) => {
      if (rows.has(row)) {
        key.dataset['sounding'] = 'true';
      } else {
        delete key.dataset['sounding'];
      }
    });
    this.paintTheRoll();
    this.markThePitchesIn(this.pitchWindow);
  }

  /**
   * Puts the head where the sound is, and keeps it on screen.
   *
   * Scrolled only when it has left the middle of the view rather than on every
   * frame: a grid that re-centres continuously is unreadable, and on a long
   * piece a head that never scrolls is a performance watched off-screen.
   */
  describeTheRoll(): void {
    const player = this.runtime.takePlayer;
    const sounding = player.playing === RUN_ROLL_ID;
    // Only when it turns over: the same icon set again is a new drawing to the page.
    const icon = sounding ? PAUSE_ICON : PLAY_ICON;
    if (this.el.rollPlayIcon.getAttribute('d') !== icon) {
      this.el.rollPlayIcon.setAttribute('d', icon);
      const label = `${sounding ? 'Pause' : 'Play'} (Space)`;
      this.el.rollPlay.title = label;
      this.el.rollPlay.setAttribute('aria-label', label);
    }
    this.sayWhereBackGoes(sounding);
    this.musicDrawn.followTheKeyWhereTheHeadGoes();
    // The chord the music is on, round the circle with it, and on the chart.
    this.chordsBeside.showTheCircle();
    this.chordsBeside.showTheChart();

    const drawn = this.el.rollBody.firstElementChild;
    if (!(drawn instanceof HTMLElement)) {
      return;
    }
    drawn.classList.toggle('roll--sounding', sounding);
    const heads = this.rollHeads;
    if (heads === null) {
      return;
    }
    // The head is a place, not a sign that something is playing: it stands
    // where the reader put it or where the sound stopped, and it is there from
    // the moment the drawing opens. His: "чи можливо мати курсор завжди? Бо він
    // наразі пропадає як тільки робиться stop".
    //
    // Written on the two marks and not on the drawing, which every note in it
    // would inherit: see `.roll__head` in the stylesheet.
    const at = (this.headIsAtMs() / 1000).toFixed(3);
    heads.line.style.setProperty('--roll-at', at);
    heads.mark.style.setProperty('--roll-at', at);
    heads.place.style.setProperty('--roll-at', (this.rollPlacedAtMs / 1000).toFixed(3));
    this.sayWhereTheHeadIs();
    this.lightTheSoundingRows();
    if (!sounding) {
      return;
    }
    // Where the head is in the drawing is arithmetic: the moment, at the zoom.
    const headPx = (this.headIsAtMs() / 1000) * Number(this.el.rollZoom.value);
    const scrolled = this.rollScroller;
    const to = this.theMusicRunsPastTheHead()
      ? theRunScrolledUnderTheHead(
          headPx,
          scrolled.viewWidePx,
          this.runtime.controller.settings.rollHeadAtPercent / 100,
        )
      : keepTheHeadInView(headPx, scrolled.x, scrolled.viewWidePx);
    if (to !== null && scrolled.to(to, scrolled.y)) {
      this.askWhereTheViewIs();
    }
  }

  /** Whether the picture is the one that moves while the cursor stands still. */
  private theMusicRunsPastTheHead(): boolean {
    return this.runtime.controller.settings.rollScrollPlayback;
  }

  /**
   * Says where the standing cursor stands, and whether it stands at all.
   *
   * From one place because two controls change the answer: the slider, and
   * the box without which the cursor walks and the slider means nothing.
   */
  private sayWhereTheHeadStands(): void {
    const settings = this.runtime.controller.settings;
    this.el.rollHeadAt.value = String(settings.rollHeadAtPercent);
    this.el.rollHeadAtValue.value = this.el.rollHeadAt.value;
    this.el.rollHeadAt.disabled = !settings.rollScrollPlayback;
  }

  /**
   * How tall a row stands on the screen, which is not always what was asked.
   *
   * The stylesheet never lets the rows fall short of the room they have, so
   * after a pinch down past that the row asked for is smaller than the one
   * drawn. Scaled from the one asked for, the next pinch up would move nothing
   * until it had made up the difference; the fingers are stretching what they
   * can see.
   */
  theRowAsDrawn(): number {
    const key = this.el.rollBody.querySelector<HTMLElement>('.roll__key');
    const drawnPx = key?.getBoundingClientRect().height ?? 0;
    return drawnPx > 0 ? drawnPx : this.rollRowPx;
  }

  /** How fast the reader has asked to hear the run, as a multiple of its own time. */
  theRollsSpeed(): number {
    const percent = Number(this.el.rollSpeed.value);
    return Number.isFinite(percent) && percent > 0 ? percent / 100 : 1;
  }

  applyTheZoom(): void {
    const roll = this.el.rollBody.firstElementChild;
    if (roll instanceof HTMLElement) {
      const second = `${this.el.rollZoom.value}px`;
      // Only where it places something: see `--roll-second` in the stylesheet.
      this.rollHeads?.line.style.setProperty('--roll-second', second);
      this.rollHeads?.mark.style.setProperty('--roll-second', second);
      this.rollHeads?.place.style.setProperty('--roll-second', second);
      this.rollHeads?.marks.style.setProperty('--roll-second', second);
      this.rollHeads?.loops.style.setProperty('--roll-second', second);
      roll.style.setProperty('--roll-row-asked', `${this.rollRowPx}px`);
    }
    // How long and how tall the run now is follow from the zoom, so the
    // scroller is told at once - a place set next is kept inside the new size,
    // not the old. Rows shorter than the room, which the stylesheet stretches
    // to fill it, leave nowhere to scroll to either way.
    const scene = this.drawnScene;
    const scrolled = this.rollScroller;
    if (scene !== null) {
      scrolled.size(
        { widePx: scrolled.viewWidePx, tallPx: scrolled.viewTallPx },
        {
          widePx: (scene.lengthMs / 1000) * Number(this.el.rollZoom.value),
          tallPx: scene.rows * this.rollRowPx,
        },
      );
    }
    this.askWhereTheViewIs();
  }

  listen<K extends keyof HTMLElementEventMap>(
    element: HTMLElement | Document,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
  ): void {
    element.addEventListener(type, handler as EventListener);
    this.subscriptions.push(() => {
      element.removeEventListener(type, handler as EventListener);
    });
  }
}
