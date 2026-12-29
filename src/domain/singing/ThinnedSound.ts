/** As few samples as a voice is followed by: enough for its pitch, and few enough to be compared a hundred times a second. */
const SAMPLES_ENOUGH = 16_000;

/** How far to either side of a sample kept the sound is weighed, in samples kept. */
const REACH = 8;

/** How much of what the samples kept could hold is let through: a little under all of it, for the weighing to fall off in. */
const LET_THROUGH = 0.9;

/**
 * A sound with fewer samples a second, given piece by piece: one kept of
 * every few, weighed with those round it so that nothing too high for the
 * fewer to hold is folded down into the voice.
 */
export class ThinnedSound {
  readonly samplesASecond: number;
  private readonly oneOf: number;
  private readonly weights: Float32Array;
  /** What the next piece is still to be weighed with; before the first, the silence that came before it. */
  private held: Float32Array;

  constructor(samplesASecond: number) {
    this.oneOf = Math.max(1, Math.floor(samplesASecond / SAMPLES_ENOUGH));
    this.samplesASecond = samplesASecond / this.oneOf;
    const half = REACH * this.oneOf;
    const weights = Array.from({ length: 2 * half + 1 }, (_, at) => {
      const from = at - half;
      const turn = (LET_THROUGH * from) / this.oneOf;
      return (from === 0 ? 1 : Math.sin(Math.PI * turn) / (Math.PI * turn)) * (0.5 + 0.5 * Math.cos((Math.PI * from) / (half + 1)));
    });
    const sum = weights.reduce((total, weight) => total + weight, 0);
    this.weights = Float32Array.from(weights, (weight) => weight / sum);
    this.held = new Float32Array(half);
  }

  /** The samples kept of the sound that came next, as far as it can be weighed yet. */
  more(samples: Float32Array): Float32Array {
    if (this.oneOf === 1) {
      return samples;
    }
    const all = new Float32Array(this.held.length + samples.length);
    all.set(this.held);
    all.set(samples, this.held.length);
    const many = Math.max(0, Math.floor((all.length - this.weights.length) / this.oneOf) + 1);
    const kept = new Float32Array(many);
    for (let each = 0; each < many; each += 1) {
      let sum = 0;
      this.weights.forEach((weight, at) => {
        sum += (all[each * this.oneOf + at] ?? 0) * weight;
      });
      kept[each] = sum;
    }
    this.held = all.slice(many * this.oneOf);
    return kept;
  }
}
