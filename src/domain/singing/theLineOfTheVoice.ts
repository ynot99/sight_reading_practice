import { elementAt } from '../../shared/asserts.js';
import type { VoiceFrame } from './VoiceFollower.js';

/** How doubtful a pitch may be before a moment is likelier to have no voice in it. */
const NO_VOICE = 0.35;

/** What the voice coming in or going costs, what a semitone between two moments does, and the most a leap may. */
const COMING_OR_GOING = 0.12;
const A_SEMITONE_APART = 0.12;
const THE_WIDEST_LEAP = 1.2;

/** How far under the loudest of the singing a sound is still the voice, and under what it never is. */
const VOICE_WITHIN_DB = 32;
const NEVER_UNDER_DB = -58;

/** The share of moments quieter than what is called the loudest: a knock on the table is not the singing. */
const LOUDEST = 0.95;

/** How loud the loudest of a singing is, but for a knock or two. */
export function theLoudestSung(frames: readonly VoiceFrame[]): number {
  const loudness = frames.map((frame) => frame.loudnessDb).sort((one, other) => one - other);
  return loudness[Math.floor(loudness.length * LOUDEST)] ?? Number.NEGATIVE_INFINITY;
}

interface Way {
  readonly midi: number | null;
  readonly cost: number;
  readonly from: number;
}

function costOfGoing(from: number | null, to: number | null): number {
  if (from === null || to === null) {
    return from === to ? 0 : COMING_OR_GOING;
  }
  return Math.min(THE_WIDEST_LEAP, A_SEMITONE_APART * Math.abs(from - to));
}

/**
 * The one pitch the voice is at in each moment, in semitones, or `null`
 * where there is no voice: of all the ways through the pitches the moments
 * may be at, the one with the least doubt and the least leaping.
 */
export function theLineOfTheVoice(frames: readonly VoiceFrame[]): readonly (number | null)[] {
  const quietest = Math.max(NEVER_UNDER_DB, theLoudestSung(frames) - VOICE_WITHIN_DB);
  const ways: (readonly Way[])[] = [];
  let before: readonly Way[] = [{ midi: null, cost: 0, from: 0 }];
  for (const frame of frames) {
    const may = [{ midi: null, doubt: NO_VOICE }, ...(frame.loudnessDb < quietest ? [] : frame.pitches)];
    const last = before;
    before = may.map(({ midi, doubt }): Way => {
      const costs = last.map((way) => way.cost + costOfGoing(way.midi, midi));
      const from = theLeast(costs);
      return { midi, cost: elementAt(costs, from) + doubt, from };
    });
    ways.push(before);
  }
  const line: (number | null)[] = [];
  let at = theLeast(before.map((way) => way.cost));
  for (const here of ways.reverse()) {
    const way = elementAt(here, at);
    line.push(way.midi);
    at = way.from;
  }
  return line.reverse();
}

/** Which of some numbers is the least: the first of them, where two are. */
export function theLeast(of: ArrayLike<number>): number {
  let least = 0;
  for (let at = 1; at < of.length; at += 1) {
    if ((of[at] ?? Number.POSITIVE_INFINITY) < (of[least] ?? Number.POSITIVE_INFINITY)) {
      least = at;
    }
  }
  return least;
}

/**
 * How far to either side a held pitch is taken over, in moments: a whole
 * tremble of the voice, up and down, where the note is as long; and what
 * there is room for in a syllable as short as they come, where it is not.
 */
const A_TREMBLE = 9;
const A_SYLLABLE = 5;

/** How near the two halves of that are where the pitch is held and does not slide, in semitones. */
const HOLDING = 0.25;

/**
 * How far off the piano the singing is as a whole, in semitones, half of one
 * to either side: read where the voice holds a pitch, and not where it
 * slides. A singer without an instrument is in tune with themselves.
 *
 * A trembling voice is on its note in the middle of the tremble and stands
 * still at its ends, so it is read over a stretch: moment by moment, the ends
 * of a wide tremble told a tuning half a semitone off.
 */
export function theTuningOfTheVoice(line: readonly (number | null)[]): number {
  let across = 0;
  let up = 0;
  line.forEach((midi, at) => {
    const held = midi === null ? null : (theHeldPitchAt(line, at, A_TREMBLE) ?? theHeldPitchAt(line, at, A_SYLLABLE));
    if (held !== null) {
      across += Math.cos(2 * Math.PI * held);
      up += Math.sin(2 * Math.PI * held);
    }
  });
  return Math.atan2(up, across) / (2 * Math.PI);
}

/** The pitch held round a moment, over so many to either side; `null` where the voice slides there, or is not there all along. */
function theHeldPitchAt(line: readonly (number | null)[], at: number, reach: number): number | null {
  const before = theMeanOf(line.slice(Math.max(0, at - reach), at), reach);
  const after = theMeanOf(line.slice(at + 1, at + 1 + reach), reach);
  return before === null || after === null || Math.abs(before - after) >= HOLDING ? null : (before + after) / 2;
}

function theMeanOf(stretch: readonly (number | null)[], long: number): number | null {
  const sung = stretch.filter((midi) => midi !== null);
  return sung.length < long ? null : sung.reduce((sum, midi) => sum + midi, 0) / long;
}
