import { KeySignature, type KeyMode } from '../domain/model/KeySignature.js';
import { TimeSignature } from '../domain/model/TimeSignature.js';
import {
  type PracticeSettings,
  KEYS_SHOWN,
  METRONOME_TAPS,
  DARK_SYSTEM_THEMES,
  PLAYED_NOTE_DISPLAYS,
  THEMES,
  type DarkSystemTheme,
  type KeysShown,
  type MetronomeTap,
  type PlayedNoteDisplay,
  type Theme,
} from './practiceSettings.js';
import { RULER_DIVISIONS, type RulerDivision } from './rhythmRuler.js';
import { SCORE_ORDER, WHAT_OPENS, type ScoreOrder, type WhatOpens } from './ScoreLibrary.js';
import { PLAYBACK_GOES_ON, type PlaybackGoesOn } from './PiecesInTurn.js';
import { PAGE_TURNS, type PageTurns } from './ports/IScoreRenderer.js';
import {
  BEAT_SOUNDS,
  CLICK_SILENCES,
  COUNT_IN_WHEN,
  FEWEST_BEATS_LAID_OUT,
  MOST_BEATS_LAID_OUT,
  type BeatSound,
  type ClickSilence,
  type CountInWhen,
} from './ports/IMetronome.js';
import type { ISettingsStore } from './ports/ISettingsStore.js';
import { SAMPLE_LOADING_MODES, type SampleLoading } from './ports/IPitchPlayer.js';
import {
  CLICK_WHEN,
  CLICK_PATTERNS,
  type ClickWhen,
  type ClickPattern,
  CLICK_NOTES_OF,
  type ClickNotesOf,
} from './ports/IMetronome.js';
import { SETTINGS_THE_MODES_WRITE } from './modes/challengeModes.js';

/**
 * What belongs to this device rather than to the practice.
 *
 * Loudness, which knob drives it, where the samples come from and which
 * inputs are live: none of these describe the exercise, and all of them are
 * true of the desk the reader is sitting at. Kept apart from the practice
 * settings for that reason, and restored the same way.
 */
export interface AudioSettings {
  readonly metronomeVolume: number;
  readonly instrumentVolume: number;
  /**
   * How loud the piece played to the reader is, as a share of the note volume.
   *
   * Its own, so a playback turned down to be heard under something else leaves
   * the reader's keys as loud as they were.
   */
  readonly playbackVolume: number;
  readonly sampleLoading: SampleLoading;
  /**
   * The knob taught to drive the note volume, or `null` for none.
   *
   * Kept with the volumes rather than with the practice settings because it
   * *is* one: which physical control reaches the same value the slider does.
   * It is a property of the keyboard on this desk, so it belongs on the
   * device alongside them.
   */
  readonly volumeController: number | null;
  /**
   * The knob taught to drive the metronome's volume, or `null` for none.
   *
   * A knob of its own rather than a second meaning for the note volume's, so
   * each loudness is turned by whichever control the reader chose for it -
   * the same one for both, where they should move together.
   */
  readonly metronomeController: number | null;
  /** Sound the reader's own presses back to them. */
  readonly audioFeedback: boolean;
  /** Accept the computer keyboard as a second MIDI source. */
  readonly computerKeyboard: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  metronomeVolume: 0.6,
  instrumentVolume: 0.6,
  playbackVolume: 1,
  sampleLoading: 'lazy',
  volumeController: null,
  metronomeController: null,
  audioFeedback: true,
  computerKeyboard: true,
};

export interface RestoredSettings {
  readonly practice: Partial<PracticeSettings>;
  readonly audio: AudioSettings;
}

export interface KnownIds {
  readonly presetIds: readonly string[];
  readonly modeIds: readonly string[];
  readonly rhythmProfileIds: readonly string[];
  /** Omitted where there is no ladder; a stored rung is then simply dropped. */
  readonly ladderStepIds?: readonly string[];
}

const STORAGE_VERSION = 1;

/**
 * Settings that belong to one device and are never carried to another.
 *
 * How late this keyboard's notes arrive is a fact about this keyboard and this
 * cable, how large the page is drawn is a fact about this screen, and the
 * stretch of bars chosen belongs to whichever score is open here. Carried,
 * each would be right on one device and wrong on the other.
 *
 * And the way of playing chosen in Modes - the frame and the squares - which
 * is chosen afresh between runs, often, and at the instrument in front of the
 * reader. Shared, every change of it was a change to carry, and the offer to
 * sync came up each time a frame was pressed.
 *
 * And whether the click is heard at all, for the same reason: it is turned
 * off and on between runs, for the run about to be played here. What it
 * sounds like when it is on is shared. So is everything else the bar and
 * the drawer change between runs: the hand being read, how fast, whether
 * the passage goes round, free play's own click; and what the Solfege list
 * last asked, which changed with every round opened. Each was a change to
 * carry, and the offer to sync came up for it.
 *
 * And the theme, which answers the room the screen is in; and what stands
 * over the foot of the screen - the keys or the notes falling onto them,
 * the pedal falling with them, the slider through a run - which a phone and
 * a tablet answer differently.
 */
export const SETTINGS_KEPT_ON_THE_DEVICE: readonly string[] = [
  'inputLatencyMs',
  'zoom',
  'theme',
  'darkSystemTheme',
  'traceTheStart',
  'rangeFromBar',
  'rangeToBar',
  'clickOn',
  'handStaff',
  'tempoPercent',
  'repeatRange',
  'freePlayBpm',
  'freePlayBeats',
  'solfegeAsked',
  'keysShown',
  'pedalFalls',
  'sliderShown',
  ...SETTINGS_THE_MODES_WRITE,
];

/** The settings another device shares, and when they last changed here. */
export interface SharedSettings {
  readonly values: Readonly<Record<string, unknown>>;
  /** Wall clock; nought where nothing has changed since changes were timed. */
  readonly changedAtMs: number;
}

function shared(practice: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(practice).filter(([key]) => !SETTINGS_KEPT_ON_THE_DEVICE.includes(key)),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * How pages are turned, or what the checkbox this replaced was saying.
 *
 * It was one flag over a behaviour that could not be turned off at all: the
 * page followed the music whatever it said, and the flag only decided whether
 * the next one was shown early. So a reader who had turned the preview off
 * meant "turn them, quietly", which is what `automatic` is.
 */
function readPageTurns(value: unknown, legacyPreview: unknown): PageTurns | undefined {
  if (typeof value === 'string' && PAGE_TURNS.includes(value as PageTurns)) {
    return value as PageTurns;
  }
  if (typeof legacyPreview === 'boolean') {
    return legacyPreview ? 'preview' : 'automatic';
  }
  return undefined;
}

function readClickSilence(value: unknown): ClickSilence | undefined {
  return typeof value === 'string' && CLICK_SILENCES.includes(value as ClickSilence)
    ? (value as ClickSilence)
    : undefined;
}

function readCountIn(value: unknown): CountInWhen | undefined {
  return typeof value === 'string' && COUNT_IN_WHEN.includes(value as CountInWhen)
    ? (value as CountInWhen)
    : undefined;
}

function readWhatOpens(value: unknown): WhatOpens | undefined {
  return typeof value === 'string' && WHAT_OPENS.includes(value as WhatOpens)
    ? (value as WhatOpens)
    : undefined;
}

function readScoreOrder(value: unknown): ScoreOrder | undefined {
  return typeof value === 'string' && SCORE_ORDER.includes(value as ScoreOrder)
    ? (value as ScoreOrder)
    : undefined;
}

/** A bar laid out beat by beat, or nothing where any beat is not one or the count is out of bounds. */
function readFreeBeats(value: unknown): readonly BeatSound[] | undefined {
  if (
    !Array.isArray(value) ||
    value.length < FEWEST_BEATS_LAID_OUT ||
    value.length > MOST_BEATS_LAID_OUT ||
    !value.every((each) => BEAT_SOUNDS.includes(each as BeatSound))
  ) {
    return undefined;
  }
  return value as BeatSound[];
}

function readPlaybackGoesOn(value: unknown): PlaybackGoesOn | undefined {
  return typeof value === 'string' && PLAYBACK_GOES_ON.includes(value as PlaybackGoesOn)
    ? (value as PlaybackGoesOn)
    : undefined;
}

function readTheme(value: unknown): Theme | undefined {
  return typeof value === 'string' && THEMES.includes(value as Theme) ? (value as Theme) : undefined;
}

function readDarkSystemTheme(value: unknown): DarkSystemTheme | undefined {
  return typeof value === 'string' && DARK_SYSTEM_THEMES.includes(value as DarkSystemTheme)
    ? (value as DarkSystemTheme)
    : undefined;
}

function readRuler(value: unknown): RulerDivision | undefined {
  return typeof value === 'string' && RULER_DIVISIONS.includes(value as RulerDivision)
    ? (value as RulerDivision)
    : undefined;
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

/**
 * The choices of the Solfege list: a name of a few words for each, and a
 * short value. Whether the list still offers that value is the list's to
 * say, so anything else of the right shape is kept rather than judged here.
 */
function readSolfegeAsked(value: unknown): Readonly<Record<string, string>> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => /^[a-z]+(-[a-z]+)*$/.test(entry[0]) && typeof entry[1] === 'string' && entry[1].length <= 40,
    ),
  );
}

/** A name as it was written, its ends trimmed; nothing that is not a name. */
function readName(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() : undefined;
}

function readNumber(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : undefined;
}

function readInteger(value: unknown, min: number, max: number): number | undefined {
  const numeric = readNumber(value, min, max);
  return numeric !== undefined && Number.isInteger(numeric) ? numeric : undefined;
}

function readId(value: unknown, known: readonly string[]): string | undefined {
  return typeof value === 'string' && known.includes(value) ? value : undefined;
}

/** `null` means "no limit", which is as real a choice as any bar number. */
function readBar(value: unknown): number | null | undefined {
  return value === null ? null : readInteger(value, 1, 999);
}

/** `null` is a real choice here - both hands - so it has to survive a reload. */
function readHand(value: unknown): number | null | undefined {
  if (value === null) {
    return null;
  }
  return readInteger(value, 1, 4);
}

function readClickNotesOf(value: unknown): ClickNotesOf | undefined {
  return CLICK_NOTES_OF.includes(value as ClickNotesOf) ? (value as ClickNotesOf) : undefined;
}

function readClickPattern(value: unknown): ClickPattern | undefined {
  return CLICK_PATTERNS.includes(value as ClickPattern) ? (value as ClickPattern) : undefined;
}

/**
 * When the click sounds, accepting the two settings this used to be.
 *
 * A mute switch and a dropout menu answered one question between them, so a
 * stored device carries either, both, or the bar count the dropout was before
 * that. Mute wins where both are set: someone who silenced the metronome
 * meant silence, whatever they had chosen about dropping out.
 *
 * Note the trap in the old names. `clickDropout: 'never'` meant the click
 * never *drops out* - it always sounds - while the new `never` means it never
 * sounds. Reading them by their old field name is what keeps the two apart.
 */
function readClickWhen(value: unknown, stored: Record<string, unknown>): ClickWhen | undefined {
  if (CLICK_WHEN.includes(value as ClickWhen)) {
    return value as ClickWhen;
  }
  if (readBoolean(stored['metronomeMuted']) === true) {
    return 'never';
  }
  const dropout = stored['clickDropout'];
  if (dropout === 'never') {
    return 'always';
  }
  if (dropout === 'count-in-only' || CLICK_WHEN.includes(dropout as ClickWhen)) {
    return dropout as ClickWhen;
  }
  const bars = readInteger(stored['dropoutBars'], 0, 8);
  if (bars === undefined) {
    return undefined;
  }
  const migrated = `cycle-${bars}`;
  return bars === 0
    ? 'always'
    : CLICK_WHEN.includes(migrated as ClickWhen)
      ? (migrated as ClickWhen)
      : undefined;
}

/**
 * The veil distance, accepting the checkbox this setting used to be.
 *
 * `fadePassedNotes: true` asked for exactly what `0` now means - dim a step
 * once it is done with - so an older device keeps the page it had.
 */
function readReadAhead(value: unknown, legacyFade: unknown): number | null | undefined {
  if (value === null) {
    return null;
  }
  const steps = readInteger(value, 0, 4);
  if (steps !== undefined) {
    return steps;
  }
  const faded = readBoolean(legacyFade);
  return faded === undefined ? undefined : faded ? 0 : null;
}

/**
 * When the marks appear, accepting the checkbox this setting used to be.
 *
 * `showPlayedNotes: true` asked for what `live` now means, and `false` for
 * `hidden`; a stored device keeps the page it had.
 */
function readPlayedNotes(value: unknown, legacyShow: unknown): PlayedNoteDisplay | undefined {
  if (PLAYED_NOTE_DISPLAYS.includes(value as PlayedNoteDisplay)) {
    return value as PlayedNoteDisplay;
  }
  // The wrong ones only while held, which is gone: the marks as they are
  // played is what it was a kind of, and a wrong try is drawn pale there.
  if (value === 'while-held') {
    return 'live';
  }
  const shown = readBoolean(legacyShow);
  return shown === undefined ? undefined : shown ? 'live' : 'hidden';
}

/**
 * What stands over the page, accepting the switch this setting used to be.
 *
 * `showKeyboard: false` put everything away, which is still `none`; a
 * keyboard that was shown comes back with its notes falling onto it.
 */
function readKeysShown(value: unknown, legacyShow: unknown): KeysShown | undefined {
  if (KEYS_SHOWN.includes(value as KeysShown)) {
    return value as KeysShown;
  }
  const shown = readBoolean(legacyShow);
  return shown === undefined ? undefined : shown ? 'falling-notes' : 'none';
}

function readMetronomeTap(value: unknown): MetronomeTap | undefined {
  return METRONOME_TAPS.includes(value as MetronomeTap) ? (value as MetronomeTap) : undefined;
}

function readKey(value: unknown): KeySignature | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const fifths = readInteger(value['fifths'], -7, 7);
  const mode = value['mode'];
  if (fifths === undefined || (mode !== 'major' && mode !== 'minor')) {
    return undefined;
  }
  return new KeySignature(fifths, mode satisfies KeyMode);
}

function readTimeSignature(value: unknown): TimeSignature | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  try {
    return TimeSignature.parse(value);
  } catch {
    return undefined;
  }
}

/** Drops every key whose value is `undefined`, so spreads stay meaningful. */
function compact<T extends object>(source: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as Partial<T>;
}

/**
 * Rebuilds settings from whatever was stored.
 *
 * Every field is validated independently and a bad one is simply dropped, so
 * an older format, a hand-edited value or a preset that no longer exists
 * costs the reader one setting rather than a blank screen.
 */
export function decodePracticeSettings(
  value: unknown,
  known: KnownIds,
): Partial<PracticeSettings> {
  if (!isRecord(value)) {
    return {};
  }
  const storedWhen = readClickWhen(value['clickWhen'], value);
  return compact<PracticeSettings>({
    presetId: readId(value['presetId'], known.presetIds),
    modeId: readId(value['modeId'], known.modeIds),
    rhythmProfileId: readId(value['rhythmProfileId'], known.rhythmProfileIds),
    key: readKey(value['key']),
    timeSignature: readTimeSignature(value['timeSignature']),
    measures: readInteger(value['measures'], 1, 32),
    // What the reader chose, not the beats it came to on the last piece.
    // Anything written before this held a bpm, and a bpm cannot be read back
    // without knowing what it was a percentage *of* - which is exactly the
    // thing that had gone. Dropping it puts that visit at the written tempo,
    // which is where the reader would have started anyway.
    // Wide because it is a ratio and not a dial: the buttons step within a
    // quarter and double speed, but a tempo typed in beats is honoured as
    // typed, and the slowest piece taken at the fastest reading is a large
    // number. What actually holds the run in bounds is the bpm it works out
    // to, which is clamped to what the metronome can play.
    tempoPercent: readNumber(value['tempoPercent'], 5, 1_500),
    countInBars: readInteger(value['countInBars'], 0, 4),
    clickPattern: readClickPattern(value['clickPattern']),
    clickNotesOf: readClickNotesOf(value['clickNotesOf']),
    handStaff: readHand(value['handStaff']),
    hearTheOtherHand: readBoolean(value['hearTheOtherHand']),
    showRepeatNumbers: readBoolean(value['showRepeatNumbers']),
    rushingCounts: readBoolean(value['rushingCounts']),
    markWhileListening: readBoolean(value['markWhileListening']),
    showPlaybackNotes: readBoolean(value['showPlaybackNotes']),
    rollScrollPlayback: readBoolean(value['rollScrollPlayback']),
    rollHeadAtPercent: readInteger(value['rollHeadAtPercent'], 0, 50),
    rollSounds: readBoolean(value['rollSounds']),
    drumsHeard: readBoolean(value['drumsHeard']),
    circleNamesTheChord: readBoolean(value['circleNamesTheChord']),
    circleShowsTheKeys: readBoolean(value['circleShowsTheKeys']),
    solfegeAsked: readSolfegeAsked(value['solfegeAsked']),
    velocityAsDynamics: readBoolean(value['velocityAsDynamics']),
    rangeFromBar: readBar(value['rangeFromBar']),
    rangeToBar: readBar(value['rangeToBar']),
    repeatRange: readBoolean(value['repeatRange']),
    // `null` is a real answer here - off the route - so it has to survive a
    // reload; an id that no longer exists is not, and is dropped.
    ladderStepId:
      value['ladderStepId'] === null
        ? null
        : readId(value['ladderStepId'], known.ladderStepIds ?? []),
    // Bounded loosely: a streak starts again at every move, so whatever the
    // ladder can leave behind is well inside this.
    ladderStreak: readInteger(value['ladderStreak'], -9, 9),
    // A device that stored `never` had the click turned off. That is the
    // switch now, and what it comes back on as is the default.
    clickWhen: storedWhen === 'never' ? undefined : storedWhen,
    clickOn: readBoolean(value['clickOn']) ?? (storedWhen === 'never' ? false : undefined),
    metronomeTap: readMetronomeTap(value['metronomeTap']),
    matchToleranceMs: readNumber(value['matchToleranceMs'], 1, 60_000),
    // Bounded either way: the way in can only add delay, but a keyboard stamped
    // at the source can arrive fractionally ahead of when the page notices.
    inputLatencyMs: readInteger(value['inputLatencyMs'], -200, 800),
    pitchClassOnly: readBoolean(value['pitchClassOnly']),
    rhythmOnly: readBoolean(value['rhythmOnly']),
    previewSeconds: readInteger(value['previewSeconds'], 0, 30),
    // Three answers where there was one, and a visit that stored the one is
    // read as having meant it for all three: the reader who had turned the
    // marker off gets it off, and gets to say where they want it back.
    cursorWhileRunning: readBoolean(value['cursorWhileRunning']) ?? readBoolean(value['showCursor']),
    cursorWhileListening:
      readBoolean(value['cursorWhileListening']) ?? readBoolean(value['showCursor']),
    cursorAtRest: readBoolean(value['cursorAtRest']) ?? readBoolean(value['showCursor']),
    pagedScore: readBoolean(value['pagedScore']),
    theme: readTheme(value['theme']),
    darkSystemTheme: readDarkSystemTheme(value['darkSystemTheme']),
    playedNotes: readPlayedNotes(value['playedNotes'], value['showPlayedNotes']),
    survival: readBoolean(value['survival']),
    playingAhead: value['playingAhead'] === 'moves-on' ? 'moves-on' : undefined,
    offerToSync: readBoolean(value['offerToSync']),
    yourName: readName(value['yourName']),
    readAheadSteps: readReadAhead(value['readAheadSteps'], value['fadePassedNotes']),
    zoom: readNumber(value['zoom'], 0.3, 3),
    immediateStart: readBoolean(value['immediateStart']),
    dimUnplayed: readBoolean(value['dimUnplayed']),
    pageTurns: readPageTurns(value['pageTurns'], value['previewNextPage']),
    rhythmRuler: readRuler(value['rhythmRuler']),
    whatOpens: readWhatOpens(value['whatOpens']),
    scoreOrder: readScoreOrder(value['scoreOrder']),
    playbackGoesOn: readPlaybackGoesOn(value['playbackGoesOn']),
    freePlayBpm: readNumber(value['freePlayBpm'], 20, 300),
    freePlayBeats: readFreeBeats(value['freePlayBeats']),
    traceTheStart: readBoolean(value['traceTheStart']),
    stopAtAMistake: readBoolean(value['stopAtAMistake']),
    clickSilences: readClickSilence(value['clickSilences']),
    countInRun: readCountIn(value['countInRun']),
    countInPlayback: readCountIn(value['countInPlayback']),
    rulerCursor: readBoolean(value['rulerCursor']),
    rulerStrength: readNumber(value['rulerStrength'], 0, 1),
    restEveryMinutes: readInteger(value['restEveryMinutes'], 0, 180),
    keysShown: readKeysShown(value['keysShown'], value['showKeyboard']),
    pedalFalls: readBoolean(value['pedalFalls']),
    sliderShown: readBoolean(value['sliderShown']),
    closingCursors: readBoolean(value['closingCursors']),
  } as PracticeSettings);
}

export function encodePracticeSettings(settings: PracticeSettings): Record<string, unknown> {
  return {
    presetId: settings.presetId,
    modeId: settings.modeId,
    rhythmProfileId: settings.rhythmProfileId,
    key: { fifths: settings.key.fifths, mode: settings.key.mode },
    timeSignature: settings.timeSignature.toString(),
    measures: settings.measures,
    tempoPercent: settings.tempoPercent,
    countInBars: settings.countInBars,
    clickPattern: settings.clickPattern,
    handStaff: settings.handStaff,
    hearTheOtherHand: settings.hearTheOtherHand,
    showRepeatNumbers: settings.showRepeatNumbers,
    rushingCounts: settings.rushingCounts,
    markWhileListening: settings.markWhileListening,
    showPlaybackNotes: settings.showPlaybackNotes,
    rollScrollPlayback: settings.rollScrollPlayback,
    rollHeadAtPercent: settings.rollHeadAtPercent,
    rollSounds: settings.rollSounds,
    drumsHeard: settings.drumsHeard,
    circleNamesTheChord: settings.circleNamesTheChord,
    circleShowsTheKeys: settings.circleShowsTheKeys,
    solfegeAsked: settings.solfegeAsked,
    velocityAsDynamics: settings.velocityAsDynamics,
    rangeFromBar: settings.rangeFromBar,
    rangeToBar: settings.rangeToBar,
    repeatRange: settings.repeatRange,
    ladderStepId: settings.ladderStepId,
    ladderStreak: settings.ladderStreak,
    clickWhen: settings.clickWhen,
    clickOn: settings.clickOn,
    metronomeTap: settings.metronomeTap,
    // `Infinity` has no JSON representation; the slider cannot reach it anyway.
    matchToleranceMs: Number.isFinite(settings.matchToleranceMs)
      ? settings.matchToleranceMs
      : undefined,
    inputLatencyMs: settings.inputLatencyMs,
    pitchClassOnly: settings.pitchClassOnly,
    rhythmOnly: settings.rhythmOnly,
    previewSeconds: settings.previewSeconds,
    cursorWhileRunning: settings.cursorWhileRunning,
    cursorWhileListening: settings.cursorWhileListening,
    cursorAtRest: settings.cursorAtRest,
    pagedScore: settings.pagedScore,
    theme: settings.theme,
    darkSystemTheme: settings.darkSystemTheme,
    playedNotes: settings.playedNotes,
    survival: settings.survival,
    playingAhead: settings.playingAhead,
    offerToSync: settings.offerToSync,
    yourName: settings.yourName,
    readAheadSteps: settings.readAheadSteps,
    zoom: settings.zoom,
    immediateStart: settings.immediateStart,
    dimUnplayed: settings.dimUnplayed,
    pageTurns: settings.pageTurns,
    rhythmRuler: settings.rhythmRuler,
    whatOpens: settings.whatOpens,
    scoreOrder: settings.scoreOrder,
    playbackGoesOn: settings.playbackGoesOn,
    freePlayBpm: settings.freePlayBpm,
    freePlayBeats: settings.freePlayBeats,
    traceTheStart: settings.traceTheStart,
    stopAtAMistake: settings.stopAtAMistake,
    clickSilences: settings.clickSilences,
    countInRun: settings.countInRun,
    countInPlayback: settings.countInPlayback,
    rulerCursor: settings.rulerCursor,
    rulerStrength: settings.rulerStrength,
    restEveryMinutes: settings.restEveryMinutes,
    keysShown: settings.keysShown,
    pedalFalls: settings.pedalFalls,
    sliderShown: settings.sliderShown,
    closingCursors: settings.closingCursors,
    clickNotesOf: settings.clickNotesOf,
  };
}

export function decodeAudioSettings(value: unknown): AudioSettings {
  if (!isRecord(value)) {
    return DEFAULT_AUDIO_SETTINGS;
  }
  const mode = value['sampleLoading'];
  return {
    metronomeVolume:
      readNumber(value['metronomeVolume'], 0, 1) ?? DEFAULT_AUDIO_SETTINGS.metronomeVolume,
    instrumentVolume:
      readNumber(value['instrumentVolume'], 0, 1) ?? DEFAULT_AUDIO_SETTINGS.instrumentVolume,
    playbackVolume:
      readNumber(value['playbackVolume'], 0, 1) ?? DEFAULT_AUDIO_SETTINGS.playbackVolume,
    sampleLoading: SAMPLE_LOADING_MODES.includes(mode as SampleLoading)
      ? (mode as SampleLoading)
      : DEFAULT_AUDIO_SETTINGS.sampleLoading,
    // `null` is the real answer for "no knob taught", so it has to survive a
    // reload rather than falling back to a default that means the same thing.
    volumeController: readInteger(value['volumeController'], 0, 127) ?? null,
    metronomeController: readInteger(value['metronomeController'], 0, 127) ?? null,
    audioFeedback: readBoolean(value['audioFeedback']) ?? DEFAULT_AUDIO_SETTINGS.audioFeedback,
    computerKeyboard:
      readBoolean(value['computerKeyboard']) ?? DEFAULT_AUDIO_SETTINGS.computerKeyboard,
  };
}

/**
 * Remembers what the reader chose last time, on this device.
 *
 * Writes the whole blob on every change: it is a few hundred bytes, and one
 * atomic value is far easier to reason about than a spread of keys that can
 * drift out of step with each other.
 */
export class SettingsRepository {
  private readonly store: ISettingsStore;
  private readonly known: KnownIds;
  private practice: Record<string, unknown> = {};
  private audio: AudioSettings = DEFAULT_AUDIO_SETTINGS;
  /** When a shared setting last changed; see {@link sharedSettings}. */
  private changedAtMs = 0;
  /** When this device last synced with the drive, or `null` where it never has. */
  private syncedAtMs: number | null = null;

  constructor(store: ISettingsStore, known: KnownIds) {
    this.store = store;
    this.known = known;
  }

  load(): RestoredSettings {
    const raw = this.store.read();
    const root = isRecord(raw) ? raw : {};

    const practice = decodePracticeSettings(root['practice'], this.known);
    this.audio = decodeAudioSettings(root['audio']);
    this.practice = isRecord(root['practice']) ? root['practice'] : {};
    const changed = root['changedAtMs'];
    this.changedAtMs = typeof changed === 'number' && Number.isFinite(changed) ? changed : 0;
    const synced = root['syncedAtMs'];
    this.syncedAtMs = typeof synced === 'number' && Number.isFinite(synced) ? synced : null;

    return { practice, audio: this.audio };
  }

  /**
   * Keeps the practice settings, and when a shared one last changed.
   *
   * Only when one *did* change: the settings are saved whenever anything
   * about them is told, which includes opening the page and a change of zoom,
   * and a device that merely opened would otherwise claim to hold the newest
   * word and overwrite a real change made elsewhere.
   */
  savePractice(settings: PracticeSettings, atMs: number): void {
    const next = encodePracticeSettings(settings);
    if (JSON.stringify(shared(next)) !== JSON.stringify(shared(this.practice))) {
      this.changedAtMs = atMs;
    }
    this.practice = next;
    this.flush();
  }

  /** When this device last synced with the drive, or `null` where it never has. */
  get lastSyncedAtMs(): number | null {
    return this.syncedAtMs;
  }

  rememberTheSync(atMs: number): void {
    this.syncedAtMs = atMs;
    this.flush();
  }

  /** What another device may share of the practice settings, and when it last changed. */
  sharedSettings(): SharedSettings {
    return { values: shared(this.practice), changedAtMs: this.changedAtMs };
  }

  /**
   * Takes another device's shared settings, keeping this device's own, and
   * gives back the whole of them as they now stand.
   *
   * With the other device's moment rather than now: taking a word is not
   * saying one, and a device that had only caught up would otherwise be the
   * newest, and win against a change made elsewhere before it caught up.
   */
  adoptSettings(theirs: SharedSettings): Partial<PracticeSettings> {
    const own = Object.fromEntries(
      Object.entries(this.practice).filter(([key]) => SETTINGS_KEPT_ON_THE_DEVICE.includes(key)),
    );
    this.practice = { ...shared(theirs.values), ...own };
    this.changedAtMs = theirs.changedAtMs;
    this.flush();
    return decodePracticeSettings(this.practice, this.known);
  }

  saveAudio(audio: AudioSettings): void {
    this.audio = audio;
    this.flush();
  }

  get currentAudio(): AudioSettings {
    return this.audio;
  }

  private flush(): void {
    this.store.write({
      version: STORAGE_VERSION,
      practice: this.practice,
      audio: this.audio,
      changedAtMs: this.changedAtMs,
      syncedAtMs: this.syncedAtMs,
    });
  }
}
