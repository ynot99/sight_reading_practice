import type { PlayingAhead } from './session/PracticeContext.js';
import type { KeySignature } from '../domain/model/KeySignature.js';
import type { TimeSignature } from '../domain/model/TimeSignature.js';
import type { ScoreOrder, WhatOpens } from './ScoreLibrary.js';
import type { PlaybackGoesOn } from './PiecesInTurn.js';
import type { PageTurns } from './ports/IScoreRenderer.js';
import type { BeatSound, ChosenClickWhen, ClickNotesOf, ClickPattern, ClickSilence, CountInWhen } from './ports/IMetronome.js';
import type { RulerDivision } from './rhythmRuler.js';
import type { ExercisePreset } from '../domain/generation/ExercisePresetRegistry.js';

/**
 * When the marks of what was played are on the page.
 *
 * There was a fourth, a wrong mark shown only while its key was down, for
 * the red that silted up over a step being hunted through. A wrong try is
 * now drawn pale until its beat is played (see `settlePlayed`), which
 * answers the same trouble without a second way of answering it.
 */
export const PLAYED_NOTE_DISPLAYS = ['live', 'at-end', 'hidden'] as const;

export type PlayedNoteDisplay = (typeof PLAYED_NOTE_DISPLAYS)[number];

/**
 * The colours the page is in: the system's, whichever it is at the time, or
 * one of three whatever the system says. `light-dark-dialogs` is a white
 * page under a dark interface - the music as printed, and nothing around it
 * glaring.
 */
export const THEMES = ['system', 'light', 'light-dark-dialogs', 'dark'] as const;

export type Theme = (typeof THEMES)[number];

/**
 * What System becomes while the system is dark; while it is light, System is
 * Light. Only the themes with dark dialogs, since those are what a dark
 * system asks for.
 */
export const DARK_SYSTEM_THEMES = ['dark', 'light-dark-dialogs'] as const;

export type DarkSystemTheme = (typeof DARK_SYSTEM_THEMES)[number];

/**
 * What stands over the music while it is played back or a run is shown
 * again, in the order the button goes round them: the notes falling onto the
 * keyboard, the keyboard alone, or nothing but the page.
 */
export const KEYS_SHOWN = ['falling-notes', 'keys', 'none'] as const;

export type KeysShown = (typeof KEYS_SHOWN)[number];

/**
 * What a tap on the metronome's button does; holding it does the other.
 *
 * Opening its sheet is the answer that can be found, a hold being invisible
 * on a button. A reader who has set the click once and only ever turns it off
 * and on can have that on the tap instead.
 */
export const METRONOME_TAPS = ['opens-its-sheet', 'turns-it-off-and-on'] as const;

export type MetronomeTap = (typeof METRONOME_TAPS)[number];

/** Everything the user can dial in before pressing start. */
export interface PracticeSettings {
  readonly presetId: string;
  readonly modeId: string;
  /**
   * Rhythmic level, chosen independently of the preset.
   *
   * Material and rhythm are separate axes: any preset combines with any
   * profile, so adding sixteenths does not mean duplicating the whole ladder.
   */
  readonly rhythmProfileId: string;
  readonly key: KeySignature;
  readonly timeSignature: TimeSignature;
  readonly measures: number;
  /**
   * How fast the run goes against the tempo the music itself declares.
   *
   * A percentage and not a number of beats, because it is the reader's
   * choice and the beats are the material's. Stored this way for the same
   * reason: a bpm outlives the piece it was set against, so a tempo chosen
   * for a slow score came back on the next visit as "140%" of generated
   * material nobody had chosen it for. A percentage means the same thing
   * whatever is on the stand.
   */
  readonly tempoPercent: number;
  /** Bars of click before the first note. */
  readonly countInBars: number;
  /** Which clicks are left out, so the reader has to supply them. */
  readonly clickSilences: ClickSilence;
  /**
   * Whether a run counts in every time it goes round, or only the first.
   *
   * `never` is said with the bars rather than here: nought bars is no
   * count-in, and two answers for one thing would let them disagree.
   */
  readonly countInRun: CountInWhen;
  /** And the same question of a playback, which has never had one at all. */
  readonly countInPlayback: CountInWhen;
  /**
   * How much of the pulse is sounded.
   *
   * A practice setting in its own right, not just comfort: clicking only on
   * the downbeat makes the reader keep the pulse inside the bar rather than
   * leaning on it.
   */
  readonly clickPattern: ClickPattern;
  /** Whose notes a click on the notes is for: see `CLICK_NOTES_OF`. */
  readonly clickNotesOf: ClickNotesOf;
  /**
   * Staff to practise and to hear, or `null` for both hands.
   *
   * One setting for reading and for listening, because they are the same
   * question asked twice: which hand am I working on.
   */
  readonly handStaff: number | null;
  /**
   * Sound the hand the reader is not reading, as the music reaches it.
   *
   * Practising one hand against silence is practising something the piece
   * never asks for: the part only means what it means against the other one.
   * Off by default, because an accompaniment nobody asked for is a surprise
   * in the middle of a run.
   */
  readonly hearTheOtherHand: boolean;
  /**
   * Whether beating the hand the reader is hearing counts against them.
   *
   * His: late is allowed and early is not. A waiting mode stands still until
   * the notes arrive, so nothing there can be late - but the accompaniment
   * placed against the reader's last press does not stand still, and a press
   * that lands before the music reached it is a reader going past the thing
   * they asked to play with. Inert without that other hand, where there is
   * nothing to be early against.
   */
  readonly rushingCounts: boolean;
  /**
   * Whether playing along with a performance is marked on the page.
   *
   * His: he plays along with the playback and wants to see whether he is
   * landing on the right notes. Off by default, because a performance is also
   * how a piece is *listened* to, and a page filling with red while nobody is
   * being judged would be the program marking a reader who never asked to be.
   */
  readonly markWhileListening: boolean;
  /**
   * Whether the notes a performance is sounding are lit as it passes them.
   *
   * A different question from marking what the reader plays, and his own: one
   * says "check yourself", the other says "watch where the music is". The
   * marker already says which beat, and this says which notes of it - which
   * is the part a dense texture hides.
   */
  readonly showPlaybackNotes: boolean;
  /**
   * Whether the picture of a run scrolls past a standing cursor as it plays.
   *
   * His: "зробити курсор sticked на саме ліво, та скролиться не тільки курсор,
   * а й саме вікно разом із курсором щоб це було плавно, та буде це як падаючі
   * ноти." The other way round is the same two things moving - the head walks
   * the grid and the grid is nudged along when the head nears its edge - and
   * at speed the nudges are what the eye follows instead of the music.
   */
  readonly rollScrollPlayback: boolean;
  /**
   * How far into the picture that cursor stands, as a percentage of the width
   * the music is drawn in: nought against the keys, fifty in the middle.
   *
   * His, asked of the same cursor: "додати відсотки на якому offset має
   * знаходитись цей курсор". No further than the middle, because while the
   * music plays it is the part still to come that is being looked at.
   */
  readonly rollHeadAtPercent: number;
  /**
   * Whether what is done to the notes of a drawing is heard as it is done: a
   * key pressed on the strip or a row tapped, a note dragged or written, a
   * chord tapped or pointed at. A playback is heard either way.
   */
  readonly rollSounds: boolean;
  /**
   * Whether a sketch's drums are heard as it plays: the track the writer
   * keeps to feel the music by, silenced where it is in the way.
   */
  readonly drumsHeard: boolean;
  /**
   * Whether the chord sounding is named: in the middle of the circle of
   * fifths, with its numeral, and at the top of the screen over free play -
   * worth seeing at times, and a distraction at others. One question asked in
   * two places. The slice of the chord is lit either way.
   */
  readonly circleNamesTheChord: boolean;
  /** Whether the octave of keys under the circle of fifths shows the chord sounding, or is hidden. */
  readonly circleShowsTheKeys: boolean;
  /**
   * What the Solfege list was last asked for, each choice by its name -
   * `complex-key`, `intervals-which` - so the list opens as it was left
   * rather than at its first choices after every reload. Read back only
   * where the list still offers the choice.
   */
  readonly solfegeAsked: Readonly<Record<string, string>>;
  /**
   * Whether how hard the chosen notes of a sketch are struck is set by the
   * marks a score writes - pp to ff - rather than by a slider of 127 steps:
   * the one is how a writer thinks of it, the other how a file keeps it.
   */
  readonly velocityAsDynamics: boolean;
  /**
   * Bars to practise, one-based and inclusive, or `null` for the whole thing.
   *
   * Counted in *playing order* rather than by the number printed on the page,
   * and the two are different the moment a piece repeats: a repeat is written
   * out, so the page says "5" twice and the sixth bar played is the second
   * of them. Held to the printed number, a passage could not say which of the
   * two it meant - and, converted back by subtracting the first bar's number,
   * it landed as many bars early as the piece had re-read. Measured on City
   * of Tears: a hold on the thirty-eighth bar put the marker on the
   * thirty-second, six being exactly the bars read twice before it.
   *
   * What the reader sees printed is `barNumber`, and the page carries both -
   * the writer's number, and this one beside it where they part company.
   */
  readonly rangeFromBar: number | null;
  readonly rangeToBar: number | null;
  /** Start the passage again as soon as it ends. */
  readonly repeatRange: boolean;
  /**
   * Which rung of the practice ladder is being read, or `null` for none.
   *
   * `null` is not "no level" but *off the route*: the axes were set by hand,
   * and nothing should move them afterwards. Setting any of the four fields a
   * rung governs steps off it, which is why leaving is never a decision the
   * reader has to make separately.
   */
  readonly ladderStepId: string | null;
  /**
   * How the readings at this rung have gone so far: the number of clean ones
   * in a row, or minus the number that came apart in a row, or 0.
   *
   * A setting rather than the controller's own memory, so it is kept with the
   * rung it belongs to. Kept only in memory, it was lost to a reload, and the
   * reader who had one clean reading behind them started again from nothing.
   */
  readonly ladderStreak: number;
  /**
   * How much of the run the click sits out.
   *
   * Its own axis rather than a fifth {@link ClickPattern}: the pattern says
   * what a click marks and applies to the count-in as well, so "only the
   * count-in" cannot be one of its values without leaving the count-in's own
   * pattern unsaid.
   */
  readonly clickWhen: ChosenClickWhen;
  /**
   * Whether the click sounds at all.
   *
   * The metronome's button turns it off and on; `clickWhen` keeps what was
   * chosen for while it is on, so a click turned off for one run comes back
   * as it was set.
   */
  readonly clickOn: boolean;
  /** What a tap on the metronome's button does: see `METRONOME_TAPS`. */
  readonly metronomeTap: MetronomeTap;
  readonly matchToleranceMs: number;
  /**
   * How long a press takes to reach the page, in milliseconds.
   *
   * Taken off every timestamp before it is judged. A key struck on the beat is
   * not heard about on the beat - the keyboard scans, the link carries it, the
   * tablet wakes - and without this the reader who plays perfectly reads
   * "late" on every note with no way to tell their own habit from the path
   * their notes travelled.
   */
  readonly inputLatencyMs: number;
  /**
   * What a press belonging to a later beat means, where the music waits.
   *
   * His, and he asked for both answers: some readers press the next note to
   * get to it, and some are learning not to press early at all. Where nothing
   * keeps time but the reader, that difference is the whole of what the mode
   * is teaching, so it is theirs to say.
   */
  readonly playingAhead: PlayingAhead;
  readonly pitchClassOnly: boolean;
  /**
   * Judge the timing and not the notes.
   *
   * Reading a rhythm before playing it is standard practice, and it is the
   * half beginners drop first. Composes with either mode rather than being
   * one of its own, since nothing about *when the cursor moves* changes.
   */
  readonly rhythmOnly: boolean;
  /**
   * Whether a Sync button stands by the clock while this device has something
   * the drive has not had. His, and his to turn on.
   */
  readonly offerToSync: boolean;
  /**
   * The writer's name, said to be who wrote a sketch begun here; empty where
   * none is given.
   */
  readonly yourName: string;
  /**
   * Seconds to look at the music before it begins. `0` is off.
   *
   * Real sight-reading starts with a scan - key, metre, range, where the hard
   * bar is - and the habit transfers to any page. Nothing here enforces it
   * today: the score is on screen and the reader may study it for an hour or
   * press Start immediately. A phase that ends on its own is what makes the
   * look deliberate.
   */
  readonly previewSeconds: number;
  /**
   * Whether the marker is drawn, asked three times over.
   *
   * One flag could not hold this. A reader may want no marker at all while
   * *they* are playing - it is a crutch, and reading without it is the point
   * - and still want one while the machine plays the passage back, where
   * following along is most of the value. And a third answer for when
   * nothing is happening at all, which is how they see where they stopped.
   * The three are independent because the reader's reasons for them are.
   */
  readonly cursorWhileRunning: boolean;
  readonly cursorWhileListening: boolean;
  readonly cursorAtRest: boolean;
  /**
   * Whether the score is read by turning pages instead of by scrolling.
   *
   * The engraver lays a piece out as one tall column. That is right for
   * playing through with the cursor creeping upwards, and wrong for looking
   * through a piece before playing it, which is turning a page, reading it,
   * and turning the next.
   */
  readonly pagedScore: boolean;
  /**
   * The colours of the page and the music on it.
   *
   * Kept on the device: a desk lit at night and a tablet by a window ask for
   * different answers from the same reader.
   */
  readonly theme: Theme;
  /** What System becomes while the system is dark; see `DARK_SYSTEM_THEMES`. */
  readonly darkSystemTheme: DarkSystemTheme;
  /**
   * Whether a repeated bar says what the writer called it.
   *
   * His: knowing that a bar is being read a second time is worth having, and
   * worth being able to put away. What this hides is the writer's own number
   * and the turning arrow beside it - never the number in the corner, which
   * says where in the *playing* this bar is and is what the marker, the
   * report and the passage all count by.
   */
  readonly showRepeatNumbers: boolean;
  /**
   * When the marks for what you played appear.
   *
   * One axis rather than a switch plus a switch: "draw them" and "draw them
   * now" are the same question at different moments, and two controls would
   * let a reader ask for marks that are hidden.
   *
   * - `live` draws each press as it lands. Immediate, and busy.
   * - `at-end` keeps them back until the run finishes, so the page you are
   *   reading stays the page the engraver drew. Reading is the task; a mark
   *   appearing under your eyes as you play is an answer to a question you
   *   have already answered.
   * - `hidden` never draws them at all.
   */
  readonly playedNotes: PlayedNoteDisplay;
  /**
   * A bar that drains while the music runs and fills when you get it right.
   *
   * Not a way of grading sight-reading: coming apart on a page never seen
   * before is the material working, not the reader failing. This is for music
   * already known, where the question is whether it holds together at tempo.
   * It needs a pulse to drain against, so it says nothing in Wait mode -
   * where the music waits for the reader, there is nothing to survive.
   */
  readonly survival: boolean;
  /**
   * End the run at the first wrong note.
   *
   * His line 112, and his reason for it: counting a rhythm is worth nothing
   * if a slip can be played over, so the run stops and has to be started
   * again on purpose. Which is also why it does not restart itself - a run
   * that began again by itself would be one nobody had decided to make.
   *
   * The marker goes back where a stopped run always puts it: the beginning
   * of the passage being practised, not the top of the piece.
   */
  readonly stopAtAMistake: boolean;
  /**
   * Where the veil sits relative to the cursor, in steps, or `null` for none.
   *
   * One axis, because dimming what is behind and hiding what is under your
   * fingers are the same act at different distances - only the distance says
   * whether the page is being tidied or the reader is being made to look
   * ahead.
   *
   * - `0` dims a step once it is done with. Declutter; nothing is demanded.
   * - `1` takes the step you are on, so it must already have been read.
   * - `2` takes the one after it as well.
   */
  readonly readAheadSteps: number | null;
  /** Note size on the page, as a multiplier. */
  readonly zoom: number;
  /**
   * Start the run by playing its first chord, rather than by pressing Start.
   *
   * The keyboard is listened to while nothing is running, and the moment the
   * opening the page asks for has been played the run begins - with no
   * count-in, since the reader has just set the tempo themselves by playing
   * it. Their hands are already on the keys; reaching for the tablet to
   * begin, and reaching back, is most of what starting costs.
   */
  readonly immediateStart: boolean;
  /**
   * Dim the music this run will not ask for.
   *
   * The hand that is not being read, and the bars outside the chosen
   * passage. Both are still worth having on the page - the neighbours say
   * what the passage is a passage *of*, and the other hand says what this one
   * is playing against - so they are dimmed rather than taken away, and less
   * than a note already played, which goes altogether.
   */
  readonly dimUnplayed: boolean;
  /**
   * How the pages are turned, where the score is read as pages at all.
   *
   * One question with three answers rather than a switch beside a behaviour
   * nobody could turn off: `preview` turns the page as the music leaves it
   * and shows the top of the next one while the last system is being played;
   * `automatic` turns it and shows nothing; `manual` leaves it to the reader,
   * which is for a piece already learned, where looking up to find the page
   * has turned itself is worse than not looking up at all.
   */
  readonly pageTurns: PageTurns;
  /** How finely the beat is ruled through the bars, or `off`. */
  readonly rhythmRuler: RulerDivision;
  /**
   * What is on the stand when the page opens.
   *
   * Kept here with the rest of what the reader has chosen, although nothing
   * in this controller acts on it: the page reads it once, on the way in, and
   * a second store for one preference would be a second thing to back up and
   * restore.
   */
  readonly whatOpens: WhatOpens;
  /**
   * The order the shelf of kept scores is read in.
   *
   * Here for the reason `whatOpens` above it is: nothing in this controller
   * acts on it, the page reads it, and a second store for one preference would
   * be a second thing to back up and restore. His: "цей фільтр має
   * запамятовуватись".
   */
  readonly scoreOrder: ScoreOrder;
  /**
   * What a playback goes on to once its piece has been played: see
   * `PLAYBACK_GOES_ON`. The page opens the next piece; what this controller
   * does with it is not go round the one being played - see
   * `playbackRepeats`.
   */
  readonly playbackGoesOn: PlaybackGoesOn;
  /**
   * How fast the click goes in free play, in beats a minute.
   *
   * Its own number and not the piece's: there is no music being read in free
   * play to take a tempo from, and the piece's tempo at the reader's share of
   * it is an answer to how fast to read that piece.
   */
  readonly freePlayBpm: number;
  /**
   * The bar the click beats in free play, a beat at a time: how many beats,
   * and which are marked, plain or left out. Three is a bar of three; six
   * with the first and fourth marked is a bar of six eight.
   */
  readonly freePlayBeats: readonly BeatSound[];
  /**
   * Print, in the console, how long each stage of starting took.
   *
   * For finding what makes a long score slow to begin; see `timeTheStart`.
   * Here with the rest of what the reader has chosen, for the reason the two
   * above are: nothing in this controller acts on it, and a second store for
   * one preference would be a second thing to back up and restore.
   */
  readonly traceTheStart: boolean;
  /**
   * Run a marker along the ruler, beat by beat.
   *
   * Not the same thing as the marker on the notes. Under a held note that one
   * stands still while the beats go on passing, and the gap between the two
   * is exactly where a reader loses count.
   */
  readonly rulerCursor: boolean;
  /**
   * How strongly the ruler is drawn, from nothing at all to full.
   *
   * A display decision and nothing else: at nought the lines are invisible
   * and the bars are still spaced by time, which is a page some readers will
   * want - the evenness is what makes the rhythm legible, and the lines only
   * say where the beats are on it.
   */
  readonly rulerStrength: number;
  /**
   * How long to play before being reminded to rest, in minutes; `0` for never.
   *
   * The reminder is the reader's own idea and their own note about it says
   * the important half: never in the middle of playing. So this settles when
   * a rest falls *due*, and nothing else - when it is actually said is a
   * question about what is happening, not about the clock.
   */
  readonly restEveryMinutes: number;
  /**
   * What stands over the page while a run is shown again or the music is
   * played back: see `KEYS_SHOWN`.
   *
   * One setting for both, kept between visits: the button on the bar says
   * the same thing whichever of the two is going. One answer of three rather
   * than two switches, because the notes fall onto the keys and have nothing
   * to fall onto without them.
   */
  readonly keysShown: KeysShown;
  /**
   * Whether the pedal falls onto its mark with the notes.
   *
   * Asked on the mark itself and nowhere else: it is a question about what
   * stands over that one mark, and answered there it is answered where the
   * reader is looking when they want it gone.
   */
  readonly pedalFalls: boolean;
  /**
   * Whether the slider through a take or a run shown again stands under the
   * keys. Asked under the pedal's mark, beside the keys it is under.
   */
  readonly sliderShown: boolean;
  /**
   * Two cursors closing on each note the reader owes, meeting on it as its
   * beat falls: see `notesClosingBetween`. A square of Modes.
   */
  readonly closingCursors: boolean;
}

/** The settings of a reader who has chosen none: the preset's own, and what the program does unasked. */
export function theSettingsToBeginWith(preset: ExercisePreset, modeId: string): PracticeSettings {
  return {
    presetId: preset.id,
    modeId,
    rhythmProfileId: preset.defaults.rhythmProfileId,
    key: preset.defaults.key,
    timeSignature: preset.defaults.timeSignature,
    measures: preset.defaults.measures,
    tempoPercent: 100,
    countInBars: 1,
    // Every time round, which is what a run has always done: each lap of a
    // repeat is a new run, and each one counted itself in.
    clickSilences: 'nothing',
    countInRun: 'every',
    // And a playback has never had one.
    countInPlayback: 'never',
    clickPattern: 'pulse',
    clickNotesOf: 'my-hand',
    handStaff: null,
    hearTheOtherHand: false,
    markWhileListening: false,
    rushingCounts: true,
    showPlaybackNotes: false,
    rollScrollPlayback: false,
    // A finger's width of what has just been played still behind it: a head
    // hard against the keys reads as a drawing that has been cut off rather
    // than one that is moving.
    rollHeadAtPercent: 15,
    rollSounds: true,
    drumsHeard: true,
    circleNamesTheChord: true,
    circleShowsTheKeys: true,
    solfegeAsked: {},
    velocityAsDynamics: false,
    rangeFromBar: null,
    rangeToBar: null,
    repeatRange: false,
    ladderStepId: null,
    ladderStreak: 0,
    clickWhen: 'always',
    clickOn: true,
    metronomeTap: 'opens-its-sheet',
    matchToleranceMs: 250,
    inputLatencyMs: 0,
    playingAhead: 'a-mistake',
    pitchClassOnly: false,
    rhythmOnly: false,
    offerToSync: false,
    yourName: '',
    previewSeconds: 0,
    cursorWhileRunning: true,
    cursorWhileListening: true,
    cursorAtRest: true,
    pagedScore: true,
    theme: 'system',
    darkSystemTheme: 'dark',
    showRepeatNumbers: true,
    playedNotes: 'live',
    survival: false,
    stopAtAMistake: false,
    readAheadSteps: null,
    zoom: 0.85,
    immediateStart: false,
    dimUnplayed: true,
    pageTurns: 'preview',
    rhythmRuler: 'off',
    // A new exercise, which is what opening this has always done.
    whatOpens: 'generated',
    // The order the shelf has always been in.
    scoreOrder: 'recent',
    // The piece and no further, as a playback has always been.
    playbackGoesOn: 'this',
    freePlayBpm: 100,
    freePlayBeats: ['accent', 'beat', 'beat', 'beat'],
    traceTheStart: false,
    rulerCursor: false,
    rulerStrength: 1,
    restEveryMinutes: 30,
    keysShown: 'falling-notes',
    pedalFalls: true,
    sliderShown: true,
    closingCursors: false,
  };
}
