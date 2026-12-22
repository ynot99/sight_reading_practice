import { describe, expect, it } from 'vitest';
import { theMarksReadOff } from '../../src/application/scoreMarks.js';

describe('the marks of a kept score, read off a file', () => {
  it('takes every mark that holds together', () => {
    expect(
      theMarksReadOff({
        markedAtMs: 333,
        passages: [{ name: 'The run', fromBar: 5, toBar: 8 }],
        clickPattern: 'division',
        stars: 4.7,
        howHardItLooks: 3.2,
      }),
    ).toEqual({
      markedAtMs: 333,
      passages: [{ name: 'The run', fromBar: 5, toBar: 8 }],
      clickPattern: 'division',
      stars: 4.7,
      howHardItLooks: 3.2,
    });
  });

  it('leaves out a mark that does not, as one never given, and keeps the passages that do', () => {
    expect(
      theMarksReadOff({
        markedAtMs: '333',
        passages: [{ name: 'No end', fromBar: 5 }, null, { name: 'The run', fromBar: 5, toBar: 8 }, 'bars 1-4'],
        clickPattern: 'every other beat',
        stars: '4.7',
        howHardItLooks: null,
      }),
    ).toEqual({ passages: [{ name: 'The run', fromBar: 5, toBar: 8 }] });
  });

  it('reads a file written before any mark existed as one with none', () => {
    expect(theMarksReadOff({})).toEqual({ passages: [] });
  });
});
