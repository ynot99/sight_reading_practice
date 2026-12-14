import { DomainError } from '../../shared/errors.js';
import { CLEF_DEFINITIONS, type ClefKind } from '../model/Clef.js';
import { DIVISIONS_PER_QUARTER, Duration, NOTE_TYPES, type NoteTypeName } from '../model/Duration.js';
import type { Exercise, Measure, MusicalEntry, StaffPart } from '../model/Exercise.js';
import { withFermatasHeld } from './fermatas.js';
import { tempoWordKind, withTempoWordsPlayed } from './tempoWords.js';
import { withTempoStepsAsWords } from './tempoSteps.js';
import {
  BEAM_TYPES,
  DYNAMIC_LEVELS,
  measureOf,
  noteEntry,
  restEntry,
  silenceEntry,
  validateExercise,
} from '../model/Exercise.js';
import type {
  BarLabel,
  Beam,
  BeamType,
  DynamicHairpin,
  DynamicMark,
  OctaveShift,
  DynamicLevel,
  RehearsalMark,
  TempoWord,
  GraceNote,
  KeyChange,
  PedalMark,
  StemDirection,
  TempoChange,
  TimeChange,
} from '../model/Exercise.js';
import { KeySignature, type KeyMode } from '../model/KeySignature.js';
import { Pitch, type Alteration } from '../model/Pitch.js';
import { splitIntoRests } from '../generation/RhythmFiller.js';
import { playedOrder, unrollRepeats, type BarRepeat } from './unrollRepeats.js';
import { TimeSignature } from '../model/TimeSignature.js';
import {
  attribute,
  child,
  childNumber,
  childText,
  childrenNamed,
  hasChild,
  type XmlNode,
} from './XmlNode.js';

/** Something the file said that the trainer cannot represent. */
export interface ImportWarning {
  readonly kind:
    | 'extra-parts'
    | 'extra-voices'
    | 'grace-notes'
    | 'changing-attributes'
    | 'unsupported-clef'
    | 'dropped-tie'
    | 'padded-measure'
    | 'doubled-pitch'
    | 'repeats-unrolled'
    | 'measured-metre'
    // What reading a *performance* has to decide rather than read. Kept in one
    // list because the reader meets them the same way: as the page they got
    // differing from the page they expected.
    | 'quantised'
    | 'split-by-pitch'
    | 'voices-merged'
    | 'dropped-notes';
  readonly detail: string;
}

export interface ImportedScore {
  readonly exercise: Exercise;
  /**
   * What was thrown away on the way in.
   *
   * The model is deliberately narrower than MusicXML, so an import either
   * refuses the file or tells the reader plainly what it lost. Silently
   * dropping a voice would be the worst of the three.
   */
  readonly warnings: readonly ImportWarning[];
}

/** One note as the file describes it, before it becomes an entry. */
interface RawNote {
  readonly staff: number;
  readonly voice: number;
  readonly onsetTicks: number;
  readonly ticks: number;
  readonly duration: Duration;
  readonly pitch: Pitch | null;
  readonly tieStart: boolean;
  readonly isChord: boolean;
  readonly beams: readonly Beam[];
  readonly stem: StemDirection | null;
  readonly arpeggiated: boolean;
  readonly fermata: boolean;
  readonly staccato: boolean;
  readonly accent: boolean;
  readonly tenuto: boolean;
  readonly breath: boolean;
  /** Ornaments leaning on this note, which take none of its time. */
  readonly graces: readonly GraceNote[];
  /**
   * A rest the file says is not to be drawn.
   *
   * Which is time passing with nothing on the page - a silence, in this
   * model's terms - and how every engraver writes a voice that is absent for
   * part of a bar. The alternative in the format, `<forward>`, is what this
   * program used to write and what OSMD laid out wrongly.
   */
  readonly invisible: boolean;
}

const XML_TYPE_NAMES: Readonly<Record<string, NoteTypeName>> = {
  whole: 'whole',
  half: 'half',
  quarter: 'quarter',
  eighth: 'eighth',
  '16th': '16th',
  '32nd': '32nd',
  '64th': '64th',
};

const CLEF_BY_SIGN_AND_LINE = new Map<string, ClefKind>(
  Object.entries(CLEF_DEFINITIONS).map(([kind, definition]) => [
    `${definition.sign}${definition.line}`,
    kind as ClefKind,
  ]),
);

/**
 * Reads a MusicXML document into an {@link Exercise}.
 *
 * The whole project rests on the exercise being the single source of truth, so
 * an imported score has to become one - the timeline the player is judged
 * against is derived from it, and building that from the engraver's parse of
 * the same file instead would be exactly the drift that invariant exists to
 * prevent.
 *
 * The model is narrower than the format. Where the two disagree the import
 * either refuses the file outright, when the music could not be played
 * correctly without what is missing, or drops the feature and says so.
 */
export function parseMusicXml(root: XmlNode): ImportedScore {
  const warnings: ImportWarning[] = [];
  const score = findScore(root);
  const parts = childrenNamed(score, 'part');
  const part = parts[0];
  if (part === undefined) {
    throw new DomainError('This file has no parts to read.');
  }

  const measures = childrenNamed(part, 'measure');
  if (measures.length === 0) {
    throw new DomainError('This part has no measures.');
  }

  const header = readHeader(measures, warnings);
  const {
    staves,
    pedalMarks,
    tempoMarks,
    dynamicMarks,
    tempoWords,
    hairpins,
    octaveShifts,
    rehearsalMarks,
  } = readEveryPart(
    parts,
    measures.length,
    header,
    warnings,
  );
  // A mark on the very first instant is not a change, it is the tempo the
  // piece opens at - which is the number the reader's percentage is a
  // percentage *of*. A score that marks nothing until bar thirty opens at
  // the assumed tempo and changes there, exactly as its writer's program
  // plays it.
  const opening = tempoMarks.filter(
    (mark) => mark.measureIndex === 0 && mark.offsetTicks === 0,
  );

  const composer = readComposer(score);
  const exercise: Exercise = {
    id: `import-${Date.now().toString(36)}`,
    title: readTitle(score),
    ...(composer === null ? {} : { composer }),
    key: header.key,
    keyChanges: header.keyChanges,
    timeChanges: header.timeChanges,
    tempoChanges: tempoMarks.filter(
      (mark) => !(mark.measureIndex === 0 && mark.offsetTicks === 0),
    ),
    pedalMarks: pedalAsPressed(pedalMarks),
    dynamicMarks,
    tempoWords,
    ...(rehearsalMarks.length === 0 ? {} : { rehearsalMarks }),
    hairpins,
    octaveShifts,
    timeSignature: header.timeSignature,
    tempoBpm: opening.at(-1)?.tempoBpm ?? ASSUMED_TEMPO_BPM,
    staves,
    firstBarNumber: readFirstBarNumber(measures),
    barLabels: readBarLabels(measures, readFirstBarNumber(measures)),
    metadata: { generatorId: 'import.musicxml', seed: 0 },
  };

  // Written out in the order it is read. A repeat asks the reader to turn
  // back, and everything drawn for them moves forward.
  const order = playedOrder(spreadEndings(readRepeats(measures)));
  const unrolled = unrollRepeats(exercise, order);
  // Again, because the order changed. A note tied over the end of a repeated
  // span leads into the bar the reading jumps *back* to, which is not the bar
  // it was written next to - so a tie that led somewhere on the page can lead
  // nowhere in the reading.
  const played =
    unrolled === exercise
      ? exercise
      : {
          ...unrolled,
          staves: unrolled.staves.map((staff) => ({
            ...staff,
            measures: dropTiesThatLeadNowhere(staff.measures, warnings),
          })),
        };
  if (played !== exercise) {
    warnings.push({
      kind: 'repeats-unrolled',
      detail: `The repeated bars are written out in full: ${measures.length} bars are read as ${order.length}, each keeping the number it has in the score.`,
    });
  }

  // After the repeats are written out, so a word inside a repeated stretch
  // acts on every reading of it, and before anything is validated: what the
  // words add are ordinary tempo changes, which the rest of the program
  // already understands.
  // A run of marks stepping one way is a gradual change, and is printed as
  // one, before the words are played: a word over such a run is already
  // told every step.
  const spoken = withTempoWordsPlayed(withTempoStepsAsWords(played));
  // After the words, so a fermata inside a slowing passage is half of what
  // that passage had reached rather than half of what the piece opened at.
  const breathing = withFermatasHeld(spoken);
  validateExercise(breathing);
  return { exercise: breathing, warnings };
}

/**
 * The pedal as it is pressed, read from the brackets the file draws.
 *
 * A bracket is a start and a stop, and a pedal changed at a bar line is two
 * brackets meeting there. MuseScore writes a bracket's stop after the last
 * chord it covers, so where the next bracket begins on that same chord, its
 * start is written before the stop of the one it follows. Paired in the order
 * they come, each such stop lifted the pedal the new bracket had just pressed:
 * a score changing the pedal at every bar held it for the first eighth of
 * each bar and played the rest dry.
 *
 * So a start while the pedal is down is a change, lifted and pressed again
 * there, and a stop lifts it only once every bracket begun has been closed.
 * A start at the very moment of the last press is the same pedal written on
 * another staff, and adds nothing. The marks come back as a plain stop and
 * start at each change, which is how the page draws its notch and how
 * everything that sounds or shows the pedal already reads one.
 *
 * Read in time rather than in the file's order, which goes staff by staff
 * and voice by voice, and at one moment the bracket ending before the one
 * beginning: a stop written in another voice at the downbeat a bracket opens
 * on ends the bracket before it, and taken after the start it ended the new
 * one as soon as it began.
 */
function pedalAsPressed(marks: readonly PedalMark[]): PedalMark[] {
  const endsFirst = (mark: PedalMark): number => (mark.type === 'stop' ? 0 : 1);
  const inTime = [...marks].sort(
    (left, right) =>
      left.measureIndex - right.measureIndex ||
      left.offsetTicks - right.offsetTicks ||
      endsFirst(left) - endsFirst(right),
  );
  const pressed: PedalMark[] = [];
  let open = 0;
  for (const mark of inTime) {
    if (mark.type === 'stop') {
      if (open === 1) {
        pressed.push(mark);
      }
      open = Math.max(0, open - 1);
      continue;
    }
    const last = pressed.at(-1);
    const pressedHere =
      last?.type === 'start' && last.measureIndex === mark.measureIndex && last.offsetTicks === mark.offsetTicks;
    if (!pressedHere) {
      if (open > 0) {
        pressed.push({ ...mark, type: 'stop' });
      }
      pressed.push(mark);
    }
    open += 1;
  }
  return pressed;
}

/**
 * What the barlines of each measure say about repeating.
 *
 * Read from the first part only: a repeat is a route through the piece and
 * every part takes the same one, however many of them restate the signs.
 */
function readRepeats(measures: readonly XmlNode[]): BarRepeat[] {
  return measures.map((measure) => {
    let opens = false;
    let closes = false;
    let times = 2;
    const endings: number[] = [];
    let endsEnding = false;
    for (const barline of childrenNamed(measure, 'barline')) {
      const repeat = child(barline, 'repeat');
      const direction = attribute(repeat, 'direction');
      if (direction === 'forward') {
        opens = true;
      }
      if (direction === 'backward') {
        closes = true;
        const asked = Number(attribute(repeat, 'times') ?? '');
        times = Number.isInteger(asked) && asked >= 2 ? asked : 2;
      }
      const ending = child(barline, 'ending');
      if (ending === null) {
        continue;
      }
      for (const part of (attribute(ending, 'number') ?? '').split(/[,\s]+/)) {
        const which = Number(part);
        if (Number.isInteger(which) && which >= 1) {
          endings.push(which);
        }
      }
      const type = attribute(ending, 'type');
      if (type === 'stop' || type === 'discontinue') {
        endsEnding = true;
      }
    }
    return { opens, closes, times, endings, endsEnding };
  });
}

/**
 * The bars an ending bracket covers, not only the one it is written on.
 *
 * MusicXML marks the bracket at its two ends; the bars between carry nothing
 * and would otherwise look like ordinary music played every time round.
 */
function spreadEndings(bars: readonly BarRepeat[]): BarRepeat[] {
  const spread = bars.map((bar) => ({ ...bar, endings: [...bar.endings] }));
  let open: readonly number[] = [];
  for (const bar of spread) {
    if (bar.endings.length > 0) {
      open = bar.endings;
    } else if (open.length > 0) {
      bar.endings = [...open];
    }
    if (bar.endsEnding) {
      open = [];
    }
  }
  return spread;
}

function findScore(root: XmlNode): XmlNode {
  if (root.name === 'score-partwise') {
    return root;
  }
  const nested = child(root, 'score-partwise');
  if (nested !== null) {
    return nested;
  }
  if (root.name === 'score-timewise' || child(root, 'score-timewise') !== null) {
    throw new DomainError(
      'This is a timewise MusicXML file. Export it as partwise - which is what MuseScore does by default.',
    );
  }
  throw new DomainError('This does not look like a MusicXML score.');
}

/**
 * What to call the piece.
 *
 * The two places a score is meant to say so, and then the place a score
 * actually says so. Six of his thirty-three files carry neither
 * `<work-title>` nor `<movement-title>`: they were laid out by hand and the
 * name was typed onto the page as a credit, which is exactly what a credit
 * is - words printed at a place on the first page. All six name themselves
 * in one, and every one of them was being called "Imported score" - in the
 * library, and now in the corner of all thirty pages of the piece.
 */
function readTitle(score: XmlNode): string {
  return (
    childText(child(score, 'work'), 'work-title') ??
    childText(score, 'movement-title') ??
    creditTitle(score) ??
    'Imported score'
  );
}

/**
 * The name a score prints on its own first page, if it prints one.
 *
 * The credit marked as the title where there is one, and otherwise the first
 * credit on the first page - which is where an engraver puts the title, above
 * the composer and the arranger. Only the first: the credits after it are
 * those two, and calling a piece by its arranger is worse than calling it
 * nothing. A credit on a later page is a running header or a page number and
 * is never the name of the piece.
 */
function creditTitle(score: XmlNode): string | null {
  const credits = childrenNamed(score, 'credit').filter((credit) => {
    const page = attribute(credit, 'page');
    return page === null || page === '1';
  });
  const marked = credits.find(
    (credit) => childText(credit, 'credit-type')?.toLowerCase() === 'title',
  );
  const chosen = marked ?? credits[0];
  return chosen === undefined ? null : creditWords(chosen);
}

/**
 * Who wrote the piece, as the file says: the creator it names the composer;
 * else the credit on the first page it marks so; else the first there set at
 * the right, which is where an engraver puts the composer, as some programs
 * write it with no mark. `null` where it says nobody.
 */
function readComposer(score: XmlNode): string | null {
  const creator = childrenNamed(child(score, 'identification'), 'creator').find(
    (each) => attribute(each, 'type') === 'composer' && each.text.trim() !== '',
  );
  if (creator !== undefined) {
    return creator.text.trim();
  }
  const credits = childrenNamed(score, 'credit').filter((credit) => {
    const page = attribute(credit, 'page');
    return page === null || page === '1';
  });
  const marked = credits.find((credit) => childText(credit, 'credit-type')?.toLowerCase() === 'composer');
  const atTheRight = credits.find((credit) =>
    childrenNamed(credit, 'credit-words').some((words) => attribute(words, 'justify') === 'right'),
  );
  const chosen = marked ?? atTheRight;
  return chosen === undefined ? null : creditWords(chosen);
}

/** One credit's words, its lines joined - a title may be typed on two. */
function creditWords(credit: XmlNode): string | null {
  const words = childrenNamed(credit, 'credit-words')
    .map((line) => line.text.trim())
    .filter((line) => line !== '');
  const joined = words.join(' ').trim();
  return joined === '' ? null : joined;
}

interface ScoreHeader {
  readonly divisions: number;
  readonly key: KeySignature;
  readonly timeSignature: TimeSignature;
  /** Metres it changes to later, by the measure each one begins at. */
  readonly timeChanges: readonly TimeChange[];
  readonly clefByStaff: ReadonlyMap<number, ClefKind>;
  readonly keyChanges: readonly KeyChange[];
  readonly staffCount: number;
}

/**
 * How long a bar is at a given measure, in our divisions.
 *
 * Asked per bar rather than taken once, because a metre change moves the bar
 * lines: from there on, "how much fills a bar" has a different answer.
 */
function barTicksAt(header: ScoreHeader, measureIndex: number): number {
  let current = header.timeSignature;
  for (const change of header.timeChanges) {
    if (change.measureIndex <= measureIndex) {
      current = change.timeSignature;
    }
  }
  return current.ticksPerMeasure;
}

/** Reads `<clef>` elements into our own kinds, warning about the rest. */
function readClefs(
  attributes: XmlNode | null,
  warnings: ImportWarning[],
): ReadonlyMap<number, ClefKind> {
  const clefs = new Map<number, ClefKind>();
  for (const clef of childrenNamed(attributes, 'clef')) {
    const number = Number(attribute(clef, 'number') ?? '1');
    const sign = childText(clef, 'sign') ?? 'G';
    const line = childText(clef, 'line') ?? '2';
    const kind = CLEF_BY_SIGN_AND_LINE.get(`${sign}${line}`);
    if (kind === undefined) {
      warnings.push({
        kind: 'unsupported-clef',
        detail: `Staff ${number} uses a ${sign}${line} clef, which was read as treble.`,
      });
    }
    clefs.set(Number.isFinite(number) ? number : 1, kind ?? 'treble');
  }
  return clefs;
}

/**
 * How long the first bar is, in the file's own divisions.
 *
 * Walked rather than summed: a bar with two voices in it winds the cursor
 * back and plays the same time again, so what the bar *is* is the furthest
 * the cursor reached.
 */
function measuredBarTicks(measure: XmlNode, divisions: number): number {
  let cursor = 0;
  let furthest = 0;
  for (const node of measure.children) {
    if (node.name === 'backup' || node.name === 'forward') {
      const amount = childNumber(node, 'duration') ?? 0;
      cursor = Math.max(0, cursor + (node.name === 'backup' ? -amount : amount));
    } else if (node.name === 'note' && !hasChild(node, 'grace') && !hasChild(node, 'chord')) {
      const rest = child(node, 'rest');
      if (rest !== null && attribute(rest, 'measure') === 'yes') {
        // A whole-bar rest says nothing about how long the bar is; it is the
        // one note whose length is the answer rather than part of it.
        continue;
      }
      cursor += childNumber(node, 'duration') ?? 0;
    }
    furthest = Math.max(furthest, cursor);
  }
  return divisions > 0 ? furthest : 0;
}

/**
 * The metre of a bar of a file that never states one, read off the bar.
 *
 * Not a guess: a bar is as long as the music in it, and that length is in
 * the file. What cannot be read is how the writer would have *spelled* it -
 * four crotchets or eight quavers - so the beat is taken as a crotchet where
 * the bar is a whole number of them, and as a quaver where it is not.
 *
 * Worth doing rather than refusing the file. MuseScore 1.3 wrote his Bad
 * Apple arrangement with the time signature hidden and no `<time>` element
 * at all, and eight hundred bars of music were unreadable for the want of
 * two numbers that the first bar already answers.
 */
function metreOf(
  measure: XmlNode | null,
  divisions: number,
): { readonly beats: number; readonly beatType: number } | null {
  if (measure === null) {
    return null;
  }
  const ticks = measuredBarTicks(measure, divisions);
  if (ticks <= 0) {
    return null;
  }
  if (ticks % divisions === 0) {
    return { beats: ticks / divisions, beatType: 4 };
  }
  const half = divisions / 2;
  return half > 0 && ticks % half === 0 ? { beats: ticks / half, beatType: 8 } : null;
}

function readHeader(measures: readonly XmlNode[], warnings: ImportWarning[]): ScoreHeader {
  const first = measures[0];
  const attributes = child(first ?? null, 'attributes');
  const divisions = childNumber(attributes, 'divisions');
  if (divisions === null || divisions <= 0) {
    throw new DomainError('The file does not say how many divisions a quarter note has.');
  }

  const keyNode = child(attributes, 'key');
  const fifths = childNumber(keyNode, 'fifths') ?? 0;
  const mode = childText(keyNode, 'mode') === 'minor' ? 'minor' : 'major';

  const timeNode = child(attributes, 'time');
  const written = childNumber(timeNode, 'beats');
  const writtenType = childNumber(timeNode, 'beat-type');
  const measured = written === null || writtenType === null ? metreOf(measures[0] ?? null, divisions) : null;
  if (measured !== null) {
    warnings.push({
      kind: 'measured-metre',
      detail:
        `The file gives no time signature, so its bars were measured instead, the first ` +
        `${measured.beats}/${measured.beatType}.`,
    });
  }
  const beats = written ?? measured?.beats ?? null;
  const beatType = writtenType ?? measured?.beatType ?? null;
  if (beats === null || beatType === null) {
    throw new DomainError('The file does not give a time signature.');
  }

  const staffCount = childNumber(attributes, 'staves') ?? 1;
  const clefByStaff = readClefs(attributes, warnings);

  const keyChanges: KeyChange[] = [];
  const timeChanges: TimeChange[] = [];
  let inForce = { beats, beatType };
  measures.forEach((measure, measureIndex) => {
    if (measureIndex === 0) {
      return;
    }
    const later = child(measure, 'attributes');
    // A file that states no metre states none for any bar, and its bars need
    // not be alike: Satie's Gnossiennes, written without bar lines, come out
    // of MuseScore a bar to a line, of twenty-eight crotchets or thirty-two.
    // Each is as long as the music in it, so each is measured, and a bar of
    // another length is a change of metre there.
    const laterWritten = childNumber(child(later, 'time'), 'beats') !== null;
    if (measured !== null && !laterWritten) {
      const itsOwn = metreOf(measure, divisions);
      if (itsOwn !== null && (itsOwn.beats !== inForce.beats || itsOwn.beatType !== inForce.beatType)) {
        timeChanges.push({ measureIndex, timeSignature: new TimeSignature(itsOwn.beats, itsOwn.beatType) });
        inForce = itsOwn;
      }
    }
    if (later === null) {
      return;
    }
    // A modulation has to be followed as well. Held to one key, a piece that
    // changes key comes out correct and unreadable: every note of the new key
    // spelled with an accidental it should not need.
    const laterKey = child(later, 'key');
    const laterFifths = childNumber(laterKey, 'fifths');
    if (laterFifths !== null) {
      const laterMode = childText(laterKey, 'mode') === 'minor' ? 'minor' : 'major';
      keyChanges.push({
        measureIndex,
        key: new KeySignature(laterFifths, laterMode satisfies KeyMode),
      });
    }
    // A metre change moves the bar lines, so it cannot be ignored the way a
    // missing ornament can. Held to the first metre, every bar after the
    // change is short or over-full: the file is either refused outright or
    // read as music nobody wrote, its half notes padded out with rests.
    const laterTime = child(later, 'time');
    const laterBeats = childNumber(laterTime, 'beats');
    const laterBeatType = childNumber(laterTime, 'beat-type');
    if (laterBeats !== null && laterBeatType !== null) {
      timeChanges.push({
        measureIndex,
        timeSignature: new TimeSignature(laterBeats, laterBeatType),
      });
      inForce = { beats: laterBeats, beatType: laterBeatType };
    }
  });

  return {
    divisions,
    key: new KeySignature(fifths, mode satisfies KeyMode),
    timeSignature: new TimeSignature(beats, beatType),
    timeChanges,
    clefByStaff,
    keyChanges,
    staffCount: Math.max(1, staffCount),
  };
}

/**
 * What the file calls its first bar.
 *
 * Kept so that the numbers printed here are the numbers the reader sees in
 * whatever they engraved the file with, and so that a passage cut out of it
 * can go on counting from the right place. Anything that is not a plain
 * number - `X1` on a repeated bar, an implicit pickup written as `0` - falls
 * back to 1, which is what a reader counts from when nothing says otherwise.
 */
/**
 * What each bar is called, when that is not simply its place plus the first.
 *
 * A score written out from its repeats says "20" twice, and the second one is
 * a re-reading of the first - which is a fact the file states plainly and
 * which would otherwise be lost the moment the score was put away and opened
 * again. Left empty for music numbered straight through, where the place and
 * the first number say everything.
 */
function readBarLabels(measures: readonly XmlNode[], firstBarNumber: number): BarLabel[] {
  const seen = new Set<number>();
  const labels = measures.map((measure, at) => {
    const declared = Number(attribute(measure, 'number') ?? '');
    const number = Number.isInteger(declared) ? declared : firstBarNumber + at;
    const repeated = seen.has(number);
    seen.add(number);
    return { number, repeated };
  });
  return labels.every((label, at) => label.number === firstBarNumber + at) ? [] : labels;
}

function readFirstBarNumber(measures: readonly XmlNode[]): number {
  const declared = Number(attribute(measures[0] ?? null, 'number') ?? '');
  return Number.isInteger(declared) && declared >= 1 ? declared : 1;
}

/**
 * What a score that names no tempo is read at.
 *
 * Plenty of them name none - the Nier arrangement carries no `<sound>` and no
 * metronome mark anywhere in it - and something has to be assumed. 120 is
 * what MuseScore assumes in the same case, so a file with no mark opens here
 * at the speed it opened where the reader last saw it. The number they meant
 * is a slider away either way; being off by the same amount as everyone else
 * is worth more than a lower guess that looks like the writer's own.
 */
const ASSUMED_TEMPO_BPM = 120;

/**
 * The tempo one `<direction>` asks for, in quarter notes per minute.
 *
 * `<sound tempo>` is already in quarters and is preferred, because it is what
 * the writing program plays and it survives marks that name no number at all.
 * The printed mark is the fallback, and it is *not* in quarters: it names its
 * own beat, so "eighth = 100" is a hundred eighths and fifty quarters. Read as
 * a hundred, the piece plays at twice its own speed.
 */
function readTempoMark(direction: XmlNode): number | null {
  const sound = Number(attribute(child(direction, 'sound'), 'tempo') ?? '');
  if (Number.isFinite(sound) && sound > 0) {
    return Math.round(sound);
  }
  for (const type of childrenNamed(direction, 'direction-type')) {
    const metronome = child(type, 'metronome');
    const perMinute = childNumber(metronome, 'per-minute');
    if (metronome === null || perMinute === null || perMinute <= 0) {
      continue;
    }
    const unitName = XML_TYPE_NAMES[childText(metronome, 'beat-unit') ?? 'quarter'];
    const dots = childrenNamed(metronome, 'beat-unit-dot').length;
    const unit =
      unitName === undefined ? Duration.QUARTER : Duration.of(unitName, dots >= 1 ? 1 : 0);
    const quarters = (perMinute * unit.ticks) / DIVISIONS_PER_QUARTER;
    return quarters > 0 ? Math.round(quarters) : null;
  }
  return null;
}

/** Divisions in the file's units, converted to ours. */
function toTicks(fileDivisions: number, divisions: number, where: string): number {
  const ticks = (fileDivisions * DIVISIONS_PER_QUARTER) / divisions;
  if (!Number.isInteger(ticks)) {
    throw new DomainError(
      `${where} lands between divisions once rescaled, which musical time here may never do.`,
    );
  }
  return ticks;
}

/**
 * @param rounding One division of the file, in ours - how far a written value
 * may sit from the number the file gives for it.
 */
function readDuration(note: XmlNode, ticks: number, where: string, rounding: number): Duration {
  const typeText = childText(note, 'type');
  // An unknown type name (128th, breve) reads as absent, and the tick count
  // decides instead - or the note is refused below.
  const type = typeText === null ? null : (XML_TYPE_NAMES[typeText] ?? null);
  const dots = childrenNamed(note, 'dot').length;
  const modification = child(note, 'time-modification');

  if (modification !== null) {
    const actual = childNumber(modification, 'actual-notes');
    const normal = childNumber(modification, 'normal-notes');
    if (type === null || actual === null || normal === null) {
      throw new DomainError(`${where} is part of a group this trainer cannot read.`);
    }
    const duration = Duration.of(type, dots === 1 ? 1 : 0, { actual, normal });
    // A file divides its quarter its own way, and a septuplet rarely fits:
    // MuseScore writes seven notes of 68, 69, 68, 69... which add up to the
    // beat while no one of them is a seventh of it. The written value is the
    // truth and the numbers are its rounding, so a disagreement smaller than
    // one of the file's own divisions is not a disagreement. Anything larger
    // still is: a note saying "quarter" and lasting a half is a broken file.
    if (Math.abs(duration.ticks - ticks) >= Math.max(rounding, 1)) {
      throw new DomainError(`${where} disagrees with itself about how long it lasts.`);
    }
    return duration;
  }

  if (Duration.isNotatable(ticks)) {
    return Duration.fromTicks(ticks);
  }
  if (type !== null) {
    return Duration.of(type, dots === 1 ? 1 : 0);
  }
  // A length and no value: what this program once wrote for a rest nobody
  // draws. Every score kept in a library before it carried the value has
  // them, and a third of a beat is the one such length that is no plain
  // value - so it is read as the triplet it can only have been.
  const triplet = tripletLasting(ticks);
  if (triplet !== null) {
    return triplet;
  }
  throw new DomainError(
    `${where} is a rhythmic value this trainer cannot write - it reads down to sixty-fourth notes, one dot and triplets.`,
  );
}

/** The triplet value that lasts exactly this long, if there is one. */
function tripletLasting(ticks: number): Duration | null {
  for (const type of NOTE_TYPES) {
    for (const dots of [0, 1] as const) {
      const candidate = Duration.of(type, dots, { actual: 3, normal: 2 });
      if (candidate.ticks === ticks) {
        return candidate;
      }
    }
  }
  return null;
}

function readPitch(note: XmlNode): Pitch | null {
  const pitchNode = child(note, 'pitch');
  if (pitchNode === null) {
    return null;
  }
  const step = childText(pitchNode, 'step') ?? 'C';
  const octave = childNumber(pitchNode, 'octave') ?? 4;
  const alter = childNumber(pitchNode, 'alter') ?? 0;
  return new Pitch(step as Pitch['step'], octave, alter as Alteration);
}

/** Stem direction as written, which is how two voices are told apart. */
function readStem(note: XmlNode): StemDirection | null {
  const text = childText(note, 'stem');
  return text === 'up' || text === 'down' ? text : null;
}

/** Beaming exactly as the file wrote it, so the engraver need not guess. */
function readBeams(note: XmlNode): readonly Beam[] {
  const beams: Beam[] = [];
  for (const element of childrenNamed(note, 'beam')) {
    const type = element.text.trim() as BeamType;
    if (!BEAM_TYPES.includes(type)) {
      continue;
    }
    const level = Number(attribute(element, 'number') ?? '1');
    beams.push({ level: Number.isFinite(level) && level > 0 ? level : 1, type });
  }
  return beams;
}

function hasTie(note: XmlNode, type: 'start' | 'stop'): boolean {
  const ties = childrenNamed(note, 'tie');
  if (ties.some((tie) => attribute(tie, 'type') === type)) {
    return true;
  }
  return childrenNamed(child(note, 'notations'), 'tied').some(
    (tied) => attribute(tied, 'type') === type,
  );
}

/** Walks one measure, placing every note on the staff and beat it belongs to. */
/** Each run of chorded graces is one press, and one press needs one slot. */
function graceSlots(graces: readonly XmlNode[]): XmlNode[][] {
  const slots: XmlNode[][] = [];
  for (const grace of graces) {
    const last = slots[slots.length - 1];
    if (hasChild(grace, 'chord') && last !== undefined) {
      last.push(grace);
    } else {
      slots.push([grace]);
    }
  }
  return slots;
}

/**
 * Reads the ornaments leaning on a note, as ornaments.
 *
 * They take no time from the bar, so nothing has to be paid for them. Given
 * real time it had to come from somewhere, and both places are wrong: out of
 * the note they lean on moves it off its beat, and out of the note before
 * shortens something the writer did not shorten. Written as they are written,
 * the question does not arise - the engraver squeezes them in and the bar goes
 * on adding up.
 */
function readGraces(graces: readonly XmlNode[]): GraceNote[] {
  const ornaments: GraceNote[] = [];
  for (const slot of graceSlots(graces)) {
    const pitches = slot
      .map((grace) => readPitch(grace))
      .filter((pitch): pitch is Pitch => pitch !== null);
    if (pitches.length === 0) {
      continue;
    }
    const first = slot[0];
    const type = XML_TYPE_NAMES[childText(first ?? null, 'type') ?? '16th'];
    ornaments.push({
      pitches,
      duration: Duration.of(type ?? '16th'),
      // The stroke through the stem, which says crush it in rather than lean
      // on the beat. MuseScore writes it; nothing else has to be decided.
      slashed: attribute(child(first ?? null, 'grace'), 'slash') !== 'no',
    });
  }
  return ornaments;
}

/**
 * The dynamic a direction states, if it states one.
 *
 * Only the six levels a piano piece is written in. A `<dynamics>` element can
 * hold `sf`, `fp` and a dozen others, but those are accents on a note rather
 * than a level to hold, and holding one would be a mistake that lasted until
 * the next mark.
 */
/** One end of an octave sign, as the file states it. */
interface RawShift {
  readonly measureIndex: number;
  readonly offsetTicks: number;
  readonly type: 'up' | 'down' | 'stop';
  readonly size: 8 | 15;
  readonly number: number;
  readonly staffNumber: number | null;
}

/**
 * Octave signs, paired from their two ends.
 *
 * The same shape as the hairpins, and for the same reason: the format writes
 * a start and a stop as separate directions, numbered so that two of them can
 * overlap. One left open runs to the end of the bar it began in.
 */
function pairShifts(
  shifts: readonly RawShift[],
  barTicks: (bar: number) => number,
): OctaveShift[] {
  const open = new Map<number, RawShift>();
  const paired: OctaveShift[] = [];
  const made = (from: RawShift, untilBar: number, untilTicks: number): OctaveShift => ({
    measureIndex: from.measureIndex,
    offsetTicks: from.offsetTicks,
    untilMeasureIndex: untilBar,
    untilOffsetTicks: untilTicks,
    direction: from.type === 'up' ? 'up' : 'down',
    size: from.size,
    staffNumber: from.staffNumber,
  });
  for (const shift of shifts) {
    if (shift.type !== 'stop') {
      open.set(shift.number, shift);
      continue;
    }
    const from = open.get(shift.number);
    if (from === undefined) {
      continue;
    }
    open.delete(shift.number);
    paired.push(made(from, shift.measureIndex, shift.offsetTicks));
  }
  for (const from of open.values()) {
    paired.push(made(from, from.measureIndex, barTicks(from.measureIndex)));
  }
  return paired;
}

/**
 * A clef change as the file states it, before the staves are renumbered.
 *
 * Read in the pass that walks the notes, because that is the only pass that
 * knows where in the bar anything sits - and a clef change that has lost its
 * place in the bar has lost half of what it says.
 */
interface RawClefChange {
  readonly staffNumber: number;
  readonly measureIndex: number;
  readonly offsetTicks: number;
  readonly clef: ClefKind;
}

/** One end of a hairpin, as the file states it. */
interface RawWedge {
  readonly measureIndex: number;
  readonly offsetTicks: number;
  readonly type: 'crescendo' | 'diminuendo' | 'stop';
  readonly number: number;
  readonly staffNumber: number | null;
  readonly placement?: 'above' | 'below';
  /** The word it was written as, where a dashed `cresc.` stands for a wedge. */
  readonly text?: string;
  /**
   * Which of the format's two numbering spaces this end was numbered in.
   *
   * `<wedge>` and `<dashes>` count separately, so a wedge numbered 2 and a
   * dashed `cresc.` numbered 2 can be open at once and are not two ends of
   * one thing.
   */
  readonly channel: 'wedge' | 'dashes';
}

/**
 * Hairpins, paired from their two ends.
 *
 * The format states a start and a stop as separate directions, numbered so
 * that overlapping ones can be told apart - one hand swelling while the other
 * fades is ordinary piano writing. A start with no stop of its own runs to
 * the end of the bar it began in, which is what an engraver draws for one.
 */
function pairWedges(
  wedges: readonly RawWedge[],
  barTicks: (bar: number) => number,
): DynamicHairpin[] {
  const open = new Map<string, RawWedge>();
  const paired: DynamicHairpin[] = [];
  const started = (from: RawWedge, untilBar: number, untilTicks: number): DynamicHairpin => ({
    measureIndex: from.measureIndex,
    offsetTicks: from.offsetTicks,
    kind: from.type === 'crescendo' ? 'crescendo' : 'diminuendo',
    untilMeasureIndex: untilBar,
    untilOffsetTicks: untilTicks,
    staffNumber: from.staffNumber,
    // The opening end says which side it is drawn on and what word it was
    // written as; the stop is the same hairpin and has nothing to add.
    ...(from.placement === undefined ? {} : { placement: from.placement }),
    ...(from.text === undefined ? {} : { text: from.text }),
  });
  const keyOf = (wedge: RawWedge): string => `${wedge.channel}:${wedge.number}`;
  for (const wedge of wedges) {
    if (wedge.type !== 'stop') {
      open.set(keyOf(wedge), wedge);
      continue;
    }
    const from = open.get(keyOf(wedge));
    if (from === undefined) {
      continue;
    }
    open.delete(keyOf(wedge));
    paired.push(started(from, wedge.measureIndex, wedge.offsetTicks));
  }
  for (const from of open.values()) {
    paired.push(started(from, from.measureIndex, barTicks(from.measureIndex)));
  }
  return paired;
}

/**
 * The words a direction prints, joined.
 *
 * A direction can hold several `<words>` in a row - a line broken by the
 * engraver, or an italic word beside an upright one - and what the reader
 * sees is the sentence they make.
 */
function readWords(node: XmlNode): string {
  const said: string[] = [];
  for (const type of childrenNamed(node, 'direction-type')) {
    for (const words of childrenNamed(type, 'words')) {
      const text = (words.text ?? '').trim();
      if (text !== '') {
        said.push(text);
      }
    }
  }
  return said.join(' ').trim();
}

/**
 * Which side of the staff a direction was written on, where it said.
 *
 * Spread into whatever is being read, so a file that says nothing leaves the
 * field absent and the engraver goes on deciding as it always has.
 */
function sideOf(node: XmlNode): { placement?: 'above' | 'below' } {
  const placement = attribute(node, 'placement');
  return placement === 'above' || placement === 'below' ? { placement } : {};
}

/**
 * A child of any of a direction's `direction-type` blocks.
 *
 * A direction can hold several, and a dashed `cresc.` uses two of them - the
 * word in one and the dashes in the next - so looking only in the first
 * finds the word and never the line it is written over.
 */
function inDirection(node: XmlNode, name: string): XmlNode | null {
  for (const type of childrenNamed(node, 'direction-type')) {
    const found = child(type, name);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

/**
 * Whether a word says the music gets louder or softer across a stretch.
 *
 * Only the two that a dashed line is drawn under. `sf` and its kind are
 * accents on one note, and `piu forte` is a level rather than a journey.
 */
function gradualDynamicKind(said: string): 'crescendo' | 'diminuendo' | null {
  const word = said.toLowerCase();
  if (word.includes('decresc') || word.includes('dim')) {
    return 'diminuendo';
  }
  return word.includes('cresc') ? 'crescendo' : null;
}

/** What a writer calls nothing at all, at the end of a dying phrase. */
function isNiente(said: string): boolean {
  const word = said.trim().toLowerCase();
  return word === 'n' || word === 'niente';
}

function readDynamicMark(node: XmlNode): DynamicLevel | null {
  for (const type of childrenNamed(node, 'direction-type')) {
    const dynamics = child(type, 'dynamics');
    if (dynamics === null) {
      continue;
    }
    for (const level of dynamics.children) {
      if ((DYNAMIC_LEVELS as readonly string[]).includes(level.name)) {
        return level.name as DynamicLevel;
      }
      // Niente has no element of its own in this format, so a writer who
      // wants the sound to end on nothing says so in the one the format
      // keeps for anything it did not think of.
      if (level.name === 'other-dynamics' && isNiente(level.text ?? '')) {
        return 'n';
      }
    }
  }
  return null;
}

function readMeasureNotes(
  measure: XmlNode,
  measureIndex: number,
  header: ScoreHeader,
  warnings: ImportWarning[],
  pedalMarks: PedalMark[] = [],
  tempoMarks: TempoChange[] = [],
  dynamicMarks: DynamicMark[] = [],
  tempoWords: TempoWord[] = [],
  wedges: RawWedge[] = [],
  shifts: RawShift[] = [],
  clefChanges: RawClefChange[] = [],
  rehearsalMarks: RehearsalMark[] = [],
): RawNote[] {
  const notes: RawNote[] = [];
  let cursor = 0;
  let previousOnset = 0;
  /** One of the file's divisions, in ours: the finest number it can write. */
  const roundingTicks = DIVISIONS_PER_QUARTER / Math.max(1, header.divisions);
  const pendingGraces: XmlNode[] = [];
  /** The notes sounding immediately before here: one, or a chord of them. */
  let lastNotes: RawNote[] = [];
  /** Whether the note a chord member is stacked on is a cue. */
  let stackedOnACue = false;
  const sayOnce = (detail: string): void => {
    if (!warnings.some((warning) => warning.kind === 'grace-notes')) {
      warnings.push({ kind: 'grace-notes', detail });
    }
  };

  for (const node of measure.children) {
    if (node.name === 'attributes') {
      // A bar can hold several of these, and the clefs in the later ones are
      // the ones a bar-by-bar reading loses: the hand crosses up and comes
      // back, and only the crossing survives. The very first of the piece is
      // the staff's opening clef rather than a change to it.
      const opening = measureIndex === 0 && cursor === 0 && notes.length === 0;
      if (!opening) {
        for (const [staffNumber, clef] of readClefs(node, warnings)) {
          clefChanges.push({
            staffNumber,
            measureIndex,
            offsetTicks: Math.max(0, cursor),
            clef,
          });
        }
      }
      continue;
    }
    if (node.name === 'backup' || node.name === 'forward') {
      const amount = childNumber(node, 'duration') ?? 0;
      const ticks = toTicks(amount, header.divisions, `Bar ${measureIndex + 1}`);
      cursor += node.name === 'backup' ? -ticks : ticks;
      // Somewhere else entirely: nothing is sounding immediately before here.
      lastNotes = [];
      continue;
    }
    // A speed the bar is played at with nothing printed for it: how a step of
    // a gradual change is kept (see `TempoChange.unprinted`), and how other
    // programs say a speed that is only for playing.
    if (node.name === 'sound') {
      const tempoBpm = Number(attribute(node, 'tempo') ?? '');
      if (Number.isFinite(tempoBpm) && tempoBpm > 0) {
        tempoMarks.push({ measureIndex, offsetTicks: Math.max(0, cursor), tempoBpm: Math.round(tempoBpm), unprinted: true });
      }
      continue;
    }
    if (node.name === 'direction') {
      // Directions sit between notes, so the cursor is already where the mark
      // belongs - which is the only way to place a pedal at all, and the only
      // way to place an accelerando written as a run of marks inside one bar.
      const pedal = child(child(node, 'direction-type'), 'pedal');
      const type = attribute(pedal, 'type');
      if (type === 'start' || type === 'stop') {
        pedalMarks.push({
          measureIndex,
          offsetTicks: cursor,
          type,
          // A bracket unless the file says otherwise, which is what the format
          // itself defaults to and what all but a handful of marks are.
          line: attribute(pedal, 'line') !== 'no',
        });
      }
      const tempoBpm = readTempoMark(node);
      if (tempoBpm !== null) {
        tempoMarks.push({ measureIndex, offsetTicks: Math.max(0, cursor), tempoBpm });
      }
      const shift = child(child(node, 'direction-type'), 'octave-shift');
      const shiftType = attribute(shift, 'type');
      if (shiftType === 'up' || shiftType === 'down' || shiftType === 'stop') {
        const size = Number(attribute(shift, 'size') ?? '8');
        shifts.push({
          measureIndex,
          offsetTicks: Math.max(0, cursor),
          type: shiftType,
          size: size === 15 ? 15 : 8,
          number: Number(attribute(shift, 'number') ?? '1') || 1,
          staffNumber: childNumber(node, 'staff') ?? null,
        });
      }
      const wedge = child(child(node, 'direction-type'), 'wedge');
      const wedgeType = attribute(wedge, 'type');
      if (wedgeType === 'crescendo' || wedgeType === 'diminuendo' || wedgeType === 'stop') {
        wedges.push({
          measureIndex,
          offsetTicks: Math.max(0, cursor),
          type: wedgeType,
          // Hairpins can overlap - one hand swelling while the other fades -
          // and the file numbers them so the two ends can be paired.
          number: Number(attribute(wedge, 'number') ?? '1') || 1,
          staffNumber: childNumber(node, 'staff') ?? null,
          ...sideOf(node),
          channel: 'wedge',
        });
      }
      const said = readWords(node);
      // `cresc.` over a dashed line is the wedge written out in words, and
      // it is played as one. Read here rather than left among the words
      // this program prints and ignores: a crescendo that nothing gets
      // louder for is only half of what the page says.
      const dashes = inDirection(node, 'dashes');
      const dashType = attribute(dashes, 'type');
      const growing = gradualDynamicKind(said);
      const dashed = dashes !== null && (dashType === 'stop' || growing !== null);
      if (dashed) {
        wedges.push({
          measureIndex,
          offsetTicks: Math.max(0, cursor),
          type: dashType === 'stop' ? 'stop' : (growing ?? 'crescendo'),
          number: Number(attribute(dashes, 'number') ?? '1') || 1,
          staffNumber: childNumber(node, 'staff') ?? null,
          ...sideOf(node),
          ...(said === '' ? {} : { text: said }),
          channel: 'dashes',
        });
      }
      if (said !== '' && !dashed) {
        const height = Number(
          attribute(child(child(node, 'direction-type'), 'words'), 'default-y') ?? '',
        );
        tempoWords.push({
          measureIndex,
          offsetTicks: Math.max(0, cursor),
          text: said,
          kind: tempoWordKind(said),
          ...sideOf(node),
          ...(Number.isFinite(height) ? { offsetY: height } : {}),
        });
      }
      const level = readDynamicMark(node);
      if (level !== null) {
        dynamicMarks.push({
          measureIndex,
          offsetTicks: Math.max(0, cursor),
          level,
          // The staff the direction was written under. Absent in a file with
          // one staff, and in plenty with two - where it is missing the mark
          // belongs to everything sounding, which is what `null` says.
          staffNumber: childNumber(node, 'staff') ?? null,
          ...sideOf(node),
        });
      }
      // A part of the piece named from here: the piece's, as a tempo is.
      const rehearsal = inDirection(node, 'rehearsal')?.text.trim() ?? '';
      if (rehearsal !== '') {
        rehearsalMarks.push({ measureIndex, offsetTicks: Math.max(0, cursor), text: rehearsal });
      }
      continue;
    }
    if (node.name !== 'note') {
      continue;
    }
    if (hasChild(node, 'grace')) {
      // Held until the note they lean on arrives: only then is it known how
      // much time there is to take from it.
      pendingGraces.push(node);
      continue;
    }

    const where = `Bar ${measureIndex + 1}`;
    const isChord = hasChild(node, 'chord');
    const rawDuration = childNumber(node, 'duration');
    const isRest = hasChild(node, 'rest');
    const markedWholeMeasureRest = isRest && attribute(child(node, 'rest'), 'measure') === 'yes';
    const ticks =
      rawDuration === null && markedWholeMeasureRest
        ? barTicksAt(header, measureIndex)
        : toTicks(rawDuration ?? 0, header.divisions, where);
    // A rest lasting the whole bar is the whole-bar rest whether or not it
    // says so. MuseScore 2 wrote it unmarked, with a length and no value, and
    // in 5/4 that length is five crotchets, which no single value lasts.
    const isWholeMeasureRest =
      markedWholeMeasureRest || (isRest && ticks === barTicksAt(header, measureIndex));

    const staff = childNumber(node, 'staff') ?? 1;
    const voice = childNumber(node, 'voice') ?? 1;
    // A cue is a note the format says is not played. MuseScore writes the
    // sound of a rolled chord or a held fermata as a run of them, hidden in a
    // voice of its own beside the chord it realises: read as notes, the run
    // asked for the chord's notes again one by one after it was played. It
    // marks only the chord's first note, and the notes stacked on it are the
    // same cue. So each is a silence - it keeps its time in its voice and asks
    // for nothing.
    const cue: boolean = isChord ? stackedOnACue : hasChild(node, 'cue');
    stackedOnACue = cue;
    const invisible = cue || attribute(node, 'print-object') === 'no';

    // The ornaments waiting in front of this note belong *to* it, and take no
    // time from anybody: they are carried on the entry and drawn where the
    // writer drew them.
    let graces: readonly GraceNote[] = [];
    if (pendingGraces.length > 0 && !isChord) {
      graces = readGraces(pendingGraces);
      if (graces.length > 0) {
        sayOnce(
          'Grace notes are drawn where they were written and may be played, but the run does not wait for them: an ornament is the performer’s to add.',
        );
      }
      pendingGraces.length = 0;
    }

    const duration =
      isWholeMeasureRest && !Duration.isNotatable(ticks)
        ? Duration.WHOLE
        : readDuration(node, ticks, where, roundingTicks);
    // A tuplet the file could not divide evenly moves the cursor by what it is
    // written as, not by the rounded number beside it. The group adds up to
    // the same beat either way, but positions taken from the roundings drift
    // inside it - and a drift of a division is a hole the next note has to be
    // padded across, which is how a bar of sevens became unwritable.
    const ownTicks = duration.isTuplet ? duration.ticks : ticks;
    const onsetTicks = isChord ? previousOnset : cursor;
    const pushed: RawNote = {
      staff,
      voice,
      onsetTicks,
      ticks: ownTicks,
      duration,
      pitch: cue ? null : readPitch(node),
      tieStart: hasTie(node, 'start'),
      isChord,
      beams: isChord ? [] : readBeams(node),
      stem: readStem(node),
      arpeggiated: hasChild(child(node, 'notations'), 'arpeggiate'),
      // Two of the writer's own instructions, and the page has been dropping
      // both: a fermata says hold this longer and a comma says lift after
      // it. Neither is a number - how much longer, and how long a lift, are
      // the performer's - which is exactly why they belong on the page and
      // cannot be turned into rhythm here.
      fermata: hasChild(child(node, 'notations'), 'fermata'),
      staccato: hasChild(child(child(node, 'notations'), 'articulations'), 'staccato'),
      accent: hasChild(child(child(node, 'notations'), 'articulations'), 'accent'),
      tenuto: hasChild(child(child(node, 'notations'), 'articulations'), 'tenuto'),
      breath: hasChild(child(child(node, 'notations'), 'articulations'), 'breath-mark'),
      graces,
      invisible,
    };
    notes.push(pushed);

    if (isChord) {
      lastNotes.push(pushed);
    } else {
      // What a grace note arriving next would take its time from.
      lastNotes.length = 0;
      lastNotes.push(pushed);
      previousOnset = cursor;
      cursor += ownTicks;
    }
  }

  return notes;
}

/** Turns the notes of one staff and measure into entries that fill the bar. */
/**
 * The values a note is worth, which is usually the one it is written as.
 *
 * A file may write a note as one value and give it the duration of another -
 * MuseScore leaves a whole note looking whole while sounding a shade less, to
 * make room for what follows. The duration is the truth about the music, so a
 * span that is not a single value becomes several tied together, exactly as a
 * writer would have to notate it.
 *
 * Tuplets are left alone: their value is decided by the group they belong to,
 * and the numbers beside them are that group's rounding rather than a
 * disagreement - see {@link readDuration}.
 */
function soundedValues(note: RawNote): readonly Duration[] {
  if (note.duration.isTuplet || note.duration.ticks === note.ticks || note.ticks <= 0) {
    return [note.duration];
  }
  try {
    return splitIntoRests(note.ticks);
  } catch {
    // Nothing can tile it - a span between the values there are. The written
    // value is the better answer than refusing the file over one note.
    return [note.duration];
  }
}

function buildMeasure(
  notes: readonly RawNote[],
  isPickup: boolean,
  ticksPerMeasure: number,
  where: string,
  warnings: ImportWarning[],
): Measure {
  const byOnset = new Map<number, RawNote[]>();
  for (const note of notes) {
    byOnset.set(note.onsetTicks, [...(byOnset.get(note.onsetTicks) ?? []), note]);
  }

  const entries: MusicalEntry[] = [];
  let cursor = 0;
  const onsets = [...byOnset.keys()].sort((left, right) => left - right);

  for (const onset of onsets) {
    const group = byOnset.get(onset) ?? [];
    const first = group[0];
    if (first === undefined) {
      continue;
    }
    if (onset > cursor) {
      // A gap the writer left rather than filled: they wrote no rest here, so
      // none is drawn. If nothing else on the staff covers it either, it
      // becomes one again in {@link restStaffThatFallsSilent}.
      for (const gap of splitIntoRests(onset - cursor)) {
        entries.push(silenceEntry(gap));
      }
      cursor = onset;
    }
    const written = group
      .map((note) => note.pitch)
      .filter((pitch): pitch is Pitch => pitch !== null);
    // A chord with one key written twice in it is a notehead drawn twice,
    // which a pianist plays once. Refusing it cost a whole piece over one
    // head; the marks and ties of both heads still reach the chord below.
    const pitches = written.filter(
      (pitch, at) => written.findIndex((other) => other.midi === pitch.midi) === at,
    );
    if (pitches.length < written.length) {
      warnings.push({
        kind: 'doubled-pitch',
        detail: `${where} wrote a key twice in one chord, and it is played once.`,
      });
    }
    // What it *sounds*, which is not always what it is written as: a note may
    // carry a `<type>` of one value and a `<duration>` of another, and the
    // duration is the truth about the music. Written as the type alone, the
    // bar adds up to more than the metre allows and the whole file is
    // refused - which is how the reader lost a score over one bar of it.
    const values = soundedValues(first);
    if (pitches.length === 0) {
      for (const value of values) {
        // A rest the writer hid is a silence: it takes its time and draws
        // nothing, which is what this model means by one.
        entries.push(first.invisible ? silenceEntry(value) : restEntry(value));
      }
    } else {
      const tied = [
        ...new Set(
          group
            .filter((note) => note.tieStart && note.pitch !== null)
            .map((note) => note.pitch?.midi ?? 0),
        ),
      ];
      // The roll belongs to the chord, so any note carrying the mark rolls
      // it - and so do the hold and the breath, for the same reason: a
      // writer marks one note of a chord and means the chord.
      const rolled = group.some((note) => note.arpeggiated);
      const held = pitches.map((pitch) => pitch.midi);
      values.forEach((value, at) => {
        const last = at === values.length - 1;
        entries.push(
          // Everything but the last piece holds into the one after it, which
          // is what makes the pieces one press rather than several notes.
          // The writer's own marks belong to the first: they were written
          // once, over the note as they wrote it.
          noteEntry(
            pitches,
            value,
            last ? tied : held,
            at === 0 ? first.beams : [],
            first.stem,
            at === 0 && rolled,
            at === 0
              ? {
                  fermata: group.some((note) => note.fermata),
                  staccato: group.some((note) => note.staccato),
                  accent: group.some((note) => note.accent),
                  tenuto: group.some((note) => note.tenuto),
                  breath: group.some((note) => note.breath),
                  // The ornament leans on the note as it was written, which is
                  // the first piece of it once a long value has been split.
                  graces: group.flatMap((note) => note.graces),
                }
              : {},
          ),
        );
      });
    }
    cursor += values.reduce((total, value) => total + value.ticks, 0);
  }

  if (cursor < ticksPerMeasure) {
    // The voice stops before the bar line does. In piano writing that is
    // ordinary - an inner line drops out while the melody plays on - and the
    // engraver draws nothing for it, so neither do we. Whether the *staff* is
    // left blank is a question about all its voices at once, and is answered
    // in {@link restStaffThatFallsSilent}.
    const padding = splitIntoRests(ticksPerMeasure - cursor).map((gap) => silenceEntry(gap));
    // A pickup's notes belong at the *end* of its bar - padding the tail
    // instead would move every downbeat that follows. Asked of the bar rather
    // than of this voice: a first bar is only a pickup when it is short for
    // everybody, and one inner line that stops early in bar one is an ordinary
    // absence whose notes must stay where they were written.
    entries.splice(isPickup ? 0 : entries.length, 0, ...padding);
  }

  // A voice that says nothing for the whole bar is absent from it, which is
  // what an empty measure means here - and writing it out as time instead
  // costs room on the page. Measured on City of Tears bar 22: an engraver
  // handed a voice of nothing but silence gave it the width of a whole rest,
  // and the twelve eighths of the voice beside it ran past the bar line at
  // every zoom. Emptied, the same bar fits with room to spare.
  if (entries.length > 0 && entries.every((entry) => entry.kind === 'silence')) {
    return measureOf([]);
  }

  return measureOf(entries);
}

/**
 * Every part of the score, laid out one staff after another.
 *
 * A piano piece is usually one part of two staves, but an exporter may
 * write the hands as two parts of one staff each - senbonzakura is - and
 * reading only the first of those is reading only one hand. Because it
 * *did* open, that was worse than a refusal: the reader had half the music
 * and nothing to tell them so but a warning.
 *
 * Key, metre and its changes come from the first part, since bar lengths
 * have to agree across the score for it to be one piece of music at all;
 * divisions and clefs are read per part, because those are the part's own.
 * A part that disagrees about how many bars there are is not read, and said
 * so - the alternative is refusing a file that is otherwise sound.
 */
function readEveryPart(
  parts: readonly XmlNode[],
  bars: number,
  header: ScoreHeader,
  warnings: ImportWarning[],
): {
  readonly staves: readonly StaffPart[];
  readonly pedalMarks: readonly PedalMark[];
  readonly tempoMarks: readonly TempoChange[];
  readonly dynamicMarks: readonly DynamicMark[];
  readonly tempoWords: readonly TempoWord[];
  readonly hairpins: readonly DynamicHairpin[];
  readonly octaveShifts: readonly OctaveShift[];
  readonly rehearsalMarks: readonly RehearsalMark[];
} {
  const staves: StaffPart[] = [];
  const pedalMarks: PedalMark[] = [];
  const tempoMarks: TempoChange[] = [];
  const dynamicMarks: DynamicMark[] = [];
  const tempoWords: TempoWord[] = [];
  const rehearsalMarks: RehearsalMark[] = [];
  const hairpins: DynamicHairpin[] = [];
  const octaveShifts: OctaveShift[] = [];

  for (const [index, part] of parts.entries()) {
    const measures = childrenNamed(part, 'measure');
    if (index > 0 && measures.length !== bars) {
      warnings.push({
        kind: 'extra-parts',
        detail: `A part with ${measures.length} bars was left out; the first has ${bars}.`,
      });
      continue;
    }
    const forThisPart = index === 0 ? header : { ...header, ...readPartAttributes(measures, warnings) };
    const built = buildStaves(measures, forThisPart, warnings);
    // Staff numbers carry on where the last part's left off, and so do voice
    // numbers: a staff number groups voices onto one printed staff, and two
    // parts share neither.
    const staffOffset = new Set(staves.map((staff) => staff.staffNumber)).size;
    const voiceOffset = staves.length;
    for (const staff of built.staves) {
      staves.push({
        ...staff,
        staffNumber: staff.staffNumber + staffOffset,
        voice: staff.voice + voiceOffset,
      });
    }
    // The pedal belongs to the instrument, and whichever part carried the
    // marks meant them for all of it. So does the tempo, and more so: a piece
    // has one, however many parts repeat the mark.
    pedalMarks.push(...built.pedalMarks);
    tempoMarks.push(...built.tempoMarks);
    // The dynamics are the part's own: two hands can be marked differently,
    // and a part that says nothing about loudness is not saying "as loud as
    // the other one".
    // A word about the speed is the piece's, however many parts print it -
    // the same reasoning the tempo marks follow. Kept once.
    for (const word of built.tempoWords) {
      const already = tempoWords.some(
        (seen) =>
          seen.measureIndex === word.measureIndex &&
          seen.offsetTicks === word.offsetTicks &&
          seen.text === word.text,
      );
      if (!already) {
        tempoWords.push(word);
      }
    }
    // And a part of the piece named, kept once, however many parts name it.
    for (const mark of built.rehearsalMarks) {
      const named = rehearsalMarks.some(
        (seen) => seen.measureIndex === mark.measureIndex && seen.offsetTicks === mark.offsetTicks && seen.text === mark.text,
      );
      if (!named) {
        rehearsalMarks.push(mark);
      }
    }
    octaveShifts.push(
      ...built.octaveShifts.map((shift) => ({
        ...shift,
        staffNumber: shift.staffNumber === null ? null : shift.staffNumber + staffOffset,
      })),
    );
    hairpins.push(
      ...built.hairpins.map((hairpin) => ({
        ...hairpin,
        staffNumber: hairpin.staffNumber === null ? null : hairpin.staffNumber + staffOffset,
      })),
    );
    dynamicMarks.push(
      ...built.dynamicMarks.map((mark) => ({
        ...mark,
        staffNumber: mark.staffNumber === null ? null : mark.staffNumber + staffOffset,
      })),
    );
  }

  return { staves, pedalMarks, tempoMarks, dynamicMarks, tempoWords, hairpins, octaveShifts, rehearsalMarks };
}

/** What a part says about itself: how finely it counts, and its clefs. */
function readPartAttributes(
  measures: readonly XmlNode[],
  warnings: ImportWarning[],
): Pick<ScoreHeader, 'divisions' | 'clefByStaff' | 'staffCount'> {
  const attributes = child(measures[0] ?? null, 'attributes');
  const divisions = childNumber(attributes, 'divisions');
  return {
    divisions: divisions === null || divisions <= 0 ? DIVISIONS_PER_QUARTER : divisions,
    clefByStaff: readClefs(attributes, warnings),
    staffCount: Math.max(1, childNumber(attributes, 'staves') ?? 1),
  };
}

function buildStaves(
  measures: readonly XmlNode[],
  header: ScoreHeader,
  warnings: ImportWarning[],
): {
  readonly staves: readonly StaffPart[];
  readonly pedalMarks: readonly PedalMark[];
  readonly tempoMarks: readonly TempoChange[];
  readonly dynamicMarks: readonly DynamicMark[];
  readonly tempoWords: readonly TempoWord[];
  readonly hairpins: readonly DynamicHairpin[];
  readonly octaveShifts: readonly OctaveShift[];
  readonly rehearsalMarks: readonly RehearsalMark[];
} {
  const pedalMarks: PedalMark[] = [];
  const tempoMarks: TempoChange[] = [];
  const dynamicMarks: DynamicMark[] = [];
  const tempoWords: TempoWord[] = [];
  const rehearsalMarks: RehearsalMark[] = [];
  const wedges: RawWedge[] = [];
  const shifts: RawShift[] = [];
  const clefChanges: RawClefChange[] = [];
  const perMeasure = measures.map((measure, index) =>
    readMeasureNotes(
      measure,
      index,
      header,
      warnings,
      pedalMarks,
      tempoMarks,
      dynamicMarks,
      tempoWords,
      wedges,
      shifts,
      clefChanges,
      rehearsalMarks,
    ),
  );
  const octaveShifts = pairShifts(shifts, (bar) => barTicksAt(header, bar));
  // Paired here, where the bars of this part are known: a hairpin with no
  // stop of its own runs to the end of the bar it began in.
  const hairpins = pairWedges(wedges, (bar) => barTicksAt(header, bar));

  // One part per voice of each staff, rather than one per staff. Two voices on
  // a staff is how piano writing puts an inner line under a melody, and saying
  // so directly beats flattening them: a held note stays a held note instead of
  // becoming a chain of tied fragments, and two voices in different rhythms -
  // triplets against duples - simply keep their own.
  const pairs = new Map<string, { readonly staff: number; readonly voice: number }>();
  for (const notes of perMeasure) {
    for (const note of notes) {
      pairs.set(`${note.staff}:${note.voice}`, { staff: note.staff, voice: note.voice });
    }
  }
  if (pairs.size === 0) {
    pairs.set('1:1', { staff: 1, voice: 1 });
  }

  // A first bar that nobody fills is an anacrusis. Read across every voice at
  // once, because that is what makes it one: a bar where a single inner line
  // stops early is just an absence, and pushing its notes to the end of the
  // bar would move music the writer put on the downbeat.
  const firstBar = perMeasure[0] ?? [];
  const pickup =
    firstBar.length > 0 &&
    firstBar.every((note) => note.onsetTicks + note.ticks < barTicksAt(header, 0));

  // A pickup's notes were moved to the end of its bar, so a mark inside that
  // bar has to move with the music it marks. The first bar only: everywhere
  // else the file's own offset is ours.
  const pickupShift = pickup
    ? barTicksAt(header, 0) -
      Math.max(0, ...firstBar.map((note) => note.onsetTicks + note.ticks))
    : 0;

  const ordered = [...pairs.values()].sort(
    (left, right) => left.staff - right.staff || left.voice - right.voice,
  );
  const staffNumbers = [...new Set(ordered.map((pair) => pair.staff))].sort(
    (left, right) => left - right,
  );
  const extra = ordered.length - staffNumbers.length;
  if (extra > 0) {
    warnings.push({
      kind: 'extra-voices',
      detail: `${extra} extra voice${extra === 1 ? '' : 's'} were kept as their own lines.`,
    });
  }

  const parts = ordered.map((pair, index) => {
    const built = perMeasure.map((notes, measureIndex) => {
      const mine = notes.filter(
        (note) => note.staff === pair.staff && note.voice === pair.voice,
      );
      // Absent, not resting: a voice that says nothing in a bar is left out of
      // it, so the page does not carry a rest for every bar it sits out.
      if (mine.length === 0) {
        return measureOf([]);
      }
      return buildMeasure(
        mine,
        pickup && measureIndex === 0,
        barTicksAt(header, measureIndex),
        `Bar ${measureIndex + 1}`,
        warnings,
      );
    });

    return {
      // Voice numbers only have to tell the parts apart, and the file's own
      // may repeat across staves.
      staffNumber: staffNumbers.indexOf(pair.staff) + 1,
      voice: index + 1,
      clef:
        header.clefByStaff.get(pair.staff) ??
        (staffNumbers.indexOf(pair.staff) === 0 ? 'treble' : 'bass'),
      clefChanges: clefChanges
        .filter((change) => change.staffNumber === pair.staff)
        .map((change) => ({
          measureIndex: change.measureIndex,
          // Moved with the music it governs where a pickup shifted it, the
          // same way every other mark inside the first bar is.
          offsetTicks:
            change.measureIndex === 0 && change.offsetTicks > 0
              ? change.offsetTicks + pickupShift
              : change.offsetTicks,
          clef: change.clef,
        })),
      measures: dropTiesThatLeadNowhere(built, warnings),
    } satisfies StaffPart;
  });

  return {
    staves: restStaffThatFallsSilent(parts, (bar) => barTicksAt(header, bar), warnings),
    pedalMarks,
    tempoWords: tempoWords.map((word) =>
      word.measureIndex === 0 && word.offsetTicks > 0
        ? { ...word, offsetTicks: word.offsetTicks + pickupShift }
        : word,
    ),
    rehearsalMarks: rehearsalMarks.map((mark) =>
      mark.measureIndex === 0 && mark.offsetTicks > 0 ? { ...mark, offsetTicks: mark.offsetTicks + pickupShift } : mark,
    ),
    octaveShifts: octaveShifts.map((shift) =>
      shift.measureIndex === 0 && shift.offsetTicks > 0
        ? { ...shift, offsetTicks: shift.offsetTicks + pickupShift }
        : shift,
    ),
    hairpins: hairpins.map((hairpin) =>
      hairpin.measureIndex === 0 && hairpin.offsetTicks > 0
        ? { ...hairpin, offsetTicks: hairpin.offsetTicks + pickupShift }
        : hairpin,
    ),
    // Moved with the music they mark where a pickup shifted it, exactly as
    // the tempo marks below are.
    dynamicMarks: dynamicMarks.map((mark) =>
      mark.measureIndex === 0 && mark.offsetTicks > 0
        ? { ...mark, offsetTicks: mark.offsetTicks + pickupShift }
        : mark,
    ),
    tempoMarks: tempoMarks.map((mark) =>
      mark.measureIndex === 0 && mark.offsetTicks > 0
        ? { ...mark, offsetTicks: mark.offsetTicks + pickupShift }
        : mark,
    ),
  };
}

/** A half-open span of one bar, in divisions. */
type Span = readonly [number, number];

/** What the voices of one staff leave undrawn in one bar. */
function holesIn(onStaff: readonly StaffPart[], bar: number, total: number): readonly Span[] {
  const drawn: Span[] = [];
  for (const part of onStaff) {
    let cursor = 0;
    for (const entry of part.measures[bar]?.entries ?? []) {
      const ends = cursor + entry.duration.ticks;
      if (entry.kind !== 'silence') {
        drawn.push([cursor, ends]);
      }
      cursor = ends;
    }
  }
  drawn.sort((left, right) => left[0] - right[0]);

  const holes: Span[] = [];
  let reached = 0;
  for (const [from, to] of drawn) {
    if (from > reached) {
      holes.push([reached, from]);
    }
    reached = Math.max(reached, to);
  }
  if (reached < total) {
    holes.push([reached, total]);
  }
  return holes;
}

/** The part of `span` that falls inside `hole`, or null where they miss. */
function overlap(span: Span, hole: Span): Span | null {
  const from = Math.max(span[0], hole[0]);
  const to = Math.min(span[1], hole[1]);
  return from < to ? [from, to] : null;
}

/**
 * Draws the rests a staff cannot do without, and only those.
 *
 * A voice may be absent from a bar or from part of one - that is how a sparse
 * inner line stays sparse instead of littering the page with rests nobody
 * wrote. But an absence is only legible while some other voice on the staff is
 * playing there. Where none is, that stretch of staff would be blank, and
 * blank staff is not something a reader can count: it is a hole. So the holes
 * are found across the whole staff at once, and the first voice on it draws
 * rests through them - only the first, or the bar would show one rest per
 * voice.
 */
function restStaffThatFallsSilent(
  parts: readonly StaffPart[],
  ticksPerMeasure: (measureIndex: number) => number,
  warnings: ImportWarning[],
): readonly StaffPart[] {
  const bars = parts[0]?.measures.length ?? 0;
  const repairs = new Map<number, Map<number, readonly Span[]>>();

  for (let bar = 0; bar < bars; bar += 1) {
    for (const staffNumber of new Set(parts.map((part) => part.staffNumber))) {
      const onStaff = parts.filter((part) => part.staffNumber === staffNumber);
      const holes = holesIn(onStaff, bar, ticksPerMeasure(bar));
      const carrier = onStaff[0];
      if (holes.length === 0 || carrier === undefined) {
        continue;
      }
      const byBar = repairs.get(carrier.voice) ?? new Map<number, readonly Span[]>();
      byBar.set(bar, holes);
      repairs.set(carrier.voice, byBar);
      warnings.push({
        kind: 'padded-measure',
        detail: `Bar ${bar + 1} left staff ${staffNumber} blank, and was given rests.`,
      });
    }
  }

  if (repairs.size === 0) {
    return parts;
  }
  return parts.map((part) => {
    const byBar = repairs.get(part.voice);
    if (byBar === undefined) {
      return part;
    }
    return {
      ...part,
      measures: part.measures.map((measure, index) => {
        const holes = byBar.get(index);
        if (holes === undefined) {
          return measure;
        }
        // An absent voice has nothing to rewrite, so it is read as one silence
        // over the whole bar - which is what it means.
        const source =
          measure.entries.length > 0
            ? measure.entries
            : splitIntoRests(ticksPerMeasure(index)).map((gap) => silenceEntry(gap));
        return measureOf(drawThrough(source, holes));
      }),
    };
  });
}

/** Rewrites the silences of one voice into rests wherever a hole needs one. */
function drawThrough(
  entries: readonly MusicalEntry[],
  holes: readonly Span[],
): readonly MusicalEntry[] {
  const rewritten: MusicalEntry[] = [];
  let cursor = 0;
  for (const entry of entries) {
    const span: Span = [cursor, cursor + entry.duration.ticks];
    cursor = span[1];
    if (entry.kind !== 'silence') {
      rewritten.push(entry);
      continue;
    }
    // Only the parts of this silence that fall in a hole become rests; the
    // rest of it stays silent, because another voice is drawing there.
    let at = span[0];
    for (const hole of holes) {
      const inside = overlap(span, hole);
      if (inside === null) {
        continue;
      }
      for (const gap of splitIntoRests(inside[0] - at)) {
        rewritten.push(silenceEntry(gap));
      }
      for (const rest of splitIntoRests(inside[1] - inside[0])) {
        rewritten.push(restEntry(rest));
      }
      at = inside[1];
    }
    for (const gap of splitIntoRests(span[1] - at)) {
      rewritten.push(silenceEntry(gap));
    }
  }
  return rewritten;
}

/**
 * Removes ties whose other end did not survive the import.
 *
 * A tie into a dropped voice or a padded rest would otherwise fail validation
 * and take the whole file down with it. Losing the tie costs one held note;
 * refusing the score costs the reader the piece.
 */
function dropTiesThatLeadNowhere(
  measures: readonly Measure[],
  warnings: ImportWarning[],
): readonly Measure[] {
  const flat = measures.flatMap((measure) => measure.entries);
  let dropped = 0;
  // Counted as the walk goes rather than looked up by identity. A repeated
  // bar is the same bar, so its entries are the same objects in two places,
  // and asking a list where an object *is* answers with the first of them -
  // which for the second reading is somebody else's neighbour.
  let position = -1;

  const cleaned = measures.map((measure) =>
    measureOf(
      measure.entries.map((entry) => {
        position += 1;
        if (entry.kind !== 'note' || entry.tiedForward.length === 0) {
          return entry;
        }
        const next = flat[position + 1];
        const kept = entry.tiedForward.filter(
          (midi) =>
            next !== undefined &&
            next.kind === 'note' &&
            next.pitches.some((pitch) => pitch.midi === midi),
        );
        dropped += entry.tiedForward.length - kept.length;
        return kept.length === entry.tiedForward.length
          ? entry
          : noteEntry(
              entry.pitches,
              entry.duration,
              kept,
              entry.beams,
              entry.stem,
              entry.arpeggiated,
              {
                fermata: entry.fermata,
                staccato: entry.staccato,
                accent: entry.accent,
                tenuto: entry.tenuto,
                breath: entry.breath,
                graces: entry.graces,
              },
            );
      }),
    ),
  );

  if (dropped > 0) {
    warnings.push({
      kind: 'dropped-tie',
      detail: `${dropped} tie${dropped === 1 ? '' : 's'} had no note to continue into and were dropped.`,
    });
  }
  return cleaned;
}

/** Every note type this reader understands, for error messages and tests. */
export const READABLE_NOTE_TYPES: readonly NoteTypeName[] = NOTE_TYPES;
