import { describe, expect, it } from 'vitest';
import { theChordTheKeysMake } from '../../src/domain/harmony/chordName.js';
import { SCALE_NAMES } from '../../src/domain/harmony/scales.js';
import { aKeyInTheScale } from '../../src/application/SketchLibrary.js';
import { theNameOfTheKeys } from '../../src/ui/chordsBeside.js';

describe('the name of a chord kept', () => {
  const D_FLAT_MAJOR_SEVENTH = [61, 65, 68, 72];
  const G_SHARP_DIMINISHED = [68, 71, 74];

  it('is the one the lane under the notes gives the same keys, its root as the scale of the key has it', () => {
    expect(theNameOfTheKeys(D_FLAT_MAJOR_SEVENTH, aKeyInTheScale(0, 'major'))).toBe('D♭maj7');
    expect(theNameOfTheKeys(G_SHARP_DIMINISHED, aKeyInTheScale(0, 'minor'))).toBe('G♯dim');
    for (let fifths = -7; fifths <= 7; fifths += 1) {
      for (const scale of SCALE_NAMES) {
        for (const chord of [D_FLAT_MAJOR_SEVENTH, G_SHARP_DIMINISHED]) {
          expect(theNameOfTheKeys(chord, aKeyInTheScale(fifths, scale))).toBe(theChordTheKeysMake(chord, fifths, scale)?.name);
        }
      }
    }
  });

  it('is each key it has, low to high, where they make no chord with a name', () => {
    expect(theNameOfTheKeys([62, 60, 61], aKeyInTheScale(-2, 'major'))).toBe('C D♭ D');
  });
});
