import { theSignatureOfTheScale, theTonicOfTheScale, theTonicPitchClass } from '../domain/harmony/scales.js';
import { alterationSign } from '../domain/model/Pitch.js';
import type { KeyOfTheMusic } from '../domain/midi/MidiFile.js';

/** A key in a tonic's list and a scale's, the tonics named as the scale on each is spelt, the key's own as it is. */
export function sayTheKeyIn(tonics: HTMLSelectElement, scales: HTMLSelectElement, key: KeyOfTheMusic): void {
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
