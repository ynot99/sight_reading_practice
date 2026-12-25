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
import { RULER_DIVISIONS, type RulerDivision } from '../application/rhythmRuler.js';
import { WHAT_OPENS, type WhatOpens } from '../application/ScoreLibrary.js';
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
import { fillSelect } from './dom.js';
import { traceTheStart } from '../shared/timeTheStart.js';
import { CLICK_LABELS, CLICK_WHEN_LABELS } from './clickInWords.js';
import { SAMPLE_LOADING_HINTS } from './soundInWords.js';
import type { AppView } from './AppView.js';

/** How often a rest may be asked for, and what to call each answer. */
const REST_INTERVALS: readonly { readonly value: string; readonly label: string }[] = [
  { value: '20', label: 'Every 20 minutes' },
  { value: '30', label: 'Every 30 minutes' },
  { value: '45', label: 'Every 45 minutes' },
  { value: '60', label: 'Every 60 minutes' },
  { value: '0', label: 'Never' },
];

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
 * What the controls of the settings ask of the view: the runtime, whose
 * settings they are, their elements, the page written again where a setting
 * changes what is on it, and everything said again once one has changed.
 */
export type TheViewOfTheControls = Pick<
  AppView,
  | 'doc'
  | 'driveSyncing'
  | 'el'
  | 'listen'
  | 'metronomeOnThePage'
  | 'reload'
  | 'runtime'
  | 'scorePage'
  | 'syncControlsFromSettings'
>;

/**
 * The controls that are each one setting and nothing more: the lists filled
 * with what may be chosen, each control saying what its setting is, and each
 * listened to - what an exercise is made of, how the click keeps time, and
 * what the page shows. A setting with more to it than its control - the pace,
 * the sound, the modes - is with the area it belongs to.
 *
 * Nothing is kept here: the settings are the controller's.
 */
export class ControlsOfTheSettings {
  private readonly host: TheViewOfTheControls;

  constructor(host: TheViewOfTheControls) {
    this.host = host;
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
    const opened = this.host.runtime.controller.openedExercise;
    const kept = this.host.runtime.scores.list().find((score) => score.title === opened?.title);
    if (kept === undefined) {
      return;
    }
    await this.host.runtime.scores.keepTheClick(kept.id, pattern, Date.now());
  }

  populateSelects(): void {
    fillSelect(
      this.host.el.preset,
      this.host.runtime.presets.list().map((preset) => ({ value: preset.id, label: preset.label })),
      this.host.runtime.controller.settings.presetId,
    );
    fillSelect(
      this.host.el.rhythm,
      this.host.runtime.rhythms
        .list()
        .map((profile) => ({ value: profile.id, label: profile.label })),
      this.host.runtime.controller.settings.rhythmProfileId,
    );
    fillSelect(
      this.host.el.click,
      CLICK_PATTERNS.map((pattern) => ({ value: pattern, label: CLICK_LABELS[pattern] })),
      this.host.runtime.controller.settings.clickPattern,
    );
    fillSelect(
      this.host.el.clickNotes,
      CLICK_NOTES_OF.map((whose) => ({ value: whose, label: CLICK_NOTES_LABELS[whose] })),
      this.host.runtime.controller.settings.clickNotesOf,
    );
    fillSelect(
      this.host.el.dropout,
      CLICK_WHEN_CHOICES.map((choice) => ({ value: choice, label: CLICK_WHEN_LABELS[choice] })),
      this.host.runtime.controller.settings.clickWhen,
    );
    fillSelect(
      this.host.el.rhythmRuler,
      RULER_DIVISIONS.map((choice) => ({ value: choice, label: RULER_LABELS[choice] })),
      this.host.runtime.controller.settings.rhythmRuler,
    );
    // "Never" belongs to the length rather than to the when: nought bars is
    // no count-in, and two answers for one thing would let them disagree.
    fillSelect(
      this.host.el.clickSilences,
      CLICK_SILENCES.map((choice) => ({ value: choice, label: CLICK_SILENCE_LABELS[choice] })),
      this.host.runtime.controller.settings.clickSilences,
    );
    fillSelect(
      this.host.el.countInRun,
      (['once', 'every'] as const).map((choice) => ({
        value: choice,
        label: COUNT_IN_RUN_LABELS[choice],
      })),
      this.host.runtime.controller.settings.countInRun,
    );
    fillSelect(
      this.host.el.countInPlayback,
      COUNT_IN_WHEN.map((choice) => ({ value: choice, label: COUNT_IN_RUN_LABELS[choice] })),
      this.host.runtime.controller.settings.countInPlayback,
    );
    fillSelect(
      this.host.el.pageTurns,
      PAGE_TURNS.map((choice) => ({ value: choice, label: PAGE_TURN_LABELS[choice] })),
      this.host.runtime.controller.settings.pageTurns,
    );
    fillSelect(
      this.host.el.whatOpens,
      WHAT_OPENS.map((choice) => ({ value: choice, label: OPENING_LABELS[choice] })),
      this.host.runtime.controller.settings.whatOpens,
    );
    fillSelect(
      this.host.el.metronomeTap,
      METRONOME_TAPS.map((choice) => ({ value: choice, label: METRONOME_TAP_LABELS[choice] })),
      this.host.runtime.controller.settings.metronomeTap,
    );
    for (const select of [this.host.el.restEvery, this.host.el.restEverySettings]) {
      fillSelect(
        select,
        REST_INTERVALS.map((choice) => ({ ...choice })),
        String(this.host.runtime.controller.settings.restEveryMinutes),
      );
    }
    fillSelect(
      this.host.el.theme,
      THEMES.map((choice) => ({ value: choice, label: THEME_LABELS[choice] })),
      this.host.runtime.controller.settings.theme,
    );
    fillSelect(
      this.host.el.darkSystemTheme,
      DARK_SYSTEM_THEMES.map((choice) => ({ value: choice, label: THEME_LABELS[choice] })),
      this.host.runtime.controller.settings.darkSystemTheme,
    );
    fillSelect(
      this.host.el.showPlayed,
      PLAYED_NOTE_DISPLAYS.map((choice) => ({ value: choice, label: PLAYED_NOTE_LABELS[choice] })),
      this.host.runtime.controller.settings.playedNotes,
    );
    fillSelect(
      this.host.el.readAhead,
      READ_AHEAD_CHOICES.map((choice) => ({ value: choice.value, label: choice.label })),
      readAheadValue(this.host.runtime.controller.settings.readAheadSteps),
    );
    fillSelect(
      this.host.el.key,
      COMMON_KEYS.map((key) => ({ value: keyValue(key), label: key.name })),
      keyValue(this.host.runtime.controller.settings.key),
    );
    fillSelect(
      this.host.el.timeSignature,
      TIME_SIGNATURES.map((value) => ({ value, label: value })),
      this.host.runtime.controller.settings.timeSignature.toString(),
    );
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
      : this.host.runtime.controller.settings.measures;

    this.host.el.measures.value = String(bounded);
    this.host.el.measuresValue.value = String(bounded);

    if (bounded === this.host.runtime.controller.settings.measures) {
      return;
    }
    this.host.runtime.controller.updateSettings({ measures: bounded });
    void this.host.reload(true);
  }

  /** Says on each control what its setting is, and under it what that means. */
  sayWhatTheyAre(): void {
    const settings = this.host.runtime.controller.settings;
    this.host.el.preset.value = settings.presetId;
    this.host.el.rhythm.value = settings.rhythmProfileId;
    this.host.el.key.value = keyValue(settings.key);
    this.host.el.timeSignature.value = settings.timeSignature.toString();
    // After the settings' own key, which a rung that draws does not use.
    const draws = this.host.runtime.controller.ladderStep?.draws;
    offerTheDraw(
      this.host.el.preset,
      draws?.materials === undefined
        ? null
        : drawnFrom(
            draws.materials.map((id) => this.host.runtime.presets.get(id).label),
            'materials',
          ),
    );
    offerTheDraw(
      this.host.el.key,
      draws?.keys === undefined ? null : drawnFrom(draws.keys.map((key) => key.name), 'keys'),
    );
    offerTheDraw(
      this.host.el.timeSignature,
      draws?.times === undefined ? null : drawnFrom(draws.times.map(String), 'metres'),
    );
    this.host.el.measures.value = String(settings.measures);
    this.host.el.measuresValue.value = String(settings.measures);
    this.host.el.tempo.value = String(this.host.runtime.controller.tempoBpm);
    this.host.el.tempoValue.value = String(this.host.runtime.controller.tempoBpm);
    this.host.el.click.value = settings.clickPattern;
    this.host.el.clickDescription.textContent = CLICK_DESCRIPTIONS[settings.clickPattern];
    // Shown, not dimmed: it is a question about the notes and nothing else.
    this.host.el.clickNotesGroup.hidden = settings.clickPattern !== 'notes';
    this.host.el.clickNotes.value = settings.clickNotesOf;
    this.host.el.dropout.value = settings.clickWhen;
    this.describeDropout();
    this.host.el.preview.value = String(settings.previewSeconds);
    this.host.el.previewValue.value = String(settings.previewSeconds);
    this.host.el.countIn.value = String(settings.countInBars);
    this.host.el.countInValue.value = String(settings.countInBars);
    this.host.el.tolerance.value = String(settings.matchToleranceMs);
    this.host.el.toleranceValue.value = String(settings.matchToleranceMs);
    this.host.el.latency.value = String(settings.inputLatencyMs);
    this.host.el.zoom.value = String(Math.round(settings.zoom * 100));
    this.host.el.zoomValue.value = this.host.el.zoom.value;
    this.host.el.showPlayed.value = settings.playedNotes;
    this.host.el.theme.value = settings.theme;
    this.host.el.darkSystemTheme.value = settings.darkSystemTheme;
    // Said on the root, where the stylesheet's tokens are, and said as they
    // are: which of them the system's theme makes of System is the
    // stylesheet's to ask the system, so a change of it needs nobody here.
    this.host.doc.documentElement.dataset['theme'] = settings.theme;
    this.host.doc.documentElement.dataset['darkSystem'] = settings.darkSystemTheme;
    this.host.el.showPlayedDescription.textContent = PLAYED_NOTE_DESCRIPTIONS[settings.playedNotes];
    this.host.el.readAhead.value = readAheadValue(settings.readAheadSteps);
    this.host.el.readAheadDescription.textContent =
      READ_AHEAD_DESCRIPTIONS[this.host.el.readAhead.value] ?? '';
    this.host.el.cursorListening.checked = settings.cursorWhileListening;
    this.host.el.cursorRest.checked = settings.cursorAtRest;
    this.host.el.pagedScore.checked = settings.pagedScore;
    this.host.el.repeatNumbers.checked = settings.showRepeatNumbers;
    // The switch as well as the box, and from here: this is where every setting
    // reaches the page, so a reader who left it on finds it on the next visit
    // without having touched it.
    this.host.el.traceTheStart.checked = settings.traceTheStart;
    traceTheStart(settings.traceTheStart);
    // Said on the page rather than drawn again: the marks belong to the
    // engraving and outlive a setting being changed, so what changes is
    // whether they are shown - no re-engraving for a checkbox.
    this.host.doc.body.dataset['repeats'] = settings.showRepeatNumbers ? 'shown' : 'hidden';
    this.host.runtime.renderer.setPaged(settings.pagedScore);
    this.host.el.pitchClass.checked = settings.pitchClassOnly;
    this.host.el.playingAhead.value = settings.playingAhead;
    this.host.el.offerToSync.checked = settings.offerToSync;
    this.host.el.yourName.value = settings.yourName;
    this.host.el.immediateStart.checked = settings.immediateStart;
    this.host.el.dimUnplayed.checked = settings.dimUnplayed;
    this.host.el.clickSilences.value = settings.clickSilences;
    this.host.el.clickSilencesDescription.textContent =
      CLICK_SILENCE_DESCRIPTIONS[settings.clickSilences];
    this.host.el.countInRun.value = settings.countInRun;
    this.host.el.countInPlayback.value = settings.countInPlayback;
    this.host.el.countInPlaybackDescription.textContent =
      COUNT_IN_PLAYBACK_DESCRIPTIONS[settings.countInPlayback];
    this.host.el.pageTurns.value = settings.pageTurns;
    this.host.el.pageTurnsDescription.textContent = PAGE_TURN_DESCRIPTIONS[settings.pageTurns];
    // Said rather than hidden: the answer means nothing while the score is
    // one long strip, and a control that disappears is one the reader goes
    // looking for.
    this.host.el.pageTurns.disabled = !settings.pagedScore;
    this.host.runtime.renderer.turnPagesWithTheMusic(settings.pageTurns !== 'manual');
    this.host.el.hearOtherHand.checked = settings.hearTheOtherHand;
    this.host.el.rushingCounts.checked = settings.rushingCounts;
    this.host.el.markListening.checked = settings.markWhileListening;
    this.host.el.showPlaybackNotes.checked = settings.showPlaybackNotes;
    this.host.el.rollScrollPlayback.checked = settings.rollScrollPlayback;
    this.host.el.restEvery.value = String(settings.restEveryMinutes);
    this.host.el.restEverySettings.value = this.host.el.restEvery.value;
    this.host.el.rulerCursor.checked = settings.rulerCursor;
    this.host.el.rulerStrength.value = String(Math.round(settings.rulerStrength * 100));
    this.host.el.rulerStrengthValue.value = this.host.el.rulerStrength.value;
    // A display decision, so the stylesheet is told and does the rest: the
    // three weights keep their difference from one another whatever it is
    // turned down to.
    this.host.el.score.style.setProperty('--ruler-strength', String(settings.rulerStrength));
    this.host.el.rhythmRuler.value = settings.rhythmRuler;
    this.host.el.rhythmRulerDescription.textContent = RULER_DESCRIPTIONS[settings.rhythmRuler];
    this.host.el.whatOpens.value = settings.whatOpens;
    this.host.el.whatOpensDescription.textContent = OPENING_DESCRIPTIONS[settings.whatOpens];
    this.host.el.metronomeTap.value = settings.metronomeTap;
    this.host.el.metronomeTapDescription.textContent = METRONOME_TAP_DESCRIPTIONS[settings.metronomeTap];
    this.host.el.presetDescription.textContent = this.host.runtime.presets.get(settings.presetId).description;
    this.host.el.rhythmDescription.textContent = this.host.runtime.rhythms.get(
      settings.rhythmProfileId,
    ).description;

    const audio = this.host.runtime.settings.currentAudio;
    this.host.el.audioFeedback.checked = audio.audioFeedback;
    this.host.el.computerKeyboard.checked = audio.computerKeyboard;
    this.host.el.metronomeVolume.value = String(Math.round(audio.metronomeVolume * 100));
    this.host.el.metronomeVolumeValue.value = this.host.el.metronomeVolume.value;
    this.host.el.instrumentVolume.value = String(Math.round(audio.instrumentVolume * 100));
    this.host.el.instrumentVolumeValue.value = this.host.el.instrumentVolume.value;

    const mode = this.host.runtime.settings.currentAudio.sampleLoading;
    this.host.el.sampleLoading.value = mode;
    this.host.el.sampleLoadingHint.textContent = SAMPLE_LOADING_HINTS[mode];
    this.host.runtime.samples?.setLoading(mode);
  }

  /**
   * Restates what the dropout choice means for the count-in now set.
   *
   * Its own method because two controls change the answer: the dropout menu
   * and the count-in slider, which would otherwise leave the line lying.
   */
  private describeDropout(): void {
    const settings = this.host.runtime.controller.settings;
    this.host.el.dropoutDescription.textContent = dropoutDescription(
      settings.clickWhen,
      settings.countInBars,
    );
  }

  /** Listens to what an exercise is made of, and to how a press in it is judged. */
  listenToTheExercise(): void {
    const { controller } = this.host.runtime;
    this.host.listen(this.host.el.preset, 'change', () => {
      if (this.host.el.preset.value === DRAWN) {
        return;
      }
      controller.updateSettings({ presetId: this.host.el.preset.value });
      this.host.syncControlsFromSettings();
      void this.host.reload(true);
    });

    this.host.listen(this.host.el.rhythm, 'change', () => {
      controller.updateSettings({ rhythmProfileId: this.host.el.rhythm.value });
      this.host.syncControlsFromSettings();
      void this.host.reload(true);
    });

    this.host.listen(this.host.el.key, 'change', () => {
      if (this.host.el.key.value === DRAWN) {
        return;
      }
      controller.updateSettings({ key: parseKeyValue(this.host.el.key.value) });
      void this.host.reload(true);
    });

    this.host.listen(this.host.el.timeSignature, 'change', () => {
      if (this.host.el.timeSignature.value === DRAWN) {
        return;
      }
      controller.updateSettings({
        timeSignature: TimeSignature.parse(this.host.el.timeSignature.value),
      });
      void this.host.reload(true);
    });

    this.host.listen(this.host.el.measures, 'input', () => {
      this.host.el.measuresValue.value = this.host.el.measures.value;
    });

    this.host.listen(this.host.el.measures, 'change', () => {
      this.applyMeasures(Number.parseInt(this.host.el.measures.value, 10));
    });

    // Typing a number reaches lengths that are tedious to drag to.
    this.host.listen(this.host.el.measuresValue, 'change', () => {
      this.applyMeasures(Number.parseInt(this.host.el.measuresValue.value, 10));
    });

    this.host.listen(this.host.el.hearOtherHand, 'change', () => {
      controller.updateSettings({ hearTheOtherHand: this.host.el.hearOtherHand.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.rushingCounts, 'change', () => {
      controller.updateSettings({ rushingCounts: this.host.el.rushingCounts.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.tolerance, 'input', () => {
      this.host.el.toleranceValue.value = this.host.el.tolerance.value;
      controller.updateSettings({
        matchToleranceMs: Number.parseInt(this.host.el.tolerance.value, 10),
      });
    });

    this.host.listen(this.host.el.pitchClass, 'change', () => {
      controller.updateSettings({ pitchClassOnly: this.host.el.pitchClass.checked });
    });

    this.host.listen(this.host.el.playingAhead, 'change', () => {
      controller.updateSettings({
        playingAhead: this.host.el.playingAhead.value === 'moves-on' ? 'moves-on' : 'a-mistake',
      });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.immediateStart, 'change', () => {
      controller.updateSettings({ immediateStart: this.host.el.immediateStart.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.preview, 'input', () => {
      this.host.el.previewValue.value = this.host.el.preview.value;
      controller.updateSettings({ previewSeconds: Number.parseInt(this.host.el.preview.value, 10) });
      // Asking for a look while staring at the page would be asking for
      // nothing, so the page goes back under until the look is taken.
      this.host.scorePage.applyScoreCover();
    });
  }

  /** Listens to the click, the count-in and the ruler. */
  listenToTheClick(): void {
    const { controller } = this.host.runtime;
    this.host.listen(this.host.el.click, 'change', () => {
      const pattern = this.host.el.click.value as ClickPattern;
      controller.updateSettings({ clickPattern: pattern });
      // And the piece keeps it. Choosing here is the only way this setting
      // ever moves, so it is the only place that has to remember.
      void this.letTheScoreKeepTheClick(pattern);
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.clickNotes, 'change', () => {
      controller.updateSettings({ clickNotesOf: readClickNotesOf(this.host.el.clickNotes.value) });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.dropout, 'change', () => {
      controller.updateSettings({ clickWhen: readClickWhen(this.host.el.dropout.value) });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.clickSilences, 'change', () => {
      const wanted = this.host.el.clickSilences.value as ClickSilence;
      controller.updateSettings({
        clickSilences: CLICK_SILENCES.includes(wanted) ? wanted : 'nothing',
      });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.countIn, 'input', () => {
      this.host.el.countInValue.value = this.host.el.countIn.value;
      controller.updateSettings({ countInBars: Number.parseInt(this.host.el.countIn.value, 10) });
      // "Only the count-in" means something different once there is not one.
      this.describeDropout();
    });

    this.host.listen(this.host.el.countInRun, 'change', () => {
      controller.updateSettings({ countInRun: readCountIn(this.host.el.countInRun.value, 'every') });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.countInPlayback, 'change', () => {
      controller.updateSettings({
        countInPlayback: readCountIn(this.host.el.countInPlayback.value, 'never'),
      });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.metronomeTap, 'change', () => {
      controller.updateSettings({ metronomeTap: readMetronomeTap(this.host.el.metronomeTap.value) });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.rulerStrength, 'input', () => {
      controller.updateSettings({ rulerStrength: Number(this.host.el.rulerStrength.value) / 100 });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.rulerCursor, 'change', () => {
      controller.updateSettings({ rulerCursor: this.host.el.rulerCursor.checked });
      this.host.syncControlsFromSettings();
      if (!this.host.el.rulerCursor.checked) {
        this.host.metronomeOnThePage.forgetTheBeats();
      }
    });

    this.host.listen(this.host.el.rhythmRuler, 'change', () => {
      controller.updateSettings({ rhythmRuler: readRuler(this.host.el.rhythmRuler.value) });
      this.host.syncControlsFromSettings();
      // The page is engraved differently for a ruled score - room is made in
      // every bar for the beats to stand at even distances - so this is one
      // of the few settings that has to be drawn again to be seen.
      void this.host.reload(false);
    });
  }

  /** Listens to what the page shows, and to what it opens with. */
  listenToThePage(): void {
    const { controller } = this.host.runtime;
    this.host.listen(this.host.el.showPlayed, 'change', () => {
      controller.updateSettings({ playedNotes: readPlayedNotes(this.host.el.showPlayed.value) });
      // Everything that shows this setting has to be told: the switch in the
      // fullscreen drawer is the same value seen from the stand, and two
      // controls that disagree about one setting is worse than either.
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.readAhead, 'change', () => {
      controller.updateSettings({ readAheadSteps: parseReadAhead(this.host.el.readAhead.value) });
      this.host.el.readAheadDescription.textContent = READ_AHEAD_DESCRIPTIONS[this.host.el.readAhead.value] ?? '';
      // The veil is also a mode square, and one answer read in two places has
      // to be written to both: set here and left alone, the square went on
      // saying the opposite of what the setting said.
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.cursorListening, 'change', () => {
      controller.updateSettings({ cursorWhileListening: this.host.el.cursorListening.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.cursorRest, 'change', () => {
      controller.updateSettings({ cursorAtRest: this.host.el.cursorRest.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.markListening, 'change', () => {
      controller.updateSettings({ markWhileListening: this.host.el.markListening.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.showPlaybackNotes, 'change', () => {
      controller.updateSettings({ showPlaybackNotes: this.host.el.showPlaybackNotes.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.pageTurns, 'change', () => {
      controller.updateSettings({ pageTurns: readPageTurns(this.host.el.pageTurns.value) });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.pagedScore, 'change', () => {
      controller.updateSettings({ pagedScore: this.host.el.pagedScore.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.dimUnplayed, 'change', () => {
      controller.updateSettings({ dimUnplayed: this.host.el.dimUnplayed.checked });
    });

    this.host.listen(this.host.el.repeatNumbers, 'change', () => {
      controller.updateSettings({ showRepeatNumbers: this.host.el.repeatNumbers.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.traceTheStart, 'change', () => {
      controller.updateSettings({ traceTheStart: this.host.el.traceTheStart.checked });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.whatOpens, 'change', () => {
      controller.updateSettings({ whatOpens: readWhatOpens(this.host.el.whatOpens.value) });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.yourName, 'change', () => {
      controller.updateSettings({ yourName: this.host.el.yourName.value.trim() });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.offerToSync, 'change', () => {
      controller.updateSettings({ offerToSync: this.host.el.offerToSync.checked });
      this.host.syncControlsFromSettings();
      this.host.driveSyncing.offerToSync();
    });
  }
}
