import type { IPitchPlayer } from '../../application/ports/IPitchPlayer.js';
import type { IVolumeControl } from '../../application/ports/IVolumeControl.js';

/** An instrument that can be told, key by key, how much of its own loudness to strike at. */
export interface IInstrumentOfParts extends IPitchPlayer {
  /** @param share From `0`, silent, to `1`, as loud as the instrument is set. Left out, all of it. */
  play(midi: number, velocity: number, atMs?: number, share?: number): void;
}

/**
 * One part of what an instrument plays, with a loudness of its own under the
 * instrument's: the piece played back, set quieter than the reader's keys.
 *
 * The same instrument and not a second one. A second would hold the same
 * recordings again and a second count of voices, and a key struck by the
 * reader over the same note of the piece would sound twice, where one string
 * is struck again.
 */
export class PartOfTheInstrument implements IPitchPlayer, IVolumeControl {
  private readonly instrument: IInstrumentOfParts;
  private share = 1;

  constructor(instrument: IInstrumentOfParts) {
    this.instrument = instrument;
  }

  /** A share of the instrument's own loudness: `1` is as loud as its keys. */
  get volume(): number {
    return this.share;
  }

  /** Takes effect from the next note handed over; those already with the instrument are left alone. */
  setVolume(volume: number): void {
    this.share = Math.min(1, Math.max(0, volume));
  }

  play(midi: number, velocity: number, atMs?: number): void {
    this.instrument.play(midi, velocity, atMs, this.share);
  }

  stop(midi: number, atMs?: number): void {
    this.instrument.stop(midi, atMs);
  }

  stopAll(): void {
    this.instrument.stopAll();
  }

  takeBackFrom(atMs: number): void {
    this.instrument.takeBackFrom(atMs);
  }
}
