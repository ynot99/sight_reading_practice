import { elementAt } from '../../shared/asserts.js';
import { theLeast, theLineOfTheVoice, theLoudestSung, theTuningOfTheVoice } from './theLineOfTheVoice.js';
import { VOICE_FRAME_MS, type VoiceFrame } from './VoiceFollower.js';

/** A note sung, timed from the first of the sound. */
export interface NoteSung {
  readonly midi: number;
  readonly fromMs: number;
  readonly untilMs: number;
  /** `0..1`, as a key's: how loud beside the loudest of the singing. */
  readonly velocity: number;
}

/** A note as it is found: the piano's key it is on, and the frames it is held for. */
interface Held {
  key: number;
  from: number;
  to: number;
}

const lengthOf = (note: Held): number => note.to - note.from;

/** The shortest a note is, in frames: shorter is the voice passing through. */
const SHORTEST = 6;

/** The softest and the loudest a sung note is struck, and how much of it a decibel is, as MIDI counts. */
const SOFTEST = 35;
const LOUDEST = 115;
const FULL = 105;
const A_DECIBEL = 1.8;

/**
 * The notes some singing comes to, from its moments as `VoiceFollower` heard
 * them: each on the piano's key nearest it once the singer's own tuning is
 * let off, begun where it is heard to begin.
 *
 * Every syllable heard is a note. A pitch wrong by a semitone is mended by a
 * drag; a note left out takes the rhythm with it. Its numbers were weighed on
 * forty singers whose notes two musicians had written out: it comes as near to
 * either of them as they come to each other.
 */
export function theNotesSung(frames: readonly VoiceFrame[]): readonly NoteSung[] {
  const line = theLineOfTheVoice(frames);
  if (line.every((midi) => midi === null)) {
    return [];
  }
  const tuning = theTuningOfTheVoice(line);
  const loudness = frames.map((frame) => frame.loudnessDb);
  const held = theKeysHeldAlong(line, tuning, thePartings(line, loudness));
  const heard = [...held, ...theSyllablesLeftOut(frames, held, tuning)].sort((one, other) => one.from - other.from);
  raiseOutOfHoarseness(heard, frames, tuning);
  const notes = withoutSlides(heard, loudness);
  beginWhereTheyAreHeard(notes, loudness);
  const loudest = loudness.reduce((most, db) => Math.max(most, db), Number.NEGATIVE_INFINITY);
  return notes
    .filter((note) => lengthOf(note) >= SHORTEST)
    .map((note) => {
      const struck = FULL + A_DECIBEL * (Math.max(...loudness.slice(note.from, note.to)) - loudest);
      return {
        midi: note.key,
        fromMs: note.from * VOICE_FRAME_MS,
        untilMs: note.to * VOICE_FRAME_MS,
        velocity: Math.round(Math.max(SOFTEST, Math.min(LOUDEST, struck))) / 127,
      };
    });
}

/** What going from a key to another costs, and from singing to not or back, against a frame half a key off. */
const ANOTHER_KEY = 7;
const A_BREATH = 2.2;

/** What a frame with no pitch costs a key held through it, and one with a pitch costs a silence. */
const NO_PITCH_IN_A_KEY = 0.6;
const A_PITCH_IN_A_SILENCE = 1.2;

/** How far a pitch is from a key, in semitones, before it is as good as on another. */
const OFF_THE_KEY = 0.7;

/**
 * The keys the line is held on, cut at the partings: the cheapest way along
 * it, where being off a key costs a little each frame and going to another
 * costs much at once - so a slide into a note and a tremble on it are the
 * note's, and only a pitch that stays is another.
 */
function theKeysHeldAlong(line: readonly (number | null)[], tuning: number, parted: readonly boolean[]): readonly Held[] {
  const sung = line.filter((midi) => midi !== null);
  const lowest = Math.floor(sung.reduce((least, midi) => Math.min(least, midi), Number.POSITIVE_INFINITY)) - 1;
  const silence = Math.ceil(sung.reduce((most, midi) => Math.max(most, midi), Number.NEGATIVE_INFINITY)) + 2 - lowest;
  let costs = new Float64Array(silence + 1).fill(Number.MAX_SAFE_INTEGER);
  costs[silence] = 0;
  const cameFrom = line.map((midi) => {
    const last = costs;
    const best = theLeast(last.subarray(0, silence));
    const from = new Int16Array(silence + 1);
    costs = last.map((stayed, key) => {
      const ways: readonly (readonly [number, number])[] =
        key === silence ? [[best, A_BREATH]] : [[best, ANOTHER_KEY], [silence, A_BREATH]];
      let cost = stayed;
      from[key] = key;
      for (const [other, turning] of ways) {
        const turned = (last[other] ?? 0) + turning;
        if (turned < cost) {
          cost = turned;
          from[key] = other;
        }
      }
      if (midi === null) {
        return cost + (key === silence ? 0 : NO_PITCH_IN_A_KEY);
      }
      return cost + (key === silence ? A_PITCH_IN_A_SILENCE : Math.min(1, ((midi - tuning - lowest - key) / OFF_THE_KEY) ** 2));
    });
    return from;
  });
  let at = theLeast(costs);
  const keys = cameFrom.reverse().map((from) => {
    const here = at;
    at = from[at] ?? silence;
    return here;
  });
  const notes: Held[] = [];
  let open: Held | null = null;
  keys.reverse().forEach((key, frame) => {
    if (key === silence || parted[frame] === true) {
      open = null;
    } else if (open?.key === key + lowest) {
      open.to = frame + 1;
    } else {
      open = { key: key + lowest, from: frame, to: frame + 1 };
      notes.push(open);
    }
  });
  return notes;
}

/** How far to either side a consonant is looked for the voice round it, in frames, and how far under it, in decibels. */
const ROUND_A_CONSONANT = 12;
const A_CONSONANT_DB = 7;

/** The frames that part one note from the next: with no voice, or much quieter than the voice before and after. */
function thePartings(line: readonly (number | null)[], loudness: readonly number[]): readonly boolean[] {
  return line.map((midi, at) => {
    if (midi === null) {
      return true;
    }
    const before = loudness.slice(Math.max(0, at - ROUND_A_CONSONANT), at);
    const after = loudness.slice(at + 1, at + 1 + ROUND_A_CONSONANT);
    return before.length > 0 && after.length > 0 && elementAt(loudness, at) < Math.min(Math.max(...before), Math.max(...after)) - A_CONSONANT_DB;
  });
}

/**
 * The notes with every two beside each other that are one made one: on the
 * key `as` says, or left two where it says `null`. The last first, so what a
 * note was joined to is asked about with the note before it.
 */
function joined(notes: readonly Held[], as: (one: Held, next: Held) => number | null): readonly Held[] {
  return notes.reduceRight<Held[]>((after, one) => {
    const next = after[0];
    const key = next === undefined ? null : as(one, next);
    return next === undefined || key === null ? [{ ...one }, ...after] : [{ key, from: one.from, to: next.to }, ...after.slice(1)];
  }, []);
}

/** How near the loudest of the singing a syllable no note was made of is, to be one; and how far under its top it reaches. */
const HEARD_CLEARLY_DB = 9;

/** In how many of its moments a syllable has a pitch, at the least, and how doubtful each may be: a knock has none. */
const PITCHES_ENOUGH = 3;
const HARDLY_A_PITCH = 0.5;

/**
 * The syllables heard clearly that no note was made of, each a note at about
 * its pitch: one so short that the voice was still sliding to it when it
 * ended, or too rough for its pitch to be sure of.
 */
function theSyllablesLeftOut(frames: readonly VoiceFrame[], notes: readonly Held[], tuning: number): readonly Held[] {
  const loudness = frames.map((frame) => frame.loudnessDb);
  const clear = theLoudestSung(frames) - HEARD_CLEARLY_DB;
  const taken = new Uint8Array(frames.length);
  for (const note of notes) {
    taken.fill(1, Math.max(0, note.from - 1), note.to + 1);
  }
  const free = (at: number): boolean => at >= 0 && at < frames.length && taken[at] === 0;
  const found: Held[] = [];
  for (;;) {
    const top = loudness.reduce((best, db, at) => (free(at) && db > clear && (best < 0 || db > elementAt(loudness, best)) ? at : best), -1);
    if (top < 0) {
      return found;
    }
    const sounds = (at: number): boolean => free(at) && elementAt(loudness, at) > elementAt(loudness, top) - HEARD_CLEARLY_DB;
    let from = top;
    let to = top + 1;
    while (sounds(from - 1)) {
      from -= 1;
    }
    while (sounds(to)) {
      to += 1;
    }
    // Run into a note beside it, it is the beginning or the end of that note.
    const alone = (from === 0 || free(from - 1)) && (to === frames.length || free(to));
    taken.fill(1, from, to);
    const pitches = frames
      .slice(from, to + 3)
      .flatMap((frame) => frame.pitches.slice(0, 1).flatMap(({ midi, doubt }) => (doubt < HARDLY_A_PITCH ? [midi] : [])))
      .sort((one, other) => one - other);
    const midi = pitches[pitches.length >> 1];
    if (alone && to - from >= SHORTEST && midi !== undefined && pitches.length >= PITCHES_ENOUGH) {
      found.push({ key: Math.round(midi - tuning), from, to });
    }
  }
}

/** How much quieter a moment between two notes is, in decibels, to be heard as one; and how short a note is a slide. */
const A_DIP_DB = 3;
const A_SLIDE = 13;

/** How many of the notes are parted by a dip where each is sung on a syllable of its own, and how many tell it. */
const ON_SYLLABLES = 0.7;
const NOTES_ENOUGH_TO_TELL = 3;

/**
 * The notes with those joined that nothing parts: the same key twice, the
 * pitch lost for a moment, or one slid into from beside it. Whoever sings
 * each note on a syllable leaves a quieter moment before nearly every one, so
 * in their singing a pitch that moves a tone without it is one note too;
 * where notes are sung on one breath it is two.
 */
function withoutSlides(notes: readonly Held[], loudness: readonly number[]): Held[] {
  const dipBetween = (one: Held, next: Held): number =>
    Math.min(elementAt(loudness, one.to - 1), elementAt(loudness, next.from)) - Math.min(...loudness.slice(one.to - 1, next.from + 1));
  const parted = notes.slice(1).filter((next, at) => {
    const one = elementAt(notes, at);
    return next.from - one.to > 1 || dipBetween(one, next) >= A_DIP_DB;
  });
  const onSyllables = notes.length > NOTES_ENOUGH_TO_TELL && parted.length >= ON_SYLLABLES * (notes.length - 1);
  return [
    ...joined(notes, (one, next) => {
      const apart = Math.abs(one.key - next.key);
      const slid = (onSyllables && apart <= 2) || (apart === 1 && Math.min(lengthOf(one), lengthOf(next)) < A_SLIDE);
      if (next.from - one.to > 1 || dipBetween(one, next) >= A_DIP_DB || (apart > 0 && !slid)) {
        return null;
      }
      return lengthOf(one) >= lengthOf(next) ? one.key : next.key;
    }),
  ];
}

/** How many frames before its pitch is sure a note may have begun, and how far under its beginning, in decibels. */
const BEFORE_ITS_PITCH = 8;
const BEGUN_WITHIN_DB = 9;

/** Begins each note where it is heard to: the pitch is sure only some hundredths after the voice has come in. */
function beginWhereTheyAreHeard(notes: readonly Held[], loudness: readonly number[]): void {
  notes.forEach((note, at) => {
    const loud = Math.max(...loudness.slice(note.from, note.from + SHORTEST));
    const free = at === 0 ? 0 : elementAt(notes, at - 1).to + 1;
    const earliest = Math.max(free, note.from - BEFORE_ITS_PITCH);
    while (note.from > earliest && elementAt(loudness, note.from - 1) > loud - BEGUN_WITHIN_DB) {
      note.from -= 1;
    }
  });
}

/** How much nearer its neighbours a note is an octave up, in semitones, and the share of it heard there, to be that. */
const NEARER_AN_OCTAVE_UP = 3;
const HEARD_AN_OCTAVE_UP = 1 / 4;

/**
 * Raises a note a hoarse voice was read an octave under. Such a voice beats
 * every second time harder, and is told best by two beats. One note fallen
 * far below both its neighbours, its octave heard in it as well, is that; a
 * voice that is low is low beside them too. Before the notes are joined: one
 * hoarse for a part of it is two until then, an octave apart.
 */
function raiseOutOfHoarseness(notes: readonly Held[], frames: readonly VoiceFrame[], tuning: number): void {
  notes.forEach((note, at) => {
    const beside = [notes[at - 1], notes[at + 1]].filter((each) => each !== undefined);
    const leaps = (key: number): number => beside.reduce((sum, each) => sum + Math.abs(each.key - key), 0) / beside.length;
    const above = note.key + 12;
    const heardAbove = frames.slice(note.from, note.to).filter((frame) => frame.pitches.some(({ midi }) => Math.abs(midi - tuning - above) < 1));
    if (beside.length > 0 && leaps(note.key) - leaps(above) >= NEARER_AN_OCTAVE_UP && heardAbove.length >= HEARD_AN_OCTAVE_UP * lengthOf(note)) {
      note.key = above;
    }
  });
}
