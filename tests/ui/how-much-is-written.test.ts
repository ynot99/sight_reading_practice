import { describe, expect, it } from 'vitest';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { howMuchIsWritten } from '../../src/ui/inWords.js';

const notes = (count: number, muted = false): MidiFileEvent[] =>
  Array.from({ length: count }, (_, at): MidiFileEvent[] => [
    { kind: 'noteOn', atMs: at * 500, midi: 60, velocity: 0.5, ...(muted ? { muted: true as const } : {}) },
    { kind: 'noteOff', atMs: at * 500 + 400, midi: 60 },
  ]).flat();

const hits = (count: number, muted = false): MidiFileEvent[] =>
  Array.from({ length: count }, (_, at): MidiFileEvent[] => [
    { kind: 'drumOn', atMs: at * 500, midi: 36, velocity: 0.5, ...(muted ? { muted: true as const } : {}) },
    { kind: 'drumOff', atMs: at * 500 + 100, midi: 36 },
  ]).flat();

describe('how much is written in a sketch', () => {
  it('is its notes, its drum hits, or both, one of a thing said as one', () => {
    expect(howMuchIsWritten([...notes(12), ...hits(40)])).toBe('12 notes, 40 drum hits');
    expect(howMuchIsWritten([...notes(1), ...hits(1)])).toBe('1 note, 1 drum hit');
    expect(howMuchIsWritten(notes(2))).toBe('2 notes');
    expect(howMuchIsWritten(hits(3))).toBe('3 drum hits');
  });

  it('is no notes where there is neither, whatever else is marked there', () => {
    expect(howMuchIsWritten([])).toBe('0 notes');
    expect(howMuchIsWritten([{ kind: 'sustain', atMs: 0, value: 1 }])).toBe('0 notes');
  });

  it('counts what is silenced in the editor, which is written there all the same', () => {
    expect(howMuchIsWritten([...notes(2), ...notes(1, true), ...hits(1), ...hits(1, true)])).toBe('3 notes, 2 drum hits');
  });
});
