import { describe, expect, it } from 'vitest';
import { PartOfTheInstrument } from '../../src/infrastructure/audio/PartOfTheInstrument.js';
import { RecordingPitchPlayer } from '../../src/infrastructure/testing/RecordingPitchPlayer.js';

describe('a part of what an instrument plays', () => {
  it('hands everything on to the one instrument, each at its moment', () => {
    const instrument = new RecordingPitchPlayer();
    const part = new PartOfTheInstrument(instrument);

    part.play(60, 0.5, 100);
    part.stop(60, 400);
    part.takeBackFrom(250);
    part.stopAll();

    expect(instrument.played).toEqual([{ midi: 60, velocity: 0.5, atMs: 100 }]);
    expect(instrument.stopped).toEqual([{ midi: 60, velocity: 0, atMs: 400 }]);
    expect(instrument.takenBackFrom).toEqual([250]);
    expect(instrument.stopAllCount).toBe(1);
  });

  it('is as loud as the instrument until told otherwise, and never louder', () => {
    const part = new PartOfTheInstrument(new RecordingPitchPlayer());
    expect(part.volume).toBe(1);

    part.setVolume(3);
    expect(part.volume).toBe(1);
    part.setVolume(-1);
    expect(part.volume).toBe(0);
  });
});
